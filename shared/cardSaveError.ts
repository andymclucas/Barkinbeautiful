/**
 * What staff see when Stripe refuses to save a card.
 *
 * Andy, 09/12/2026: "This card can't be added and we're not even trying to
 * charge her." Stripe's own text, "Your card was declined.", reads as a
 * failed charge. Nothing was charged: saving a card makes Stripe run a $0
 * check with the client's bank, and it was the bank that said no (five
 * times, decline code do_not_honor). Groomigo cannot skip that check.
 *
 * So a decline says it was the bank's check, that nothing was charged, and
 * what usually gets it through. Anything that is not a decline (a typo in
 * the number, an expired date) keeps Stripe's own message, which already
 * says exactly what to fix.
 */
export type StripeCardError = {
  code?: string | null;
  decline_code?: string | null;
  message?: string | null;
};

const NEXT_STEPS =
  "Ask the client to approve it in their banking app or call their bank, send them the card link to enter it on their own phone, or try another card.";

export function cardSaveErrorMessage(
  error: StripeCardError | null | undefined
): string {
  if (!error) return "That card could not be saved";
  if (error.code === "card_declined") {
    if (error.decline_code === "insufficient_funds") {
      return `The client's bank turned down the $0 check Stripe runs to save a card, saying there are not enough funds. Nothing was charged. ${NEXT_STEPS}`;
    }
    return `The client's bank turned down the $0 check Stripe runs to save a card. Nothing was charged, and Groomigo cannot skip that check. ${NEXT_STEPS}`;
  }
  if (error.code === "setup_intent_authentication_failure") {
    return `The client's bank asked for the card to be confirmed and it wasn't. Nothing was charged. Send them the card link so they can confirm it on their own phone.`;
  }
  return error.message || "That card could not be saved";
}
