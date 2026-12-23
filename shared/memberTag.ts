import { LIVE_MEMBERSHIP_STATUSES } from "./clientActivity";

/**
 * Who still wears the membership tag on the client card.
 *
 * Ticket 0194, Lauren 23/12/2026: "This is not showing a membership tag
 * at the top - also declined payment this week". A declined Stripe charge
 * sets the membership to `pending_payment`, and the card used to show the
 * badge, the VIP mark and the tier only for `active` — so the moment a card
 * declined, the client stopped looking like a member, which is exactly when
 * staff most need to see that they are one.
 *
 * Every LIVE status keeps the tag (shared/clientActivity.ts already defines
 * them: active, paused, pending_payment). This is DISPLAY only. Whether a
 * booking is covered by the membership is decided elsewhere and still
 * needs `active` — this rule must not be used for that.
 */
export function showsMemberTag(status: string): boolean {
  return (LIVE_MEMBERSHIP_STATUSES as ReadonlyArray<string>).includes(status);
}

export type MemberTagNote = { label: string; tone: "warning" | "muted" } | null;

/**
 * The small note beside the membership name, or null for a plain active one.
 *
 * `pending_payment` means two different things (see
 * shared/membershipBillingState.ts): a card that declined on a live
 * subscription, or a membership added that has not started billing. Only
 * the first is "payment failed".
 */
export function memberTagNote(m: {
  status: string;
  stripeSubscriptionId?: string | null;
  failedPaymentCount?: number | null;
}): MemberTagNote {
  if (m.status === "paused") return { label: "paused", tone: "muted" };
  if (m.status === "pending_payment") {
    const failed = Boolean(m.stripeSubscriptionId) || (m.failedPaymentCount ?? 0) > 0;
    return failed ? { label: "payment failed", tone: "warning" } : { label: "not billing yet", tone: "muted" };
  }
  if (m.status === "active") return null;
  return { label: m.status.replace(/_/g, " "), tone: "muted" };
}
