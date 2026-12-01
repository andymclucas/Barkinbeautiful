/**
 * The /welcome steps a new salon finishes before it gets into Groomigo.
 * Rules and wording: shared/salonOnboarding.ts.
 *
 * `status` is operationalProcedure because every signed-in account asks
 * it on load — the layout has to know whether to send them to /welcome.
 * Saving is protectedProcedure: the salon's owner fills these in, not a
 * groomer (and a new salon has no groomers until the owner adds them).
 */
import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { router, operationalProcedure, protectedProcedure, tenantOf } from "../_core/trpc";
import { getDb } from "../db";
import { staff, tenants, users } from "../../drizzle/schema";
import { PLATFORM_HOME_TENANT_ID } from "@shared/salonAccess";
import {
  MIGRATION_PLANS, MIGRATION_SOURCES, MIGRATION_SOURCE_LABELS, businessProblem, formatAbn, migrationProblem,
  normaliseAbn, onboardingRequired, ownerProblem,
} from "@shared/salonOnboarding";
import { notifyOwner } from "../ownerNotification";
import { forgetSalonLinks, getSalonStaffBaseUrl } from "../salonLinks";
import { platformDomain } from "../hostTenant";

async function database() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Database unavailable" });
  return db;
}

function refuse(message: string | null) {
  if (message) throw new TRPCError({ code: "BAD_REQUEST", message });
}

export const salonOnboardingRouter = router({
  status: operationalProcedure.query(async ({ ctx }) => {
    const tenantId = tenantOf(ctx, undefined);
    if (!tenantId) return { required: false as const, moveTo: null };
    /*
     * Where this salon's staff belong. Any salon but Barkin' Beautiful
     * runs on app.groomigo.com.au once the platform domain is on (Andy,
     * 01/12/2026: "Barkin' Beautiful is just a salon"); the app moves them
     * there if they arrive on Barkin' Beautiful's address. Null for
     * Barkin' Beautiful, and for everyone while the switch is off.
     */
    const moveTo = tenantId !== PLATFORM_HOME_TENANT_ID && platformDomain() ? await getSalonStaffBaseUrl(tenantId) : null;
    const db = await database();
    const [t] = await db.select({
      name: tenants.name, legalName: tenants.legalName, abn: tenants.abn, gstRegistered: tenants.gstRegistered,
      address: tenants.address, phone: tenants.phone, email: tenants.email, ownerMobile: tenants.ownerMobile,
      migrationSource: tenants.migrationSource, migrationPlan: tenants.migrationPlan, onboardedAt: tenants.onboardedAt,
    }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
    if (!t) return { required: false as const, moveTo };
    const required = onboardingRequired({ tenantId, homeTenantId: PLATFORM_HOME_TENANT_ID, onboardedAt: t.onboardedAt });
    if (!required) return { required: false as const, moveTo };
    const [me] = await db.select({ name: users.name, email: users.email }).from(users).where(eq(users.id, ctx.user.id)).limit(1);
    return {
      required: true as const,
      moveTo,
      business: {
        tradingName: t.name ?? "", legalName: t.legalName ?? "", abn: t.abn ?? "",
        gstRegistered: t.gstRegistered ?? false, address: t.address ?? "", phone: t.phone ?? "", email: t.email ?? "",
      },
      // Saved means the step was finished before, so the page can open on the next one.
      businessSaved: Boolean(t.legalName && t.abn),
      owner: { name: me?.name ?? "", mobile: t.ownerMobile ?? "", email: me?.email ?? "" },
      ownerSaved: Boolean(t.ownerMobile),
    };
  }),

  saveBusiness: protectedProcedure
    .input(z.object({
      tradingName: z.string().max(200), legalName: z.string().max(255), abn: z.string().max(20),
      gstRegistered: z.boolean(), address: z.string().max(500), phone: z.string().max(40), email: z.string().max(320),
    }))
    .mutation(async ({ input, ctx }) => {
      refuse(businessProblem(input));
      const tenantId = tenantOf(ctx, undefined);
      const db = await database();
      await db.update(tenants).set({
        name: input.tradingName.trim(),
        legalName: input.legalName.trim(),
        abn: formatAbn(normaliseAbn(input.abn)),
        gstRegistered: input.gstRegistered,
        address: input.address.trim(),
        phone: input.phone.trim(),
        email: input.email.trim().toLowerCase(),
      }).where(eq(tenants.id, tenantId));
      return { ok: true };
    }),

  saveOwner: protectedProcedure
    .input(z.object({ name: z.string().max(200), mobile: z.string().max(32) }))
    .mutation(async ({ input, ctx }) => {
      refuse(ownerProblem(input));
      const tenantId = tenantOf(ctx, undefined);
      const db = await database();
      const name = input.name.trim().replace(/\s+/g, " ");
      await db.update(tenants).set({ ownerMobile: input.mobile.trim() }).where(eq(tenants.id, tenantId));
      await db.update(users).set({ name }).where(eq(users.id, ctx.user.id));
      // The owner's own staff row carries the same name on the roster.
      await db.update(staff).set({ name, phone: input.mobile.trim() })
        .where(and(eq(staff.tenantId, tenantId), eq(staff.userId, ctx.user.id)));
      return { ok: true };
    }),

  finish: protectedProcedure
    .input(z.object({
      plan: z.enum(MIGRATION_PLANS).nullable(),
      source: z.enum(MIGRATION_SOURCES).nullable(),
      sourceOther: z.string().max(120).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      refuse(migrationProblem(input));
      const tenantId = tenantOf(ctx, undefined);
      const db = await database();
      const [t] = await db.select({
        name: tenants.name, legalName: tenants.legalName, abn: tenants.abn, ownerMobile: tenants.ownerMobile,
        email: tenants.email, slug: tenants.slug,
      }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
      if (!t) throw new TRPCError({ code: "NOT_FOUND", message: "Salon not found" });
      // The earlier steps are required, and a page skipped by URL must not skip them.
      if (!t.legalName || !t.abn) refuse("Finish the business details first.");
      if (!t.ownerMobile) refuse("Finish your own details first.");

      const source = input.plan === "none" ? null : input.source;
      await db.update(tenants).set({
        migrationPlan: input.plan,
        migrationSource: source === "other" && input.sourceOther?.trim() ? `other:${input.sourceOther.trim().slice(0, 25)}` : source,
        onboardedAt: new Date(),
      }).where(eq(tenants.id, tenantId));
      forgetSalonLinks(tenantId);

      if (input.plan === "done_for_you") {
        const [me] = await db.select({ name: users.name, email: users.email }).from(users).where(eq(users.id, ctx.user.id)).limit(1);
        const from = source === "other" ? (input.sourceOther?.trim() || "something else") : MIGRATION_SOURCE_LABELS[source!];
        // To Groomigo (OWNER_EMAIL), not to the salon: a request to quote
        // and do the import. Nothing is charged here.
        await notifyOwner({
          title: `Import request: ${t.name} moving from ${from}`,
          content: [
            `${t.name} (${t.legalName}, ABN ${t.abn}) has just signed up and wants Groomigo to bring their data across from ${from}.`,
            ``,
            `Owner: ${me?.name ?? "?"}, ${t.ownerMobile}, ${me?.email ?? t.email ?? "?"}`,
            `Salon ${tenantId}, ${t.slug}`,
            ``,
            `Nothing has been charged. Get in touch to quote and arrange the export.`,
          ].join("\n"),
        }).catch(() => undefined);
      }
      return { ok: true };
    }),
});
