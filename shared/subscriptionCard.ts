/**
 * Which of a client's Stripe subscriptions must be moved onto a card they
 * have just saved (ticket 0161).
 *
 * A subscription carries its OWN default card, set when billing started, and
 * Stripe charges that one ahead of the customer's default. Saving a new card
 * used to change only the customer's default, so a client who replaced a
 * cancelled card went on being charged on the cancelled one: every weekly
 * charge and every Retry declined, and the client could not fix it herself.
 *
 * Every subscription that can still take a payment is moved. One that has
 * ended (canceled, incomplete_expired) is left alone: Stripe refuses to
 * update it, and it will never charge again. One already on the new card
 * needs no call.
 */
export type SubscriptionCardState = {
  id: string;
  status: string;
  defaultPaymentMethodId: string | null;
};

const STILL_BILLING = new Set(["active", "trialing", "past_due", "unpaid", "incomplete", "paused"]);

export function subscriptionsToMoveOntoCard(
  subscriptions: readonly SubscriptionCardState[],
  newPaymentMethodId: string,
): string[] {
  return subscriptions
    .filter((sub) => STILL_BILLING.has(sub.status) && sub.defaultPaymentMethodId !== newPaymentMethodId)
    .map((sub) => sub.id);
}
