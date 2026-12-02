/**
 * Which bookings the client portal loads (02/12/2026).
 *
 * The portal used to load a client's 30 latest-dated bookings, cancelled
 * ones included. A client booked far ahead has more than 30 future rows,
 * and moving a booking leaves the old one behind as cancelled, so the
 * 30 were all in the future and the SOONEST bookings fell off the end.
 * One client's dog showed 16 February as her next groom while she was
 * booked for 5 January; five clients were affected, 339 live bookings.
 *
 * Now every upcoming booking that is still going ahead is loaded, and the
 * 30 most recent of everything else (history, cancellations) beside it.
 */

/** A booking still going ahead. Cancelled and no-show ones are history. */
export function isLiveUpcoming(
  row: { scheduledStart: Date | string; status: string | null; workflowState: string | null },
  now: Date,
): boolean {
  return new Date(row.scheduledStart).getTime() >= now.getTime()
    && row.status !== "cancelled"
    && row.workflowState !== "cancelled"
    && row.workflowState !== "no_show";
}

/** Both lists as one, newest first, each booking once. */
export function mergePortalAppointments<T extends { id: number; scheduledStart: Date | string }>(
  upcoming: readonly T[],
  recent: readonly T[],
): T[] {
  const byId = new Map<number, T>();
  for (const row of [...upcoming, ...recent]) if (!byId.has(row.id)) byId.set(row.id, row);
  return Array.from(byId.values()).sort(
    (a, b) => new Date(b.scheduledStart).getTime() - new Date(a.scheduledStart).getTime() || b.id - a.id,
  );
}

/** How many history rows sit beside the upcoming ones. */
export const PORTAL_RECENT_LIMIT = 30;
/** A ceiling on upcoming rows, far above any real client (most is ~70). */
export const PORTAL_UPCOMING_LIMIT = 300;
