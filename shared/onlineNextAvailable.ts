/**
 * "Next available" on the public online booking page.
 *
 * Andy, 26/11/2026: "With the online booking system, build in a 'next
 * available' button so people don't have to guess what day if they don't
 * know when the next appointment is going to be."
 *
 * The portal got the same button two days earlier
 * (shared/portalNextAvailable.ts), and the day-by-day search is shared
 * with it on the server. What differs here is who is searched: a stranger
 * on the public page may not have picked a groomer yet, so the search
 * covers every groomer who takes online bookings for that service and the
 * answer picks one for them.
 */

export type OnlineGroomer = {
  id: number;
  /** `staff.onlineServices`: a JSON array of service types, or null. */
  services: string | null;
};

/**
 * Does this groomer take the service online?
 *
 * The same reading the capacity check gives `staff.onlineServices`: null,
 * an empty list, or JSON that will not parse all mean "no restriction".
 * Kept identical on purpose, so the search never spends its checks on a
 * groomer the capacity check would refuse every time.
 */
export function groomerOffersOnlineService(services: string | null | undefined, serviceType: string): boolean {
  if (!services) return true;
  try {
    const allowed: unknown = JSON.parse(services);
    if (!Array.isArray(allowed) || allowed.length === 0) return true;
    return allowed.includes(serviceType);
  } catch {
    return true;
  }
}

/**
 * The groomers to search, in the order given.
 *
 * With a groomer chosen, only that groomer, and only if they are on the
 * online list and take the service; a stale or made-up id searches nobody
 * rather than everybody. With none chosen, everyone who takes the service.
 */
export function groomersToSearch(
  groomers: readonly OnlineGroomer[],
  serviceType: string,
  chosenStaffId: number | null | undefined,
): number[] {
  return groomers
    .filter((groomer) => (chosenStaffId ? groomer.id === chosenStaffId : true))
    .filter((groomer) => groomerOffersOnlineService(groomer.services, serviceType))
    .map((groomer) => groomer.id);
}

/**
 * "No preferred groomer" (Andy, 26/11/2026: "if people are new, or don't
 * mind, they can just try and take the next available appointment").
 *
 * The time list for that choice shows each time once, however many
 * groomers are free then. This groups the clear (time, groomer) pairs by
 * time, earliest first, keeping the groomers in the order given, so the
 * caller can give each time to the first groomer who passes the full
 * capacity check.
 */
export function groomersByStart(
  candidates: readonly { scheduledStart: Date; staffId: number }[],
): Array<{ scheduledStart: Date; staffIds: number[] }> {
  const byTime = new Map<number, { scheduledStart: Date; staffIds: number[] }>();
  for (const candidate of candidates) {
    const key = candidate.scheduledStart.getTime();
    const entry = byTime.get(key) ?? { scheduledStart: candidate.scheduledStart, staffIds: [] };
    if (!entry.staffIds.includes(candidate.staffId)) entry.staffIds.push(candidate.staffId);
    byTime.set(key, entry);
  }
  return [...byTime.values()].sort((a, b) => a.scheduledStart.getTime() - b.scheduledStart.getTime());
}

/**
 * Whose turn it is when several groomers are free at the same time.
 *
 * Andy, 29/11/2026: "Share new clients around instead of Ash first". Until
 * then the first on the page's list won every tie, and the list is in
 * name order, so Ash was offered every new client she had room for.
 *
 * Two rules, in order:
 *
 * 1. Whoever has the fewest dogs in the diary that day goes first, so a
 *    new client fills the lightest day rather than the first name.
 * 2. Level on that, the turn rotates through `allGroomerIds` by the time
 *    itself: each half hour starts one groomer further along. Most days
 *    weeks out are level (nobody booked yet), so without this rule Ash
 *    would still win nearly all of them.
 *
 * The answer depends only on the time and the day's diary, never on
 * chance or on who asks. That is deliberate: the page lists a time "with
 * Brooke" and then books it with Brooke, and "Find next available" has to
 * name the same groomer the list does.
 */
export function shareAmongGroomers(input: {
  /** The groomers free at this time. */
  staffIds: readonly number[];
  scheduledStart: Date;
  /** Every groomer in the search, in the page's order: the rotation. */
  allGroomerIds: readonly number[];
  /** Bookings each groomer already has that day; missing means none. */
  dayBookingCounts: ReadonlyMap<number, number>;
}): number[] {
  const size = input.allGroomerIds.length;
  const halfHour = Math.floor(input.scheduledStart.getTime() / 1_800_000);
  const turn = (staffId: number) => {
    const position = input.allGroomerIds.indexOf(staffId);
    if (position < 0 || size === 0) return size; // not in the rotation: last
    return (((position - halfHour) % size) + size) % size;
  };
  return [...input.staffIds].sort((a, b) => {
    const load = (input.dayBookingCounts.get(a) ?? 0) - (input.dayBookingCounts.get(b) ?? 0);
    return load !== 0 ? load : turn(a) - turn(b);
  });
}
