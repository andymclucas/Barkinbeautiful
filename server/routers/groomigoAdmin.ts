/**
 * The Groomigo admin screen: every salon on the platform, and switching
 * their subscriptions on and off. Rules: shared/groomigoAdmin.ts.
 *
 * Only Groomigo's operators (isGroomigoOperator) get anything from here,
 * checked on every call from the signed-in user's own record. The inputs
 * say `salonId`, not `tenantId`, on purpose: the tenant guard compares a
 * `tenantId` with the salon the caller is standing in, and this acts on
 * other salons by design. The operator check stands in for it.
 */
import { TRPCError } from "@trpc/server";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { z } from "zod";
import { router, operationalProcedure, protectedProcedure } from "../_core/trpc";
import { getDb } from "../db";
import { appointments, clients, groomigoAdminEvents, pets, staff, tenants, users } from "../../drizzle/schema";
import { forgetTrialState } from "../trialState";
import { isPlatformBillingOpen } from "../platformStripe";
import {
  ADMIN_ACTIONS, CANCELLED_REASON, PAUSED_REASON, PLANS, adminActionProblem, describeSalonAccess, extendedTrialEnd,
  isFounderSalon, isGroomigoOperator, salonDetailsProblem,
  SALON_PAGE_SIZES, SALON_SORTS, filterSalons, pageOf, sortSalons,
} from "@shared/groomigoAdmin";
import { formatAbn, normaliseAbn, onboardingProgress } from "@shared/salonOnboarding";
import { planLabel } from "@shared/planEntitlements";
import { summariseDashboard, type DashboardPayment } from "@shared/groomigoDashboard";
import {
  generateTempPassword, loginEmailProblem, loginPasswordProblem, loginRoleForStaffRole, salonDeletionProblem,
} from "@shared/groomigoAdmin";
import bcrypt from "bcryptjs";
import { nanoid } from "nanoid";
import { randomBytes } from "node:crypto";
import { deleteSalonEverywhere } from "../salonDeletion";
import { forgetSalonLinks } from "../salonLinks";
import { forgetHostTenant } from "../hostTenant";
import {
  cancelSalonSubscriptionAtPeriodEnd, groomigoStripeConfigured, listSalonPayments, pauseSalonSubscription, resumeSalonSubscription,
} from "../groomigoAdminStripe";

function requireOperator(user: { role?: string | null; email?: string | null }) {
  if (!isGroomigoOperator(user)) throw new TRPCError({ code: "FORBIDDEN", message: "Only Groomigo's operators can open this." });
}

async function database() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Database unavailable" });
  return db;
}

/** Count of rows per salon, as a map. Groups by a plain column, which TiDB accepts. */
async function countBySalon(db: any, table: any, where?: any): Promise<Map<number, number>> {
  const rows = await db.select({ tenantId: table.tenantId, n: sql<number>`COUNT(*)`.as("n") })
    .from(table).where(where).groupBy(table.tenantId);
  return new Map(rows.map((r: { tenantId: number; n: number }) => [Number(r.tenantId), Number(r.n)]));
}

/**
 * How much each salon uses Groomigo, for the list and the dashboard.
 * Four grouped counts over the busiest tables, so they are cached for
 * five minutes rather than run on every page view: with 1000+ salons
 * (Andy, 07/12/2026) that is millions of rows per look. A salon's own
 * page counts its figures fresh.
 */
type Usage = { clients: number; pets: number; bookingsLast30Days: number; staff: number };
const USAGE_TTL_MS = 5 * 60 * 1000;
let usageCache: { at: number; bySalon: Map<number, Usage> } | null = null;

async function usageBySalon(db: any): Promise<Map<number, Usage>> {
  if (usageCache && Date.now() - usageCache.at < USAGE_TTL_MS) return usageCache.bySalon;
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const [clientCounts, petCounts, bookingCounts, staffCounts] = await Promise.all([
    countBySalon(db, clients),
    countBySalon(db, pets),
    countBySalon(db, appointments, gte(appointments.scheduledStart, since)),
    countBySalon(db, staff),
  ]);
  const bySalon = new Map<number, Usage>();
  const ids = new Set<number>([...clientCounts.keys(), ...petCounts.keys(), ...bookingCounts.keys(), ...staffCounts.keys()]);
  for (const id of ids) {
    bySalon.set(id, {
      clients: clientCounts.get(id) ?? 0, pets: petCounts.get(id) ?? 0,
      bookingsLast30Days: bookingCounts.get(id) ?? 0, staff: staffCounts.get(id) ?? 0,
    });
  }
  usageCache = { at: Date.now(), bySalon };
  return bySalon;
}

