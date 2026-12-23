/**
 * How much a member owes for the payments that have declined.
 *
 * Andy, 23/12/2026: "Show the price outstanding when failed payments occur."
 *
 * Every decline writes a `failed` membership_payments row, and a RETRY of
 * the same week writes another row against the SAME Stripe invoice (a
 * family declined at 10:02 and again on the 11:08 retry is two rows, one
 * $17 week). So the amount owed is one amount per unpaid invoice, not one
 * per decline.
 *
 * An invoice stops being owed once any row for it is paid. Only failures
 * newer than the last successful payment count: a decline from months ago
 * that a later charge settled is not owed now.
 *
 * Rows with no invoice (a direct charge) are keyed by their payment intent,
 * and failing that stand alone.
 */
export type OutstandingRow = {
  id: number;
  membershipId: number;
  amount: string | number;
  status: string;
  stripeInvoiceId?: string | null;
  stripePaymentIntentId?: string | null;
  createdAt: Date | string | null;
};

function time(v: Date | string | null): number {
  if (v === null) return 0;
  const t = (v instanceof Date ? v : new Date(v)).getTime();
  return Number.isNaN(t) ? 0 : t;
}

/** Owed per membership, in cents, from that membership's payment rows. */
export function outstandingCentsByMembership(rows: ReadonlyArray<OutstandingRow>): Map<number, number> {
  const byMembership = new Map<number, OutstandingRow[]>();
  for (const r of rows) {
    const list = byMembership.get(r.membershipId) ?? [];
    list.push(r);
    byMembership.set(r.membershipId, list);
  }
  const out = new Map<number, number>();
  byMembership.forEach((list, membershipId) => {
    const paid = list.filter((r) => r.status === "paid");
    const paidInvoices = new Set(paid.filter((r) => r.stripeInvoiceId).map((r) => r.stripeInvoiceId as string));
    const lastPaid = paid.reduce((m, r) => Math.max(m, time(r.createdAt)), 0);
    const owed = new Map<string, { at: number; id: number; cents: number }>();
    for (const r of list) {
      if (r.status !== "failed") continue;
      const at = time(r.createdAt);
      if (at <= lastPaid) continue;
      if (r.stripeInvoiceId && paidInvoices.has(r.stripeInvoiceId)) continue;
      const key = r.stripeInvoiceId ? `in:${r.stripeInvoiceId}` : r.stripePaymentIntentId ? `pi:${r.stripePaymentIntentId}` : `row:${r.id}`;
      const cents = Math.round(Number(r.amount) * 100);
      if (!Number.isFinite(cents) || cents <= 0) continue;
      const prev = owed.get(key);
      // The newest row for an invoice carries its current amount.
      if (!prev || at > prev.at || (at === prev.at && r.id > prev.id)) owed.set(key, { at, id: r.id, cents });
    }
    let total = 0;
    owed.forEach((o) => { total += o.cents; });
    out.set(membershipId, total);
  });
  return out;
}

/** "$17.00", for the Failed Payments list. */
export function formatOutstanding(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}
