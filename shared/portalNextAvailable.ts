/**
 * "Next available" for a client booking in the portal.
 *
 * Andy, 24/11/2026: "Add in a 'book next available' date button so clients
 * don't have to try and find the right day." Even with drop-offs spaced 30
 * minutes apart (shared/clientBookingBuffer.ts) a full groom is
 * free on only a few days a month, and clicking through a calendar to find
 * them is not something a client will do.
 *
 * The search runs on the server, a day at a time, and has to stay cheap on
 * the database: one query loads a day's bookings for every groomer, these
 * pure functions rule out every time that is not clear, and only the times
 * left are given the full capacity check (leave, daily caps, large dogs,
 * bath stations). It stops at the first time that passes.
 */
import { buildOnlineBookingSlotStarts } from "./onlineBookingSlots";
import { isClearOfBookings, type BookedWindow } from "./clientBookingBuffer";

/**
 * How far ahead "Next available" looks before giving up: 90 days, the same
 * as the portal's date picker (ticket 0195). It was eight weeks, so a
 * family whose first shared time was nine weeks out was told there was
 * nothing, while the picker would have let them choose that very day.
 */
export const NEXT_AVAILABLE_SEARCH_DAYS = 90;

/** The search window as the client is told it, e.g. "3 months". */
export const NEXT_AVAILABLE_SEARCH_LABEL = "3 months";

/** Brisbane calendar days from `fromDateKey` (inclusive), as YYYY-MM-DD. */
export function searchDayKeys(fromDateKey: string, days: number = NEXT_AVAILABLE_SEARCH_DAYS): string[] {
  const [y, m, d] = fromDateKey.split("-").map(Number);
  if (!y || !m || !d) return [];
  const out: string[] = [];
  for (let i = 0; i < days; i++) {
    const day = new Date(Date.UTC(y, m - 1, d + i));
    out.push(day.toISOString().slice(0, 10));
  }
  return out;
}

export type Candidate = { scheduledStart: Date; staffId: number };

/**
 * The times on one day that are clear of every booking for at least one
 * groomer, earliest first, each paired with the first groomer it is clear
 * for. Closed days give nothing (the slot builder knows Sat, Sun, Mon).
 */
export function clearCandidatesOnDay(input: {
  dateKey: string;
  durationMinutes: number;
  groomerIds: readonly number[];
  bookingsByGroomer: ReadonlyMap<number, readonly BookedWindow[]>;
  /** Nothing earlier than this, for the salon's notice period. */
  notBefore: Date;
}): Candidate[] {
  const starts = buildOnlineBookingSlotStarts(input.dateKey, input.durationMinutes);
  const out: Candidate[] = [];
  for (const scheduledStart of starts) {
    if (scheduledStart.getTime() < input.notBefore.getTime()) continue;
    for (const staffId of input.groomerIds) {
      if (isClearOfBookings(input.bookingsByGroomer.get(staffId) ?? [], scheduledStart)) {
        out.push({ scheduledStart, staffId });
      }
    }
  }
  return out;
}

/**
 * How far a refusal from the capacity check reaches. Most refusals are
 * about one time ("time"); some rule a groomer out for the whole day
 * (their daily cap is reached, they don't do this service or this size);
 * some rule the whole day out for everyone (closed online).
 */
export type RefusalScope = "time" | "groomerDay" | "day";

export type CandidateVerdict = { available: true } | { available: false; scope?: RefusalScope };

/**
 * The first candidate on one day that passes `check`, trying EVERY clear
 * time rather than the first dozen (ticket 0195).
 *
 * The search used to give up on a day after 12 candidates. Clear times
 * come as every time x every groomer, so on a busy day the first 12 were
 * all 8 and 8:30am across six groomers, each refused for its daily cap,
 * and an 11am the slot list happily offered was never looked at. A
 * client pressing "Book next available" was told nothing was free.
 *
 * Kept cheap by not asking twice what is already known: once a groomer is
 * ruled out for the day their remaining times are skipped, and once the
 * day is ruled out for everyone the day ends.
 */
export async function firstPassingCandidate<C extends Candidate>(
  candidates: readonly C[],
  check: (candidate: C) => Promise<CandidateVerdict>,
): Promise<C | null> {
  const outForTheDay = new Set<number>();
  for (const candidate of candidates) {
    if (outForTheDay.has(candidate.staffId)) continue;
    const verdict = await check(candidate);
    if (verdict.available) return candidate;
    if (verdict.scope === "day") return null;
    if (verdict.scope === "groomerDay") outForTheDay.add(candidate.staffId);
  }
  return null;
}

/** Each drop-off time once, earliest first, from a day's clear candidates. */
export function distinctDropOffs(candidates: readonly Candidate[]): Date[] {
  const seen = new Set<number>();
  const out: Date[] = [];
  for (const { scheduledStart } of candidates) {
    if (seen.has(scheduledStart.getTime())) continue;
    seen.add(scheduledStart.getTime());
    out.push(scheduledStart);
  }
  return out;
}
