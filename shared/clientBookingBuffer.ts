/**
 * The spacing a CLIENT-made booking must keep from a groomer's other
 * drop-offs.
 *
 * Andy, 24/11/2026, on clients booking themselves from the portal: "It
 * needs to only be able to be booked based on groomers availability. Leave
 * 30 mins gap either side so there isn't any issues with double ups and
 * overlap."
 *
 * Until 06/12/2026 the 30 minutes were kept clear around the WHOLE groom:
 * an online classic groom (two hours) needed three empty hours in the
 * groomer's column. Staff book a dog every hour and each groomer works
 * several dogs at once, so no column ever had three empty hours, and the
 * public page and the portal found 7 bookable times in eight weeks even
 * on days a groomer had four dogs against a capacity of six (ticket 0147,
 * Lauren 05/12/2026: "its saying we are booked out 8 weeks in advance ...
 * I can see a couple of dog counts being lower in the calendar").
 *
 * Andy, 06/12/2026, choosing: "Space the drop-offs". So the 30 minutes
 * now sit between DROP-OFFS: no other dog arrives for the same groomer
 * less than 30 minutes either side. That is what stops the double ups at
 * the counter. How many dogs a groomer can take in the day is the
 * capacity check's job (shared/onlineBookingCapacity.ts: the online cap
 * and the groomer's real clip count), with the bath stations on top.
 *
 * Applies to the paths a client drives with nobody watching the diary:
 * booking in the portal, moving a booking in the portal, and the public
 * /book page. Staff booking on the calendar is untouched.
 */
export const CLIENT_BOOKING_BUFFER_MINUTES = 30;

export type BookedWindow = { scheduledStart: Date | string | number };

/**
 * The bookings whose drop-off is less than the buffer from the requested
 * one, either side. A drop-off exactly 30 minutes away is clear; 29 is
 * not.
 */
export function bookingsWithinBuffer<T extends BookedWindow>(
  bookings: readonly T[],
  requestedStart: Date,
  bufferMinutes: number = CLIENT_BOOKING_BUFFER_MINUTES,
): T[] {
  const pad = bufferMinutes * 60_000;
  const at = requestedStart.getTime();
  return bookings.filter((b) => Math.abs(new Date(b.scheduledStart).getTime() - at) < pad);
}

/** The same question as a yes/no: is this drop-off clear of every other? */
export function isClearOfBookings(
  bookings: readonly BookedWindow[],
  requestedStart: Date,
  bufferMinutes: number = CLIENT_BOOKING_BUFFER_MINUTES,
): boolean {
  return bookingsWithinBuffer(bookings, requestedStart, bufferMinutes).length === 0;
}

/**
 * The open interval a database query must search for another drop-off:
 * a booking clashes when its start is strictly after `from` and strictly
 * before `to`.
 */
export function bufferedSearchWindow(requestedStart: Date, bufferMinutes: number = CLIENT_BOOKING_BUFFER_MINUTES) {
  const pad = bufferMinutes * 60_000;
  return { from: new Date(requestedStart.getTime() - pad), to: new Date(requestedStart.getTime() + pad) };
}
