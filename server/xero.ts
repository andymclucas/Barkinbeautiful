/**
 * A salon's link to its own Xero (Xero plan stage 2, 14/12/2026).
 *
 * Xero's standard sign-in: Groomigo sends the person to Xero, they sign in
 * with their OWN Xero login and approve, and Xero sends them back to
 * /api/xero/callback with a one-time code that is swapped for tokens. Those
 * tokens can read (and, from stage 4, write) the salon's books, so:
 *
 * - they are encrypted (AES-256-GCM) before they reach the database and are
 *   never sent to a browser;
 * - the round trip carries a signed, ten-minute state naming the salon and
 *   the person, so the callback needs no session and cannot be replayed into
 *   another salon;
 * - the person's right to connect is checked again when they come back.
 *
 * Needs XERO_CLIENT_ID and XERO_CLIENT_SECRET, from the Groomigo app in
 * Xero's developer portal. Without them the Accounting page says Xero is
 * not set up yet and nothing else changes.
 */
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { staff, users, xeroConnections } from "../drizzle/schema";
import { getAppBaseUrl } from "./appUrl";
import { GROOMIGO_PLATFORM_DOMAIN, platformStaffBase } from "@shared/salonHosts";
import { isSalonOwner } from "./tenantOwner";
import { canEditSection } from "@shared/staffPermissions";
import {
  XERO_CALLBACK_PATH, XERO_CONNECTIONS_URL, XERO_DEFAULT_SCOPES, XERO_REVOKE_URL, XERO_STATE_TTL_MS,
  XERO_TOKEN_URL, orgsFromConnections, parseXeroOrgs, xeroAuthorizeUrl, xeroTokenNeedsRefresh, type XeroOrg,
} from "@shared/xeroConnection";

export type XeroConfig = { clientId: string; clientSecret: string; scopes: string };

export function xeroConfig(): XeroConfig | null {
  const clientId = process.env.XERO_CLIENT_ID?.trim();
  const clientSecret = process.env.XERO_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret, scopes: process.env.XERO_SCOPES?.trim() || XERO_DEFAULT_SCOPES };
}

/**
 * The Groomigo addresses Xero may send someone back to: Barkin' Beautiful's
 * staff address and the platform's app.groomigo.com.au. Both must be listed
 * as redirect URIs in the Xero app. The round trip returns to the address it
 * started on, so the browser check cookie is there to be read.
 */
export function xeroReturnBases(): string[] {
  const bases = [getAppBaseUrl(), platformStaffBase(GROOMIGO_PLATFORM_DOMAIN)];
  return [...new Set(bases.filter((b): b is string => Boolean(b)).map(b => b.replace(/\/+$/, "")))];
}

/** The caller's own Groomigo address if it is one Xero may return to, else the default. */
export function xeroReturnBaseFor(origin: string | null | undefined): string {
  const bases = xeroReturnBases();
  const clean = (origin ?? "").replace(/\/+$/, "");
  return bases.includes(clean) ? clean : bases[0];
}

export const xeroRedirectUri = (base: string) => `${base}${XERO_CALLBACK_PATH}`;

// ── Keys ────────────────────────────────────────────────────────────────────
// Derived from JWT_SECRET, one key per purpose. Rotating JWT_SECRET signs
// everyone out anyway; it also means each salon presses Connect Xero again.
function derivedKey(purpose: string): Buffer {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET is not set");
  return Buffer.from(hkdfSync("sha256", secret, "groomigo-xero", purpose, 32));
}

export function encryptToken(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", derivedKey("xero-token-v1"), iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), body.toString("base64url")].join(":");
}

