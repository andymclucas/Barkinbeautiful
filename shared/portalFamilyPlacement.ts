/**
 * Where each dog goes when a client books several of their dogs together
 * in the portal (ticket 0111, Lauren 30/11/2026: "It won't let me select
 * both dogs").
 *
 * Andy, 01/12/2026, chose "whichever fits": every dog is dropped off at
 * the chosen time, and since 21/12/2026 every dog's booking starts then
 * too (alignToDropOff below). The first dog takes the first groomer with room. Each
 * later dog takes another groomer free at that same time if there is one,
 * otherwise it follows straight on after a dog already placed, with that
 * dog's groomer.
 *
 * A client-made booking normally leaves a groomer 30 minutes clear either
 * side (shared/clientBookingBuffer.ts). That gap is for strangers' bookings
 * landing on each other; between a family's own dogs a follow-on starts
 * the moment the previous dog finishes. The caller's `check` applies the
 * real capacity rules against the diary; this decides only the order of
 * the attempts, so it is the same greedy search on the slot list, the
 * next-available button and the booking itself.
 */

import { dateTimeFormat } from "./intlCache";
import { brisbaneDateKey } from "./localDateTime";

export type FamilyDog = { petId: number; serviceType: string; durationMinutes: number };

export type FamilyPlacement = {
  petId: number;
  serviceType: string;
  staffId: number;
  scheduledStart: Date;
  scheduledEnd: Date;
};

export type PlacementCheck = (attempt: {
  dog: FamilyDog;
  staffId: number;
  scheduledStart: Date;
  /** The family's dogs placed so far, which the diary does not hold yet. */
  placed: readonly FamilyPlacement[];
  /** True when this dog follows on after another, not at the drop-off time. */
  followOn: boolean;
}) => Promise<Date | null>;

function overlaps(a: { scheduledStart: Date; scheduledEnd: Date }, start: Date, end: Date): boolean {
  return a.scheduledStart.getTime() < end.getTime() && start.getTime() < a.scheduledEnd.getTime();
}

/**
 * The family's placements at this drop-off time, or null when the dogs do
 * not all fit. Dogs are placed in the order given; nothing backtracks, so
 * the cost stays a handful of checks per time.
 */
export async function planFamilyPlacement(input: {
  dogs: readonly FamilyDog[];
  dropOff: Date;
  groomerIds: readonly number[];
  check: PlacementCheck;
}): Promise<FamilyPlacement[] | null> {
  if (input.dogs.length === 0 || input.groomerIds.length === 0) return null;
  const placed: FamilyPlacement[] = [];

  for (const [index, dog] of input.dogs.entries()) {
    let placement: FamilyPlacement | null = null;
    const end = new Date(input.dropOff.getTime() + dog.durationMinutes * 60000);

    // At the drop-off time, with a groomer not already busy with this family then.
    for (const staffId of input.groomerIds) {
      if (placed.some((p) => p.staffId === staffId && overlaps(p, input.dropOff, end))) continue;
      const scheduledEnd = await input.check({ dog, staffId, scheduledStart: input.dropOff, placed, followOn: false });
      if (scheduledEnd) {
        placement = { petId: dog.petId, serviceType: dog.serviceType, staffId, scheduledStart: input.dropOff, scheduledEnd };
        break;
      }
    }

    // Otherwise straight after a dog already placed, earliest finish first.
    if (!placement && index > 0) {
      const lastByGroomer = new Map<number, FamilyPlacement>();
      for (const p of placed) {
        const last = lastByGroomer.get(p.staffId);
        if (!last || p.scheduledEnd.getTime() > last.scheduledEnd.getTime()) lastByGroomer.set(p.staffId, p);
      }
      const afters = Array.from(lastByGroomer.values()).sort((a, b) => a.scheduledEnd.getTime() - b.scheduledEnd.getTime());
      for (const after of afters) {
        const scheduledStart = after.scheduledEnd;
        const scheduledEnd = await input.check({ dog, staffId: after.staffId, scheduledStart, placed, followOn: true });
        if (scheduledEnd) {
          placement = { petId: dog.petId, serviceType: dog.serviceType, staffId: after.staffId, scheduledStart, scheduledEnd };
          break;
        }
      }
    }

    if (!placement) return null;
    placed.push(placement);
  }
  return placed;
}

