/**
 * Client portal sign-in with a code texted to the client's mobile
 * (ticket 0108, Andy, 30/11/2026). The rules are in
 * shared/portalPhoneSignIn.ts; this file sends the code and opens the
 * session.
 *
 * Both procedures are public: they are how somebody who is not signed in
 * gets in. What bounds them:
 *
 *   - A code is only ever texted to a number already on a client record,
 *     so the form cannot be used to text strangers.
 *   - requestCode answers the same whatever the number, so it cannot be
 *     used to find out who is a client.
 *   - One text per number per minute and five per hour; ten requests per
 *     IP per hour.
 *   - Five wrong codes per number per 15 minutes, then refused, so the
 *     million combinations cannot be walked.
 *   - A code works for 15 minutes and once: any sign-in on the number
 *     changes what the code is tied to.
 *
 * A client whose portal was never turned on is turned on here, at their
 * first sign-in. The portal then shows the service agreement before
 * anything else, and the booking procedures refuse anyone who has not
 * signed it (loadPendingAgreements), so this cannot skip the agreement.
 */
import { z } from "zod";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { router, publicProcedure } from "../_core/trpc";
import { getDb } from "../db";
import { clients, tenants } from "../../drizzle/schema";
import { sendSms } from "../sms";
import { heldClientIds } from "../portalInviteCampaign";
import { phoneSignInCode, phoneSignInCodeMatches, setClientPortalSessionCookie, signInCodeWindow } from "../clientPortalSession";
import { ipRequestAllowed } from "@shared/portalPasswordReset";
import { clientSalonName } from "@shared/salonBrand";
import {
  PHONE_CODE_SENT_MESSAGE, mobileMatchKey, mobileToE164, normaliseAuMobile,
  phoneSignInAccounts, phoneSignInChoices, phoneSignInClaim, phoneSignInSms,
} from "@shared/portalPhoneSignIn";

/** In memory: one web process, and a restart only forgives. */
const sentByMobile = new Map<string, number[]>();
const requestsByIp = new Map<string, number[]>();
const wrongByMobile = new Map<string, number[]>();

function callerIp(req: any): string {
  const forwarded = String(req?.headers?.["x-forwarded-for"] ?? "").split(",").map((p) => p.trim()).filter(Boolean);
  return forwarded.at(-1) ?? String(req?.socket?.remoteAddress ?? "unknown");
}

/** Every client on this mobile who may sign in with it. */
async function accountsForMobile(db: any, mobile: string) {
  const key = mobileMatchKey(mobile);
  const rows = await db.select({
    id: clients.id,
    tenantId: clients.tenantId,
    firstName: clients.firstName,
    lastName: clients.lastName,
    portalAccountStatus: clients.portalAccountStatus,
    portalSessionVersion: clients.portalSessionVersion,
    portalLastSignedInAt: clients.portalLastSignedInAt,
    smsOptedOutAt: clients.smsOptedOutAt,
  }).from(clients).where(sql`RIGHT(REGEXP_REPLACE(${clients.phone}, '[^0-9]', ''), 9) = ${key}`);
  return phoneSignInAccounts(rows as any[], (c: { tenantId: number; id: number }) => heldClientIds(c.tenantId).has(c.id));
}

