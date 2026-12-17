/**
 * A groomer's dog limit on a given day, when it differs by weekday.
 *
 * Lauren, 17/12/2026 (fix desk 0179): "How do I change megs thursdays to
 * 6 dogs max? she works 9-3". Every groomer had one dailyClipCapacity for
 * every day, so a short day read as a full one with room to spare.
 *
 * staff.clipCapacityByWeekday holds only the days that differ, as JSON
 * like {"thu":6}. Every place that asks "how many can this groomer do on
 * this date" goes through clipCapacityOn, so the month dots, the booking
 * warnings, rebook and online booking all agree.
 */

export const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type Weekday = (typeof WEEKDAYS)[number];
export type WeekdayCapacity = Partial<Record<Weekday, number>>;

export const WEEKDAY_LABELS: Record<Weekday, string> = {
  mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun",
};

const isWeekday = (k: string): k is Weekday => (WEEKDAYS as readonly string[]).includes(k);
/* At least 1: a day off is time off, and a 0 here would read as "no limit"
   to the calendar's warnings rather than "full". */
const isLimit = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 50;

/** The stored JSON as a map, ignoring anything malformed rather than failing a booking over it. */
export function parseWeekdayCapacity(stored: string | null | undefined): WeekdayCapacity {
  if (!stored) return {};
  try {
    const raw = JSON.parse(stored);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const out: WeekdayCapacity = {};
    for (const [k, v] of Object.entries(raw)) if (isWeekday(k) && isLimit(v)) out[k] = v;
    return out;
  } catch {
    return {};
  }
}

/** The map as the column stores it: null when no day differs. */
export function serializeWeekdayCapacity(map: WeekdayCapacity): string | null {
  const clean: WeekdayCapacity = {};
  for (const day of WEEKDAYS) if (isLimit(map[day])) clean[day] = map[day];
  return Object.keys(clean).length > 0 ? JSON.stringify(clean) : null;
}

/** "2026-12-17" (a Brisbane date key) as its weekday. */
export function weekdayOf(dateKey: string): Weekday {
  const [y, m, d] = dateKey.slice(0, 10).split("-").map(Number);
  const js = new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1)).getUTCDay(); // 0 = Sunday
  return WEEKDAYS[(js + 6) % 7]!;
}

export type ClipCapacityStaff = {
  dailyClipCapacity?: number | null;
  clipCapacityByWeekday?: string | null;
};

/**
 * Clips this groomer can do on this date: the weekday's own limit when one
 * is set, otherwise the usual daily one. Null still means "does not clip".
 */
export function clipCapacityOn(member: ClipCapacityStaff, dateKey: string): number | null {
  const usual = typeof member.dailyClipCapacity === "number" ? member.dailyClipCapacity : null;
  if (usual === null) return null;
  const special = parseWeekdayCapacity(member.clipCapacityByWeekday)[weekdayOf(dateKey)];
  return special ?? usual;
}

/** The same row with dailyClipCapacity replaced by that date's limit. */
export function withClipCapacityOn<T extends ClipCapacityStaff>(member: T, dateKey: string): T {
  return { ...member, dailyClipCapacity: clipCapacityOn(member, dateKey) };
}

/** "Thu 6" for the staff list; empty when no day differs. */
export function describeWeekdayCapacity(stored: string | null | undefined): string {
  const map = parseWeekdayCapacity(stored);
  return WEEKDAYS.filter((d) => map[d] !== undefined).map((d) => `${WEEKDAY_LABELS[d]} ${map[d]}`).join(", ");
}
