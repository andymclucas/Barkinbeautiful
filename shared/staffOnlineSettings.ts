/**
 * Each groomer's and bather's own online booking settings, edited from the
 * Staff page's Online booking tab (Andy, 30/11/2026: "Add individual
 * configurations for online bookings under the staff tab for all groomers
 * & bathers, with the ability to turn these on and off").
 *
 * The settings themselves already existed on the staff row and in each
 * person's profile dialog; this is the form that edits them side by side.
 * Pure, so the parsing is tested without a page.
 */
import { ONLINE_BOOKING_SERVICE_TYPES, type OnlineBookingServiceType } from "./onlineBookingWeightEligibility";

/** Who appears in the list: everyone who grooms or bathes. Receptionists do not. */
export const ONLINE_ROSTER_ROLES = ["owner", "manager", "groomer", "bather"] as const;

export function onOnlineRoster(member: { role: string | null; isActive: boolean | null }): boolean {
  return member.isActive === true && (ONLINE_ROSTER_ROLES as readonly string[]).includes(member.role ?? "");
}

export type StaffOnlineRow = {
  onlineBookable: boolean | null;
  onlineServices: string | null;
  onlineMaxDogsPerSlot: number | null;
  onlineMaxDogsPerDay: number | null;
  onlineMaxWeightKg: number | null;
  onlineStartTimes: string | null;
};

export type StaffOnlineForm = {
  bookable: boolean;
  /** Empty = every service. */
  services: OnlineBookingServiceType[];
  perSlot: string;
  perDay: string;
  maxWeightKg: string;
  startTimes: string;
};

function jsonList(text: string | null): string[] {
  if (!text) return [];
  try {
    const v = JSON.parse(text);
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}

export function staffOnlineForm(row: StaffOnlineRow): StaffOnlineForm {
  const known = new Set<string>(ONLINE_BOOKING_SERVICE_TYPES);
  return {
    bookable: row.onlineBookable === true,
    services: jsonList(row.onlineServices).filter((s): s is OnlineBookingServiceType => known.has(s)),
    perSlot: String(row.onlineMaxDogsPerSlot ?? 1),
    perDay: String(row.onlineMaxDogsPerDay ?? 0),
    maxWeightKg: row.onlineMaxWeightKg == null ? "" : String(row.onlineMaxWeightKg),
    startTimes: jsonList(row.onlineStartTimes).join(", "),
  };
}

/** The staff.update fields for a saved form, clamped to what the server accepts. */
export function staffOnlineUpdate(form: StaffOnlineForm) {
  const weight = form.maxWeightKg.trim();
  return {
    onlineBookable: form.bookable,
    onlineServices: JSON.stringify(form.services),
    onlineMaxDogsPerSlot: Math.min(10, Math.max(1, Math.round(Number(form.perSlot)) || 1)),
    onlineMaxDogsPerDay: Math.min(50, Math.max(0, Math.round(Number(form.perDay)) || 0)),
    onlineMaxWeightKg: weight === "" ? null : Math.min(80, Math.max(1, Math.round(Number(weight)) || 1)),
    onlineStartTimes: form.startTimes.split(",").map((s) => s.trim()).filter(Boolean),
  };
}