export const portalPhoneSignInRouter = router({
  requestCode: publicProcedure
    .input(z.object({ mobile: z.string().trim().min(8).max(20) }))
    .mutation(async ({ input, ctx }) => {
      const answer = { success: true as const, message: PHONE_CODE_SENT_MESSAGE };
      const mobile = normaliseAuMobile(input.mobile);
      if (!mobile) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Please enter an Australian mobile number, like 0412 345 678." });
      }
      const now = Date.now();
      const ip = callerIp(ctx.req);
      const ipCheck = ipRequestAllowed(requestsByIp.get(ip) ?? [], now);
      requestsByIp.set(ip, ipCheck.allowed ? [...ipCheck.keep, now] : ipCheck.keep);
      if (!ipCheck.allowed) return answer;

      const key = mobileMatchKey(mobile);
      const sent = (sentByMobile.get(key) ?? []).filter((t) => now - t < 60 * 60 * 1000);
      if (sent.length >= 5 || (sent.length > 0 && now - sent[sent.length - 1] < 60 * 1000)) return answer;

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const accounts = await accountsForMobile(db, mobile);
      if (accounts.length === 0) return answer;
      sentByMobile.set(key, [...sent, now]);

      const tenantIds = Array.from(new Set(accounts.map((a) => a.tenantId)));
      const salons = await db.select({ id: tenants.id, name: tenants.name }).from(tenants).where(inArray(tenants.id, tenantIds));
      const salonName = tenantIds.length === 1 ? clientSalonName(salons[0]?.name) : "salon";
      const code = phoneSignInCode(key, phoneSignInClaim(accounts), signInCodeWindow(now));
      await sendSms(mobileToE164(mobile), phoneSignInSms(salonName, code), {
        tenantId: accounts[0].tenantId,
        trigger: "automated",
        type: "portal_sign_in_code",
      }).catch((error: unknown) => { console.error("[portal] sign-in code text failed", error); });
      return answer;
    }),

  /**
   * Check the code. A number on one client signs straight in; a number on
   * several returns their names to pick from, and the same code is sent
   * again with the chosen clientId.
   */
  redeemCode: publicProcedure
    .input(z.object({
      mobile: z.string().trim().min(8).max(20),
      code: z.string().trim().min(6).max(12),
      clientId: z.number().int().positive().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const wrong = new TRPCError({ code: "UNAUTHORIZED", message: "That code didn't work. Check the latest text, or ask for a new code." });
      const mobile = normaliseAuMobile(input.mobile);
      if (!mobile) throw wrong;
      const key = mobileMatchKey(mobile);
      const now = Date.now();
      const tries = (wrongByMobile.get(key) ?? []).filter((t) => now - t < 15 * 60 * 1000);
      if (tries.length >= 5) {
        throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Too many tries. Ask for a new code in a few minutes." });
      }

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const accounts = await accountsForMobile(db, mobile);
      if (accounts.length === 0 || !phoneSignInCodeMatches(key, phoneSignInClaim(accounts), input.code, now)) {
        wrongByMobile.set(key, [...tries, now]);
        throw wrong;
      }

      if (accounts.length > 1 && input.clientId === undefined) {
        return { success: false as const, choose: phoneSignInChoices(accounts) };
      }
      const client = accounts.length === 1 ? accounts[0] : accounts.find((a) => a.id === input.clientId);
      if (!client) throw wrong;

      const lastAt = client.portalLastSignedInAt ? new Date(client.portalLastSignedInAt) : null;
      const signedInAt = new Date(Math.max(now, (lastAt?.getTime() ?? 0) + 1000));
      const turningOn = client.portalAccountStatus !== "active";
      const nextVersion = turningOn ? client.portalSessionVersion + 1 : client.portalSessionVersion;
      // Conditional on the state the code was tied to, so two tabs racing
      // the same code open one session, not two.
      const result = await db.update(clients).set({
        portalLastSignedInAt: signedInAt,
        ...(turningOn ? { portalAccountStatus: "active" as const, portalSessionVersion: nextVersion } : {}),
        updatedAt: new Date(),
      }).where(and(
        eq(clients.id, client.id),
        eq(clients.tenantId, client.tenantId),
        eq(clients.portalSessionVersion, client.portalSessionVersion),
        lastAt ? eq(clients.portalLastSignedInAt, lastAt) : isNull(clients.portalLastSignedInAt),
        inArray(clients.portalAccountStatus, ["not_enabled", "setup_pending", "active"]),
      ));
      if (Number((result as any)?.[0]?.affectedRows ?? 0) !== 1) throw wrong;
      wrongByMobile.delete(key);
      await setClientPortalSessionCookie(ctx.res, ctx.req, { clientId: client.id, tenantId: client.tenantId, sessionVersion: nextVersion });
      return { success: true as const, firstTime: turningOn };
    }),
});
