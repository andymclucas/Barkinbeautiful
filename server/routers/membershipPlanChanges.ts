/**
 * Upgrading or downgrading a membership, now or from a chosen day
 * (shared/membershipPlanChange.ts; Andy, 10/12/2026).
 *
 * adminProcedure throughout, matching cancelMembership and setBillingCycle:
 * this decides what a client is charged, which is the owner's call rather
 * than the salon floor's. Every query filters on the caller's salon.
 */
import { z } from "zod";
import { and, desc, eq, lt } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { adminProcedure, router, tenantOf } from "../_core/trpc";
import { getDb } from "../db";
import { memberships, membershipPlanChanges, membershipPlans, pets, tenants } from "../../drizzle/schema";
import { getMembershipPackagesForWeight, getMembershipWeightBand, MEMBERSHIP_PACKAGES, MEMBERSHIP_WEIGHT_BANDS } from "../../shared/membershipPackages";
import { assignablePackagesFor } from "../../shared/membershipAssignable";
import { decidePlanChange } from "../../shared/membershipPlanChange";
import { isPrepaidMembership } from "../../shared/prepaidMembership";
import { zonedDateKey } from "../../shared/zonedTime";
import { BRISBANE_TIME_ZONE } from "../../shared/localDateTime";
import { resolveMembershipPackage } from "../membershipPackageResolve";
import { applyPlanChange } from "../membershipPlanChange";

const WEIGHT_CLASS = z.enum(["small", "small_medium", "medium", "large", "extra_large", "giant"]);

async function requireDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
  return db;
}

