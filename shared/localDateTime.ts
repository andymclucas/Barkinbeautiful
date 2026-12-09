import {
  parseZonedLocalDateTime,
  zonedLocalInputValue,
  zonedDateKey,
  zonedCalendarPeriod,
  zonedExplicitRange,
  zonedRangeForDays,
  zonedDayBoundsForKey,
  type CalendarPeriod as ZonedCalendarPeriod,
} from "./zonedTime";

/**
 * Every Brisbane function below now calls its zone-aware twin in
 * shared/zonedTime.ts with this zone (09/12/2026, groundwork for salons
 * outside Queensland). Results are unchanged for Brisbane. New code that
 * knows the salon should call the zoned versions with `tenants.timezone`.
 */
export const BRISBANE_TIME_ZONE = "Australia/Brisbane";
/**
 * Parses an appointment scheduling datetime string into the correct UTC Date,
 * handling two distinct formats that appear across this codebase:
 *
 * 1. A naive "YYYY-MM-DDTHH:mm" (or with seconds) string -- the kind produced
 *    by an HTML <input type="datetime-local">, with no timezone marker at
 *    all. This is interpreted as Brisbane (Australia/Queensland) wall-clock
 *    time, since that's where the business operates.
 * 2. A fully-qualified ISO 8601 string with a "Z" or explicit +/-HH:mm
 *    offset (e.g. from `Date.prototype.toISOString()`), which is already
 *    unambiguous and safe to hand straight to `new Date()`.
 *
 * This distinction matters because `new Date("2026-09-03T10:30")` (case 1,
 * no marker) is parsed in the *server's* local timezone, not Brisbane's.
 * Since the app server may run in UTC or any other timezone depending on
 * host, passing these naive strings straight to `new Date()` silently
 * shifts every appointment time by however many hours separate the server's
 * timezone from Brisbane's -- the appointment gets saved, but at the wrong
 * time, and can appear to simply vanish from the calendar view staff expect
 * it in. Fully-qualified strings (case 2) don't have this problem and must
 * NOT be re-interpreted as Brisbane local time, or they'd be shifted twice.
 *
 * Queensland does not observe daylight saving, so the +10:00 offset used
 * for case 1 is constant year-round -- no DST table needed.
 */
export function parseBrisbaneLocalDateTime(value: string): Date {
  return parseZonedLocalDateTime(value, BRISBANE_TIME_ZONE);
}

/**
 * The inverse of parseBrisbaneLocalDateTime: an instant as the Brisbane
 * wall-clock string an <input type="datetime-local"> wants.
 *
 * Computed from the UTC fields plus the fixed +10, NOT from
 * `getTimezoneOffset()`. Reading the device's offset gives the right
 * answer only on a machine set to Brisbane time — which is every machine
 * in the salon, and none of the ones this will eventually run on. Round
 * trips exactly: parse(format(d)) === d for whole minutes.
 *
 * Queensland does not observe daylight saving, so +10 is constant.
 */
export function brisbaneLocalInputValue(instant: Date): string {
  return zonedLocalInputValue(instant, BRISBANE_TIME_ZONE);
}

/**
 * The Brisbane calendar date for an instant, as "YYYY-MM-DD".
 *
 * Reporting ranges must be anchored to the salon's own day boundaries, not the
 * viewer's. Without this, a staff member in another timezone — or simply a
 * machine whose clock is not set to Brisbane — sees a different set of
 * appointments for "the last 30 days", and appointments near midnight fall into
 * the wrong period.
 */
export function brisbaneDateKey(instant: Date = new Date()): string {
  return zonedDateKey(instant, BRISBANE_TIME_ZONE);
}

/**
 * Inclusive Brisbane-local day range covering the last `days` days up to and
 * including today, returned as UTC instants ready to compare against stored
 * timestamps.
 *
 * `brisbaneRangeForDays(30)` means "from 00:00:00 Brisbane 30 days ago through
 * 23:59:59 Brisbane today", regardless of where the browser is.
 */
/**
 * The calendar period a salon owner means by "this month".
 *
 * The Analytics page offered "This Week / This Month / This Year" and
 * quietly ran a rolling 7 / 30 / 365-day window instead. On 3 October
 * "This Month" showed 3 September onwards — $36k of real revenue against
 * three trading days of actual October. The figures were right and the
 * label was wrong, which is worse than either.
 *
 * Weeks start Monday: the salon trades Tue–Fri, so a Sunday-start week
 * would split a trading week across two periods.
 */
export type CalendarPeriod = ZonedCalendarPeriod;

export function brisbaneCalendarPeriod(
  period: CalendarPeriod,
  now: Date = new Date(),
): { from: Date; to: Date } {
  return zonedCalendarPeriod(period, now, BRISBANE_TIME_ZONE);
}

