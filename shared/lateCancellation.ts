/**
 * Late cancellations (ticket 0109, Lauren 30/11/2026; Andy's choices the
 * same day).
 *
 * The service agreement: "Cancellation and rescheduling of an appointment,
 * by the client, requires 24 hours' notice to waive the FULL appointment
 * fee", and a no-show may be charged the full fee. Andy chose:
 *
 *   - Staff cancelling, or marking a no-show, inside 24 hours are offered
 *     "Charge the late-cancellation fee", ticked by default, for the booked
 *     price. They untick it for a genuine emergency.
 *   - A client cancelling in the portal inside 24 hours is warned the full
 *     fee applies and must confirm; staff see it flagged.
 *
 * Pure, so the 24 hours and the fee are tested without a database.
 */
import { cancellationNoticeMs } from "./onlineBookingDeposit";

export const LATE_CANCEL_NOTICE_MS = 24 * 60 * 60 * 1000;

/**
 * Is cancelling now, for a booking starting then, inside the notice period?
 * A no-show always is. The notice is 24 hours, or 72 for an online booking
 * made under the terms of ticket 0201: pass `bookedOnline` and `createdAt`
 * and shared/onlineBookingDeposit.ts decides which.
 */
export function isLateCancellation(input: {
  scheduledStart: Date | string | number; now?: Date | number; noShow?: boolean;
  bookedOnline?: boolean | number | null; createdAt?: Date | string | number | null;
}): boolean {
  if (input.noShow) return true;
  const start = new Date(input.scheduledStart).getTime();
  const now = typeof input.now === "number" ? input.now : (input.now ?? new Date()).getTime();
  return Number.isFinite(start) && start - now < cancellationNoticeMs(input);
}

/**
 * The fee: the full booked price of every dog on the booking (100%, per
 * the agreement). Zero or blank prices, such as a membership groom the
 * weekly payment already covers, add nothing; a booking with nothing to
 * charge returns null, so no empty invoice is raised.
 */
export function lateCancellationFee(prices: ReadonlyArray<string | number | null | undefined>): string | null {
  const total = prices.reduce<number>((sum, p) => {
    const n = Number(p);
    return Number.isFinite(n) && n > 0 ? sum + n : sum;
  }, 0);
  return total > 0 ? total.toFixed(2) : null;
}

/** The words the portal shows before a late cancellation, with the amount when known. */
export function lateCancellationWarning(fee: string | null, noticeHours = 24): string {
  return fee
    ? `This appointment is less than ${noticeHours} hours away. Under the service agreement the full fee of $${Number(fee).toFixed(2)} applies if you cancel now. Cancel anyway?`
    : `This appointment is less than ${noticeHours} hours away. Under the service agreement the full appointment fee applies if you cancel now. Cancel anyway?`;
}
