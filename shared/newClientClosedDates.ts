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

/**
 * Days closed to EVERYONE in online booking (Lauren, 22/12/2026: "I have
 * a bather off so want to limit bookings ... basically stop the bookings
 * for that first week"; Andy, the same day: "Build a way to stop online
 * bookings for set dates").
 *
 * The same list as the days closed to new clients, with one more choice
 * per day. Every online path refuses the day: the public /book page, its
 * staff preview, the client portal and membership sign-up. Staff bookings
 * are untouched, as they are by the new-client days.
 */
export const CLOSED_TO = ["new_clients", "everyone"] as const;
export type ClosedTo = (typeof CLOSED_TO)[number];

export type ClosedDay = { date: string; closedTo: ClosedTo };

export const ONLINE_CLOSED_MESSAGE =
  "Online bookings are closed on this day. Please choose another day.";

/** A stored value read back: anything not "everyone" is the old new-client day. */
export function asClosedTo(value: string | null | undefined): ClosedTo {
  return value === "everyone" ? "everyone" : "new_clients";
}

/** Why an online booking on this day is refused, or null when it is not. */
export function closedDayRefusal(input: {
  dateKey: string;
  days: readonly ClosedDay[];
  completedGrooms: number | null | undefined;
}): "everyone" | "new_client" | null {
  const day = input.days.find((d) => d.date === input.dateKey);
  if (!day) return null;
  if (day.closedTo === "everyone") return "everyone";
  return isNewClient(input.completedGrooms) ? "new_client" : null;
}

/** Closed days from today on, sorted, each with who it is closed to. */
export function upcomingClosedDays(days: readonly ClosedDay[], todayKey: string): ClosedDay[] {
  const byDate = new Map<string, ClosedDay>();
  for (const d of days) if (isDateKey(d.date) && d.date >= todayKey) byDate.set(d.date, { date: d.date, closedTo: asClosedTo(d.closedTo) });
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}
