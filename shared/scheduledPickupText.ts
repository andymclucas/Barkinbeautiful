/**
 * Sending the "ready for pickup" text at a chosen time (fix desk 0189).
 *
 * Lauren, 22/12/2026: "girls have asked for a scheduled text for when the
 * dog is ready... the dog got finished way sooner then expected and don't
 * want the customer getting used to that so would like to had a schedule
 * text we can select a time minimum 2.5hours after drop off." Andy, the
 * same day: "Build 0189".
 *
 * Staff still choose to send it: the dialog that sends it now can instead
 * hold it until a time they pick. The earliest time offered is 2.5 hours
 * after the dog was dropped off. Brisbane has no daylight saving, so a
 * fixed +10:00 offset is the salon's clock all year.
 */
export const READY_TEXT_MIN_MINUTES_AFTER_DROP_OFF = 150;
/** Times are offered on the quarter hour. */
export const READY_TEXT_STEP_MINUTES = 15;
/** The last time offered: 6pm, after the salon's last collections. */
export const READY_TEXT_LATEST_MINUTES = 18 * 60;

const BRISBANE_OFFSET_MS = 10 * 60 * 60 * 1000;
const MINUTE = 60 * 1000;

/** Minutes past midnight in Brisbane, and the Brisbane day, for an instant. */
function brisbaneClock(at: Date): { dateKey: string; minutes: number } {
  const local = new Date(at.getTime() + BRISBANE_OFFSET_MS);
  return { dateKey: local.toISOString().slice(0, 10), minutes: local.getUTCHours() * 60 + local.getUTCMinutes() };
}

function brisbaneInstant(dateKey: string, minutes: number): Date {
  return new Date(Date.parse(`${dateKey}T00:00:00Z`) + minutes * MINUTE - BRISBANE_OFFSET_MS);
}

/**
 * When the dog was dropped off: the check-in time when staff recorded one,
 * otherwise the booked start. The diary time is the groom start, and a
 * client often arrives earlier, so a recorded check-in is the better clock.
 */
export function dropOffTime(input: { checkedInAt?: number | null; scheduledStart: Date | string }): Date {
  if (input.checkedInAt && Number.isFinite(Number(input.checkedInAt)) && Number(input.checkedInAt) > 0) {
    return new Date(Number(input.checkedInAt));
  }
  return new Date(input.scheduledStart);
}

/** The earliest the text may go: 2.5 hours after drop-off. */
export function earliestReadyTextAt(dropOff: Date): Date {
  return new Date(dropOff.getTime() + READY_TEXT_MIN_MINUTES_AFTER_DROP_OFF * MINUTE);
}

/**
 * The times the dialog offers, earliest first: every quarter hour from the
 * earliest allowed time (and at least five minutes from now) up to 6pm on
 * the drop-off day. Empty when that has all passed, in which case there is
 * nothing to hold the text for and the dialog only offers Send now.
 */
export function readyTextSendTimes(input: { dropOff: Date; now: Date }): Date[] {
  const earliest = Math.max(earliestReadyTextAt(input.dropOff).getTime(), input.now.getTime() + 5 * MINUTE);
  const day = brisbaneClock(input.dropOff).dateKey;
  const from = brisbaneClock(new Date(earliest));
  if (from.dateKey !== day) return [];
  const first = Math.ceil(from.minutes / READY_TEXT_STEP_MINUTES) * READY_TEXT_STEP_MINUTES;
  const out: Date[] = [];
  for (let m = first; m <= READY_TEXT_LATEST_MINUTES; m += READY_TEXT_STEP_MINUTES) out.push(brisbaneInstant(day, m));
  return out;
}

/** Why a chosen time is refused, or null when it is fine. Checked on the server. */
export function readyTextSendAtProblem(input: { sendAt: Date; dropOff: Date; now: Date }): string | null {
  const t = input.sendAt.getTime();
  if (!Number.isFinite(t)) return "Choose a time to send the text.";
  if (t < earliestReadyTextAt(input.dropOff).getTime()) return "The text can go no earlier than 2.5 hours after drop-off.";
  if (t <= input.now.getTime()) return "That time has passed. Send it now instead.";
  const at = brisbaneClock(input.sendAt);
  if (at.dateKey !== brisbaneClock(input.dropOff).dateKey || at.minutes > READY_TEXT_LATEST_MINUTES) {
    return "Choose a time before 6pm today.";
  }
  return null;
}

/**
 * At the chosen time, is the held text still worth sending? Not when the
 * owner has already collected (a dog marked out), because "come and pick
 * them up" after they have is the confusing text this is meant to avoid.
 */
export function heldTextStillWanted(states: readonly string[]): boolean {
  return !states.some((s) => s === "complete");
}

/** "1:30pm", Brisbane time, for the dialog and the toast. */
export function formatReadyTextTime(at: Date): string {
  const { minutes } = brisbaneClock(at);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const h12 = ((h + 11) % 12) + 1;
  return `${h12}:${String(m).padStart(2, "0")}${h < 12 ? "am" : "pm"}`;
}
