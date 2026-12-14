/**
 * The salon's Xero link (Xero plan stage 2, 14/12/2026). The work is in
 * server/xero.ts; this is the Accounting page's surface.
 *
 * operationalProcedure so a restricted staff login, the accountant, can
 * reach it, and every procedure then checks mayManageXero: the salon's
 * owner, a platform administrator, or the "Accounting & Xero" grant. Anyone
 * else is refused, admins included.
 */
import { z } from "zod";
import { eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { router, operationalProcedure, requireCallerTenant } from "../_core/trpc";
import { getDb } from "../db";
import { xeroConnections } from "../../drizzle/schema";
import { parseXeroOrgs, XERO_CALLBACK_PATH, XERO_NONCE_COOKIE, XERO_STATE_TTL_MS } from "@shared/xeroConnection";
import {
  checkXeroConnection, chooseOrg, connectedByName, disconnectXero, keepOnlyChosenOrg, mayManageXero, newXeroNonce, xeroConfig, xeroConnectUrl,
  xeroReturnBaseFor,
} from "../xero";

const NOT_ALLOWED = "Only the salon owner, or someone given Accounting & Xero, can manage this salon's Xero.";
const NOT_SET_UP = "Xero isn't set up on Groomigo yet.";

async function guard(ctx: { user: { id: number; email?: string | null } | null; tenantId?: number | null }) {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
  const tenantId = requireCallerTenant(ctx);
  if (!(await mayManageXero(db, ctx.user, tenantId))) throw new TRPCError({ code: "FORBIDDEN", message: NOT_ALLOWED });
  return { db, tenantId };
}

export const xeroRouter = router({
  status: operationalProcedure.query(async ({ ctx }) => {
    const { db, tenantId } = await guard(ctx);
    const [row] = await db.select().from(xeroConnections).where(eq(xeroConnections.tenantId, tenantId)).limit(1);
    return {
      configured: xeroConfig() !== null,
      connection: row ? {
        orgName: row.xeroTenantName,
        choosing: !row.xeroTenantId,
        orgs: parseXeroOrgs(row.availableOrgs).map(o => ({ tenantId: o.tenantId, name: o.name })),
        connectedAt: row.connectedAt,
        connectedBy: await connectedByName(db, row.connectedByUserId),
      } : null,
    };
  }),

  startConnect: operationalProcedure.mutation(async ({ ctx }) => {
    const { db, tenantId } = await guard(ctx);
    const config = xeroConfig();
    if (!config) throw new TRPCError({ code: "PRECONDITION_FAILED", message: NOT_SET_UP });
    const [existing] = await db.select({ id: xeroConnections.id }).from(xeroConnections).where(eq(xeroConnections.tenantId, tenantId)).limit(1);
    if (existing) throw new TRPCError({ code: "CONFLICT", message: "This salon already has Xero connected. Disconnect it first." });
    const base = xeroReturnBaseFor(typeof ctx.req.headers.origin === "string" ? ctx.req.headers.origin : null);
    const nonce = newXeroNonce();
    // Ties the round trip to this browser; read and cleared by the callback.
    ctx.res.cookie(XERO_NONCE_COOKIE, nonce, {
      httpOnly: true, secure: base.startsWith("https://"), sameSite: "lax",
      path: XERO_CALLBACK_PATH, maxAge: XERO_STATE_TTL_MS,
    });
    return { url: xeroConnectUrl(config, { tenantId, userId: ctx.user!.id, nonce, base }) };
  }),

  chooseOrganisation: operationalProcedure
    .input(z.object({ xeroTenantId: z.string().min(1).max(64) }))
    .mutation(async ({ input, ctx }) => {
      const { db, tenantId } = await guard(ctx);
      const [row] = await db.select().from(xeroConnections).where(eq(xeroConnections.tenantId, tenantId)).limit(1);
      if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Xero isn't connected." });
      const org = chooseOrg(parseXeroOrgs(row.availableOrgs), input.xeroTenantId);
      if (!org) throw new TRPCError({ code: "BAD_REQUEST", message: "That organisation wasn't authorised in this sign-in." });
      if (row.xeroTenantId) throw new TRPCError({ code: "CONFLICT", message: "This salon's organisation is already chosen. Disconnect to change it." });
      await db.update(xeroConnections).set({ xeroTenantId: org.tenantId, xeroTenantName: org.name }).where(eq(xeroConnections.id, row.id));
      await keepOnlyChosenOrg(db, xeroConfig(), tenantId, org);
      return { orgName: org.name };
    }),

  checkConnection: operationalProcedure.mutation(async ({ ctx }) => {
    const { db, tenantId } = await guard(ctx);
    const config = xeroConfig();
    if (!config) throw new TRPCError({ code: "PRECONDITION_FAILED", message: NOT_SET_UP });
    try {
      return await checkXeroConnection(db, config, tenantId);
    } catch (error) {
      console.error("[xero] connection check failed:", error);
      return { ok: false, orgName: null };
    }
  }),

  disconnect: operationalProcedure.mutation(async ({ ctx }) => {
    const { db, tenantId } = await guard(ctx);
    return await disconnectXero(db, xeroConfig(), tenantId);
  }),
});