/**
 * An explicit from/to the user typed, as Brisbane calendar days.
 *
 * Both ends inclusive: someone asking for 1 Jan to 31 Dec means the whole
 * of both days, not up to midnight on the 31st. A reversed pair is
 * swapped rather than returning nothing, because a date picker makes that
 * easy to do by accident.
 */
export function brisbaneExplicitRange(fromKey: string, toKey: string): { from: Date; to: Date } {
  return zonedExplicitRange(fromKey, toKey, BRISBANE_TIME_ZONE);
}

export function brisbaneRangeForDays(days: number, now: Date = new Date()): { from: Date; to: Date } {
  return zonedRangeForDays(days, now, BRISBANE_TIME_ZONE);
}

/**
 * The year a range covers, if it covers exactly that whole calendar year.
 *
 * Returned as a string, and as "" when it is anything else, because it
 * drives a <Select> value directly: the control must sit on nothing while
 * a preset like "Month to date" is active, so that choosing the current
 * year still registers as a change and widens the range to the whole of
 * it. If it reported "2026" for 1–3 October, picking 2026 would do
 * nothing at all.
 */
export function wholeCalendarYear(fromKey: string, toKey: string): string {
  const year = fromKey.slice(0, 4);
  return fromKey === `${year}-01-01` && toKey === `${year}-12-31` ? year : "";
}

/**
 * One bad row must not produce a dropdown of fifty years.
 */
export const MAX_YEARS_OFFERED = 12;

/**
 * The years a reporting date picker should offer, newest first.
 *
 * A native date input steps one month per click, so reaching mid-2024
 * from October 2026 is twenty-seven clicks on a small arrow. Offering the
 * years outright makes it one.
 *
 * The bounds come from the bookings rather than being hardcoded, so an
 * older import appears in the list instead of being unreachable, and a
 * forward booking in a future year is offered too. The current year is
 * always included — on an empty database it is the only entry.
 */
export function yearOptions(
  earliest: number | null | undefined,
  latest: number | null | undefined,
  now: Date = new Date(),
): number[] {
  const thisYear = Number(brisbaneDateKey(now).slice(0, 4));
  const sane = (y: number | null | undefined): y is number =>
    typeof y === "number" && Number.isInteger(y) && y > 1970 && y < 3000;

  const oldest = Math.min(sane(earliest) ? earliest : thisYear, thisYear);
  const newest = Math.max(sane(latest) ? latest : thisYear, thisYear);
  const floor = Math.max(oldest, newest - (MAX_YEARS_OFFERED - 1));

  const years: number[] = [];
  for (let y = newest; y >= floor; y--) years.push(y);
  return years;
}

/**
 * A "YYYY-MM-DD" day as a Date at midnight in the RUNTIME's own timezone.
 *
 * Deliberately local, and the one place in this file that is. A calendar
 * grid asks "which square is this date in", which is a question about the
 * viewer's own clock — react-day-picker reads `getMonth()` and
 * `getDate()`, not an instant. Handing it the Brisbane instant for 1 Jan
 * (31 Dec 14:00 UTC) would draw the wrong square for anyone west of
 * Brisbane. Pair it with `localCalendarDayKey` and the round trip is
 * exact in every timezone.
 *
 * Never use this to query or store anything: a reporting window still
 * belongs to the salon's day, which is what `brisbaneExplicitRange` is
 * for.
 */
export function localCalendarDay(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

/** The inverse: a local Date back to its "YYYY-MM-DD". */
export function localCalendarDayKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * The UTC instants bounding a Brisbane calendar day, from its date key.
 *
 * Brisbane is UTC+10 with no DST, so 00:00 local is 14:00 UTC the day
 * before. Half-open: `start` inclusive, `end` exclusive, ready for
 * `gte(start) AND lt(end)`.
 */
export function brisbaneDayBoundsForKey(dateKey: string): { start: Date; end: Date } {
  return zonedDayBoundsForKey(dateKey, BRISBANE_TIME_ZONE);
}

/**
 * The Brisbane day CONTAINING an instant.
 *
 * Two duplicate-booking guards hand-rolled this as
 *
 *   Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()) - 10 * 3600_000
 *
 * which reads the UTC calendar date and then shifts it, so for anything
 * in the Brisbane 00:00–10:00 band it names the day BEFORE. The salon
 * opens at 07:30, which is 21:30 UTC the previous day, so every booking
 * before 10am Brisbane — the busiest half of the diary — had its
 * duplicate check run against the wrong 24 hours.
 *
 * Take the Brisbane date first, then bound it. Same family of bug as
 * `CURDATE()` reading UTC, which faked 31 missing dogs on 06/11/2026.
 */
export function brisbaneDayBounds(at: Date): { start: Date; end: Date } {
  return brisbaneDayBoundsForKey(brisbaneDateKey(at));
}