/** Forget the cached usage, after a salon is deleted. */
function forgetUsage() { usageCache = null; }

const NO_USAGE: Usage = { clients: 0, pets: 0, bookingsLast30Days: 0, staff: 0 };

/**
 * Every salon with its access, owner and usage: the list and the dashboard
 * both read it. One row per salon from `tenants` plus one per owner; at
 * thousands of salons that is still a small read, and it is what lets the
 * list sort by state and usage, which are worked out here, not stored.
 */
async function loadSalons(db: any) {
  const rows = await db.select({
    id: tenants.id, name: tenants.name, slug: tenants.slug, email: tenants.email, phone: tenants.phone, address: tenants.address,
    abn: tenants.abn, legalName: tenants.legalName, createdAt: tenants.createdAt, onboardedAt: tenants.onboardedAt,
    subscriptionPlan: tenants.subscriptionPlan, subscriptionStatus: tenants.subscriptionStatus,
    billingExempt: tenants.billingExempt, trialEndsAt: tenants.trialEndsAt,
    suspendedAt: tenants.suspendedAt, suspendedReason: tenants.suspendedReason,
    migrationPlan: tenants.migrationPlan, migrationSource: tenants.migrationSource, ownerMobile: tenants.ownerMobile,
    platformStripeSubscriptionId: tenants.platformStripeSubscriptionId,
  }).from(tenants);

  const [usage, owners] = await Promise.all([
    usageBySalon(db),
    db.select({ tenantId: staff.tenantId, name: staff.name, email: staff.email }).from(staff).where(eq(staff.role, "owner")),
  ]);
  const ownerBySalon = new Map<number, { name: string; email: string | null }>();
  for (const o of owners) if (!ownerBySalon.has(o.tenantId)) ownerBySalon.set(o.tenantId, { name: o.name, email: o.email });

  const billingOpen = isPlatformBillingOpen();
  return {
    billingOpen,
    salons: rows.map((t: any) => ({
      ...t,
      billingExempt: Boolean(t.billingExempt),
      access: describeSalonAccess(t, billingOpen),
      founder: isFounderSalon(t),
      setup: onboardingProgress(t),
      owner: ownerBySalon.get(t.id) ?? null,
      counts: usage.get(t.id) ?? NO_USAGE,
    })),
  };
}

