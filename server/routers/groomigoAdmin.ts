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
import { desc, eq, gte, sql } from "drizzle-orm";
import { z } from "zod";
import { router, operationalProcedure, protectedProcedure } from "../_core/trpc";
import { getDb } from "../db";
import { appointments, clients, groomigoAdminEvents, pets, staff, tenants } from "../../drizzle/schema";
import { forgetTrialState } from "../trialState";
import { isPlatformBillingOpen } from "../platformStripe";
import {
  ADMIN_ACTIONS, PLANS, adminActionProblem, describeSalonAccess, extendedTrialEnd, isGroomigoOperator,
} from "@shared/groomigoAdmin";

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

export const groomigoAdminRouter = router({
  /** Whether to show the screen's link at all. Any signed-in account may ask about itself. */
  amOperator: operationalProcedure.query(({ ctx }) => ({ operator: isGroomigoOperator(ctx.user) })),

  salons: protectedProcedure.query(async ({ ctx }) => {
    requireOperator(ctx.user);
    const db = await database();
    const rows = await db.select({
      id: tenants.id, name: tenants.name, slug: tenants.slug, email: tenants.email, phone: tenants.phone,
      abn: tenants.abn, legalName: tenants.legalName, createdAt: tenants.createdAt, onboardedAt: tenants.onboardedAt,
      subscriptionPlan: tenants.subscriptionPlan, subscriptionStatus: tenants.subscriptionStatus,
      billingExempt: tenants.billingExempt, trialEndsAt: tenants.trialEndsAt,
      suspendedAt: tenants.suspendedAt, suspendedReason: tenants.suspendedReason,
      migrationPlan: tenants.migrationPlan, migrationSource: tenants.migrationSource, ownerMobile: tenants.ownerMobile,
      platformStripeSubscriptionId: tenants.platformStripeSubscriptionId,
    }).from(tenants);

    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const [clientCounts, petCounts, bookingCounts, staffCounts, owners] = await Promise.all([
      countBySalon(db, clients),
      countBySalon(db, pets),
      countBySalon(db, appointments, gte(appointments.scheduledStart, since)),
      countBySalon(db, staff),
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
        owner: ownerBySalon.get(t.id) ?? null,
        counts: {
          clients: clientCounts.get(t.id) ?? 0, pets: petCounts.get(t.id) ?? 0,
          bookingsLast30Days: bookingCounts.get(t.id) ?? 0, staff: staffCounts.get(t.id) ?? 0,
        },
      })).sort((a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    };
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
    }))
    .mutation(async ({ input, ctx }) => {
      requireOperator(ctx.user);
      const problem = adminActionProblem(input.salonId, input.action, { days: input.days, reason: input.reason });
      if (problem) throw new TRPCError({ code: "BAD_REQUEST", message: problem });
      const db = await database();
      const [salon] = await db.select({ id: tenants.id, trialEndsAt: tenants.trialEndsAt, name: tenants.name })
        .from(tenants).where(eq(tenants.id, input.salonId)).limit(1);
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
        case "set_plan":
          if (!input.plan) throw new TRPCError({ code: "BAD_REQUEST", message: "Choose a plan." });
          // Billed outside Stripe (an invoice, a deal): the plan is on and
          // the trial date no longer applies.
          set = { subscriptionPlan: input.plan, subscriptionStatus: "active", trialEndsAt: null };
          detail = `Plan set to ${input.plan}, active`;
          break;
      }
      await db.update(tenants).set(set).where(eq(tenants.id, input.salonId));
      await db.insert(groomigoAdminEvents).values({
        tenantId: input.salonId, actorUserId: ctx.user.id, action: input.action, detail,
      });
      forgetTrialState(input.salonId);
      console.log(`[groomigoAdmin] ${ctx.user.email} ${input.action} salon ${input.salonId} (${salon.name}): ${detail}`);
      return { ok: true, detail };
    }),
});

