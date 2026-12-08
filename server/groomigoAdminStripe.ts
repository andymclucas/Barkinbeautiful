/**
 * The Groomigo admin screen's dealings with Groomigo's OWN Stripe account
 * (salons paying Groomigo; never STRIPE_SECRET_KEY, which is Barkin'
 * Beautiful's). Andy, 07/12/2026: "a payments section built so I can see
 * the live payments by each of the salons on a subscription", and pause
 * and cancel that reach the subscription itself.
 *
 * With GROOMIGO_STRIPE_SECRET_KEY unset (the normal state until that
 * account exists) every function here says so instead of throwing, and
 * the screen shows that billing is not switched on.
 */
import { requirePlatformStripeClient } from "./platformStripe";

export function groomigoStripeConfigured(): boolean {
  return Boolean(process.env.GROOMIGO_STRIPE_SECRET_KEY?.trim());
}

/** Stop billing a salon for now; the subscription stays, invoices are voided until resumed. */
export async function pauseSalonSubscription(subscriptionId: string): Promise<void> {
  await requirePlatformStripeClient().subscriptions.update(subscriptionId, { pause_collection: { behavior: "void" } });
}

export async function resumeSalonSubscription(subscriptionId: string): Promise<void> {
  await requirePlatformStripeClient().subscriptions.update(subscriptionId, { pause_collection: null as never, cancel_at_period_end: false });
}

/**
 * End the subscription when the period they have paid for runs out, not
 * now: a salon that has paid for the month keeps what it paid for, and a
 * mistaken cancel can be undone with Resume until then.
 */
export async function cancelSalonSubscriptionAtPeriodEnd(subscriptionId: string): Promise<void> {
  await requirePlatformStripeClient().subscriptions.update(subscriptionId, { cancel_at_period_end: true });
}

export type SalonPayment = {
  id: string;
  customerId: string | null;
  /** Dollars, from Stripe's cents. */
  amount: number;
  currency: string;
  status: string;
  paidAt: string | null;
  createdAt: string;
  description: string | null;
  invoiceUrl: string | null;
};

/**
 * Invoices on Groomigo's account, newest first: one customer's, or the
 * most recent across every salon. Read live, so it is never out of date
 * and nothing about it has to be stored.
 */
export async function listSalonPayments(opts: { customerId?: string; limit?: number }): Promise<SalonPayment[]> {
  const stripe = requirePlatformStripeClient();
  const page = await stripe.invoices.list({
    limit: Math.min(opts.limit ?? 50, 100),
    ...(opts.customerId ? { customer: opts.customerId } : {}),
  });
  return page.data.map((inv) => ({
    id: inv.id ?? "",
    customerId: typeof inv.customer === "string" ? inv.customer : inv.customer?.id ?? null,
    amount: Math.round(inv.amount_paid || inv.amount_due || 0) / 100,
    currency: (inv.currency ?? "aud").toUpperCase(),
    status: inv.status ?? "unknown",
    paidAt: inv.status_transitions?.paid_at ? new Date(inv.status_transitions.paid_at * 1000).toISOString() : null,
    createdAt: new Date(inv.created * 1000).toISOString(),
    description: inv.lines?.data?.[0]?.description ?? null,
    invoiceUrl: inv.hosted_invoice_url ?? null,
  }));
}
