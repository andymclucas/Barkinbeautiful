import {
  dayIsBookable,
  freeSlotsOn,
  type DayAvailability,
  type NextSlotOptions,
} from "./nextAvailableSlot";

/**
 * What to offer when staff jump the rebook dialog weeks ahead.
 *
 * Lauren, 05/11/2026, having just taught Megs to invoice and rebook:
 * "We love that we can see if they have the next date but when then
 * when we jump weeks ahead.. it would be handy to only show timeslots
 * that are free for those dates. Is it possible? Like 10 weeks from
 * now.. time slots - 9am, 12pm, 12:30 or no time slots on that day.
 * Shows other alternative dates around that 10 week mark."
 *
 * Three answers, and the third is the one that makes it usable at the
 * counter with a client waiting:
 *
 *  - the times that are genuinely free on the day they jumped to;
 *  - when there are none, WHY — shut, full, or open with nothing that
 *    fits, because "the salon is closed that day" and "Charlotte is
 *    fully booked" lead a receptionist to completely different next
 *    sentences;
 *  - the nearest days either side that do have room, so the answer to
 *    "nothing on the 14th" is "the 13th or the 16th" rather than
 *    another search.
 *
 * All of it reads the same DayAvailability the next-available search
 * already builds, and the per-day rule is freeSlotsOn, so what the
 * dialog OFFERS and what the finder SUGGESTS cannot drift apart.
 */

export type DaySlots = {
  dateKey: string;
  /** Free start times in salon minutes, earliest first. */
  slots: number[];
};

/** Why the day they asked for has nothing. Null when it has something. */
export type NoSlotReason = "closed" | "atCapacity" | "noGaps" | "unknown";

export type SlotsAroundTarget = {
  target: DaySlots & { reason: NoSlotReason | null };
  /** Nearest days with room, closest to the target first. */
  alternatives: DaySlots[];
};

export type AroundTargetOptions = NextSlotOptions & {
  /** How many alternative days to offer. */
  maxAlternatives?: number;
  /** How far either side of the target still counts as "around" it. */
  maxDistanceDays?: number;
};

export const DEFAULT_MAX_ALTERNATIVES = 4;
export const DEFAULT_MAX_DISTANCE_DAYS = 14;

export function slotsAroundTarget(
  days: readonly DayAvailability[],
  targetDateKey: string,
  opts: AroundTargetOptions,
): SlotsAroundTarget {
  const maxAlternatives = opts.maxAlternatives ?? DEFAULT_MAX_ALTERNATIVES;
  const maxDistance = opts.maxDistanceDays ?? DEFAULT_MAX_DISTANCE_DAYS;

  const index = days.findIndex((d) => d.dateKey === targetDateKey);
  if (index === -1) {
    // The caller did not include the day it asked about. Say so rather
    // than reporting it closed, which would be a different and wrong
    // thing to tell a receptionist.
    return {
      target: { dateKey: targetDateKey, slots: [], reason: "unknown" },
      alternatives: [],
    };
  }

  const targetDay = days[index]!;
  const targetSlots = freeSlotsOn(targetDay, opts);
  const bookable = dayIsBookable(targetDay);
  const reason: NoSlotReason | null = targetSlots.length > 0
    ? null
    : bookable.reason ?? "noGaps";

  /*
   * Walk outward a day at a time, taking whichever side is nearer and
   * the earlier date when they are equally near. The tie-break is for
   * determinism, not a judgement about which is better — a day either
   * side of the target is equally good to a dog.
   */
  const alternatives: DaySlots[] = [];
  for (let distance = 1; distance <= maxDistance; distance += 1) {
    for (const at of [index - distance, index + distance]) {
      if (at < 0 || at >= days.length) continue;
      const day = days[at]!;
      const slots = freeSlotsOn(day, opts);
      if (slots.length === 0) continue;
      alternatives.push({ dateKey: day.dateKey, slots });
      if (alternatives.length >= maxAlternatives) {
        return { target: { dateKey: targetDay.dateKey, slots: targetSlots, reason }, alternatives };
      }
    }
  }

  return { target: { dateKey: targetDay.dateKey, slots: targetSlots, reason }, alternatives };
}

/** What to tell staff when the day they picked has nothing on it. */
export function describeNoSlotReason(reason: NoSlotReason): string {
  switch (reason) {
    case "closed":
      return "The salon is closed that day.";
    case "atCapacity":
      return "That day is fully booked.";
    case "noGaps":
      return "No gap long enough that day.";
    default:
      return "That day is outside the dates looked at.";
  }
}

/**
 * The rebook dialog's "Any groomer" view: who is free on the day, by name.
 *
 * Lauren, 25/11/2026: "it only shows the groomer that groomed the dog's
 * availability... so I have to manually go through the appointment main
 * page.. go to 8 weeks then see the available spots. can this get
 * changes to any available spots for groomers? bonus points if it
 * displays their name."
 *
 * Each groomer is looked at on their own — their own bookings, leave and
 * capacity — through slotsAroundTarget, then combined here. The salon-wide
 * view cannot do this: it answers "is anyone free" but not WHO, and the
 * booking has to go in someone's column.
 */
