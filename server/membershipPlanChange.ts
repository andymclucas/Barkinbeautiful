/**
 * Applying a membership plan change (shared/membershipPlanChange.ts).
 *
 * Two callers: the button, for a change that starts today, and the daily
 * payment-retry sweep, for one whose chosen day has come.
 *
 * Stripe first, then the membership row. If Stripe refuses, nothing in
 * Groomigo changes and the change is marked failed with the reason, so
 * the record never shows a price the card is not actually being charged.
 */
import { and, eq, inArray } from "drizzle-orm";
import { memberships, membershipPlanChanges, tenants } from "../drizzle/schema";
import type { getDb } from "./db";
import { repriceMembershipSubscription } from "./stripeCards";
import { notifyOwner } from "./ownerNotification";
import { planChangesDue } from "../shared/membershipPlanChange";
import { zonedDateKey } from "../shared/zonedTime";
import { BRISBANE_TIME_ZONE } from "../shared/localDateTime";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export type AppliedPlanChange =
  | { ok: true; repricedAtStripe: boolean }
  | { ok: false; error: string };

export async function applyPlanChange(db: Db, changeId: number): Promise<AppliedPlanChange> {
  const [change] = await db.select().from(membershipPlanChanges).where(eq(membershipPlanChanges.id, changeId)).limit(1);
  if (!change) return { ok: false, error: "Plan change not found" };
  if (change.status !== "scheduled") return { ok: false, error: "This plan change has already been dealt with" };

  const [membership] = await db
    .select({ id: memberships.id, status: memberships.status, tenantId: memberships.tenantId, stripeSubscriptionId: memberships.stripeSubscriptionId })
    .from(memberships)
    .where(and(eq(memberships.id, change.membershipId), eq(memberships.tenantId, change.tenantId)))
    .limit(1);

  if (!membership || membership.status === "cancelled" || membership.status === "expired") {
    await db.update(membershipPlanChanges)
      .set({ status: "cancelled", note: "The membership had ended before the new plan's start day." })
      .where(and(eq(membershipPlanChanges.id, change.id), eq(membershipPlanChanges.status, "scheduled")));
    return { ok: false, error: "The membership has ended" };
  }

  // Claim it before touching Stripe, so the button and the sweep cannot
  // both apply the same change.
  const [claimed] = await db.update(membershipPlanChanges)
    .set({ status: "applied", appliedAt: new Date() })
    .where(and(eq(membershipPlanChanges.id, change.id), eq(membershipPlanChanges.status, "scheduled")));
  if ((claimed as unknown as { affectedRows?: number }).affectedRows === 0) {
    return { ok: false, error: "This plan change has already been dealt with" };
  }

  let repricedAtStripe = false;
  if (membership.stripeSubscriptionId) {
    try {
      const result = await repriceMembershipSubscription(membership.id, String(change.toPrice));
      repricedAtStripe = result.repriced;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      await db.update(membershipPlanChanges)
        .set({ status: "failed", appliedAt: null, note: `Stripe refused the new price: ${reason}`.slice(0, 500) })
        .where(eq(membershipPlanChanges.id, change.id));
      return { ok: false, error: `The card payment could not be changed, so nothing was changed. ${reason}` };
    }
  }

  await db.update(memberships)
    .set({
      tier: change.toTier as typeof memberships.$inferInsert.tier,
      serviceType: change.toServiceType as typeof memberships.$inferInsert.serviceType,
      name: change.toName,
      pricePerCycle: String(change.toPrice),
      ...(change.toIntervalWeeks ? { appointmentIntervalWeeks: change.toIntervalWeeks } : {}),
    })
    .where(and(eq(memberships.id, membership.id), eq(memberships.tenantId, change.tenantId)));

  return { ok: true, repricedAtStripe };
}

/**
 * The sweep: apply every scheduled change whose day has come, in each
 * salon's own calendar. A failure is told to the owner and does not stop
 * the rest.
 */
export async function applyDuePlanChanges(db: Db, now: Date): Promise<{ applied: number; failed: number }> {
  const scheduled = await db.select({
    id: membershipPlanChanges.id,
    tenantId: membershipPlanChanges.tenantId,
    status: membershipPlanChanges.status,
    effectiveOn: membershipPlanChanges.effectiveOn,
    toName: membershipPlanChanges.toName,
    fromName: membershipPlanChanges.fromName,
  }).from(membershipPlanChanges).where(eq(membershipPlanChanges.status, "scheduled"));
  if (scheduled.length === 0) return { applied: 0, failed: 0 };

  const tenantIds = Array.from(new Set(scheduled.map((r) => r.tenantId)));
  const zones = new Map(
    (await db.select({ id: tenants.id, timezone: tenants.timezone }).from(tenants).where(inArray(tenants.id, tenantIds)))
      .map((t) => [t.id, t.timezone || BRISBANE_TIME_ZONE] as const),
  );

  let applied = 0;
  let failed = 0;
  for (const tenantId of tenantIds) {
    const today = zonedDateKey(now, zones.get(tenantId) ?? BRISBANE_TIME_ZONE);
    for (const row of planChangesDue(scheduled.filter((r) => r.tenantId === tenantId), today)) {
      try {
        const result = await applyPlanChange(db, row.id);
        if (result.ok) {
          applied++;
        } else if (result.error !== "The membership has ended" && result.error !== "This plan change has already been dealt with") {
          failed++;
          await notifyOwner({
            title: "Membership plan change did not go through",
            content: `${row.fromName} was due to move to ${row.toName} today. ${result.error} It is still on the old plan and price.`,
          });
        }
      } catch (error) {
        failed++;
        console.error(`[scheduled] plan change ${row.id} failed:`, error instanceof Error ? error.message : error);
      }
    }
  }
  return { applied, failed };
}
