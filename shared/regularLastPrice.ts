/**
 * A regular non-member is quoted what they paid last time.
 *
 * Lauren, 01/12/2026: "Regular client tried to rebook it's only showing new
 * client pricing. Can we fix that?" — a dog groomed every six weeks for
 * years, with no membership, was offered the New Client rate. Andy chose
 * "Their last price": quote what the dog last paid for that same service,
 * in the portal and on the staff booking form alike, and fall back to the
 * price list when there is no history.
 *
 * Members are untouched: a membership tier sets the price (and a covered
 * groom is $0), whatever they paid before.
 */

export type LastPriceRow = {
  petId: number;
  serviceType: string;
  price: string | number | null;
  scheduledStart: Date | string;
  status?: string | null;
  workflowState?: string | null;
};

const NOT_A_VISIT = new Set(["cancelled", "no_show"]);

/**
 * Each dog's most recent price per service, from its visits so far: today's
 * and earlier, not cancelled or missed, and priced above $0 (a covered
 * member groom is $0 and says nothing about what they would pay).
 */
export function lastPricesByService(rows: readonly LastPriceRow[], now: Date): Map<number, Record<string, string>> {
  const sorted = [...rows].sort((a, b) => new Date(b.scheduledStart).getTime() - new Date(a.scheduledStart).getTime());
  const out = new Map<number, Record<string, string>>();
  for (const row of sorted) {
    if (NOT_A_VISIT.has(String(row.status ?? "")) || NOT_A_VISIT.has(String(row.workflowState ?? ""))) continue;
    if (new Date(row.scheduledStart).getTime() > now.getTime()) continue;
    const price = Number(row.price);
    if (!Number.isFinite(price) || price <= 0) continue;
    const byService = out.get(row.petId) ?? {};
    if (!(row.serviceType in byService)) byService[row.serviceType] = price.toFixed(2);
    out.set(row.petId, byService);
  }
  return out;
}

/**
 * The price to quote: the price list for a member; otherwise this dog's last
 * price for the service if it has one; otherwise the price list (which is
 * the New Client rate for a non-member).
 */
export function quoteWithLastPrice(input: {
  membershipTier: string | null | undefined;
  lastPrice: string | null | undefined;
  listPrice: string | null | undefined;
}): string | null {
  if ((input.membershipTier ?? "").trim() !== "") return input.listPrice ?? null;
  if (input.lastPrice && Number(input.lastPrice) > 0) return Number(input.lastPrice).toFixed(2);
  return input.listPrice ?? null;
}
