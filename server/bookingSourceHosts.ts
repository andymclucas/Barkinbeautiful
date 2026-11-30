import { getAppBaseUrl, getPortalBaseUrl } from "./appUrl";
import { classifyBookingSource, type BookingTouch } from "@shared/bookingSource";

function hostOf(url: string): string | null {
  try { return new URL(url).host.toLowerCase(); } catch { return null; }
}

/**
 * The salon's own hosts for shared/bookingSource.ts: the staff and client
 * app hosts count as direct, and the domain above them (barkinbeautiful.com.au
 * for staff.barkinbeautiful.com.au) is the salon's website.
 */
export function bookingSourceFor(touch: BookingTouch | null | undefined) {
  const appHosts = [hostOf(getAppBaseUrl()), hostOf(getPortalBaseUrl())].filter((h): h is string => !!h);
  const websiteHosts = Array.from(new Set(appHosts.map((h) => h.split(".").slice(1).join(".")).filter((h) => h.includes("."))));
  return classifyBookingSource(touch, { websiteHosts, appHosts });
}
