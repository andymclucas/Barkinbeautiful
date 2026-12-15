/**
 * Moving the dogs off days the salon is being closed.
 *
 * Lauren, 15/12/2026 (fix desk 0171): "how do I block out quickly all
 * groomers for public holidays, Xmas closure in the future without doing
 * it one by one" ... "dogs are already reoccuring here so wanna stop it
 * and move to next available day". Close the salon already blocks every
 * groomer at once, but it refused any day with a dog booked, and repeats
 * run a year ahead, so Christmas Eve and Good Friday already have dogs.
 *
 * So closing a booked day can now move its dogs first: every dog on the
 * closed days goes to the FIRST OPEN DAY AFTER the closure, at the same
 * time, with the same groomer. An open day is Tuesday to Friday, not a
 * Queensland public holiday, and not a day the salon is already closed.
 * Staff see the list and the day before anything moves.
 *
 * Nobody is texted by the move. A bulk reschedule would trip the
 * reschedule burst guard (server/appointmentChangeNotify.ts) part way
 * through, texting some clients and not others; instead the list is
 * left on screen for staff to contact them.
 */
import { isSalonOpenWeekday, queenslandPublicHolidays } from "./queenslandPublicHolidays";
import { addDaysToDateKey } from "./staffBlockouts";

/** How far past a closure to look for an open day. A closure is capped well below this. */
export const CLOSURE_MOVE_LOOKAHEAD_DAYS = 60;

function statewideHolidayKeys(fromKey: string, toKey: string): Set<string> {
  const keys = new Set<string>();
  for (let y = Number(fromKey.slice(0, 4)); y <= Number(toKey.slice(0, 4)); y += 1) {
    for (const h of queenslandPublicHolidays(y)) if (!h.brisbaneOnly) keys.add(h.date);
  }
  return keys;
}

/**
 * The first day after `lastClosedKey` the salon will be open, or null if
 * none within the lookahead.
 *
 * @param alreadyClosed days every groomer is already blocked out.
 */
export function firstOpenDayAfter(lastClosedKey: string, alreadyClosed: ReadonlySet<string> = new Set()): string | null {
  const until = addDaysToDateKey(lastClosedKey, CLOSURE_MOVE_LOOKAHEAD_DAYS);
  const holidays = statewideHolidayKeys(lastClosedKey, until);
  for (let i = 1; i <= CLOSURE_MOVE_LOOKAHEAD_DAYS; i += 1) {
    const key = addDaysToDateKey(lastClosedKey, i);
    if (isSalonOpenWeekday(key) && !holidays.has(key) && !alreadyClosed.has(key)) return key;
  }
  return null;
}

/**
 * Where a booking lands: the same Brisbane wall-clock time on the target
 * day, keeping its length. `startLocal` is "YYYY-MM-DDTHH:mm".
 */
export function movedLocalStart(startLocal: string, targetKey: string): string {
  return `${targetKey}T${startLocal.slice(11, 16)}`;
}