async function salonToday(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, tenantId: number) {
  const [tenant] = await db.select({ timezone: tenants.timezone }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
  return zonedDateKey(new Date(), tenant?.timezone || BRISBANE_TIME_ZONE);
}

async function loadMembership(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, membershipId: number, tenantId: number) {
  const [membership] = await db.select({
    id: memberships.id,
    tenantId: memberships.tenantId,
    clientId: memberships.clientId,
    petId: memberships.petId,
    name: memberships.name,
    tier: memberships.tier,
    serviceType: memberships.serviceType,
    pricePerCycle: memberships.pricePerCycle,
    status: memberships.status,
    paymentGateway: memberships.paymentGateway,
    billingCycle: memberships.billingCycle,
    stripeSubscriptionId: memberships.stripeSubscriptionId,
  }).from(memberships)
    .where(and(eq(memberships.id, membershipId), eq(memberships.tenantId, tenantId)))
    .limit(1);
  if (!membership) throw new TRPCError({ code: "NOT_FOUND", message: "Membership not found" });
  return membership;
}

export const membershipPlanChangesRouter = router({
  /** What the dialog needs: the current plan, the plans on offer, and any change already set. */
  options: adminProcedure
    .input(z.object({ tenantId: z.number().default(1), membershipId: z.number().int().positive() }))
    .query(async ({ input, ctx }) => {
      const db = await requireDb();
      const tenantId = tenantOf(ctx, input);
      const membership = await loadMembership(db, input.membershipId, tenantId);
      const [pet] = await db.select({ weightKg: pets.weightKg, weight: pets.weight, sizeBand: pets.sizeBand })
        .from(pets).where(and(eq(pets.id, membership.petId), eq(pets.tenantId, tenantId))).limit(1);
      const recordedWeight = pet ? pet.weightKg ?? pet.weight : null;
      const weightBand = getMembershipWeightBand(recordedWeight);
      const suggestedBand = weightBand ? null : MEMBERSHIP_WEIGHT_BANDS.find((b) => b.id === pet?.sizeBand) ?? null;
      const customPlans = await db.select().from(membershipPlans)
        .where(and(eq(membershipPlans.tenantId, tenantId), eq(membershipPlans.isActive, true)));
      const changes = await db.select().from(membershipPlanChanges)
        .where(and(eq(membershipPlanChanges.membershipId, membership.id), eq(membershipPlanChanges.tenantId, tenantId)))
        .orderBy(desc(membershipPlanChanges.createdAt))
        .limit(10);

      return {
        membership: {
          id: membership.id,
          name: membership.name,
          tier: membership.tier,
          serviceType: membership.serviceType,
          pricePerCycle: membership.pricePerCycle,
          status: membership.status,
          billingCycle: membership.billingCycle,
          onCardPayment: Boolean(membership.stripeSubscriptionId),
          prepaid: isPrepaidMembership(membership),
        },
        today: await salonToday(db, tenantId),
        weightBand,
        suggestedBand,
        weightBands: MEMBERSHIP_WEIGHT_BANDS,
        packages: assignablePackagesFor(
          weightBand ? getMembershipPackagesForWeight(recordedWeight) : MEMBERSHIP_PACKAGES,
          customPlans,
          weightBand?.id ?? null,
        ),
        scheduled: changes.find((c) => c.status === "scheduled") ?? null,
        history: changes.filter((c) => c.status !== "scheduled"),
      };
    }),

  /**
   * Every change waiting for its day, across the salon. One small query
   * shared by every membership row on screen, rather than one per row:
   * the Memberships list draws ~150 of them.
   */
  scheduled: adminProcedure
    .input(z.object({ tenantId: z.number().default(1) }).optional())
    .query(async ({ input, ctx }) => {
      const db = await requireDb();
      const tenantId = tenantOf(ctx, input);
      return db.select({
        id: membershipPlanChanges.id,
        membershipId: membershipPlanChanges.membershipId,
        toName: membershipPlanChanges.toName,
        toPrice: membershipPlanChanges.toPrice,
        effectiveOn: membershipPlanChanges.effectiveOn,
      }).from(membershipPlanChanges)
        .where(and(
          eq(membershipPlanChanges.tenantId, tenantId),
          eq(membershipPlanChanges.status, "scheduled"),
        ));
    }),

  /**
   * Move a membership to another plan. Today's date applies it at once;
   * a later date waits for the morning sweep on that day. Setting a new
   * change replaces one already waiting.
   */
  change: adminProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      membershipId: z.number().int().positive(),
      packageId: z.string().min(1),
      manualWeightClass: WEIGHT_CLASS.optional(),
      /** The salon's calendar day the new plan starts, YYYY-MM-DD. */
      effectiveOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await requireDb();
      const tenantId = tenantOf(ctx, input);
      const membership = await loadMembership(db, input.membershipId, tenantId);
      const [pet] = await db.select({ weightKg: pets.weightKg, weight: pets.weight })
        .from(pets).where(and(eq(pets.id, membership.petId), eq(pets.tenantId, tenantId))).limit(1);
      if (!pet) throw new TRPCError({ code: "BAD_REQUEST", message: "This membership's dog could not be found" });

      let target;
      try {
        target = await resolveMembershipPackage(db, tenantId, pet, input.packageId, input.manualWeightClass);
      } catch (error) {
        throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "That plan is not available" });
      }

      const decision = decidePlanChange({
        membership: {
          status: membership.status,
          tier: membership.tier,
          serviceType: membership.serviceType,
          name: membership.name,
          pricePerCycle: membership.pricePerCycle,
          prepaid: isPrepaidMembership(membership),
        },
        target: { tier: target.tier, serviceType: target.serviceType, name: target.name, price: target.weeklyPrice },
        effectiveOn: input.effectiveOn,
        todayKey: await salonToday(db, tenantId),
      });
      if (!decision.ok) throw new TRPCError({ code: "BAD_REQUEST", message: decision.error });

      const [inserted] = await db.insert(membershipPlanChanges).values({
        tenantId,
        membershipId: membership.id,
        fromTier: membership.tier,
        fromServiceType: membership.serviceType,
        fromName: membership.name,
        fromPrice: String(membership.pricePerCycle),
        toTier: target.tier,
        toServiceType: target.serviceType,
        toName: target.name,
        toPrice: target.weeklyPrice.toFixed(2),
        toIntervalWeeks: target.appointmentIntervalWeeks || null,
        effectiveOn: decision.effectiveOn,
        createdByUserId: ctx.user?.id ?? null,
      });
      const changeId = Number((inserted as unknown as { insertId: number }).insertId);

      /*
       * One change waiting at a time: the new one replaces any older one,
       * but only once the new one has stood up. A change for today that
       * Stripe refuses must not have already thrown away the change the
       * client had booked for next month. "Older" is by id, so two people
       * setting a change at the same moment leave the later one, not both.
       */
      const replaceOlder = () => db.update(membershipPlanChanges)
        .set({ status: "cancelled", note: "Replaced by a later change." })
        .where(and(
          eq(membershipPlanChanges.membershipId, membership.id),
          eq(membershipPlanChanges.tenantId, tenantId),
          eq(membershipPlanChanges.status, "scheduled"),
          lt(membershipPlanChanges.id, changeId),
        ));

      if (!decision.applyNow) {
        await replaceOlder();
        return { applied: false as const, scheduled: true as const, effectiveOn: decision.effectiveOn, direction: decision.direction, toName: target.name };
      }
      const result = await applyPlanChange(db, changeId);
      if (!result.ok) {
        const keptNote = " Any change already set for a later day is still in place.";
        throw new TRPCError({ code: "BAD_REQUEST", message: result.error + keptNote });
      }
      await replaceOlder();
      return {
        applied: true as const,
        scheduled: false as const,
        effectiveOn: decision.effectiveOn,
        direction: decision.direction,
        toName: target.name,
        repricedAtStripe: result.repricedAtStripe,
      };
    }),

  /** Call off a change that has not started yet. */
  cancel: adminProcedure
    .input(z.object({ tenantId: z.number().default(1), changeId: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      const db = await requireDb();
      const [updated] = await db.update(membershipPlanChanges)
        .set({ status: "cancelled", note: "Called off before its start day." })
        .where(and(
          eq(membershipPlanChanges.id, input.changeId),
          eq(membershipPlanChanges.tenantId, tenantOf(ctx, input)),
          eq(membershipPlanChanges.status, "scheduled"),
        ));
      if ((updated as unknown as { affectedRows?: number }).affectedRows === 0) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "That change has already started or been called off." });
      }
      return { cancelled: true };
    }),
});
