/**
 * Which web address a salon's links are built on.
 *
 * Andy, 01/12/2026: "the domain needs to be Groomigo, not Barkin'
 * Beautiful. That is the salon, not the software." Until then every
 * salon's password resets, Pet Tracker texts, card links and invitations
 * were built on staff.barkinbeautiful.com.au, because there was one
 * address for everything.
 *
 * So, once the platform domain is switched on:
 *
 *   Barkin' Beautiful        staff.barkinbeautiful.com.au, and its client
 *                            portal on clients.barkinbeautiful.com.au, as now
 *   any other salon, staff   app.groomigo.com.au, Groomigo's own door
 *   any other salon, client  <slug>.groomigo.com.au, or the salon's own
 *                            domain when it has one
 *
 * Every one of those names serves the same app; the address only decides
 * what a person is TOLD. server/hostTenant.ts already reads a salon back
 * out of `<slug>.groomigo.com.au` for the booking page and the portal.
 *
 * ## Off until DNS exists
 *
 * With no platform domain configured (PLATFORM_DOMAIN unset on Render)
 * every salon keeps today's addresses. A link to a hostname nothing
 * answers on is worse than one to the wrong salon's address that works,
 * so this switches on only once DNS and Render know the names.
 */

/** Groomigo's domain. Salons get a subdomain of it. Andy, 01/12/2026. */
export const GROOMIGO_PLATFORM_DOMAIN = "groomigo.com.au";

/** The subdomain staff of every salon sign in at. Reserved in shared/hostTenant.ts. */
export const GROOMIGO_STAFF_SUBDOMAIN = "app";

export type SalonLinkBases = {
  /** Staff links: invitations, password resets, Stripe onboarding returns. */
  staff: string;
  /** Client links: portal, tracker, card, quote, booking, unsubscribe. */
  client: string;
};

function cleanDomain(raw: string | null | undefined): string | null {
  const d = (raw ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/\.$/, "");
  return d && /^[a-z0-9.-]+$/.test(d) && d.includes(".") ? d : null;
}

/** https://app.<platform>, or null when no platform domain is configured. */
export function platformStaffBase(platformDomain: string | null | undefined): string | null {
  const platform = cleanDomain(platformDomain);
  return platform ? `https://${GROOMIGO_STAFF_SUBDOMAIN}.${platform}` : null;
}

export function salonLinkBases(input: {
  isHomeSalon: boolean;
  slug: string | null | undefined;
  customDomain: string | null | undefined;
  platformDomain: string | null | undefined;
  /** VITE_APP_URL — Barkin' Beautiful's staff address. */
  appBaseUrl: string;
  /** VITE_PORTAL_URL — Barkin' Beautiful's client address. */
  portalBaseUrl: string;
}): SalonLinkBases {
  const home = { staff: input.appBaseUrl, client: input.portalBaseUrl };
  const staffBase = platformStaffBase(input.platformDomain);
  // Barkin' Beautiful keeps its own addresses, which every client already
  // has saved; and nothing changes for anyone until the switch is on.
  if (input.isHomeSalon || !staffBase) return home;

  const own = cleanDomain(input.customDomain);
  if (own) return { staff: staffBase, client: `https://${own}` };

  const slug = (input.slug ?? "").trim().toLowerCase();
  if (/^[a-z0-9][a-z0-9-]{0,62}$/.test(slug)) {
    return { staff: staffBase, client: `https://${slug}.${cleanDomain(input.platformDomain)}` };
  }
  // No usable slug: Groomigo's door still answers, and still knows the
  // client by the link's token rather than the hostname.
  return { staff: staffBase, client: staffBase };
}

/**
 * Groomigo's own pages, which belong to no salon: signing up and the
 * /welcome steps after it. Andy, 01/12/2026: "This shouldn't be on the
 * Barkin Beautiful URL - this has nothing to do with it. It's Groomigo."
 */
// "/groomigo-admin" too (07/12/2026): Andy, "No Barkin' Beautiful branding
// on this admin login page at all" — so it signs in on Groomigo's door.
export const GROOMIGO_OWN_PAGES: readonly string[] = ["/signup", "/welcome", "/groomigo-admin"];

/**
 * Where to send a request for one of Groomigo's own pages that arrived on
 * Barkin' Beautiful's address, or null to serve it where it landed.
 *
 * Only from the hosts named in `salonHosts` (Barkin' Beautiful's staff and
 * client addresses): localhost, a Render preview and the bare onrender.com
 * address are left alone, the same as the portal redirect. Null while no
 * platform domain is configured, so this is safe before DNS exists.
 */
export function groomigoPageRedirect(input: {
  requestHost: string;
  pathAndQuery: string;
  platformDomain: string | null | undefined;
  salonHosts: readonly string[];
}): string | null {
  const base = platformStaffBase(input.platformDomain);
  if (!base) return null;
  const host = input.requestHost.trim().toLowerCase().replace(/:\d+$/, "");
  if (!input.salonHosts.map((h) => h.toLowerCase()).includes(host)) return null;
  const path = input.pathAndQuery.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  // The admin console's own pages (/groomigo-admin/salon/7, /payments) go too.
  if (!GROOMIGO_OWN_PAGES.includes(path) && !path.startsWith("/groomigo-admin/")) return null;
  return `${base}${input.pathAndQuery.startsWith("/") ? input.pathAndQuery : `/${input.pathAndQuery}`}`;
}

/**
 * The address to move a signed-in salon to, or null to stay. Only from a
 * real address of another salon's: never from localhost or onrender.com,
 * so development and emergency access keep working.
 */
export function moveSalonTo(input: { moveTo: string | null | undefined; currentHost: string; currentPath: string }): string | null {
  if (!input.moveTo) return null;
  const host = input.currentHost.toLowerCase();
  if (host === "localhost" || host.startsWith("localhost:") || host.startsWith("127.") || host.endsWith(".onrender.com")) return null;
  let target: URL;
  try { target = new URL(input.moveTo); } catch { return null; }
  if (target.host.toLowerCase() === host) return null;
  return `${target.origin}${input.currentPath.startsWith("/") ? input.currentPath : "/"}`;
}
