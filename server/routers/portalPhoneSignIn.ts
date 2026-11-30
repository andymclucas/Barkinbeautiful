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
 *   - requestCode answers the same, and as fast, whatever the number (the
 *     text is sent without waiting), so it cannot be used to find clients.
 *   - One text per number per minute and five per hour; ten requests per
 *     IP per hour; at most PHONE_TEXTS_PER_HOUR texts an hour in all.
 *   - A code is honoured only within 15 minutes of a text actually sent
 *     for that number, and once: any sign-in on the number changes what
 *     the code is tied to.
 *   - Five wrong codes per number per 15 minutes, and thirty tries per IP
 *     per hour, counted BEFORE the database is asked anything.
 *
 * **The service agreement comes before the session, not after.** Until
 * 30/11/2026 an active portal always meant a signed agreement, because
 * completeSetup refused to activate without one, and most portal
 * procedures (booking, cancelling, cards, chat) rely on that and do not
 * check again. So a client with anything left to sign is NOT given a
 * session: redeemCode returns the agreements, the page shows them, and the
 * same verified code is sent back with the signature. Only then is the
 * portal turned on and the cookie set. The invariant holds.
 */
import { z } from "zod";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { router, publicProcedure } from "../_core/trpc";
import { getDb } from "../db";
import { clients, systemNotifications, tenants } from "../../drizzle/schema";
import { sendSms } from "../sms";
import { heldClientIds } from "../portalInviteCampaign";
import { loadPendingAgreements, recordPortalSignatures, requestIp } from "../portalAgreements";
import { phoneSignInCode, phoneSignInCodeMatches, setClientPortalSessionCookie, signInCodeWindow } from "../clientPortalSession";
import { ipRequestAllowed } from "@shared/portalPasswordReset";
import { clientSalonName } from "@shared/salonBrand";
import {
  PHONE_CODE_LIFETIME_MS, PHONE_CODE_SENT_MESSAGE, mobileMatchKey, mobileStoredForms, mobileToE164, normaliseAuMobile,
  phoneSignInAccounts, phoneSignInChoices, phoneSignInClaim, phoneSignInSms,
} from "@shared/portalPhoneSignIn";

/** A ceiling on the salon's Twilio bill if the per-number and per-IP limits are walked round. */
const PHONE_TEXTS_PER_HOUR = 200;
const HOUR = 60 * 60 * 1000;

/* In memory: one web process, and a restart only forgives (and, because
   a code needs a text sent since, a restart also voids every code). */
const sentByMobile = new Map<string, number[]>();
const requestsByIp = new Map<string, number[]>();
const triesByIp = new Map<string, number[]>();
const wrongByMobile = new Map<string, number[]>();
let textsThisHour: number[] = [];

/** Keys are chosen by whoever calls, so no map may grow without bound. */
function remember(map: Map<string, number[]>, key: string, times: number[]) {
  if (map.size > 20_000 && !map.has(key)) map.clear();
  map.set(key, times);
}

function recent(map: Map<string, number[]>, key: string, windowMs: number, now: number) {
  return (map.get(key) ?? []).filter((t) => now - t < windowMs);
}

function callerIp(req: any): string {
  const forwarded = String(req?.headers?.["x-forwarded-for"] ?? "").split(",").map((p) => p.trim()).filter(Boolean);
  return forwarded.at(-1) ?? String(req?.socket?.remoteAddress ?? "unknown");
}

