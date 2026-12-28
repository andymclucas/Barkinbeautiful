/**
 * GST on a salon's Groomigo subscription.
 *
 * Andy, 28/12/2026: "10% GST in code" — chosen over Stripe Tax. Every
 * plan is priced ex-GST ($99 / $179 / $299 a month "plus GST" on the
 * website), and every salon Groomigo sells to is Australian, so one
 * flat, exclusive 10% rate is the whole rule.
 *
 * The rate lives in Groomigo's own Stripe account as a Tax Rate object.
 * It is found by its marker metadata rather than by id, so no new
 * environment variable is needed and the sandbox and live accounts each
 * get their own on first use.
 *
 * It goes on the SUBSCRIPTION as a default tax rate, not on the checkout
 * line item: a line-item rate belongs to that one subscription item and
 * is dropped when a salon switches plan in the customer portal, while a
 * subscription default survives the switch.
 */

export const GROOMIGO_GST_MARKER_KEY = "groomigo_tax";
export const GROOMIGO_GST_MARKER_VALUE = "gst_10";

/** What to create in Stripe when the account has no matching rate yet. */
export const GROOMIGO_GST_RATE = {
  display_name: "GST",
  description: "Australian GST, 10%, added to Groomigo plan prices",
  percentage: 10,
  inclusive: false,
  country: "AU",
  jurisdiction: "Australia",
  tax_type: "gst",
  metadata: { [GROOMIGO_GST_MARKER_KEY]: GROOMIGO_GST_MARKER_VALUE },
} as const;

/** The fields of a Stripe Tax Rate this rule reads. */
export interface TaxRateLike {
  id: string;
  active: boolean;
  percentage: number;
  inclusive: boolean;
  metadata?: Record<string, string> | null;
}

/**
 * The id of the account's Groomigo GST rate, or null if it has none.
 *
 * All four must hold. A rate someone edited to inclusive, or archived,
 * is not ours any more, and charging through it would get the total
 * wrong silently — better to create a fresh one.
 */
export function pickGroomigoGstRate(rates: readonly TaxRateLike[]): string | null {
  const match = rates.find(
    (r) =>
      r.active &&
      !r.inclusive &&
      r.percentage === GROOMIGO_GST_RATE.percentage &&
      r.metadata?.[GROOMIGO_GST_MARKER_KEY] === GROOMIGO_GST_MARKER_VALUE,
  );
  return match ? match.id : null;
}
