/**
 * Days closed to new clients in online booking (ticket 0166).
 *
 * Lauren, 14/12/2026: "preferably would like just regular clients come
 * the last 2 days ... Online bookings I would like to block out some
 * dates for new clients." Andy, the same day: a new client is one with
 * "no groom here yet", and they are shown a message.
 *
 * The rule is the client's COMPLETED grooms, not whether a record exists:
 * a client who booked once and never came is still new. MoeGo history is
 * imported as completed appointments, so regulars from before Groomigo
 * count as regulars.
 */
export const NEW_CLIENT_CLOSED_MESSAGE =
  "This day is for our regular clients. New clients, please choose another day.";

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

export function isDateKey(value: string): boolean {
  if (!DATE_KEY.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** A client with no completed groom here counts as new. */
export function isNewClient(completedGrooms: number | null | undefined): boolean {
  return !(Number(completedGrooms) > 0);
}

/** Should this booking be refused as a new client on a closed day? */
export function refusedAsNewClient(input: {
  dateKey: string;
  closedDates: readonly string[];
  completedGrooms: number | null | undefined;
}): boolean {
  return input.closedDates.includes(input.dateKey) && isNewClient(input.completedGrooms);
}

/** Closed days from today on, sorted, for the list and the booking page. */
export function upcomingClosedDates(dates: readonly string[], todayKey: string): string[] {
  return [...new Set(dates.filter(d => isDateKey(d) && d >= todayKey))].sort();
}
