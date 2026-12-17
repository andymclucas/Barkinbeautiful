/**
 * Carrying a price set by hand at checkout onto the dog's future bookings.
 *
 * Lauren, 17/12/2026 (fix desk 0181): "We have manually saved [his] haircut
 * price to $110 cause he comes monthly... How do I get all his future
 * bookings to save to that price?" — "future bookings still have $145".
 *
 * "Set price by hand" overrides ONE visit's bill and nothing else, which is
 * right for a one-off, and wrong when the new figure is his price from now
 * on. So after a price is set by hand the panel offers to carry it forward,
 * and these rules decide what that means.
 */

/** States a booking can be in and still be "coming up". */
const STILL_TO_COME = new Set(["scheduled", "checked_in"]);

export type FutureBookingRow = {
  id: number;
  petId: number | null;
  serviceType: string | null;
  scheduledStart: Date | string;
  workflowState: string | null;
  status?: string | null;
  membershipId: number | null;
  price: string | number | null;
  /** Set when that booking already has its own price set by hand: left alone. */
  billedTotalOverride?: string | number | null;
};

/**
 * The groom price the hand-set total stands for: the total less the extras
 * on this visit. The future bookings carry a groom price, and their own
 * extras are added on top when they happen, so copying a total that
 * included today's teeth clean would bill it on every visit.
 * Null when nothing would be left for the groom.
 */
export function groomPriceFromHandSetTotal(params: {
  handSetTotal: number;
  addOnsTotal: number;
  approvedExtrasTotal: number;
}): number | null {
  const groom = params.handSetTotal - params.addOnsTotal - params.approvedExtrasTotal;
  if (!Number.isFinite(groom) || groom <= 0) return null;
  return Math.round(groom * 100) / 100;
}

/**
 * The bookings the new price would change: this dog, this service, after
 * this visit, still to come, not covered by a membership (a member's groom
 * is $0 on purpose), and not already at that price.
 */
export function futureBookingsToReprice(
  rows: readonly FutureBookingRow[],
  source: { petId: number; serviceType: string; scheduledStart: Date | string; appointmentId: number },
  newPrice: number,
  now: Date = new Date(),
): FutureBookingRow[] {
  /* Later than this visit AND than now: settling an old visit late must not
     reprice stale bookings in between. */
  const after = Math.max(new Date(source.scheduledStart).getTime(), now.getTime());
  return rows.filter((r) =>
    r.id !== source.appointmentId
    && r.petId === source.petId
    && r.serviceType === source.serviceType
    && new Date(r.scheduledStart).getTime() > after
    && STILL_TO_COME.has(r.workflowState ?? "scheduled")
    && r.status !== "cancelled" && r.status !== "no_show" && r.status !== "pending"
    && r.membershipId === null
    /* A booking already priced by hand was priced on purpose, and its own
       figure wins at the counter anyway. */
    && (r.billedTotalOverride === null || r.billedTotalOverride === undefined)
    && Number(r.price ?? NaN) !== newPrice,
  );
}
