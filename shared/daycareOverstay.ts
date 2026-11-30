/**
 * Daycare after the 4-hour grooming session (ticket 0109).
 *
 * The service agreement: "need to stay over the 4hour maximum grooming
 * session a $10 per hour per pet will be added ... Appointment time is 8am
 * & your pet is finished at 10am but you are unable to come back until 3pm
 * - 3 hours of daycare will be added ($30). Customers will not be charged
 * if the groomer is running behind."
 *
 * So the clock starts at the BOOKING time, not when the groom finished:
 * 8am + 4 hours = noon, collected 3pm = 3 hours. Part hours round up, after
 * a grace of 15 minutes so a client a few minutes late is not charged an
 * hour. Andy chose "Suggest at pickup": this is offered as a line staff can
 * remove (the groomer running behind is their call), never added silently.
 */
export const DAYCARE_FREE_SESSION_MS = 4 * 60 * 60 * 1000;
export const DAYCARE_GRACE_MS = 15 * 60 * 1000;
export const DAYCARE_RATE_PER_HOUR = 10;

export type DaycareOverstay = { hours: number; dogs: number; amount: string };

export function daycareOverstay(input: {
  scheduledStart: Date | string | number;
  pickedUpAt: Date | string | number | null | undefined;
  dogs: number;
  ratePerHour?: number;
}): DaycareOverstay | null {
  if (!input.pickedUpAt) return null;
  const start = new Date(input.scheduledStart).getTime();
  const out = new Date(input.pickedUpAt).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(out)) return null;
  const over = out - (start + DAYCARE_FREE_SESSION_MS);
  if (over <= DAYCARE_GRACE_MS) return null;
  const hours = Math.ceil((over - DAYCARE_GRACE_MS) / (60 * 60 * 1000));
  const dogs = Math.max(1, Math.floor(input.dogs || 1));
  const rate = input.ratePerHour ?? DAYCARE_RATE_PER_HOUR;
  return { hours, dogs, amount: (hours * dogs * rate).toFixed(2) };
}

export function daycareOverstayLabel(o: DaycareOverstay): string {
  return `Daycare after the 4-hour session: ${o.hours} hour${o.hours === 1 ? "" : "s"}${o.dogs > 1 ? ` x ${o.dogs} dogs` : ""}`;
}
