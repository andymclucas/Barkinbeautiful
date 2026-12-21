/**
 * When a Stripe subscription's current paid period ends.
 *
 * Stripe MOVED this. Up to API version 2025-03-31 it was
 * `subscription.current_period_end`; after it, it lives on each item, at
 * `items.data[n].current_period_end`, and the top-level field is absent.
 * The SDK here (22.5) pins 2026-07-29.dahlia, so every subscription it
 * retrieves has the new shape. Both are read, as `subscriptionIdOf` does
 * for invoices.
 *
 * Reading only the old one fails silently: Groomigo's salon billing stored
 * null, so a salon that cancelled lost access at once instead of at the end
 * of the month it had paid for, and "renews …" had no date. Found
 * 21/12/2026 while setting up Groomigo's own Stripe account.
 */
export function subscriptionPeriodEnd(subscription: unknown): Date | null {
  const s = subscription as {
    current_period_end?: number | null;
    items?: { data?: Array<{ current_period_end?: number | null } | null> | null } | null;
  } | null;
  const direct = s?.current_period_end;
  const fromItem = s?.items?.data?.[0]?.current_period_end;
  const seconds = direct ?? fromItem;
  return typeof seconds === "number" && Number.isFinite(seconds) ? new Date(seconds * 1000) : null;
}