export type GroomerAround = { staffId: number; name: string; around: SlotsAroundTarget };

export type GroomerSlotsOnDay = {
  /** Groomers with at least one free time on the target day, earliest first. */
  groomers: { staffId: number; name: string; slots: number[] }[];
  /** Why nobody is free, when nobody is. Null when somebody is. */
  reason: NoSlotReason | null;
  /** Nearest days on which ANY groomer has room, closest first. */
  alternatives: DaySlots[];
};

function daysBetween(a: string, b: string): number {
  return Math.round(Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);
}

export function combineGroomerSlots(
  targetDateKey: string,
  perGroomer: readonly GroomerAround[],
  maxAlternatives: number = DEFAULT_MAX_ALTERNATIVES,
): GroomerSlotsOnDay {
  const groomers = perGroomer
    .filter((g) => g.around.target.slots.length > 0)
    .map((g) => ({ staffId: g.staffId, name: g.name, slots: g.around.target.slots }))
    .sort((a, b) => a.slots[0]! - b.slots[0]! || a.name.localeCompare(b.name));

  // Everyone shut is "closed"; everyone full is "full"; any mix is
  // simply "no gap", which is the honest summary of a mixed day.
  const reasons = new Set(perGroomer.map((g) => g.around.target.reason ?? "noGaps"));
  const reason: NoSlotReason | null = groomers.length > 0
    ? null
    : reasons.size === 1 ? [...reasons][0]! : perGroomer.length === 0 ? "unknown" : "noGaps";

  // A day counts when any one groomer has room; its times are the union.
  const byDate = new Map<string, Set<number>>();
  for (const g of perGroomer) {
    for (const alt of g.around.alternatives) {
      if (alt.dateKey === targetDateKey) continue;
      const set = byDate.get(alt.dateKey) ?? new Set<number>();
      alt.slots.forEach((s) => set.add(s));
      byDate.set(alt.dateKey, set);
    }
  }
  const alternatives = [...byDate.entries()]
    .map(([dateKey, set]) => ({ dateKey, slots: [...set].sort((a, b) => a - b) }))
    .sort((a, b) =>
      daysBetween(a.dateKey, targetDateKey) - daysBetween(b.dateKey, targetDateKey)
      || a.dateKey.localeCompare(b.dateKey))
    .slice(0, maxAlternatives);

  return { groomers, reason, alternatives };
}

/**
 * "Any groomer" is for a one-dog visit only.
 *
 * Release Manager, 25/11/2026: every dog on the visit would go to the
 * picked groomer at the same start, but the gap and the day's capacity
 * are checked for one dog — so a family split across groomers would
 * land stacked in one column. Splitting a family's dogs across groomers
 * is a design question for Andy, not something to guess here.
 */
export function anyGroomerAllowed(dogCount: number): boolean {
  return dogCount === 1;
}

/**
 * The groomer picked from a time chip, but only while the date box still
 * holds the time it was picked for. Changing the weeks or typing a new
 * date refills the box with a time checked against the USUAL groomer, so
 * a pick that outlived it would book an unchecked time with someone else.
 */
export function groomerPickFor<T extends { at: string }>(pick: T | null, when: string): T | null {
  return pick && pick.at === when ? pick : null;
}

/**
 * A groomer for each dog on a family rebook (ticket 0131).
 *
 * Lauren, 03/12/2026: "I went to rebook a double dog and it wouldnt let me
 * choose different groomers." Andy asked for it the same day. Each dog
 * keeps its own groomer unless staff pick another for that dog; the free
 * times are then checked against every groomer the visit uses, so a time
 * is offered only when all of them are free.
 *
 * `picks` holds only the dogs staff changed. A pick naming the dog's own
 * groomer is the same as no pick.
 */
export function rebookGroomerFor(
  dogs: ReadonlyArray<{ petId: number; staffId: number | null }>,
  picks: Readonly<Record<number, number>>,
): Array<{ petId: number; staffId: number | null }> {
  return dogs.map((d) => ({ petId: d.petId, staffId: picks[d.petId] ?? d.staffId }));
}

/** The distinct groomers a family rebook uses, for the free-times check. */
export function rebookGroomerIds(assigned: ReadonlyArray<{ staffId: number | null }>): number[] {
  return Array.from(new Set(assigned.map((a) => a.staffId).filter((id): id is number => typeof id === "number")));
}

/**
 * Who a dog can be given on a rebook: the people the server accepts
 * (active, rostered, taking clips). listOperational is already active and
 * rostered; this keeps out the bathing team, who carry no clip capacity.
 */
export function rebookGroomerChoices<T extends { dailyClipCapacity: number | null }>(staffList: readonly T[]): T[] {
  return staffList.filter((s) => typeof s.dailyClipCapacity === "number" && s.dailyClipCapacity > 0);
}
