/**
 * How long a notice may stay on screen, at most.
 *
 * Sonner pauses a notice's countdown while the pointer rests on the stack
 * of notices. Ours sit top right, over the booking panel, which is where
 * staff are working, so in the salon the countdown was paused most of the
 * time and notices piled up until each was closed by hand (fix desk 0152,
 * Lauren, 08/12/2026: "those notifications dont dissapear. I have to close
 * each box").
 *
 * So every notice also gets a hard limit: its own duration plus a short
 * grace for the pause. After that it goes whether or not the pointer is on
 * it. The pause still works for the few seconds it is meant for.
 */

/** Sonner's own default, used when a notice names no duration. */
export const DEFAULT_TOAST_MS = 4000;

/** Extra time allowed for the hover pause before a notice is removed. */
export const HOVER_GRACE_MS = 4000;

export type ToastLike = {
  /** Sonner reads `duration || default`, so 0 and undefined both mean the default. */
  duration?: number;
  type?: string;
};

/**
 * Milliseconds until the notice must be gone, or null for no limit.
 *
 * No limit for a loading notice (it is replaced when the work finishes,
 * and the replacement gets its own limit) or one shown deliberately
 * forever (duration Infinity).
 */
export function toastHardLimitMs(toast: ToastLike): number | null {
  if (toast.type === "loading") return null;
  const duration = toast.duration || DEFAULT_TOAST_MS;
  if (!Number.isFinite(duration)) return null;
  return duration + HOVER_GRACE_MS;
}
