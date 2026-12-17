import {
  WEEKDAYS, parseWeekdayCapacity, type Weekday, type WeekdayCapacity,
} from "@shared/weekdayClipCapacity";

/** The Staff form is a flat Record<string, string>; one key per weekday box. */
export const weekdayFormKey = (day: Weekday) => `clipCapacity_${day}`;

export function weekdayCapacityToForm(stored: string | null | undefined): Record<string, string> {
  const map = parseWeekdayCapacity(stored);
  return Object.fromEntries(WEEKDAYS.map((d) => [weekdayFormKey(d), map[d] === undefined ? "" : String(map[d])]));
}

/** Blank boxes are left out; null when no day differs, which clears the column. */
export function weekdayCapacityFromForm(form: Record<string, string | undefined>): WeekdayCapacity | null {
  const out: WeekdayCapacity = {};
  for (const d of WEEKDAYS) {
    const raw = (form[weekdayFormKey(d)] ?? "").trim();
    if (raw === "") continue;
    const n = Math.round(Number(raw));
    if (Number.isFinite(n)) out[d] = Math.min(50, Math.max(1, n));
  }
  return Object.keys(out).length > 0 ? out : null;
}
