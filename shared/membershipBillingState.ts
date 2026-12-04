/**
 * Whether a membership is actually billing in Groomigo, or only exists here
 * as a record of something MoeGo is still running.
 *
 * Andy, 08/10/2026: clients "active in MoeGo only... needs to be flagged on
 * Groomigo... so we can know that they aren't live in the Groomigo system
 * until the billing weekly button is clicked and card details are entered."
 *
 * He is right, and the scale of it is worth stating. On 08/10/2026 all 154
 * of the salon's memberships read "✓ Active" on screen. Every single one has
 * payment_gateway "other", no Stripe subscription, no gateway subscription
 * and no next billing date. $4,101 a week of memberships, and Groomigo
 * charges none of it — a green tick on each one saying otherwise.
 *
 * So the badge is DERIVED, never stored. A stored flag would have to be
 * backfilled onto 154 rows and would drift the first time somebody set up
 * billing without updating it. What makes a membership live is whether it
 * has the means to take money, which the row already says.
 */

import { isPrepaidMembership } from "./prepaidMembership";

export type MembershipBillingState =
  | "prepaid"           // paid up front, drawn from store credit; never billed (shared/prepaidMembership.ts)
  | "live"              // billing weekly in Groomigo
  | "needs_migration"   // says active, but nothing here can charge it
  | "added_not_live"    // deliberately added without starting billing
  | "payment_failing"   // billing, but the last charge did not go through
  | "paused"
  | "ended";

export type MembershipBillingInput = {
  status: string | null | undefined;
  nextBillingDate: Date | string | null | undefined;
  stripeSubscriptionId?: string | null;
  gatewaySubscriptionId?: string | null;
  /** Whether the client has a card Groomigo could charge. */
  hasCardOnFile?: boolean | null;
  /** `cash` is a prepaid membership (shared/prepaidMembership.ts). */
  paymentGateway?: string | null;
};

export function membershipBillingState(m: MembershipBillingInput): MembershipBillingState {
  if (m.status === "cancelled" || m.status === "expired") return "ended";
  if (m.status === "paused") return "paused";

  // Paid up front and drawn from store credit (Andy, 04/12/2026: "The
  // money is already there and accounted for so [no] need to try and
  // chase"). Never "needs migration", never "not billing yet": there is
  // nothing to bill. Pending as well as active, so a prepaid plan that has
  // not been switched on yet is not offered Set Weekly Billing either.
  if (isPrepaidMembership(m) && (m.status === "active" || m.status === "pending_payment")) return "prepaid";

  const hasSubscription = Boolean(m.stripeSubscriptionId || m.gatewaySubscriptionId);
  const hasSchedule = Boolean(m.nextBillingDate);

  // "pending_payment" is written in two completely different situations and
  // the row alone does not say which: by memberships.create when a
  // membership is added on the phone before billing starts, and by the
  // charge path when a payment fails. The subscription separates them. A
  // membership with a live Stripe subscription whose card declined is NOT
  // "added — not billing yet"; somebody needs to ring the client.
  if (m.status === "pending_payment") {
    return hasSubscription ? "payment_failing" : "added_not_live";
  }

  // A subscription charges on its own. Without one, Groomigo needs both a
  // date to charge on and a card to charge — either alone takes no money.
  if (hasSubscription) return "live";
  // A date and a card used to count as live, so the badge said "Billing
  // weekly" on a membership nothing was charging, while the Memberships
  // list (shared/membershipBillingSource.ts) put the same one in To be
  // migrated (Lauren and Andy, 25/11/2026). Nothing charges a date and a
  // card on their own; only a subscription does. Ready to start, not live.
  if (hasSchedule && m.hasCardOnFile) return "added_not_live";

  // Says active, cannot charge. This is every membership imported from
  // MoeGo, which is all of them today.
  return "needs_migration";
}

export const BILLING_STATE_LABEL: Record<MembershipBillingState, string> = {
  prepaid: "Prepaid",
  live: "Billing weekly",
  needs_migration: "In MoeGo only — needs migration",
  added_not_live: "Added — not billing yet",
  payment_failing: "Payment failed",
  paused: "Paused",
  ended: "Ended",
};

/** One line saying what to do about it, or null when nothing is needed. */
export function billingStateHint(state: MembershipBillingState): string | null {
  switch (state) {
    case "needs_migration":
      return "MoeGo is still charging this client. Groomigo is not. Press Set Weekly Billing and add a card to move it across.";
    case "added_not_live":
      return "Nothing is being charged yet. Press Set Weekly Billing when the client is ready.";
    case "payment_failing":
      return "The weekly charge did not go through. Check the card on file, then charge it again.";
    default:
      return null;
  }
}

/** True when somebody should act on this. Drives the count on the tab. */
export function needsAttention(state: MembershipBillingState): boolean {
  return state === "needs_migration" || state === "added_not_live" || state === "payment_failing";
}

/**
 * True when pressing "Set Weekly Billing" is the right next move.
 *
 * Not the same as needsAttention: a failing payment is already billing, and
 * offering to start it again would create a second subscription or do
 * nothing. That one needs the card looked at, not the button pressed.
 */
export function canStartBilling(state: MembershipBillingState): boolean {
  return state === "needs_migration" || state === "added_not_live";
}

/**
 * Whether "Retry payment" belongs on this membership.
 *
 * Lauren, 19/11/2026, on a client whose payment had failed twice: "showing
 * paused... why cant I press retry on myside". The client's page said
 * Paused and offered nothing. A membership suspended for failed payments
 * is stored as status "paused", the same as one on a holiday pause, so
 * `membershipBillingState` reads it as "paused" and `needsAttention` says
 * nobody needs to act. The failed-payment count is what tells them apart.
 *
 * So: a membership Stripe bills, that has at least one failed payment
 * against it and has not ended. That covers both "payment failed" (one
 * strike, still billing) and "suspended" (stored as paused).
 */
export function needsPaymentRetry(m: {
  status: string | null | undefined;
  stripeSubscriptionId?: string | null;
  failedPaymentCount?: number | null;
  paymentGateway?: string | null;
}): boolean {
  if (m.status === "cancelled" || m.status === "expired") return false;
  // A prepaid plan is never chased for a payment (shared/prepaidMembership.ts).
  if (isPrepaidMembership(m)) return false;
  if (!m.stripeSubscriptionId) return false;
  return (m.failedPaymentCount ?? 0) > 0;
}

/** True when the membership is stopped for failed payments, not on a holiday pause. */
export function suspendedForPayment(m: {
  status: string | null | undefined;
  stripeSubscriptionId?: string | null;
  failedPaymentCount?: number | null;
  paymentGateway?: string | null;
}): boolean {
  return m.status === "paused" && needsPaymentRetry(m);
}
