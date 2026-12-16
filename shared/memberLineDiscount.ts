/**
 * Members get 10% off retail and daycare, without anyone typing it in.
 *
 * Lauren, 13/11/2026: "For memberships people only .. retail and daycare
 * should automatically have the discount." Again on 17/11 and 16/12/2026,
 * when a member bought treats and the counter could not take the 10% off,
 * so she took cash and worked out the change by hand. Andy, 16/12/2026:
 * "10% retail and daycare" — one flat figure, whatever the tier.
 *
 * It is written onto the line as an ordinary line discount (the same
 * percent + reason the pencil writes), so it shows on the bill, reaches the
 * invoice through the existing totals, and staff can change or remove it
 * with the pencil like any other discount.
 *
 * Applied when the line is ADDED. A line that already carries a discount is
 * never overwritten, and nothing already on a bill is changed after the fact.
 *
 * The figure is one constant for now. When a second salon wants a different
 * one it becomes a salon setting; the callers do not change.
 */

export const MEMBER_LINE_DISCOUNT_PERCENT = 10;
export const MEMBER_LINE_DISCOUNT_REASON = "Member discount (10% off retail and daycare)";

/** Is this line the kind members get their discount on? */
export function isMemberDiscountLine(line: {
  retailProductId?: number | null;
  name?: string | null;
}): boolean {
  if (line.retailProductId !== null && line.retailProductId !== undefined) return true;
  return /daycare/i.test(line.name ?? "");
}

export type MemberLineDiscountColumns = {
  discountPercent: string;
  discountReason: string;
};

/**
 * The discount columns to write on a new line, or null for none.
 *
 * `clientIsMember` is "this client has an active membership" — the
 * discount is the client's, so it applies to retail they buy whichever dog
 * the booking is for.
 */
export function memberLineDiscount(input: {
  clientIsMember: boolean;
  line: { retailProductId?: number | null; name?: string | null; unitPrice?: string | number | null };
  /** A discount the caller is already writing wins; never stack or replace. */
  existing?: { discountPercent?: string | number | null; discountAmount?: string | number | null } | null;
}): MemberLineDiscountColumns | null {
  if (!input.clientIsMember) return null;
  if (!isMemberDiscountLine(input.line)) return null;
  const existing = input.existing;
  if (existing && ((existing.discountPercent ?? null) !== null || (existing.discountAmount ?? null) !== null)) return null;
  const price = Number(input.line.unitPrice ?? 0);
  if (!Number.isFinite(price) || price <= 0) return null;
  return {
    discountPercent: MEMBER_LINE_DISCOUNT_PERCENT.toFixed(2),
    discountReason: MEMBER_LINE_DISCOUNT_REASON,
  };
}
