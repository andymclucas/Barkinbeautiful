/**
 * The base address for a salon's links — use this, not getAppBaseUrl(),
 * for anything sent to a particular salon's clients or staff.
 *
 * The rule is shared/salonHosts.ts. Off until PLATFORM_DOMAIN is set on
 * Render, and while off every salon gets exactly what getAppBaseUrl() and
 * getPortalBaseUrl() return today.
 */
import { eq } from "drizzle-orm";
import { tenants } from "../drizzle/schema";
import { getDb } from "./db";
import { getAppBaseUrl, getPortalBaseUrl } from "./appUrl";
import { platformDomain } from "./hostTenant";
import { PLATFORM_HOME_TENANT_ID } from "@shared/salonAccess";
import { platformStaffBase, salonLinkBases, type SalonLinkBases } from "@shared/salonHosts";

const CACHE_TTL_MS = 60_000;
const cache = new Map<number, { slug: string | null; customDomain: string | null; at: number }>();

async function salonNames(tenantId: number): Promise<{ slug: string | null; customDomain: string | null }> {
  const hit = cache.get(tenantId);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit;
  let found = { slug: null as string | null, customDomain: null as string | null };
  try {
    const db = await getDb();
    if (db) {
      const [row] = await db.select({ slug: tenants.slug, customDomain: tenants.customDomain })
        .from(tenants).where(eq(tenants.id, tenantId)).limit(1);
      if (row) found = { slug: row.slug ?? null, customDomain: row.customDomain ?? null };
    }
  } catch (error) {
    // Groomigo's door still answers every link; a lookup failure must not
    // stop a text or email going out.
    console.error("[salonLinks] lookup failed for salon", tenantId, error);
    return found;
  }
  cache.set(tenantId, { ...found, at: Date.now() });
  return found;
}

/** Staff and client base addresses for this salon, without trailing slashes. */
export async function getSalonLinks(tenantId: number | null | undefined): Promise<SalonLinkBases> {
  const appBaseUrl = getAppBaseUrl();
  const portalBaseUrl = getPortalBaseUrl();
  const platform = platformDomain();
  // A record with no salon is a legacy Barkin' Beautiful row.
  const id = tenantId ?? PLATFORM_HOME_TENANT_ID;
  if (!platform || id === PLATFORM_HOME_TENANT_ID) return { staff: appBaseUrl, client: portalBaseUrl };
  const names = await salonNames(id);
  return salonLinkBases({ isHomeSalon: false, ...names, platformDomain: platform, appBaseUrl, portalBaseUrl });
}

export async function getSalonClientBaseUrl(tenantId: number | null | undefined): Promise<string> {
  return (await getSalonLinks(tenantId)).client;
}

export async function getSalonStaffBaseUrl(tenantId: number | null | undefined): Promise<string> {
  return (await getSalonLinks(tenantId)).staff;
}

/**
 * Groomigo's own address, for things that belong to no salon yet: the
 * sign-up page, its code email. app.groomigo.com.au once on, else today's.
 */
export function getPlatformBaseUrl(): string {
  return platformStaffBase(platformDomain()) ?? getAppBaseUrl();
}

/** Forget cached names — for when a salon's slug or domain changes. */
export function forgetSalonLinks(tenantId?: number) {
  if (tenantId == null) cache.clear();
  else cache.delete(tenantId);
}
