/**
 * Applying a membership plan change (shared/membershipPlanChange.ts).
 *
 * Two callers: the button, for a change that starts today, and the daily
 * payment-retry sweep, for one whose chosen day has come.
 *
 * Stripe first, then the membership row. If Stripe refuses, nothing in
 * Groomigo changes and the change is marked failed with the reason. If
 * Stripe takes the new price and the membership row then cannot be
 * written, the change is marked failed SAYING SO and the owner is told,
 * because that is the one state where the card and the record disagree.
 */
import { and, eq, inArray } from "drizzle-orm";
import { memberships, membershipPlanChanges, tenants } from "../drizzle/schema";
import type { getDb } from "./db";
import { repriceMembershipSubscription } from "./stripeCards";
import { notifyOwner } from "./ownerNotification";
import { planChangesDue } from "../shared/membershipPlanChange";
import { isPrepaidMembership } from "../shared/prepaidMembership";
import { zonedDateKey } from "../shared/zonedTime";
import { BRISBANE_TIME_ZONE } from "../shared/localDateTime";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export type AppliedPlanChange =
  | { ok: true; repricedAtStripe: boolean }
  /**
   * ended: the membership closed (or went prepaid) first, change called off.
   * taken: someone else already applied or called it off.
   * failed: it was tried and did not go through; the owner should know.
   */
  | { ok: false; reason: "ended" | "taken" | "failed"; error: string };

async function markFailed(db: Db, changeId: number, note: string) {
  await db.update(membershipPlanChanges)
    .set({ status: "failed", note: note.slice(0, 500) })
    .where(eq(membershipPlanChanges.id, changeId));
}

export async function applyPlanChange(db: Db, changeId: number): Promise<AppliedPlanChange> {
  const [change] = await db.select().from(membershipPlanChanges).where(eq(membershipPlanChanges.id, changeId)).limit(1);
  if (!change) return { ok: false, reason: "taken", error: "Plan change not found" };
  if (change.status !== "scheduled") return { ok: false, reason: "taken", error: "This plan change has already been dealt with" };

  const [membership] = await db
    .select({
      id: memberships.id,
      status: memberships.status,
      tenantId: memberships.tenantId,
      paymentGateway: memberships.paymentGateway,
      stripeSubscriptionId: memberships.stripeSubscriptionId,
    })
    .from(memberships)
    .where(and(eq(memberships.id, change.membershipId), eq(memberships.tenantId, change.tenantId)))
    .limit(1);

  const ended = !membership || membership.status === "cancelled" || membership.status === "expired";
  if (ended || isPrepaidMembership(membership)) {
    await db.update(membershipPlanChanges)
      .set({ status: "cancelled", note: ended ? "The membership had ended before the new plan's start day." : "The membership became prepaid before the new plan's start day." })
      .where(and(eq(membershipPlanChanges.id, change.id), eq(membershipPlanChanges.status, "scheduled")));
    return { ok: false, reason: "ended", error: ended ? "The membership has ended" : "The membership is prepaid from store credit" };
  }

  // Claim it before touching Stripe, so the button and the sweep cannot
  // both apply the same change. From here on every way out either
  // finishes the work or marks the row failed with what happened.
  const [claimed] = await db.update(membershipPlanChanges)
    .set({ status: "applied", appliedAt: new Date() })
    .where(and(eq(membershipPlanChanges.id, change.id), eq(membershipPlanChanges.status, "scheduled")));
  if ((claimed as unknown as { affectedRows?: number }).affectedRows === 0) {
    return { ok: false, reason: "taken", error: "This plan change has already been dealt with" };
  }

  let repricedAtStripe = false;
  if (membership.stripeSubscriptionId) {
    try {
      const result = await repriceMembershipSubscription(membership.id, String(change.toPrice));
      repricedAtStripe = result.repriced;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      await markFailed(db, change.id, `Stripe refused the new price, so nothing was changed: ${reason}`);
      return { ok: false, reason: "failed", error: `The card payment could not be changed, so nothing was changed. ${reason}` };
    }
  }

  try {
    await db.update(memberships)
      .set({
        tier: change.toTier as typeof memberships.$inferInsert.tier,
        serviceType: change.toServiceType as typeof memberships.$inferInsert.serviceType,
        name: change.toName,
        pricePerCycle: String(change.toPrice),
        ...(change.toIntervalWeeks ? { appointmentIntervalWeeks: change.toIntervalWeeks } : {}),
      })
      .where(and(eq(memberships.id, membership.id), eq(memberships.tenantId, change.tenantId)));
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const note = repricedAtStripe
      ? `Stripe now charges $${Number(change.toPrice).toFixed(2)} a week, but the membership still reads ${change.fromName}. Update it by hand. (${reason})`
      : `The membership could not be updated, so nothing was changed. (${reason})`;
    await markFailed(db, change.id, note).catch(() => undefined);
    if (repricedAtStripe) {
      await notifyOwner({
        title: "Membership plan change half done",
        content: `${change.fromName} → ${change.toName}: ${note}`,
      }).catch(() => undefined);
    }
    return { ok: false, reason: "failed", error: note };
  }

  return { ok: true, repricedAtStripe };
}

/**
 * The sweep: apply every scheduled change whose day has come, in each
 * salon's own calendar. Anything that does not go through is told to the
 * owner (it stays on the old plan until someone sets it again) and does
 * not stop the rest.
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
      let problem: string | null = null;
      try {
        const result = await applyPlanChange(db, row.id);
        if (result.ok) applied++;
        else if (result.reason === "failed") problem = result.error;
      } catch (error) {
        problem = error instanceof Error ? error.message : String(error);
        console.error(`[scheduled] plan change ${row.id} failed:`, problem);
      }
      if (problem) {
        failed++;
        await notifyOwner({
          title: "Membership plan change did not go through",
          content: `${row.fromName} was due to move to ${row.toName} today. ${problem} Set the change again from the client's card once it is sorted.`,
        }).catch(() => undefined);
      }
    }
  }
  return { applied, failed };
}
