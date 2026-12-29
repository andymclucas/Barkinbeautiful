/**
 * What a period is expected to bring in, against the salon's weekly target.
 *
 * Lauren, 29/12/2026: "Is there a way to have expected revenue report? So we
 * can see if we are hitting target (my aim from Greg was $15,600 per week)".
 * Andy: "add in a shortfall or increase stat too vs the $15,600."
 *
 * Expected = the prices on the bookings in the period, plus the membership
 * fees that fall in it. Membership grooms carry no price (the weekly fee pays
 * for them), so the two do not overlap except for extras booked on a member's
 * groom, which are real extra money. This is a FORECAST and is kept apart
 * from "revenue received", which it must never be summed with: f6cca0e is
 * what happened when a run rate was added to money taken.
 */

export interface ExpectedRevenueInput {
  /** Sum of prices on the period's bookings, cancelled and no-shows excluded. */
  bookedTotal: number;
  /** The current membership roster's weekly run rate. */
  membershipWeekly: number;
  /** Calendar days in the period, both ends inclusive. */
  days: number;
  /** The salon's weekly target, or null when none is set. */
  weeklyTarget: number | null;
}

export interface ExpectedRevenue {
  booked: number;
  memberships: number;
  expected: number;
  /** The weekly target scaled to the period, or null when none is set. */
  target: number | null;
  /** Expected minus target: negative is a shortfall. Null without a target. */
  gap: number | null;
  /** Expected as a share of target, 0-100+, or null without a target. */
  percentOfTarget: number | null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function expectedRevenue(input: ExpectedRevenueInput): ExpectedRevenue {
  const days = Math.max(1, Math.round(input.days));
  const booked = round2(Math.max(0, input.bookedTotal));
  const memberships = round2(Math.max(0, input.membershipWeekly) * (days / 7));
  const expected = round2(booked + memberships);
  const weekly =
    input.weeklyTarget != null && input.weeklyTarget > 0
      ? input.weeklyTarget
      : null;
  const target = weekly == null ? null : round2(weekly * (days / 7));
  return {
    booked,
    memberships,
    expected,
    target,
    gap: target == null ? null : round2(expected - target),
    percentOfTarget:
      target == null ? null : Math.round((expected / target) * 100),
  };
}

/** A typed target: "$15,600", "15600" or "15,600.50". Null for blank; NaN for nonsense. */
export function parseWeeklyTarget(text: string): number | null {
  const cleaned = text.replace(/[$,\s]/g, "");
  if (cleaned === "") return null;
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return Number.NaN;
  return Number(cleaned);
}
