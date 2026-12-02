/**
 * Turning an existing booking into a membership groom (ticket 0124).
 *
 * Lauren, 02/12/2026: "I noticed her price was $176 even though he is a
 * membership. I changed it to $0 and added teeth cleaning, saved.. but its
 * saying $0 still. Shes paid $35 for teeth brushing."
 *
 * A booking made in Groomigo is linked to the dog's plan when it is made
 * (getAppointmentMembershipCoverage). A booking copied across from MoeGo
 * was not: it kept MoeGo's price and no membershipId, so a member's groom
 * read $176. The only way staff had to put that right was "Set price by
 * hand", and a hand-set price REPLACES the whole bill, extras included —
 * which is why the $35 teeth brushing came out as $0.
 *
 * Linking does what booking it fresh would have done: the groom carries
 * no price (memberships pay weekly), the booking points at the plan, and
 * the extras are billed as normal (07/10/2026 rule). A hand-set price is
 * cleared, because it is the thing hiding the extras; the button says so.
 */

export type LinkableBooking = {
  membershipId: number | null;
  status: string | null;
  workflowState: string | null;
  /** Other dogs on the same family booking that are still coming. */
  otherDogsOnBooking?: number;
  /** A hand-set price and why, if there is one. */
  billedTotalOverride?: string | null;
  billedOverrideReason?: string | null;
  /** Money already recorded against this booking. */
  paymentsRecorded?: number;
};

/**
 * A hand-set price this button may clear: one set to stand in for the
 * membership, as Lauren's was ("membership"). Any other reason is a price
 * somebody agreed for its own sake, and clearing it would quietly bill
 * the extras in full; that one is left for a person to undo first.
 */
export function isMembershipStandIn(reason: string | null | undefined): boolean {
  return /member/i.test(reason ?? "");
}

/** Why this booking cannot be linked, or null when it can. */
export function membershipLinkBlocker(booking: LinkableBooking): string | null {
  if (booking.membershipId !== null) return "This booking is already a membership groom";
  if (booking.status === "cancelled" || booking.workflowState === "cancelled" || booking.workflowState === "no_show") {
    return "This booking is not going ahead";
  }
  // A finished groom has been billed; changing what it cost is a refund
  // or a correction, not this.
  if (booking.workflowState === "complete") return "This groom is already finished";
  // One dog of a family booking moving on to a plan changes the shared
  // bill; that is a decision to make on the payment panel, not here.
  if ((booking.otherDogsOnBooking ?? 0) > 0) return "This is a family booking; set each dog's price on the payment panel";
  if (booking.billedTotalOverride != null && !isMembershipStandIn(booking.billedOverrideReason)) {
    return "This booking has a price set by hand; press Use worked-out price first";
  }
  // Money already taken against the old price would be left as an
  // overpayment with no refund prompt.
  if ((booking.paymentsRecorded ?? 0) > 0) return "A payment is already recorded on this booking";
  return null;
}

/** What the booking row becomes. The groom is $0; extras stay as they are. */
export function membershipLinkChanges(membershipId: number) {
  return {
    membershipId,
    price: "0.00",
    billedTotalOverride: null,
    billedOverrideReason: null,
    discountPercent: null,
    discountReason: null,
    preDiscountPrice: null,
    discountAppliedByUserId: null,
    discountAppliedAt: null,
  } as const;
}
