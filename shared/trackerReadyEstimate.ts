/**
 * What the owner's Pet Tracker says about when their dog will be ready.
 *
 * Lauren, 01/12/2026 (ticket 0115): "When it gets to grooming can we give
 * the estimation of 45min to finish time? (I know the grooming slot on the
 * calendar is 1 hour per dog but they stay 3-4 hours)". Andy said yes.
 *
 * So once a dog is on the grooming table the tracker counts down from 45
 * minutes after the groom started. Before grooming nothing is promised: the
 * calendar slot says nothing about a dog's whole stay. A pickup time a
 * person typed in still wins, at any stage, because they know that dog.
 */

export const GROOMING_MINUTES_TO_FINISH = 45;

export type TrackerReadyEstimate =
  /** A time somebody set by hand. */
  | { kind: "set"; at: Date }
  /** Counting down from the groom's start. */
  | { kind: "grooming"; at: Date; minutesLeft: number }
  /** Past the 45 minutes and still grooming. */
  | { kind: "nearly-done" }
  | null;

export function trackerReadyEstimate(input: {
  workflowState: string | null | undefined;
  estimatedPickupAt: Date | string | null | undefined;
  /** Epoch milliseconds, as the appointment row stores them. */
  groomingStartedAt: number | null | undefined;
  stageStartedAt: number | null | undefined;
  now: Date;
}): TrackerReadyEstimate {
  const state = input.workflowState ?? "";
  if (state === "complete" || state === "cancelled" || state === "no_show" || state === "ready") return null;

  if (input.estimatedPickupAt) {
    const at = new Date(input.estimatedPickupAt);
    if (Number.isFinite(at.getTime())) return { kind: "set", at };
  }

  if (state !== "grooming") return null;
  const started = Number(input.groomingStartedAt ?? input.stageStartedAt ?? NaN);
  const startMs = Number.isFinite(started) && started > 0 ? started : input.now.getTime();
  const at = new Date(startMs + GROOMING_MINUTES_TO_FINISH * 60000);
  const msLeft = at.getTime() - input.now.getTime();
  if (msLeft <= 0) return { kind: "nearly-done" };
  // Rounded up to the next 5 minutes, so it never reads as sooner than it is.
  const minutesLeft = Math.max(5, Math.ceil(msLeft / 60000 / 5) * 5);
  return { kind: "grooming", at, minutesLeft };
}