export function decryptToken(stored: string): string {
  const [version, iv, tag, body] = stored.split(":");
  if (version !== "v1" || !iv || !tag || !body) throw new Error("Unreadable Xero token");
  const decipher = createDecipheriv("aes-256-gcm", derivedKey("xero-token-v1"), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
}

// ── Signed state ────────────────────────────────────────────────────────────
/**
 * `nonce` is also set as an httpOnly cookie in the browser that started the
 * sign-in, and the callback refuses a return whose cookie does not match.
 * Without it, an authorise link started by one salon could be sent to
 * another salon's owner, and their approval would land in the first salon.
 */
export type XeroState = { tenantId: number; userId: number; nonce: string; base: string };

export const newXeroNonce = () => randomBytes(16).toString("base64url");

export function signState(state: XeroState, now: number = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ t: state.tenantId, u: state.userId, e: now + XERO_STATE_TTL_MS, n: state.nonce, b: state.base })).toString("base64url");
  const mac = createHmac("sha256", derivedKey("xero-state-v1")).update(payload).digest("base64url");
  return `${payload}.${mac}`;
}

/** The salon and person a returning sign-in belongs to, or why it is refused. */
export function verifyState(value: string | undefined, now: number = Date.now()): XeroState | "invalid" | "expired" {
  if (!value) return "invalid";
  const [payload, mac] = value.split(".");
  if (!payload || !mac) return "invalid";
  const expected = createHmac("sha256", derivedKey("xero-state-v1")).update(payload).digest();
  const given = Buffer.from(mac, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return "invalid";
  try {
    const p = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (typeof p.t !== "number" || typeof p.u !== "number" || typeof p.e !== "number" || typeof p.n !== "string" || typeof p.b !== "string") return "invalid";
    if (p.e < now) return "expired";
    if (!xeroReturnBases().includes(p.b)) return "invalid";
    return { tenantId: p.t, userId: p.u, nonce: p.n, base: p.b };
  } catch {
    return "invalid";
  }
}

// ── Who may connect ─────────────────────────────────────────────────────────
/**
 * The salon's owner, a platform administrator, or someone granted
 * "Accounting & Xero" on their staff record in THIS salon.
 */
export async function mayManageXero(db: any, user: { id: number; email?: string | null } | null | undefined, tenantId: number): Promise<boolean> {
  if (!user) return false;
  // A revoked staff record loses this before anything else is asked,
  // the salon's owner role included.
  const [member] = await db
    .select({ isAdmin: staff.isAdmin, adminSections: staff.adminSections, portalStatus: staff.portalStatus })
    .from(staff)
    .where(and(eq(staff.userId, user.id), eq(staff.tenantId, tenantId)))
    .limit(1);
  if (member?.portalStatus === "revoked") return false;
  if (await isSalonOwner(db, user, tenantId)) return true;
  return Boolean(member) && canEditSection(member, "accounting");
}

// ── Xero calls ──────────────────────────────────────────────────────────────
type TokenSet = { access_token: string; refresh_token: string; expires_in: number; scope?: string };

function basicAuth(config: XeroConfig): string {
  return `Basic ${Buffer.from(`${config.clientId}:${config.clientSecret}`).toString("base64")}`;
}

async function tokenRequest(config: XeroConfig, body: Record<string, string>): Promise<TokenSet> {
  const res = await fetch(XERO_TOKEN_URL, {
    method: "POST",
    headers: { Authorization: basicAuth(config), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body).toString(),
  });
  if (!res.ok) throw new Error(`Xero token request failed (${res.status})`);
  const json = await res.json() as Partial<TokenSet>;
  if (!json.access_token || !json.refresh_token || typeof json.expires_in !== "number") throw new Error("Xero returned no tokens");
  return json as TokenSet;
}

/** The authentication event id Xero puts in the access token, to pick out this sign-in's organisations. */
export function authEventIdOf(accessToken: string): string | null {
  try {
    const claims = JSON.parse(Buffer.from(accessToken.split(".")[1] ?? "", "base64url").toString("utf8"));
    return typeof claims.authentication_event_id === "string" ? claims.authentication_event_id : null;
  } catch {
    return null;
  }
}

async function listConnections(accessToken: string) {
  const res = await fetch(XERO_CONNECTIONS_URL, { headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" } });
  if (!res.ok) throw new Error(`Xero connections request failed (${res.status})`);
  return await res.json() as Array<{ id?: string; tenantId?: string; tenantName?: string | null; tenantType?: string; authEventId?: string | null }>;
}

export function xeroConnectUrl(config: XeroConfig, state: XeroState): string {
  return xeroAuthorizeUrl({ clientId: config.clientId, redirectUri: xeroRedirectUri(state.base), scopes: config.scopes, state: signState(state) });
}

/**
 * Finish the sign-in: swap the code, find the organisations it authorised,
 * and save the link. One organisation is chosen straight away; several wait
 * for the person to pick on the Accounting page.
 */
export async function completeXeroConnection(db: any, config: XeroConfig, input: { code: string; state: XeroState }):
  Promise<"connected" | "choose" | "none" | "already"> {
  // Never silently replace a salon's existing link: its authorisation would
  // stay live at Xero with nothing here to disconnect it.
  const [existing] = await db.select({ id: xeroConnections.id }).from(xeroConnections).where(eq(xeroConnections.tenantId, input.state.tenantId)).limit(1);
  if (existing) return "already";
  const tokens = await tokenRequest(config, { grant_type: "authorization_code", code: input.code, redirect_uri: xeroRedirectUri(input.state.base) });
  const orgs = orgsFromConnections(await listConnections(tokens.access_token), authEventIdOf(tokens.access_token));
  if (!orgs.length) {
    await revokeRefreshToken(config, tokens.refresh_token);
    return "none";
  }
  const only = orgs.length === 1 ? orgs[0] : null;
  const row = {
    tenantId: input.state.tenantId,
    xeroTenantId: only?.tenantId ?? null,
    xeroTenantName: only?.name ?? null,
    availableOrgs: JSON.stringify(orgs),
    accessTokenEnc: encryptToken(tokens.access_token),
    refreshTokenEnc: encryptToken(tokens.refresh_token),
    accessTokenExpiresAt: new Date(Date.now() + tokens.expires_in * 1000),
    scopes: tokens.scope ?? config.scopes,
    connectedByUserId: input.state.userId,
    connectedAt: new Date(),
  };
  try {
    await db.insert(xeroConnections).values(row);
  } catch (error) {
    // Two returns at once for the same salon: the unique tenant index lets
    // one in; this one gives its authorisation back.
    await revokeRefreshToken(config, tokens.refresh_token);
    if (String((error as any)?.code ?? (error as any)?.cause?.code).includes("ER_DUP_ENTRY")) return "already";
    throw error;
  }
  return only ? "connected" : "choose";
}

/** A usable access token for the salon, refreshed if it is about to run out. Null when not connected. */
export async function xeroAccessToken(db: any, config: XeroConfig, tenantId: number): Promise<{ token: string; row: any } | null> {
  const [row] = await db.select().from(xeroConnections).where(eq(xeroConnections.tenantId, tenantId)).limit(1);
  if (!row) return null;
  if (!xeroTokenNeedsRefresh(row.accessTokenExpiresAt)) return { token: decryptToken(row.accessTokenEnc), row };
  // Xero issues a new refresh token every time; the old one stops working.
  const tokens = await tokenRequest(config, { grant_type: "refresh_token", refresh_token: decryptToken(row.refreshTokenEnc) });
  const fresh = {
    accessTokenEnc: encryptToken(tokens.access_token),
    refreshTokenEnc: encryptToken(tokens.refresh_token),
    accessTokenExpiresAt: new Date(Date.now() + tokens.expires_in * 1000),
  };
  // Written only if nobody else refreshed in the meantime. If they did,
  // theirs is the one Xero honours from now on, so use it instead.
  const [result] = await db.update(xeroConnections).set(fresh)
    .where(and(eq(xeroConnections.id, row.id), eq(xeroConnections.refreshTokenEnc, row.refreshTokenEnc)));
  if (Number((result as any)?.affectedRows ?? 1) === 0) {
    const [winner] = await db.select().from(xeroConnections).where(eq(xeroConnections.tenantId, tenantId)).limit(1);
    if (!winner) return null;
    return { token: decryptToken(winner.accessTokenEnc), row: winner };
  }
  return { token: tokens.access_token, row: { ...row, ...fresh } };
}

/** Is the chosen organisation still connected in Xero? */
export async function checkXeroConnection(db: any, config: XeroConfig, tenantId: number): Promise<{ ok: boolean; orgName: string | null }> {
  const access = await xeroAccessToken(db, config, tenantId);
  if (!access?.row.xeroTenantId) return { ok: false, orgName: null };
  const live = (await listConnections(access.token)).find(c => c.tenantId === access.row.xeroTenantId);
  return { ok: Boolean(live), orgName: live?.tenantName ?? access.row.xeroTenantName ?? null };
}

/**
 * Remove the link at both ends: Xero's connections and refresh token first,
 * best effort, then the row. The row is deleted even if Xero is unreachable,
 * so "Disconnect" always leaves Groomigo holding nothing.
 */
export async function disconnectXero(db: any, config: XeroConfig | null, tenantId: number): Promise<{ xeroNotified: boolean }> {
  const [row] = await db.select().from(xeroConnections).where(eq(xeroConnections.tenantId, tenantId)).limit(1);
  if (!row) return { xeroNotified: true };
  let xeroNotified = false;
  if (config) {
    try {
      const access = await xeroAccessToken(db, config, tenantId);
      const [latest] = await db.select().from(xeroConnections).where(eq(xeroConnections.tenantId, tenantId)).limit(1);
      const current = latest ?? row;
      // Only this salon's organisation: the chosen one, or while still
      // choosing, the ones from this sign-in (all that is ever stored).
      const orgs = parseXeroOrgs(current.availableOrgs)
        .filter(o => !current.xeroTenantId || o.tenantId === current.xeroTenantId);
      if (access) {
        for (const org of orgs) {
          await fetch(`${XERO_CONNECTIONS_URL}/${encodeURIComponent(org.connectionId)}`, { method: "DELETE", headers: { Authorization: `Bearer ${access.token}` } });
        }
      }
      xeroNotified = await revokeRefreshToken(config, decryptToken(current.refreshTokenEnc));
    } catch (error) {
      console.error("[xero] disconnect could not reach Xero; removing the link here anyway:", error);
    }
  }
  await db.delete(xeroConnections).where(eq(xeroConnections.tenantId, tenantId));
  return { xeroNotified };
}

async function revokeRefreshToken(config: XeroConfig, refreshToken: string): Promise<boolean> {
  try {
    const res = await fetch(XERO_REVOKE_URL, {
      method: "POST",
      headers: { Authorization: basicAuth(config), "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token: refreshToken }).toString(),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** The person who connected, for "Connected by … on …". */
export async function connectedByName(db: any, userId: number | null): Promise<string | null> {
  if (!userId) return null;
  const [u] = await db.select({ name: users.name }).from(users).where(eq(users.id, userId)).limit(1);
  return u?.name ?? null;
}

/**
 * After the salon picks its organisation, release the others from that
 * sign-in at Xero, so the stored token can reach only this salon's books.
 * Best effort: they are dropped from the row either way.
 */
export async function keepOnlyChosenOrg(db: any, config: XeroConfig | null, tenantId: number, chosen: XeroOrg): Promise<void> {
  const [row] = await db.select().from(xeroConnections).where(eq(xeroConnections.tenantId, tenantId)).limit(1);
  if (!row) return;
  const others = parseXeroOrgs(row.availableOrgs).filter(o => o.connectionId !== chosen.connectionId);
  if (config && others.length) {
    try {
      const access = await xeroAccessToken(db, config, tenantId);
      if (access) {
        for (const org of others) {
          await fetch(`${XERO_CONNECTIONS_URL}/${encodeURIComponent(org.connectionId)}`, { method: "DELETE", headers: { Authorization: `Bearer ${access.token}` } });
        }
      }
    } catch (error) {
      console.error("[xero] could not release the unchosen organisations:", error);
    }
  }
  await db.update(xeroConnections).set({ availableOrgs: JSON.stringify([chosen]) }).where(eq(xeroConnections.id, row.id));
}

export function chooseOrg(orgs: XeroOrg[], xeroTenantId: string): XeroOrg | null {
  return orgs.find(o => o.tenantId === xeroTenantId) ?? null;
}