/**
 * Every dog's booking starts at the drop-off time (Andy, 21/12/2026: "We
 * will assume that drop off time will be the same, so just make the times
 * the same and the salon can adjust these themselves in-house").
 *
 * The plan above still decides who grooms which dog and checks the room,
 * so a follow-on dog is only offered where its groomer genuinely has the
 * time. Its booking keeps the END the plan gave it: the groomer stays held
 * until the follow-on would have finished, so no other client is booked
 * into that gap online. Staff shorten it on the day.
 */
export function alignToDropOff(plan: readonly FamilyPlacement[], dropOff: Date): FamilyPlacement[] {
  return plan.map((p) => (p.scheduledStart.getTime() === dropOff.getTime() ? p : { ...p, scheduledStart: new Date(dropOff.getTime()) }));
}

/**
 * Whether a family dog placed earlier collides with this attempt on the
 * same groomer. No 30-minute buffer between the family's own dogs.
 */
export function collidesWithFamily(
  placed: readonly FamilyPlacement[],
  staffId: number,
  scheduledStart: Date,
  scheduledEnd: Date,
): boolean {
  return placed.some((p) => p.staffId === staffId && overlaps(p, scheduledStart, scheduledEnd));
}

/** The dogs a portal booking request names, from either the old or new shape. */
export function portalBookingDogs(input: {
  petId?: number;
  serviceType?: string;
  dogs?: ReadonlyArray<{ petId: number; serviceType: string }>;
}): Array<{ petId: number; serviceType: string }> {
  const list = input.dogs && input.dogs.length > 0
    ? input.dogs.map((d) => ({ petId: d.petId, serviceType: d.serviceType }))
    : input.petId && input.serviceType
      ? [{ petId: input.petId, serviceType: input.serviceType }]
      : [];
  const seen = new Set<number>();
  return list.filter((d) => (seen.has(d.petId) ? false : (seen.add(d.petId), true)));
}

/**
 * The estimated total for the dogs on screen: each dog's price plus the
 * extras. Null when any dog's price is unknown ("price on the day"), so the
 * screen never shows a partial figure as the total. A member's covered
 * groom counts as $0.
 */
export function portalBookingTotal(
  dogs: ReadonlyArray<{ price: string | null | undefined; member: boolean }>,
  extras: ReadonlyArray<{ price: string }>,
): number | null {
  if (dogs.length === 0) return null;
  let total = 0;
  for (const dog of dogs) {
    if (dog.member) continue;
    if (dog.price === null || dog.price === undefined) return null;
    total += Number(dog.price);
  }
  return total + extras.reduce((sum, a) => sum + Number(a.price), 0);
}

/**
 * Does a follow-on dog finish inside the salon's day? Same Brisbane date as
 * its drop-off and done by the 5pm close (ONLINE_BOOKING_CLOSE_MINUTES).
 * A drop-off time was already checked against the offered starts; a
 * follow-on's own start is not, so its END is what keeps it in hours.
 */
export function followOnFitsSalonDay(dropOff: Date, scheduledEnd: Date, closeMinutes: number): boolean {
  const day = (d: Date) => brisbaneDateKey(d);
  if (day(dropOff) !== day(scheduledEnd)) return false;
  const parts = dateTimeFormat("en-AU", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Australia/Brisbane" }).formatToParts(scheduledEnd);
  const minutes = Number(parts.find((p) => p.type === "hour")?.value ?? 0) * 60 + Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return minutes <= closeMinutes;
}
