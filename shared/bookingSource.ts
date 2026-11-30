/**
 * Where an online booking came from (Andy, 30/11/2026: "Booking source
 * tracking", after the Meta ads brought 142 landing-page views and nobody
 * could say whether any booking came from them).
 *
 * The browser remembers how the visitor arrived (client/src/lib/bookingTouch.ts):
 * the ad's utm_ tags, Facebook's fbclid or Google's gclid on the link, or
 * the site that sent them. The booking sends that along, and this turns it
 * into one plain label staff can read, stored on the appointment
 * (appointments.booking_source, migration 0179).
 *
 * For the Meta ads to read as "Meta ad" rather than "Facebook / Instagram",
 * the ad's link should carry utm_source=facebook&utm_medium=paid (Ads
 * Manager, URL parameters). Without tags, a click from Facebook still
 * arrives with fbclid and is labelled "Facebook / Instagram".
 */
import { z } from "zod";

export const bookingTouchSchema = z.object({
  utmSource: z.string().trim().max(100).optional(),
  utmMedium: z.string().trim().max(100).optional(),
  utmCampaign: z.string().trim().max(150).optional(),
  fbclid: z.boolean().optional(),
  gclid: z.boolean().optional(),
  /** Host of the page that linked here, e.g. "www.google.com". Host only, never the full URL. */
  referrerHost: z.string().trim().max(255).optional(),
});

export type BookingTouch = z.infer<typeof bookingTouchSchema>;

export const BOOKING_SOURCE_LABELS = [
  "Meta ad", "Facebook / Instagram", "Google ad", "Google search", "Salon website",
  "Email", "Text message", "Direct", "Other",
] as const;

const META = ["facebook", "fb", "instagram", "ig", "meta", "an", "msg"];
const PAID = ["paid", "cpc", "ppc", "ad", "ads", "paid_social", "paidsocial", "cpm", "social_paid"];

/** The salon's own hosts: a visitor moving between them is not a referral. */
function isOwnHost(host: string, ownHosts: readonly string[]): boolean {
  return ownHosts.some((own) => host === own || host.endsWith(`.${own}`));
}

/**
 * The label for one visit, and the campaign name when the link carried one.
 * `ownHosts` are the salon's domains (e.g. barkinbeautiful.com.au): the
 * salon's public website is "Salon website", its app hosts count as direct.
 */
export function classifyBookingSource(
  touch: BookingTouch | null | undefined,
  options: { websiteHosts: readonly string[]; appHosts: readonly string[] },
): { source: (typeof BOOKING_SOURCE_LABELS)[number]; campaign: string | null } {
  const t = touch ?? {};
  const src = (t.utmSource ?? "").toLowerCase();
  const medium = (t.utmMedium ?? "").toLowerCase();
  const campaign = t.utmCampaign?.trim() || null;
  const host = (t.referrerHost ?? "").toLowerCase().replace(/^www\./, "");

  if (META.includes(src)) return { source: PAID.includes(medium) || t.fbclid ? "Meta ad" : "Facebook / Instagram", campaign };
  if (src === "google" && (PAID.includes(medium) || t.gclid)) return { source: "Google ad", campaign };
  if (t.gclid) return { source: "Google ad", campaign };
  if (medium === "email" || src === "email" || src === "newsletter") return { source: "Email", campaign };
  if (medium === "sms" || src === "sms") return { source: "Text message", campaign };
  if (t.fbclid) return { source: "Facebook / Instagram", campaign };
  if (/(^|\.)(facebook|instagram|fb)\.com$/.test(host) || host === "l.facebook.com" || host === "lm.facebook.com") {
    return { source: "Facebook / Instagram", campaign };
  }
  if (/(^|\.)google\.[a-z.]+$/.test(host)) return { source: "Google search", campaign };
  if (host && isOwnHost(host, options.appHosts)) return { source: "Direct", campaign };
  if (host && isOwnHost(host, options.websiteHosts)) return { source: "Salon website", campaign };
  if (src === "website") return { source: "Salon website", campaign };
  if (host || src) return { source: "Other", campaign: campaign ?? (host || src) };
  return { source: "Direct", campaign };
}

/** A count per label, most first, with bookings from before tracking as "Not recorded". */
export function summariseBookingSources(rows: ReadonlyArray<{ source: string | null; n: number }>): Array<{ source: string; n: number }> {
  const totals = new Map<string, number>();
  for (const r of rows) {
    const key = r.source?.trim() || "Not recorded";
    totals.set(key, (totals.get(key) ?? 0) + Number(r.n));
  }
  return Array.from(totals, ([source, n]) => ({ source, n })).sort((a, b) => b.n - a.n || a.source.localeCompare(b.source));
}
