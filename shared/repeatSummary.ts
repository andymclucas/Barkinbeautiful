/**
 * What a repeat looks like from one of its visits.
 *
 * Lauren, 15/12/2026 (fix desk 0170): "if they are on a reoccurring can
 * the box stayed ticked?" The "Recurring appt" box MAKES a repeat, so it
 * was always unticked, and on a visit already in a repeat that read as
 * "not recurring". Edit appointment now says "Part of a repeat" there,
 * with how often and how many visits are left, worked out from the
 * repeat's own visits (the cadence is not stored anywhere).
 */
import { brisbaneDateKey } from "./localDateTime";

const WEEK_MS = 7 * 86_400_000;
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export type RepeatSummary = {
  /** Visits after this one still in the diary. */
  toCome: number;
  /** The commonest gap between visits, in whole weeks; null with one visit. */
  everyWeeks: number | null;
  /** The last visit's Brisbane date key. */
  lastKey: string;
};

export function summariseRepeat(
  visitStarts: ReadonlyArray<Date | string>,
  thisStart: Date | string,
): RepeatSummary | null {
  const times = visitStarts.map(v => new Date(v).getTime()).filter(Number.isFinite).sort((a, b) => a - b);
  if (times.length === 0) return null;
  const anchor = new Date(thisStart).getTime();
  const counts = new Map<number, number>();
  for (let i = 1; i < times.length; i += 1) {
    const weeks = Math.round((times[i] - times[i - 1]) / WEEK_MS);
    if (weeks > 0) counts.set(weeks, (counts.get(weeks) ?? 0) + 1);
  }
  let everyWeeks: number | null = null;
  let best = 0;
  for (const [weeks, n] of counts) {
    if (n > best || (n === best && everyWeeks !== null && weeks < everyWeeks)) { everyWeeks = weeks; best = n; }
  }
  return {
    toCome: times.filter(t => t > anchor).length,
    everyWeeks,
    lastKey: brisbaneDateKey(new Date(times[times.length - 1])),
  };
}

/** "Every 6 weeks · 7 more visits, the last on Fri 31 Dec 2027" */
export function repeatSummaryLine(summary: RepeatSummary): string {
  const every = summary.everyWeeks ? `Every ${summary.everyWeeks === 1 ? "week" : `${summary.everyWeeks} weeks`}` : "";
  // Built by hand: toLocaleDateString's comma after the weekday differs
  // between browsers and Node.
  const d = new Date(`${summary.lastKey}T00:00:00Z`);
  const last = `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  const rest = summary.toCome === 0
    ? "This is the last visit"
    : `${summary.toCome} more visit${summary.toCome === 1 ? "" : "s"}, the last on ${last}`;
  return [every, rest].filter(Boolean).join(" · ");
}
