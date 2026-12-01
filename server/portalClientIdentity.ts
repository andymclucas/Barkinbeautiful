/**
 * Which client a portal request comes from: a portal link's token, or the
 * signed-in portal session cookie. Null when neither is valid.
 *
 * The one rule behind clientPortal's resolvePortalClient (server/routers.ts),
 * here on its own so a plain Express route can ask it too: the portal's dog
 * photos (server/uploadRoutes.ts, ticket 0120). Two copies of who-is-this is
 * how two doors end up with different locks.
 */
import { and, eq } from "drizzle-orm";
import { clientPortalAccess, clients } from "../drizzle/schema";
import { hashClientPortalToken, isClientPortalLinkExpired } from "../shared/clientPortalAccess";
import { readClientPortalSession } from "./clientPortalSession";

export type PortalClientIdentity = { clientId: number; tenantId: number };

export type PortalIdentityFailure = "link" | "session";

export async function identifyPortalClient(
  db: any,
  token: string | undefined,
  req: any,
): Promise<{ ok: true; identity: PortalClientIdentity } | { ok: false; reason: PortalIdentityFailure }> {
  if (token) {
    const [access] = await db.select({
      clientId: clientPortalAccess.clientId,
      tenantId: clientPortalAccess.tenantId,
      expiresAt: clientPortalAccess.expiresAt,
    })
      .from(clientPortalAccess)
      .where(and(eq(clientPortalAccess.tokenHash, hashClientPortalToken(token)), eq(clientPortalAccess.status, "active")))
      .limit(1);
    if (!access || isClientPortalLinkExpired(access.expiresAt)) return { ok: false, reason: "link" };
    return { ok: true, identity: { clientId: access.clientId as number, tenantId: access.tenantId as number } };
  }
  const session = await readClientPortalSession(req);
  if (!session) return { ok: false, reason: "session" };
  const [client] = await db.select({ id: clients.id, tenantId: clients.tenantId })
    .from(clients)
    .where(and(eq(clients.id, session.clientId), eq(clients.tenantId, session.tenantId), eq(clients.portalAccountStatus, "active"), eq(clients.portalSessionVersion, session.sessionVersion)))
    .limit(1);
  if (!client) return { ok: false, reason: "session" };
  return { ok: true, identity: { clientId: client.id as number, tenantId: client.tenantId as number } };
}
