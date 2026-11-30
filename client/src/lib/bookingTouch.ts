import type { BookingTouch } from "@shared/bookingSource";

/**
 * How this visitor arrived, remembered so the booking they make later can
 * say where it came from (shared/bookingSource.ts, Andy 30/11/2026).
 *
 * Captured once per page load from the address and the referrer. A visit
 * that carries something (an ad's tags, fbclid, gclid, another site) replaces
 * what was remembered; a plain visit keeps it, for 30 days. So "saw the ad on
 * Monday, came back by typing the address on Wednesday" still reads as the ad.
 *
 * Only the referrer's HOST is kept, never its path or query, and nothing
 * here identifies the person. Browser storage can be blocked or empty, so
 * every read and write is wrapped and the booking works without it.
 */
const KEY = "gm.bookingTouch";
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

type Stored = BookingTouch & { at: number };

function clip(value: string | null, max: number): string | undefined {
  const v = (value ?? "").trim();
  return v ? v.slice(0, max) : undefined;
}

export function captureBookingTouch(href: string = window.location.href, referrer: string = document.referrer): void {
  try {
    const url = new URL(href);
    const q = url.searchParams;
    let referrerHost: string | undefined;
    try {
      const ref = referrer ? new URL(referrer) : null;
      if (ref && ref.host !== url.host) referrerHost = clip(ref.host, 255);
    } catch { /* not a URL */ }
    const touch: BookingTouch = {
      utmSource: clip(q.get("utm_source"), 100),
      utmMedium: clip(q.get("utm_medium"), 100),
      utmCampaign: clip(q.get("utm_campaign"), 150),
      fbclid: q.has("fbclid") || undefined,
      gclid: q.has("gclid") || undefined,
      referrerHost,
    };
    const carriesSomething = Object.values(touch).some((v) => v !== undefined);
    if (!carriesSomething) return;
    window.localStorage.setItem(KEY, JSON.stringify({ ...touch, at: Date.now() } satisfies Stored));
  } catch { /* storage blocked: the booking still works, unlabelled */ }
}

/** What to send with a booking, or undefined (the server labels that Direct). */
export function readBookingTouch(): BookingTouch | undefined {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return undefined;
    const { at, ...touch } = JSON.parse(raw) as Stored;
    if (!at || Date.now() - at > KEEP_MS) return undefined;
    return touch;
  } catch {
    return undefined;
  }
}