export const groomigoAdminRouter = router({
  /** Whether to show the screen's link at all. Any signed-in account may ask about itself. */
  amOperator: operationalProcedure.query(({ ctx }) => ({ operator: isGroomigoOperator(ctx.user) })),

  /**
   * One page of the salon list, searched, filtered and sorted on the
   * server, so the browser holds 25 to 100 salons however many there are.
   * The tallies count every salon, not just the page.
   */
  salons: protectedProcedure
    .input(z.object({
      search: z.string().max(200).optional(),
      foundersOnly: z.boolean().optional(),
      state: z.string().max(30).optional(),
      sort: z.enum(SALON_SORTS).default("salon"),
      dir: z.enum(["asc", "desc"]).default("asc"),
      page: z.number().int().min(1).default(1),
      pageSize: z.number().int().refine((n) => (SALON_PAGE_SIZES as readonly number[]).includes(n)).default(50),
    }))
    .query(async ({ input, ctx }) => {
      requireOperator(ctx.user);
      const { salons, billingOpen } = await loadSalons(await database());
      const tally: Record<string, number> = {};
      for (const s of salons) tally[s.access.state] = (tally[s.access.state] ?? 0) + 1;
      const matching = sortSalons(filterSalons(salons, input), input.sort, input.dir);
      const { items, page, pages } = pageOf(matching, input.page, input.pageSize);
      return {
        billingOpen, total: salons.length, matching: matching.length, page, pages, pageSize: input.pageSize,
        tally, founders: salons.filter((s: any) => s.founder).length, salons: items,
      };
    }),

  /** The home screen's figures (shared/groomigoDashboard.ts). */
  dashboard: protectedProcedure.query(async ({ ctx }) => {
    requireOperator(ctx.user);
    const db = await database();
    const { salons, billingOpen } = await loadSalons(db);
    const since = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000);
    const events = await db.select().from(groomigoAdminEvents).where(gte(groomigoAdminEvents.createdAt, since))
      .orderBy(desc(groomigoAdminEvents.createdAt)).limit(500);

    const stripeConfigured = groomigoStripeConfigured();
    let payments: DashboardPayment[] | null = null;
    let paymentsError: string | null = null;
    if (stripeConfigured) {
      try {
        const byCustomer = new Map<string, number>();
        const customers = await db.select({ id: tenants.id, customerId: tenants.platformStripeCustomerId }).from(tenants);
        for (const c of customers) if (c.customerId) byCustomer.set(c.customerId, c.id);
        payments = (await listSalonPayments({ limit: 100 })).map((p) => ({
          amount: p.amount, status: p.status, paidAt: p.paidAt, createdAt: p.createdAt,
          salonId: p.customerId ? byCustomer.get(p.customerId) ?? null : null,
        }));
      } catch (error) {
        // Stripe being down must not take the whole home screen with it.
        console.error("[groomigoAdmin] dashboard could not read Stripe", error);
        paymentsError = "Couldn't reach Stripe just now.";
      }
    }
    const summary = summariseDashboard(
      salons.map((s: any) => ({
        id: s.id, name: s.name, createdAt: s.createdAt, state: s.access.state, founder: s.founder,
        onboardedAt: s.onboardedAt, migrationPlan: s.migrationPlan, trialEndsAt: s.trialEndsAt, counts: s.counts,
      })),
      events.map((e: any) => ({ tenantId: e.tenantId, action: e.action, detail: e.detail, createdAt: e.createdAt })),
      payments,
    );
    const names = new Map<number, string>(salons.map((s: any) => [s.id, s.name]));
    const activity = events.slice(0, 12).map((e: any) => ({
      id: e.id, salonId: e.tenantId, salonName: names.get(e.tenantId) ?? null, action: e.action, detail: e.detail, createdAt: e.createdAt,
    }));
    return { summary, activity, billingOpen, stripeConfigured, paymentsError };
  }),

  events: protectedProcedure.input(z.object({ salonId: z.number().int().positive() })).query(async ({ input, ctx }) => {
    requireOperator(ctx.user);
    const db = await database();
    return db.select().from(groomigoAdminEvents).where(eq(groomigoAdminEvents.tenantId, input.salonId))
      .orderBy(desc(groomigoAdminEvents.createdAt)).limit(50);
  }),

  update: protectedProcedure
    .input(z.object({
      salonId: z.number().int().positive(),
      action: z.enum(ADMIN_ACTIONS),
      days: z.number().int().optional(),
      reason: z.string().max(255).optional(),
      plan: z.enum(PLANS).optional(),
      /** For set_trial_end: YYYY-MM-DD. */
      date: z.string().max(30).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      requireOperator(ctx.user);
      const problem = adminActionProblem(input.salonId, input.action, { days: input.days, reason: input.reason, date: input.date });
      if (problem) throw new TRPCError({ code: "BAD_REQUEST", message: problem });
      const db = await database();
      const [salon] = await db.select({
        id: tenants.id, trialEndsAt: tenants.trialEndsAt, name: tenants.name,
        stripeSubscriptionId: tenants.platformStripeSubscriptionId,
      }).from(tenants).where(eq(tenants.id, input.salonId)).limit(1);
      if (!salon) throw new TRPCError({ code: "NOT_FOUND", message: "Salon not found" });

      let set: Record<string, unknown>;
      let detail: string;
      switch (input.action) {
        case "suspend":
          set = { suspendedAt: new Date(), suspendedReason: input.reason!.trim() };
          detail = input.reason!.trim();
          break;
        case "reactivate":
          set = { suspendedAt: null, suspendedReason: null };
          detail = "Switched back on";
          break;
        case "extend_trial": {
          const ends = extendedTrialEnd(salon.trialEndsAt, input.days!);
          set = { trialEndsAt: ends, subscriptionStatus: "trialing" };
          detail = `Trial extended ${input.days} days, to ${ends.toISOString().slice(0, 10)}`;
          break;
        }
        case "set_free":
          set = { billingExempt: true };
          detail = "Made free";
          break;
        case "unset_free":
          set = { billingExempt: false };
          detail = "No longer free";
          break;
        case "set_trial_end": {
          // The end of the chosen day in Brisbane, so "31 Dec" means all of 31 Dec.
          const ends = new Date(`${input.date!.slice(0, 10)}T23:59:59+10:00`);
          set = { trialEndsAt: ends, subscriptionStatus: "trialing" };
          detail = `Trial set to end ${input.date!.slice(0, 10)}`;
          break;
        }
        case "pause":
          set = { suspendedAt: new Date(), suspendedReason: PAUSED_REASON };
          detail = "Paused";
          break;
        case "resume":
          set = { suspendedAt: null, suspendedReason: null, ...(salon.stripeSubscriptionId ? { subscriptionStatus: "active" } : {}) };
          detail = "Resumed";
          break;
        case "cancel":
          set = { subscriptionStatus: "cancelled", suspendedAt: new Date(), suspendedReason: CANCELLED_REASON };
          detail = salon.stripeSubscriptionId ? "Cancelled; Stripe stops billing at the end of the paid period" : "Cancelled";
          break;
        case "set_plan":
          if (!input.plan) throw new TRPCError({ code: "BAD_REQUEST", message: "Choose a plan." });
          // Billed outside Stripe (an invoice, a deal): the plan is on and
          // the trial date no longer applies.
          set = { subscriptionPlan: input.plan, subscriptionStatus: "active", trialEndsAt: null };
          detail = `Plan set to ${planLabel(input.plan)}, active`;
          break;
      }
      // Pause, resume and cancel reach the subscription itself when the
      // salon pays through Groomigo's Stripe, BEFORE the local change: if
      // Stripe refuses, nothing here pretends it worked.
      if (salon.stripeSubscriptionId && ["pause", "resume", "cancel"].includes(input.action)) {
        if (!groomigoStripeConfigured()) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "This salon pays through Stripe, but Groomigo's Stripe key is not set, so the subscription cannot be changed from here." });
        }
        if (input.action === "pause") await pauseSalonSubscription(salon.stripeSubscriptionId);
        if (input.action === "resume") await resumeSalonSubscription(salon.stripeSubscriptionId);
        if (input.action === "cancel") await cancelSalonSubscriptionAtPeriodEnd(salon.stripeSubscriptionId);
      }
      await db.update(tenants).set(set).where(eq(tenants.id, input.salonId));
      await db.insert(groomigoAdminEvents).values({
        tenantId: input.salonId, actorUserId: ctx.user.id, action: input.action, detail,
      });
      forgetTrialState(input.salonId);
      console.log(`[groomigoAdmin] ${ctx.user.email} ${input.action} salon ${input.salonId} (${salon.name}): ${detail}`);
      return { ok: true, detail };
    }),

  /** One salon, everything the detail page shows. */
  salon: protectedProcedure.input(z.object({ salonId: z.number().int().positive() })).query(async ({ input, ctx }) => {
    requireOperator(ctx.user);
    const db = await database();
    const [t] = await db.select().from(tenants).where(eq(tenants.id, input.salonId)).limit(1);
    if (!t) throw new TRPCError({ code: "NOT_FOUND", message: "Salon not found" });
    const team = await db.select({
      id: staff.id, name: staff.name, role: staff.role, email: staff.email, phone: staff.phone, userId: staff.userId,
      isActive: staff.isActive,
      loginEmail: users.email, loginRole: users.role, lastSignedIn: users.lastSignedIn, hasPassword: sql<number>`(${users.passwordHash} IS NOT NULL)`,
    }).from(staff).leftJoin(users, eq(users.id, staff.userId)).where(eq(staff.tenantId, input.salonId));
    const ownerRow = team.find((m: { role: string }) => m.role === "owner") ?? null;
    let ownerLoginEmail: string | null = null;
    if (ownerRow?.userId) {
      const [u] = await db.select({ email: users.email }).from(users).where(eq(users.id, ownerRow.userId)).limit(1);
      ownerLoginEmail = u?.email ?? null;
    }
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const [clientCounts, petCounts, bookingCounts] = await Promise.all([
      countBySalon(db, clients, eq(clients.tenantId, input.salonId)),
      countBySalon(db, pets, eq(pets.tenantId, input.salonId)),
      countBySalon(db, appointments, and(eq(appointments.tenantId, input.salonId), gte(appointments.scheduledStart, since))),
    ]);
    const events = await db.select().from(groomigoAdminEvents).where(eq(groomigoAdminEvents.tenantId, input.salonId))
      .orderBy(desc(groomigoAdminEvents.createdAt)).limit(50);
    const billingOpen = isPlatformBillingOpen();
    return {
      salon: {
        id: t.id, name: t.name, slug: t.slug, legalName: t.legalName, abn: t.abn, gstRegistered: Boolean(t.gstRegistered),
        address: t.address, phone: t.phone, email: t.email, createdAt: t.createdAt, onboardedAt: t.onboardedAt,
        subscriptionPlan: t.subscriptionPlan, subscriptionStatus: t.subscriptionStatus, billingExempt: Boolean(t.billingExempt),
        trialEndsAt: t.trialEndsAt, suspendedAt: t.suspendedAt, suspendedReason: t.suspendedReason,
        migrationPlan: t.migrationPlan, migrationSource: t.migrationSource,
        stripeCustomerId: t.platformStripeCustomerId, stripeSubscriptionId: t.platformStripeSubscriptionId,
        currentPeriodEnd: t.subscriptionCurrentPeriodEnd,
      },
      access: describeSalonAccess(t, billingOpen),
      founder: isFounderSalon(t),
      setup: onboardingProgress(t),
      owner: ownerRow ? { name: ownerRow.name, mobile: t.ownerMobile ?? ownerRow.phone ?? "", contactEmail: ownerRow.email, loginEmail: ownerLoginEmail } : null,
      team: team.map((m: any) => ({
        id: m.id, name: m.name, role: m.role, email: m.email, active: m.isActive !== false,
        login: m.userId && m.loginEmail !== null
          ? { email: m.loginEmail, role: m.loginRole, lastSignedIn: m.lastSignedIn, hasPassword: Boolean(Number(m.hasPassword)) }
          : null,
      })),
      counts: {
        clients: clientCounts.get(input.salonId) ?? 0, pets: petCounts.get(input.salonId) ?? 0,
        bookingsLast30Days: bookingCounts.get(input.salonId) ?? 0,
      },
      events,
      billingOpen,
      stripeConfigured: groomigoStripeConfigured(),
    };
  }),

  /** Edit a salon's business and owner details. */
  updateDetails: protectedProcedure
    .input(z.object({
      salonId: z.number().int().positive(),
      tradingName: z.string().max(200), legalName: z.string().max(255), abn: z.string().max(20),
      gstRegistered: z.boolean(), address: z.string().max(500), phone: z.string().max(40), email: z.string().max(320),
      ownerName: z.string().max(200), ownerMobile: z.string().max(32), ownerEmail: z.string().max(320),
    }))
    .mutation(async ({ input, ctx }) => {
      requireOperator(ctx.user);
      const db = await database();
      const [t] = await db.select({ id: tenants.id }).from(tenants).where(eq(tenants.id, input.salonId)).limit(1);
      if (!t) throw new TRPCError({ code: "NOT_FOUND", message: "Salon not found" });
      const [owner] = await db.select({ id: staff.id, userId: staff.userId }).from(staff)
        .where(and(eq(staff.tenantId, input.salonId), eq(staff.role, "owner"))).limit(1);
      const problem = salonDetailsProblem(input, { hasOwner: Boolean(owner) });
      if (problem) throw new TRPCError({ code: "BAD_REQUEST", message: problem });

      const ownerEmail = input.ownerEmail.trim().toLowerCase();
      if (owner?.userId) {
        // It is what they sign in with, so it cannot belong to anyone else.
        const [taken] = await db.select({ id: users.id }).from(users).where(eq(users.email, ownerEmail)).limit(1);
        if (taken && taken.id !== owner.userId) {
          throw new TRPCError({ code: "CONFLICT", message: "Another Groomigo login already uses that email." });
        }
      }

      await db.update(tenants).set({
        name: input.tradingName.trim(),
        legalName: input.legalName.trim() || null,
        abn: input.abn.trim() ? formatAbn(normaliseAbn(input.abn)) : null,
        gstRegistered: input.gstRegistered,
        address: input.address.trim() || null,
        phone: input.phone.trim() || null,
        email: input.email.trim().toLowerCase() || null,
        ownerMobile: input.ownerMobile.trim() || null,
      }).where(eq(tenants.id, input.salonId));
      if (owner) {
        await db.update(staff).set({ name: input.ownerName.trim(), email: ownerEmail, phone: input.ownerMobile.trim() || null })
          .where(eq(staff.id, owner.id));
        if (owner.userId) await db.update(users).set({ name: input.ownerName.trim(), email: ownerEmail }).where(eq(users.id, owner.userId));
      }
      await db.insert(groomigoAdminEvents).values({
        tenantId: input.salonId, actorUserId: ctx.user.id, action: "edit_details", detail: "Business and owner details edited",
      });
      console.log(`[groomigoAdmin] ${ctx.user.email} edited details of salon ${input.salonId}`);
      return { ok: true };
    }),

  /**
   * Live payments from Groomigo's own Stripe, for one salon or all of
   * them. Each is matched to its salon by the Stripe customer.
   */
  payments: protectedProcedure.input(z.object({ salonId: z.number().int().positive().optional() })).query(async ({ input, ctx }) => {
    requireOperator(ctx.user);
    if (!groomigoStripeConfigured()) return { configured: false as const, payments: [] };
    const db = await database();
    const salons = await db.select({ id: tenants.id, name: tenants.name, customerId: tenants.platformStripeCustomerId }).from(tenants);
    const byCustomer = new Map<string, { id: number; name: string }>();
    for (const s of salons) if (s.customerId) byCustomer.set(s.customerId, { id: s.id, name: s.name });
    let customerId: string | undefined;
    if (input.salonId) {
      customerId = salons.find((s: { id: number }) => s.id === input.salonId)?.customerId ?? undefined;
      if (!customerId) return { configured: true as const, payments: [] };
    }
    const payments = await listSalonPayments({ customerId, limit: input.salonId ? 50 : 100 });
    return {
      configured: true as const,
      payments: payments.map((p) => ({ ...p, salon: p.customerId ? byCustomer.get(p.customerId) ?? null : null })),
    };
  }),

  /**
   * Give a team member a temporary password, for a login that forgot its
   * own or got locked out. Returned ONCE, to show the operator; only the
   * hash is stored. Any reset link they had is cancelled.
   */
  setTempPassword: protectedProcedure
    .input(z.object({ salonId: z.number().int().positive(), staffId: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      requireOperator(ctx.user);
      const db = await database();
      const [member] = await db.select({ id: staff.id, name: staff.name, role: staff.role, userId: staff.userId }).from(staff)
        .where(and(eq(staff.id, input.staffId), eq(staff.tenantId, input.salonId))).limit(1);
      if (!member) throw new TRPCError({ code: "NOT_FOUND", message: "That team member isn't in this salon." });
      // The owner only (Andy, 07/12/2026): the salon's own team is the
      // owner's to set up and look after, from inside their salon.
      if (member.role !== "owner") throw new TRPCError({ code: "FORBIDDEN", message: "Only the owner's login is managed from here; their team is set up inside the salon." });
      if (!member.userId) throw new TRPCError({ code: "BAD_REQUEST", message: `${member.name} has no login yet. Set one up first.` });
      const [login] = await db.select({ id: users.id, email: users.email }).from(users).where(eq(users.id, member.userId)).limit(1);
      if (!login) throw new TRPCError({ code: "BAD_REQUEST", message: `${member.name} has no login yet. Set one up first.` });
      const problem = loginPasswordProblem(login);
      if (problem) throw new TRPCError({ code: "FORBIDDEN", message: problem });

      const password = generateTempPassword((n) => randomBytes(n));
      await db.update(users).set({
        passwordHash: await bcrypt.hash(password, 12), loginMethod: "password",
        passwordResetTokenHash: null, passwordResetExpiresAt: null,
        // A new password from support ends every session on the old one.
        sessionVersion: sql`${users.sessionVersion} + 1`,
      }).where(eq(users.id, login.id));
      await db.insert(groomigoAdminEvents).values({
        tenantId: input.salonId, actorUserId: ctx.user.id, action: "temp_password",
        detail: `Temporary password set for ${member.name} (${login.email})`,
      });
      console.log(`[groomigoAdmin] ${ctx.user.email} set a temporary password for user ${login.id} in salon ${input.salonId}`);
      return { email: login.email, password };
    }),

  /**
   * Set up a login for a team member who has none: their sign-in email
   * and a temporary password, shown once. Owners and groomers get the
   * full app, everyone else the staff view (loginRoleForStaffRole).
   */
  createLogin: protectedProcedure
    .input(z.object({ salonId: z.number().int().positive(), staffId: z.number().int().positive(), email: z.string().max(320) }))
    .mutation(async ({ input, ctx }) => {
      requireOperator(ctx.user);
      const emailProblem = loginEmailProblem(input.email);
      if (emailProblem) throw new TRPCError({ code: "BAD_REQUEST", message: emailProblem });
      const email = input.email.trim().toLowerCase();
      const db = await database();
      const [member] = await db.select({ id: staff.id, name: staff.name, role: staff.role, userId: staff.userId }).from(staff)
        .where(and(eq(staff.id, input.staffId), eq(staff.tenantId, input.salonId))).limit(1);
      if (!member) throw new TRPCError({ code: "NOT_FOUND", message: "That team member isn't in this salon." });
      // The owner only (Andy, 07/12/2026): the salon's own team is the
      // owner's to set up and look after, from inside their salon.
      if (member.role !== "owner") throw new TRPCError({ code: "FORBIDDEN", message: "Only the owner's login is managed from here; their team is set up inside the salon." });
      if (member.userId) {
        const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.id, member.userId)).limit(1);
        if (existing) throw new TRPCError({ code: "CONFLICT", message: `${member.name} already has a login. Give them a temporary password instead.` });
      }
      const [taken] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
      if (taken) throw new TRPCError({ code: "CONFLICT", message: "Another Groomigo login already uses that email." });
      const pwProblem = loginPasswordProblem({ email });
      if (pwProblem) throw new TRPCError({ code: "FORBIDDEN", message: pwProblem });

      const password = generateTempPassword((n) => randomBytes(n));
      const [result] = await db.insert(users).values({
        openId: `staff_${nanoid(20)}`, tenantId: input.salonId, name: member.name, email,
        loginMethod: "password", passwordHash: await bcrypt.hash(password, 12), role: loginRoleForStaffRole(member.role),
      });
      const userId = Number((result as { insertId?: number } | undefined)?.insertId ?? 0);
      if (!userId) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Could not create the login." });
      await db.update(staff).set({ userId, email, portalStatus: "approved" }).where(eq(staff.id, member.id));
      await db.insert(groomigoAdminEvents).values({
        tenantId: input.salonId, actorUserId: ctx.user.id, action: "create_login",
        detail: `Login set up for ${member.name} (${email})`,
      });
      console.log(`[groomigoAdmin] ${ctx.user.email} set up login ${userId} for staff ${member.id} in salon ${input.salonId}`);
      return { email, password };
    }),

  /**
   * Delete a salon and everything it owns, for good (server/salonDeletion.ts).
   * The operator types the salon's name to confirm.
   */
  deleteSalon: protectedProcedure
    .input(z.object({ salonId: z.number().int().positive(), confirmName: z.string().max(200) }))
    .mutation(async ({ input, ctx }) => {
      requireOperator(ctx.user);
      const db = await database();
      const [salon] = await db.select({
        id: tenants.id, name: tenants.name, slug: tenants.slug,
        stripeSubscriptionId: tenants.platformStripeSubscriptionId, subscriptionStatus: tenants.subscriptionStatus,
      }).from(tenants).where(eq(tenants.id, input.salonId)).limit(1);
      if (!salon) throw new TRPCError({ code: "NOT_FOUND", message: "Salon not found" });
      const problem = salonDeletionProblem(salon, input.confirmName);
      if (problem) throw new TRPCError({ code: "BAD_REQUEST", message: problem });

      let result;
      try {
        result = await deleteSalonEverywhere(db, salon.id);
      } catch (error) {
        console.error(`[groomigoAdmin] deleting salon ${salon.id} failed; nothing was deleted`, error);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The salon couldn't be deleted, and nothing was removed. The server log has the reason." });
      }
      forgetTrialState(salon.id);
      forgetSalonLinks(salon.id);
      forgetHostTenant();
      forgetUsage();
      // Kept after the salon is gone: Groomigo's record that it existed and who removed it.
      await db.insert(groomigoAdminEvents).values({
        tenantId: salon.id, actorUserId: ctx.user.id, action: "delete_salon",
        detail: `Deleted ${salon.name} (${salon.slug}): ${result.rowsDeleted} rows, ${result.loginsDeleted} logins removed, ${result.loginsKept} kept`,
      });
      console.log(`[groomigoAdmin] ${ctx.user.email} DELETED salon ${salon.id} (${salon.name})`, JSON.stringify(result));
      return { name: salon.name, ...result };
    }),
});
