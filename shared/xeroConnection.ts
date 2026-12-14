/**
 * The pure parts of a salon's Xero link (Xero plan stage 2, 14/12/2026).
 * The network calls, token encryption and signed state are in server/xero.ts.
 */

/** Xero's sign-in and API addresses. */
export const XERO_AUTHORIZE_URL = "https://login.xero.com/identity/connect/authorize";
export const XERO_TOKEN_URL = "https://identity.xero.com/connect/token";
export const XERO_REVOKE_URL = "https://identity.xero.com/connect/revocation";
export const XERO_CONNECTIONS_URL = "https://api.xero.com/connections";

/**
 * What Groomigo asks Xero for at this stage: staying connected
 * (offline_access) and reading the organisation's settings, which is what
 * stage 3's account-code screen needs. Writing invoices comes with stage 4
 * and will ask the salon to reconnect with the wider permission. Override
 * with XERO_SCOPES if Xero's permission names change.
 */
export const XERO_DEFAULT_SCOPES = "offline_access accounting.settings.read";

/** A link started more than this long ago is refused when Xero sends the person back. */
export const XERO_STATE_TTL_MS = 10 * 60 * 1000;

/** Refresh the access token when it has less than this left. */
export const XERO_REFRESH_MARGIN_MS = 2 * 60 * 1000;

export type XeroOrg = { connectionId: string; tenantId: string; name: string };

export function xeroAuthorizeUrl(input: { clientId: string; redirectUri: string; scopes: string; state: string }): string {
  const q = new URLSearchParams({
    response_type: "code",
    client_id: input.clientId,
    redirect_uri: input.redirectUri,
    scope: input.scopes,
    state: input.state,
  });
  return `${XERO_AUTHORIZE_URL}?${q.toString()}`;
}

/**
 * The organisations authorised in THIS sign-in, and no others. Xero's
 * /connections lists every organisation the person ever linked to the app,
 * and an accountant has linked many clients' books, so falling back to that
 * list would offer another client's Xero to this salon. Only those sharing
 * this sign-in's authentication event id count; none means none.
 */
export function orgsFromConnections(
  connections: ReadonlyArray<{ id?: string; tenantId?: string; tenantName?: string | null; tenantType?: string; authEventId?: string | null }>,
  authEventId: string | null,
): XeroOrg[] {
  const orgs = connections.filter(c => (c.tenantType ?? "ORGANISATION") === "ORGANISATION" && c.id && c.tenantId);
  const fromThisSignIn = authEventId ? orgs.filter(c => c.authEventId === authEventId) : [];
  return fromThisSignIn.map(c => ({ connectionId: c.id!, tenantId: c.tenantId!, name: c.tenantName?.trim() || "Unnamed organisation" }));
}

export function parseXeroOrgs(value: string | null | undefined): XeroOrg[] {
  if (!value) return [];
  try {
    const raw = JSON.parse(value);
    if (!Array.isArray(raw)) return [];
    return raw.filter((o): o is XeroOrg =>
      o && typeof o.connectionId === "string" && typeof o.tenantId === "string" && typeof o.name === "string");
  } catch {
    return [];
  }
}

/** Does this access token need refreshing before use? */
export function xeroTokenNeedsRefresh(expiresAt: Date, now: Date = new Date()): boolean {
  return expiresAt.getTime() - now.getTime() < XERO_REFRESH_MARGIN_MS;
}

/** The cookie that ties Xero's round trip to the browser that started it. */
export const XERO_NONCE_COOKIE = "groomigo_xero_nonce";

/** Where Xero sends the person back to, relative to the app's own address. */
export const XERO_CALLBACK_PATH = "/api/xero/callback";

/** The message the Accounting page shows for each outcome of the round trip. */
export const XERO_RETURN_MESSAGES: Record<string, string> = {
  connected: "Xero is connected.",
  choose: "Xero is linked. Choose which organisation this salon uses.",
  denied: "Xero wasn't connected: access was not approved in Xero.",
  expired: "That Xero sign-in took too long. Press Connect Xero again.",
  forbidden: "You don't have permission to connect this salon's Xero.",
  none: "No Xero organisation was authorised. Press Connect Xero and tick the salon's organisation.",
  failed: "Xero didn't accept the connection. Try again, and report a problem if it keeps happening.",
  browser: "That Xero sign-in was started in a different browser. Press Connect Xero here and finish it in this browser.",
  already: "This salon already has Xero connected. Disconnect it first to link a different organisation.",
};
