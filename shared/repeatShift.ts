/**
 * Moving the rest of a repeat along with the visit being edited.
 *
 * Lauren, 15/12/2026 (fix desk 0169): "I need to change the future
 * reoccurring's to Tuesdays, it was just on the Friday this time cause of
 * Australia Day, How do I do that??" A repeat's later visits could be
 * changed together for how they are paid, but not for when they are.
 *
 * So when a visit in a repeat is moved, staff can tick "also move the
 * later visits", and every later visit that has not happened yet moves by
 * the SAME amount: Friday to Tuesday moves each later Friday to its
 * Tuesday, and a time change moves with it. Brisbane has no daylight
 * saving, so a fixed shift keeps every visit on the same wall-clock time.
 *
 * The later visits move quietly. The visit being edited follows the usual
 * "text the client?" question; nothing extra is sent for the rest, because
 * a run of reschedule texts for one change would read as spam (and adding
 * automated texts is Andy's call, shared/automatedSms.ts).
 */
import { parseBrisbaneLocalDateTime } from "./localDateTime";

/** Only visits still to come move: never one at the salon, done, cancelled or a no-show. */
export const REPEAT_SHIFT_STATES = ["scheduled"] as const;

/** How far the edited visit moved, in ms. 0 when it did not move or the input is unreadable. */
export function repeatShiftMs(previousStart: Date | string | number, newStartLocal: string): number {
  const before = new Date(previousStart).getTime();
  if (!Number.isFinite(before)) return 0;
  let after: number;
  try {
    after = parseBrisbaneLocalDateTime(newStartLocal).getTime();
  } catch {
    return 0;
  }
  return Number.isFinite(after) ? after - before : 0;
}

/** A later visit moved by the same amount, keeping its own length. */
export function shiftedVisit(
  visit: { scheduledStart: Date | string; scheduledEnd: Date | string },
  shiftMs: number,
): { scheduledStart: Date; scheduledEnd: Date } {
  return {
    scheduledStart: new Date(new Date(visit.scheduledStart).getTime() + shiftMs),
    scheduledEnd: new Date(new Date(visit.scheduledEnd).getTime() + shiftMs),
  };
}

/** What the tick box says it will do. */
export function repeatShiftHint(shiftMs: number): string {
  if (!shiftMs) return "";
  const days = Math.round(shiftMs / 86_400_000);
  const mins = Math.round((shiftMs - days * 86_400_000) / 60_000);
  const parts: string[] = [];
  if (days) parts.push(`${Math.abs(days)} day${Math.abs(days) === 1 ? "" : "s"} ${days > 0 ? "later" : "earlier"}`);
  if (mins) {
    const h = Math.floor(Math.abs(mins) / 60);
    const m = Math.abs(mins) % 60;
    const amount = [h ? `${h} hr` : "", m ? `${m} min` : ""].filter(Boolean).join(" ");
    parts.push(`${amount} ${mins > 0 ? "later" : "earlier"}`);
  }
  return `Each visit still to come moves ${parts.join(" and ")}. Clients aren't texted about the later visits.`;
}
