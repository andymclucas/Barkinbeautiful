/**
 * Which days of a month a client's bookings fall on, for the split
 * calendar beside the Bookings list on a client's file.
 *
 * Andy, 09/12/2026: "Add in a split calendar view option (toggle) so
 * groomers can see the calendar next to the bookings that show the dates
 * they are booked in a month view."
 *
 * Days are salon days (`toDayKey` is brisbaneDateKey in the app), never
 * the browser's: a 7am booking is 21:00 UTC the day before, and keying
 * it off the device clock would mark the wrong square — the same mistake
 * as e6a4662.
 */
export type CalendarBooking = { id: number; scheduledStart: Date | string };

/** Bookings grouped by salon day, in the order given. */
export function bookingsByDay<T extends CalendarBooking>(
  bookings: readonly T[],
  toDayKey: (instant: Date) => string
): Map<string, T[]> {
  const days = new Map<string, T[]>();
  for (const b of bookings) {
    const key = toDayKey(new Date(b.scheduledStart));
    const list = days.get(key);
    if (list) list.push(b);
    else days.set(key, [b]);
  }
  return days;
}

/**
 * The month the calendar opens on: the first booking in the list as
 * shown (soonest for Upcoming, most recent for History), or this month
 * when there is none. Returned as "YYYY-MM".
 */
export function openingMonth(
  bookings: readonly CalendarBooking[],
  toDayKey: (instant: Date) => string,
  todayKey: string
): string {
  const first = bookings[0];
  return (first ? toDayKey(new Date(first.scheduledStart)) : todayKey).slice(
    0,
    7
  );
}

/** A "YYYY-MM-DD" key as a local-midnight Date, which the picker draws by. */
export function dayKeyToLocalDate(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d ?? 1);
}

/** The picker hands back local-midnight Dates; this is their key. */
export function localDateToDayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
