import { dateTimeFormat } from "./intlCache";
import { safeTimeZone } from "./auditTimestamp";

/**
 * Wall-clock time in any salon's time zone, daylight saving included.
 *
 * Andy, 09/12/2026: "This platform is going to go global." Until now the
 * date helpers in shared/localDateTime.ts assumed Brisbane and added a
 * flat +10 hours, which is right in Queensland and an hour out for half
 * the year everywhere that has daylight saving: Sydney, Melbourne,
 * Auckland, London, every US salon.
 *
 * These are the same operations with the zone as an argument. The
 * Brisbane functions now call these with "Australia/Brisbane", so
 * Barkin' Beautiful sees no change; new code should pass the salon's own
 * `tenants.timezone` instead.
 *
 * An unknown or empty zone falls back to Brisbane (safeTimeZone), the
 * same rule the client's own clock uses, rather than throwing on a
 * misconfigured salon.
 */

const PARTS_OPTIONS: Intl.DateTimeFormatOptions = {
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
};

type WallParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

function wallParts(instant: Date, timeZone: string): WallParts {
  const fmt = dateTimeFormat("en-CA", {
    ...PARTS_OPTIONS,
    timeZone: safeTimeZone(timeZone),
  });
  const out: Record<string, number> = {};
  for (const p of fmt.formatToParts(instant)) {
    if (p.type !== "literal") out[p.type] = Number(p.value);
  }
  return {
    year: out.year,
    month: out.month,
    day: out.day,
    // Some engines still print midnight as 24 under h23.
    hour: out.hour === 24 ? 0 : out.hour,
    minute: out.minute,
    second: out.second,
  };
}

/** How far `timeZone` is ahead of UTC at `instant`, in milliseconds. */
export function zoneOffsetMs(instant: Date, timeZone: string): number {
  const w = wallParts(instant, timeZone);
  const asUtc = Date.UTC(
    w.year,
    w.month - 1,
    w.day,
    w.hour,
    w.minute,
    w.second
  );
  const wholeSeconds = Math.floor(instant.getTime() / 1000) * 1000;
  return asUtc - wholeSeconds;
}

/**
 * The instant at which the clock in `timeZone` reads the given wall time.
 *
 * Two awkward hours a year in a daylight-saving zone:
 *  - a time that never happens (2:30am on the night clocks go forward)
 *    lands just after the gap, at the same distance past it, which is
 *    what a person rebooking "2:30" that night would mean;
 *  - a time that happens twice (the hour repeated when clocks go back)
 *    takes the first of the two.
 */
const SAMPLE_MS = 2 * 86_400_000;

export function zonedWallTimeToInstant(
  timeZone: string,
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0
): Date {
  const naive = Date.UTC(year, month - 1, day, hour, minute, second);
  // Offset well before and well after this wall time; they differ only
  // across a daylight-saving change. Two days, because real offsets run
  // from -12h to +14h: half a day either side lands on the wrong side
  // of a change in Auckland (+13).
  const before = zoneOffsetMs(new Date(naive - SAMPLE_MS), timeZone);
  const after = zoneOffsetMs(new Date(naive + SAMPLE_MS), timeZone);
  const withBefore = naive - before;
  if (before === after) return new Date(withBefore);
  const withAfter = naive - after;
  const firstOk = zoneOffsetMs(new Date(withBefore), timeZone) === before;
  const secondOk = zoneOffsetMs(new Date(withAfter), timeZone) === after;
  if (firstOk && secondOk) return new Date(Math.min(withBefore, withAfter)); // repeated hour
  if (firstOk) return new Date(withBefore);
  if (secondOk) return new Date(withAfter);
  return new Date(withBefore); // skipped hour: same distance past the gap
}

/**
 * A datetime string as an instant. A string carrying its own "Z" or
 * offset is already unambiguous and is used as it stands; a bare
 * "YYYY-MM-DDTHH:mm[:ss]" (what <input type="datetime-local"> gives) is
 * read as wall time in `timeZone`.
 */
export function parseZonedLocalDateTime(value: string, timeZone: string): Date {
  if (/(Z|[+-]\d{2}:?\d{2})$/.test(value)) return new Date(value);
  const m = value.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/
  );
  if (!m)
    throw new Error(
      `Expected a "YYYY-MM-DDTHH:mm" datetime string, got: ${value}`
    );
  const [, y, mo, d, h, mi, s] = m;
  return zonedWallTimeToInstant(
    timeZone,
    Number(y),
    Number(mo),
    Number(d),
    Number(h),
    Number(mi),
    s ? Number(s) : 0
  );
}

