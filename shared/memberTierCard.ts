/**
 * The member tier card on a client's file (Andy, 01/12/2026: "build
 * something similar to this for membership clients and make them relevant
 * to their membership tier. Bronze through to Diamond that shows on their
 * client card").
 *
 * Unlike the attendance ladder it was modelled on, a tier here is not
 * earned by visits: it is the membership the client is on. So the card
 * shows where their tier sits on the ladder, and nothing about how to
 * "unlock" the next one, which would read as an upsell staff never agreed.
 */

export const MEMBER_TIERS = ["bronze", "silver", "gold", "platinum", "diamond"] as const;
export type MemberTier = (typeof MEMBER_TIERS)[number];

export const MEMBER_TIER_LABEL: Record<MemberTier, string> = {
  bronze: "Bronze",
  silver: "Silver",
  gold: "Gold",
  platinum: "Platinum",
  diamond: "Diamond",
};

export function isMemberTier(value: unknown): value is MemberTier {
  return typeof value === "string" && (MEMBER_TIERS as readonly string[]).includes(value);
}

/** Lowest to highest, the order the ladder is drawn in. */
export function memberTierRank(tier: MemberTier): number {
  return MEMBER_TIERS.indexOf(tier);
}

/**
 * The tier the card shows for a client: the highest among their ACTIVE
 * memberships. A family with a Gold dog and a Bronze dog is shown as Gold.
 * Paused, cancelled and pending memberships do not count; with none active
 * there is no card (null).
 *
 * `counts` widens which statuses count. The staff client card passes
 * shared/memberTag.ts showsMemberTag, so a declined card keeps its tier
 * (ticket 0194); the client portal keeps the default, active only.
 */
export function clientMemberTier(
  memberships: ReadonlyArray<{ tier: string; status: string }>,
  counts: (status: string) => boolean = (status) => status === "active",
): MemberTier | null {
  let best: MemberTier | null = null;
  for (const m of memberships) {
    if (!counts(m.status) || !isMemberTier(m.tier)) continue;
    if (best === null || memberTierRank(m.tier) > memberTierRank(best)) best = m.tier;
  }
  return best;
}

export type LadderStep = { tier: MemberTier; label: string; state: "below" | "current" | "above" };

/** The five steps of the ladder, each marked against the client's tier. */
export function memberTierLadder(current: MemberTier): LadderStep[] {
  const rank = memberTierRank(current);
  return MEMBER_TIERS.map((tier, i) => ({
    tier,
    label: MEMBER_TIER_LABEL[tier],
    state: i < rank ? "below" : i === rank ? "current" : "above",
  }));
}

/** "1 groom" / "21 grooms". */
export function groomCountLabel(count: number): string {
  return `${count} ${count === 1 ? "groom" : "grooms"}`;
}
