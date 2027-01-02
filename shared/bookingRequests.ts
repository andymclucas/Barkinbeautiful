/**
 * What counts as a booking request waiting for the salon.
 *
 * Andy, 27/11/2026: "We need to have a safety so that people can't book in
 * online without Lauren (or the other groomers) approving it ... a section
 * on the platform where staff can see the booking requests and click these
 * to take them to the live calendar date and approve".
 *
 * A request is a booking a CLIENT made, on the public /book page or in the
 * client portal (both set booked_online), that is still "pending". The
 * "booked online" half matters: thousands of MoeGo imports are also
 * "pending", and none of them is a request.
 *
 * A request whose time has already passed is no longer something to
 * approve, so it drops off the list a day after its start.
 */
export const REQUEST_STALE_AFTER_MS = 24 * 60 * 60 * 1000;

export function isOpenBookingRequest(
  appt: { bookedOnline: boolean | number | null; status: string | null; workflowState?: string | null; scheduledStart: Date | string },
  now: Date = new Date(),
): boolean {
  if (!Number(appt.bookedOnline)) return false;
  if (appt.status !== "pending") return false;
  if (appt.workflowState === "cancelled" || appt.workflowState === "no_show") return false;
  const start = new Date(appt.scheduledStart).getTime();
  return Number.isFinite(start) && start > now.getTime() - REQUEST_STALE_AFTER_MS;
}

/**
 * What staff are told after pressing Approve (ticket 0101): whether the
 * client was texted and emailed, and if not, why — so a text held back
 * for quiet hours can be sent by hand with "Text booking details".
 */
export function approvalToast(r: {
  approved: number;
  texted?: boolean;
  textSkipped?: string | null;
  emailed?: boolean;
  emailSkipped?: string | null;
  /** Ticket 0201: the $50 online-booking deposit was charged on approval. */
  depositCharged?: boolean;
  /** Why a deposit that was due was not taken, for staff to follow up. */
  depositProblem?: string | null;
}): { title: string; description: string } {
  const title = r.approved > 1 ? `Approved ${r.approved} bookings` : "Booking approved";
  const told = [r.texted ? "texted" : null, r.emailed ? "emailed" : null].filter(Boolean);
  const parts: string[] = [];
  if (told.length) parts.push(`Client ${told.join(" and ")}.`);
  if (!r.texted && r.textSkipped) parts.push(`No text: ${r.textSkipped}.`);
  if (!r.emailed && r.emailSkipped) parts.push(`No email: ${r.emailSkipped}.`);
  if (r.depositCharged) parts.push("$50 deposit charged to their card.");
  if (r.depositProblem) parts.push(r.depositProblem);
  return { title, description: parts.join(" ") };
}

/**
 * What became of an online booking, for the full history (Andy,
 * 01/12/2026: "Need to keep track of all online bookings. Have a full
 * history of booked - including any that didn't get approved").
 *
 * - waiting: still pending and not yet past (the open list).
 * - approved: confirmed, or the dog has moved on in the workflow.
 * - completed: groomed and finished.
 * - cancelled: cancelled, by the client or the salon.
 * - no_show: booked and approved, never arrived.
 * - not_approved: still pending a day after its time, so nobody approved it.
 */
export type OnlineBookingOutcome = "waiting" | "approved" | "completed" | "cancelled" | "no_show" | "not_approved";

export const ONLINE_BOOKING_OUTCOME_LABEL: Record<OnlineBookingOutcome, string> = {
  waiting: "Waiting",
  approved: "Approved",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "No-show",
  not_approved: "Never approved",
};

export function onlineBookingOutcome(
  appt: { status: string | null; workflowState?: string | null; scheduledStart: Date | string },
  now: Date = new Date(),
): OnlineBookingOutcome {
  const state = appt.workflowState ?? "";
  if (appt.status === "cancelled" || state === "cancelled") return "cancelled";
  if (appt.status === "no_show" || state === "no_show") return "no_show";
  if (state === "complete") return "completed";
  if (appt.status === "pending") {
    const start = new Date(appt.scheduledStart).getTime();
    return Number.isFinite(start) && start > now.getTime() - REQUEST_STALE_AFTER_MS ? "waiting" : "not_approved";
  }
  return "approved";
}

/** How many of each outcome, in the order the history shows them. */
export function countOnlineBookingOutcomes(outcomes: readonly OnlineBookingOutcome[]): Array<{ outcome: OnlineBookingOutcome; label: string; n: number }> {
  const order: OnlineBookingOutcome[] = ["waiting", "approved", "completed", "cancelled", "no_show", "not_approved"];
  return order
    .map((outcome) => ({ outcome, label: ONLINE_BOOKING_OUTCOME_LABEL[outcome], n: outcomes.filter((o) => o === outcome).length }))
    .filter((row) => row.n > 0);
}