/** An instant as the "YYYY-MM-DDTHH:mm" an <input type="datetime-local"> wants, in `timeZone`. */
export function zonedLocalInputValue(instant: Date, timeZone: string): string {
  const w = wallParts(instant, timeZone);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${w.year}-${pad(w.month)}-${pad(w.day)}T${pad(w.hour)}:${pad(w.minute)}`;
}

/** The calendar day at `instant` in `timeZone`, as "YYYY-MM-DD". */
export function zonedDateKey(instant: Date, timeZone: string): string {
  return dateTimeFormat("en-CA", {
    timeZone: safeTimeZone(timeZone),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
}

function shiftKey(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function startOfKey(key: string, timeZone: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return zonedWallTimeToInstant(timeZone, y, m, d, 0, 0, 0);
}

/**
 * The instants bounding a calendar day in `timeZone`, half-open: `start`
 * inclusive, `end` exclusive, ready for `gte(start) AND lt(end)`. A day
 * on which the clocks change is 23 or 25 hours long, and these say so.
 */
export function zonedDayBoundsForKey(
  dateKey: string,
  timeZone: string
): { start: Date; end: Date } {
  return {
    start: startOfKey(dateKey, timeZone),
    end: startOfKey(shiftKey(dateKey, 1), timeZone),
  };
}

/** The day in `timeZone` that contains `at`. */
export function zonedDayBounds(
  at: Date,
  timeZone: string
): { start: Date; end: Date } {
  return zonedDayBoundsForKey(zonedDateKey(at, timeZone), timeZone);
}

/** The last second of a day, for the inclusive ranges reports use. */
function endOfKeyInclusive(key: string, timeZone: string): Date {
  return new Date(startOfKey(shiftKey(key, 1), timeZone).getTime() - 1000);
}

export type CalendarPeriod = "week" | "month" | "year";

/**
 * "This week / month / year" in `timeZone`, from the start of the period
 * to the end of today. Weeks start Monday.
 */
export function zonedCalendarPeriod(
  period: CalendarPeriod,
  now: Date,
  timeZone: string
): { from: Date; to: Date } {
  const todayKey = zonedDateKey(now, timeZone);
  const to = endOfKeyInclusive(todayKey, timeZone);
  if (period === "year")
    return { from: startOfKey(`${todayKey.slice(0, 4)}-01-01`, timeZone), to };
  if (period === "month")
    return { from: startOfKey(`${todayKey.slice(0, 7)}-01`, timeZone), to };
  const [y, m, d] = todayKey.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return {
    from: startOfKey(shiftKey(todayKey, -((dow + 6) % 7)), timeZone),
    to,
  };
}

/** Two typed days, both inclusive, swapped if reversed; a bad key means today. */
export function zonedExplicitRange(
  fromKey: string,
  toKey: string,
  timeZone: string,
  now: Date = new Date()
): { from: Date; to: Date } {
  const valid = (k: string) => /^\d{4}-\d{2}-\d{2}$/.test(k);
  const today = zonedDateKey(now, timeZone);
  const a = valid(fromKey) ? fromKey : today;
  const b = valid(toKey) ? toKey : today;
  const [lo, hi] = a <= b ? [a, b] : [b, a];
  return {
    from: startOfKey(lo, timeZone),
    to: endOfKeyInclusive(hi, timeZone),
  };
}

/** The last `days` days up to and including today, in `timeZone`. */
export function zonedRangeForDays(
  days: number,
  now: Date,
  timeZone: string
): { from: Date; to: Date } {
  const todayKey = zonedDateKey(now, timeZone);
  return {
    from: startOfKey(shiftKey(todayKey, -days), timeZone),
    to: endOfKeyInclusive(todayKey, timeZone),
  };
}

/**
 * `from` plus n calendar months in `timeZone`, clamped to the end of the
 * month (31 January + 1 month = 28 February), keeping the wall-clock time.
 */
export function addZonedMonths(
  from: Date,
  months: number,
  timeZone: string
): Date {
  const w = wallParts(from, timeZone);
  const targetMonth0 = w.month - 1 + months;
  const lastDay = new Date(Date.UTC(w.year, targetMonth0 + 1, 0)).getUTCDate();
  const target = new Date(Date.UTC(w.year, targetMonth0, 1));
  const ms = from.getTime() % 1000;
  return new Date(
    zonedWallTimeToInstant(
      timeZone,
      target.getUTCFullYear(),
      target.getUTCMonth() + 1,
      Math.min(w.day, lastDay),
      w.hour,
      w.minute,
      w.second
    ).getTime() + (ms < 0 ? ms + 1000 : ms)
  );
}
