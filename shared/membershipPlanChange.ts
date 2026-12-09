/**
 * Moving a membership to another plan: an upgrade or a downgrade, today or
 * on a day the client chose.
 *
 * Andy, 10/12/2026: "Add in function to upgrade or downgrade memberships in
 * the client card which will then change the pricing accordingly. Also need
 * to be able to set the new active date for the membership in case people
 * want to have a set date they are making the upgrade/downgrade."
 *
 * Asked for after a Silver member wanted Platinum, starting from his next
 * groom in six weeks rather than today.
 *
 * What a change does, and deliberately does not do:
 *
 * - It changes the plan, the name and the weekly price from the chosen
 *   day. A card subscription is repriced at Stripe with no part-week, so
 *   the first payment at the new price is the first one taken on or after
 *   that day.
 * - Nothing already paid is refunded or charged again. A client who has
 *   paid this week's Silver keeps it, and starts paying Platinum on the
 *   day they asked for.
 * - Future bookings are left where they are. Membership grooms carry no
 *   price, so none of them needs repricing, but a new plan often means a
 *   new cadence (Silver is 6-weekly, Platinum 3-weekly), and moving a
 *   client's diary is a person's decision, not this function's.
 *
 * Pure, so the rules can be tested without a database.
 */

export type PlanTier = "diamond" | "platinum" | "gold" | "silver" | "bronze";

const TIER_RANK: Record<string, number> = {
  bronze: 1,
  silver: 2,
  gold: 3,
  platinum: 4,
  diamond: 5,
};

/** How far ahead a change may be set. A guard against a typo in the year. */
export const MAX_PLAN_CHANGE_DAYS_AHEAD = 366;

export type PlanSnapshot = {
  tier: string;
  serviceType: string;
  name: string;
  /** Weekly price, as stored: "22.00". */
  price: string | number;
};

export type PlanDirection = "upgrade" | "downgrade" | "sideways";

/**
 * Up or down, by tier first, then by price. Styled over Classic at the same
 * tier is read from the price, which is what the client actually feels.
 */
export function planDirection(from: PlanSnapshot, to: PlanSnapshot): PlanDirection {
  const a = TIER_RANK[String(from.tier).toLowerCase()] ?? 0;
  const b = TIER_RANK[String(to.tier).toLowerCase()] ?? 0;
  if (b > a) return "upgrade";
  if (b < a) return "downgrade";
  const pa = toCents(from.price);
  const pb = toCents(to.price);
  if (pb > pa) return "upgrade";
  if (pb < pa) return "downgrade";
  return "sideways";
}

function toCents(value: string | number): number {
  const n = typeof value === "number" ? value : Number.parseFloat(value);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A real calendar day as YYYY-MM-DD, or null. "2027-02-30" is null. */
export function parseDateKey(key: string): { y: number; m: number; d: number } | null {
  const match = DATE_KEY.exec(key);
  if (!match) return null;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return null;
  return { y, m, d };
}

function dayNumber(key: string): number | null {
  const p = parseDateKey(key);
  return p ? Math.round(Date.UTC(p.y, p.m - 1, p.d) / 86_400_000) : null;
}

export type PlanChangeMembership = {
  status: string;
  tier: string;
  serviceType: string;
  name: string;
  pricePerCycle: string | number;
  /** Prepaid from store credit (shared/prepaidMembership.ts). */
  prepaid: boolean;
};

export type PlanChangeDecision =
  | { ok: true; applyNow: boolean; direction: PlanDirection; effectiveOn: string }
  | { ok: false; error: string };

/**
 * May this membership move to that plan on that day, and does it happen
 * now or wait for the sweep?
 *
 * `todayKey` is the salon's own calendar day, so "today" means the day the
 * person pressing the button is living in, not UTC's.
 */
export function decidePlanChange(input: {
  membership: PlanChangeMembership;
  target: PlanSnapshot;
  effectiveOn: string;
  todayKey: string;
}): PlanChangeDecision {
  const { membership, target, effectiveOn, todayKey } = input;

  if (membership.status === "cancelled" || membership.status === "expired") {
    return { ok: false, error: "This membership has ended. Add a new one rather than changing this one." };
  }
  if (membership.prepaid) {
    return { ok: false, error: "This membership is prepaid from store credit. Cancel it and add the new plan instead." };
  }
  if (toCents(target.price) <= 0) {
    return { ok: false, error: "That plan has no weekly price." };
  }

  const from: PlanSnapshot = {
    tier: membership.tier,
    serviceType: membership.serviceType,
    name: membership.name,
    price: membership.pricePerCycle,
  };
  const samePlan =
    String(from.tier).toLowerCase() === String(target.tier).toLowerCase()
    && String(from.serviceType).toLowerCase() === String(target.serviceType).toLowerCase()
    && toCents(from.price) === toCents(target.price)
    && from.name.trim() === target.name.trim();
  if (samePlan) return { ok: false, error: "That is the plan this membership is already on." };

  const day = dayNumber(effectiveOn);
  const today = dayNumber(todayKey);
  if (day === null) return { ok: false, error: "Choose the day the new plan starts." };
  if (today === null) return { ok: false, error: "Could not work out today's date." };
  if (day < today) return { ok: false, error: "The start day has already passed. Choose today or a later day." };
  if (day - today > MAX_PLAN_CHANGE_DAYS_AHEAD) {
    return { ok: false, error: "That start day is more than a year away. Check the year." };
  }

  return { ok: true, applyNow: day === today, direction: planDirection(from, target), effectiveOn };
}

/** Scheduled changes whose day has come, oldest first. */
export function planChangesDue<T extends { status: string; effectiveOn: string; id: number }>(
  rows: readonly T[],
  todayKey: string,
): T[] {
  const today = dayNumber(todayKey);
  if (today === null) return [];
  return rows
    .filter((r) => r.status === "scheduled")
    .filter((r) => {
      const day = dayNumber(r.effectiveOn);
      return day !== null && day <= today;
    })
    .sort((a, b) => (a.effectiveOn === b.effectiveOn ? a.id - b.id : a.effectiveOn < b.effectiveOn ? -1 : 1));
}

/** "Silver → Platinum", "$22.00 → $50.00 a week". */
export function describePlanChange(from: PlanSnapshot, to: PlanSnapshot): { plans: string; price: string } {
  const money = (v: string | number) => `$${(toCents(v) / 100).toFixed(2)}`;
  return {
    plans: `${from.name} → ${to.name}`,
    price: `${money(from.price)} → ${money(to.price)} a week`,
  };
}
