/**
 * Clients whose run of bookings is about to end.
 *
 * Lauren, 21/11/2026 (ticket 0058): "once the bookings have finished with
 * the ones brought over from MoeGo they will drop off the radar. Most
 * people will be on memberships so theirs needs to be reoccurring. The
 * other reoccurring people have old dogs or they don't fit into a
 * membership plan but we honour their booking schedule."
 *
 * The import brought each standing schedule across as a fixed run of
 * dates. When the last one passes, nothing in Groomigo notices: the
 * lapsed report only fires once the dog is already overdue with nothing
 * booked. This is the warning before that — a dog with a standing
 * schedule whose LAST booked visit falls inside the window.
 *
 * What counts as a standing schedule, measured on the live book on
 * 09/12/2026 (a first cut that took any dog with a rhythm listed 210 dogs
 * in six weeks, most of them clients who simply rebook at checkout):
 *
 * - a live membership;
 * - a repeat series made in Groomigo (recurringGroupId); or
 * - a last booking made well AHEAD — more than one of the dog's own gaps
 *   plus a fortnight before its date, or eight weeks when the dog has no
 *   rhythm yet. That is what a run of advance bookings looks like,
 *   MoeGo's imported runs included (made in August for December).
 *
 * Not listed: the client who rebooks at each visit (their next booking
 * was made at the last one, one gap ahead) and the casual one-off.
 * Running out is the normal state for both.
 */
export type FutureBooking = {
  petId: number;
  appointmentId: number;
  scheduledStart: Date | string;
  /** When the booking was made. */
  createdAt?: Date | string | null;
  /** Set on bookings made as a Groomigo repeat series. */
  recurringGroupId?: string | null;
};

export type LastBooking = {
  appointmentId: number;
  scheduledStart: Date;
  createdAt: Date | null;
  inSeries: boolean;
  /** How many bookings this dog has from today on. */
  futureCount: number;
};

/** The latest booking per dog, and how many there are. */
export function lastBookingByPet(
  bookings: readonly FutureBooking[]
): Map<number, LastBooking> {
  const byPet = new Map<number, LastBooking>();
  for (const b of bookings) {
    const when = new Date(b.scheduledStart);
    if (!Number.isFinite(when.getTime())) continue;
    const created = b.createdAt ? new Date(b.createdAt) : null;
    const createdAt =
      created && Number.isFinite(created.getTime()) ? created : null;
    const seen = byPet.get(b.petId);
    if (!seen) {
      byPet.set(b.petId, {
        appointmentId: b.appointmentId,
        scheduledStart: when,
        createdAt,
        inSeries: !!b.recurringGroupId,
        futureCount: 1,
      });
      continue;
    }
    seen.futureCount += 1;
    if (when.getTime() > seen.scheduledStart.getTime()) {
      seen.appointmentId = b.appointmentId;
      seen.scheduledStart = when;
      seen.createdAt = createdAt;
      seen.inSeries = !!b.recurringGroupId;
    }
  }
  return byPet;
}

export const RUNNING_OUT_WINDOW_WEEKS = [4, 6, 8] as const;
export const RUNNING_OUT_DEFAULT_WEEKS = 6;

export type RunningOutRow = {
  petId: number;
  appointmentId: number;
  lastDayKey: string;
  futureCount: number;
  usualGapWeeks: number | null;
  onMembership: boolean;
  inSeries: boolean;
  /** Whole days from today to the last booking. */
  daysLeft: number;
};

/** Days ahead a booking must have been made to count as part of a run. */
export const NO_RHYTHM_LEAD_DAYS = 56;
const RHYTHM_SLACK_DAYS = 14;

export function isStandingSchedule(
  last: LastBooking,
  usualGapWeeks: number | null,
  onMembership: boolean
): boolean {
  if (onMembership || last.inSeries) return true;
  if (!last.createdAt) return false;
  const leadDays =
    (last.scheduledStart.getTime() - last.createdAt.getTime()) / 86_400_000;
  const threshold =
    usualGapWeeks && usualGapWeeks > 0
      ? usualGapWeeks * 7 + RHYTHM_SLACK_DAYS
      : NO_RHYTHM_LEAD_DAYS;
  return leadDays > threshold;
}

function daysBetween(fromKey: string, toKey: string): number {
  const [fy, fm, fd] = fromKey.split("-").map(Number);
  const [ty, tm, td] = toKey.split("-").map(Number);
  return Math.round(
    (Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000
  );
}

export function runningOutSoon(input: {
  lastByPet: ReadonlyMap<number, LastBooking>;
  usualGapByPet: ReadonlyMap<number, number | null>;
  memberPetIds: ReadonlySet<number>;
  todayKey: string;
  windowWeeks: number;
  toDayKey: (instant: Date) => string;
}): RunningOutRow[] {
  const rows: RunningOutRow[] = [];
  for (const [petId, last] of input.lastByPet) {
    const onMembership = input.memberPetIds.has(petId);
    const usualGapWeeks = input.usualGapByPet.get(petId) ?? null;
    if (!isStandingSchedule(last, usualGapWeeks, onMembership)) continue;
    const lastDayKey = input.toDayKey(last.scheduledStart);
    const daysLeft = daysBetween(input.todayKey, lastDayKey);
    if (daysLeft < 0 || daysLeft > input.windowWeeks * 7) continue;
    rows.push({
      petId,
      appointmentId: last.appointmentId,
      lastDayKey,
      futureCount: last.futureCount,
      usualGapWeeks,
      onMembership,
      inSeries: last.inSeries,
      daysLeft,
    });
  }
  // Soonest to run out first; members ahead on the same day, since
  // they are paying for visits that are not booked.
  return rows.sort(
    (a, b) =>
      a.daysLeft - b.daysLeft || Number(b.onMembership) - Number(a.onMembership)
  );
}