/** Every client on this mobile who may sign in with it. */
async function accountsForMobile(db: any, mobile: string) {
  const rows = await db.select({
    id: clients.id,
    tenantId: clients.tenantId,
    status: clients.status,
    firstName: clients.firstName,
    lastName: clients.lastName,
    portalAccountStatus: clients.portalAccountStatus,
    portalSessionVersion: clients.portalSessionVersion,
    portalLastSignedInAt: clients.portalLastSignedInAt,
    smsOptedOutAt: clients.smsOptedOutAt,
  }).from(clients).where(inArray(sql`REGEXP_REPLACE(${clients.phone}, '[^0-9]', '')`, mobileStoredForms(mobile)));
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
      remember(requestsByIp, ip, ipCheck.allowed ? [...ipCheck.keep, now] : ipCheck.keep);
      if (!ipCheck.allowed) return answer;

      const key = mobileMatchKey(mobile);
      const sent = recent(sentByMobile, key, HOUR, now);
      if (sent.length >= 5 || (sent.length > 0 && now - sent[sent.length - 1] < 60 * 1000)) return answer;
      textsThisHour = textsThisHour.filter((t) => now - t < HOUR);
      if (textsThisHour.length >= PHONE_TEXTS_PER_HOUR) {
        console.error("[portal] phone sign-in hourly text cap reached; refusing until it clears");
        return answer;
      }

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const accounts = await accountsForMobile(db, mobile);
      if (accounts.length === 0) return answer;
      remember(sentByMobile, key, [...sent, now]);
      textsThisHour.push(now);

      const tenantIds = Array.from(new Set(accounts.map((a) => a.tenantId)));
      const code = phoneSignInCode(key, phoneSignInClaim(accounts), signInCodeWindow(now));
      // Not awaited: waiting for Twilio only for numbers on file would make
      // the answer slower for clients than for strangers.
      void (async () => {
        const salons = await db.select({ name: tenants.name }).from(tenants).where(inArray(tenants.id, tenantIds));
        const salonName = tenantIds.length === 1 ? clientSalonName(salons[0]?.name) : "salon";
        await sendSms(mobileToE164(mobile), phoneSignInSms(salonName, code), {
          tenantId: accounts[0].tenantId,
          trigger: "automated",
          type: "portal_sign_in_code",
        });
      })().catch((error: unknown) => { console.error("[portal] sign-in code text failed", error); });
      return answer;
    }),

  /**
   * Check the code. A number on several clients first returns their names
   * to pick from; a client with an agreement to sign gets the agreement
   * back instead of a session. Each step resends the same code.
   */
  redeemCode: publicProcedure
    .input(z.object({
      mobile: z.string().trim().min(8).max(20),
      code: z.string().trim().min(6).max(12),
      clientId: z.number().int().positive().optional(),
      signedName: z.string().trim().max(200).optional(),
      documentIds: z.array(z.number().int().positive()).min(1).max(20).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const wrong = new TRPCError({ code: "UNAUTHORIZED", message: "That code didn't work. Check the latest text, or ask for a new code." });
      const tooMany = new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Too many tries. Ask for a new code in a few minutes." });
      const now = Date.now();
      const ip = callerIp(ctx.req);
      const ipTries = recent(triesByIp, ip, HOUR, now);
      if (ipTries.length >= 30) throw tooMany;
      remember(triesByIp, ip, [...ipTries, now]);

      const mobile = normaliseAuMobile(input.mobile);
      if (!mobile) throw wrong;
      const key = mobileMatchKey(mobile);
      const tries = recent(wrongByMobile, key, 15 * 60 * 1000, now);
      if (tries.length >= 5) throw tooMany;
      // A code only counts if a text went to this number in the last 15
      // minutes. Without it the code is a pure function of the clock and
      // could be guessed without any text ever being sent.
      const sent = sentByMobile.get(key) ?? [];
      if (sent.length === 0 || now - sent[sent.length - 1] > PHONE_CODE_LIFETIME_MS) {
        remember(wrongByMobile, key, [...tries, now]);
        throw wrong;
      }

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const accounts = await accountsForMobile(db, mobile);
      if (accounts.length === 0 || !phoneSignInCodeMatches(key, phoneSignInClaim(accounts), input.code, now)) {
        remember(wrongByMobile, key, [...tries, now]);
        throw wrong;
      }

      if (accounts.length > 1 && input.clientId === undefined) {
        return { success: false as const, choose: phoneSignInChoices(accounts) };
      }
      const client = accounts.length === 1 ? accounts[0] : accounts.find((a) => a.id === input.clientId);
      if (!client) throw wrong;

      // The agreement, before any session (see the note at the top).
      let pending = await loadPendingAgreements(db, client.tenantId, client.id);
      if (pending.length > 0 && input.signedName && input.documentIds) {
        const signed = await recordPortalSignatures(db, {
          tenantId: client.tenantId, clientId: client.id, documentIds: input.documentIds, signedName: input.signedName,
          ip: requestIp(ctx.req), userAgent: String(ctx.req?.headers?.["user-agent"] ?? "") || null,
        });
        if (!signed.ok) throw new TRPCError({ code: "BAD_REQUEST", message: signed.error });
        pending = await loadPendingAgreements(db, client.tenantId, client.id);
      }
      if (pending.length > 0) {
        const [salon] = await db.select({ name: tenants.name }).from(tenants).where(eq(tenants.id, client.tenantId)).limit(1);
        return {
          success: false as const,
          agreements: pending,
          clientId: client.id,
          firstName: client.firstName,
          salonName: clientSalonName(salon?.name),
        };
      }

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
      if (turningOn) {
        // The bell, as completeSetup does. Caught: never the reason a client cannot get in.
        await db.insert(systemNotifications).values({
          tenantId: client.tenantId, kind: "client_portal_activated", clientId: client.id, detail: "Signed in by mobile for the first time.",
        }).catch((err: unknown) => console.error("[portal] activation notification failed", err));
      }
      await setClientPortalSessionCookie(ctx.res, ctx.req, { clientId: client.id, tenantId: client.tenantId, sessionVersion: nextVersion });
      return { success: true as const, firstTime: turningOn };
    }),
});
