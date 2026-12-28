import { router, publicProcedure, protectedProcedure, operationalProcedure } from "../_core/trpc";
import { getSalonStaffBaseUrl } from "../salonLinks";
import { z } from "zod";
import { serialiseStaffOrder, parseStaffOrder } from "../../shared/staffColumnOrder";
import bcrypt from "bcryptjs";
import { getDb } from "../db";
import { staff, users } from "../../drizzle/schema";
import { and, eq, sql } from "drizzle-orm";
import { sdk } from "../_core/sdk";
import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "../_core/cookies";
import { TRPCError } from "@trpc/server";
import crypto from "crypto";
import { sendEmail } from "../email";
import { isValidTimeZone } from "@shared/auditTimestamp";
import { accountAccessFromStaffProfiles } from "@shared/staffAccessRules";
import { canAdministerStaff } from "@shared/staffAdministrators";
import {
  DUMMY_BCRYPT_HASH,
  SIGN_IN_REFUSED_MESSAGE,
  throttleIp,
  staffResetRequestThrottle,
  staffSignInThrottle,
} from "../signInThrottle";

/**
 * How long a staff session token stays valid. The cookie was already 30
 * days (or the browser session); the signed token inside it was a year,
 * so a copied cookie went on working eleven months after it should have
 * expired. The token now lasts as long as the longest cookie that carries it.
 */
const STAFF_SESSION_MS = 1000 * 60 * 60 * 24 * 30;
function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export const authRouter = router({
  // ── Who am I? ─────────────────────────────────────────────────────────────
  me: publicProcedure.query((opts) => opts.ctx.user ?? null),

  // ── Email / password login ─────────────────────────────────────────────────
  login: publicProcedure
    .input(
      z.object({
        email: z.string().email(),
        password: z.string().min(1),
        rememberMe: z.boolean().optional().default(false),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });

      const email = input.email.toLowerCase();
      const ip = throttleIp(ctx.req);
      if (!staffSignInThrottle.allowed(ip, email)) {
        throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: SIGN_IN_REFUSED_MESSAGE });
      }

      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);

      // Compared even when there is no such account, against a dummy
      // hash, so the answer takes the same time either way and cannot be
      // used to find out which emails have a login.
      const valid = await bcrypt.compare(input.password, user?.passwordHash || DUMMY_BCRYPT_HASH);
      if (!user || !user.passwordHash || !valid) {
        staffSignInThrottle.failed(ip, email);
        throw new TRPCError({ code: "UNAUTHORIZED", message: "Invalid email or password" });
      }
      staffSignInThrottle.succeeded(ip, email);

      // The same rule every later request is held to (sdk.authenticateRequest),
      // so a revoked groomer — an admin account — cannot simply sign back in.
      const profiles = await db.select({ portalStatus: staff.portalStatus }).from(staff).where(eq(staff.userId, user.id));
      const access = accountAccessFromStaffProfiles({
        role: user.role,
        isStaffAdministrator: canAdministerStaff(user),
        profileStatuses: profiles.map((p) => p.portalStatus),
      });
      if (!access.allowed) {
        throw new TRPCError({ code: "FORBIDDEN", message: access.reason });
      }

      // Update last signed in
      await db
        .update(users)
        .set({ lastSignedIn: new Date() })
        .where(eq(users.id, user.id));

      // Create session token using the SDK
      const sessionToken = await sdk.createSessionToken(user.openId, {
        name: user.name || user.email || "",
        expiresInMs: STAFF_SESSION_MS,
        sessionVersion: user.sessionVersion,
      });

      const cookieOptions = getSessionCookieOptions(ctx.req);
      // rememberMe = true → 30-day persistent cookie; false → session cookie (expires on browser close)
      if (input.rememberMe) {
        ctx.res.cookie(COOKIE_NAME, sessionToken, { ...cookieOptions, maxAge: STAFF_SESSION_MS });
      } else {
        // Session cookie: omit maxAge so browser discards it on close
        const { maxAge: _omit, ...sessionCookieOptions } = cookieOptions as typeof cookieOptions & { maxAge?: number };
        ctx.res.cookie(COOKIE_NAME, sessionToken, sessionCookieOptions);
      }

      return {
        success: true,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
        },
      };
    }),

  // ── Logout ─────────────────────────────────────────────────────────────────
  logout: publicProcedure.mutation(({ ctx }) => {
    const cookieOptions = getSessionCookieOptions(ctx.req);
    ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
    return { success: true } as const;
  }),

  // ── Change password (admin only) ───────────────────────────────────────────
  changePassword: protectedProcedure
    .input(
      z.object({
        currentPassword: z.string().min(1),
        newPassword: z.string().min(8),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });

      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.id, ctx.user.id))
        .limit(1);

      if (!user?.passwordHash) {
        throw new TRPCError({ code: "UNAUTHORIZED", message: "No password set for this account" });
      }

      const valid = await bcrypt.compare(input.currentPassword, user.passwordHash);
      if (!valid) {
        throw new TRPCError({ code: "UNAUTHORIZED", message: "Current password is incorrect" });
      }

      const newHash = await bcrypt.hash(input.newPassword, 12);
      // Every other device is signed out: if the old password was known to
      // someone else, their session ends now, not in thirty days.
      // Incremented in SQL, then read back, so two changes at once cannot
      // both land on the same version.
      await db.update(users).set({ passwordHash: newHash, sessionVersion: sql`${users.sessionVersion} + 1` }).where(eq(users.id, user.id));
      const [bumped] = await db.select({ sessionVersion: users.sessionVersion }).from(users).where(eq(users.id, user.id)).limit(1);
      const nextVersion = bumped?.sessionVersion ?? (user.sessionVersion ?? 0) + 1;

      // This device stays signed in, on a fresh token carrying the new
      // version. Kept as a session cookie or a 30-day one, whichever the
      // browser holds now cannot be told from here, so 30 days — the same
      // as "remember me", which is what staff on the salon iPads choose.
      const sessionToken = await sdk.createSessionToken(user.openId, {
        name: user.name || user.email || "",
        expiresInMs: STAFF_SESSION_MS,
        sessionVersion: nextVersion,
      });
      ctx.res.cookie(COOKIE_NAME, sessionToken, { ...getSessionCookieOptions(ctx.req), maxAge: STAFF_SESSION_MS });

      return { success: true };
    }),

  // ── Request password reset ─────────────────────────────────────────────────
  requestPasswordReset: publicProcedure
    .input(z.object({ email: z.string().email() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });

      // Same reply whether throttled or not, so the limit reveals nothing.
      if (!staffResetRequestThrottle.take(throttleIp(ctx.req), input.email.toLowerCase())) return { success: true };

      const [user] = await db
        .select({ id: users.id, name: users.name, email: users.email, passwordHash: users.passwordHash, tenantId: users.tenantId })
        .from(users)
        .where(eq(users.email, input.email.toLowerCase()))
        .limit(1);

      // Always return success to prevent email enumeration
      if (!user || !user.passwordHash) return { success: true };

      const token = crypto.randomBytes(32).toString("hex");
      const tokenHash = await bcrypt.hash(token, 10);
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

      // Store the reset token in its own dedicated columns \u2014 the user's
      // actual passwordHash is never touched until they successfully complete
      // the reset with a new password. (A previous version of this code
      // overwrote passwordHash directly with the reset token, which
      // permanently destroyed the account's real password the moment a
      // reset was *requested*, with no way to recover it if the reset was
      // never completed \u2014 e.g. because the email didn't arrive.)
      await db.update(users)
        .set({ passwordResetTokenHash: tokenHash, passwordResetExpiresAt: expiresAt })
        .where(eq(users.id, user.id));

      const resetLink = `${await getSalonStaffBaseUrl(user.tenantId)}/login?reset=${token}&email=${encodeURIComponent(input.email)}`;

      await sendEmail({
        to: input.email,
        subject: "Groomigo — Password Reset Request",
        html: `<p>Hi ${escapeHtml(user.name ?? "there")},</p>
<p>A password reset was requested for your Groomigo account.</p>
<p><a href="${resetLink}" style="background:#00c9a7;color:white;padding:10px 20px;border-radius:6px;text-decoration:none;display:inline-block;margin:12px 0">Reset my password</a></p>
<p>This link expires in 1 hour. If you didn't request this, you can safely ignore this email \u2014 your current password will keep working.</p>
<p>— The Groomigo team</p>`,
      });

      return { success: true };
    }),

  // ── Complete password reset ─────────────────────────────────────────────────
  completePasswordReset: publicProcedure
    .input(z.object({
      email: z.string().email(),
      token: z.string().min(1),
      newPassword: z.string().min(8),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });

      const invalidOrExpired = new TRPCError({
        code: "BAD_REQUEST",
        message: "This reset link is invalid or has expired. Please request a new one.",
      });

      const [user] = await db
        .select({
          id: users.id,
          passwordResetTokenHash: users.passwordResetTokenHash,
          passwordResetExpiresAt: users.passwordResetExpiresAt,
        })
        .from(users)
        .where(eq(users.email, input.email.toLowerCase()))
        .limit(1);

      if (!user || !user.passwordResetTokenHash || !user.passwordResetExpiresAt) throw invalidOrExpired;
      if (user.passwordResetExpiresAt.getTime() < Date.now()) throw invalidOrExpired;

      const tokenValid = await bcrypt.compare(input.token, user.passwordResetTokenHash);
      if (!tokenValid) throw invalidOrExpired;

      const newHash = await bcrypt.hash(input.newPassword, 12);
      // A reset is the "someone has my password" button, so it signs the
      // account out everywhere.
      await db.update(users)
        .set({ passwordHash: newHash, passwordResetTokenHash: null, passwordResetExpiresAt: null, sessionVersion: sql`${users.sessionVersion} + 1` })
        .where(eq(users.id, user.id));

      return { success: true };
    }),

  /**
   * Change the timezone every time on screen is rendered in.
   *
   * `operationalProcedure` rather than `protectedProcedure`: restricted `staff`
   * accounts are exactly the people most likely to be working from another
   * state, and they must be able to set their own clock.
   *
   * Passing null clears it, which falls the account back to the salon's zone.
   */
  setTimezone: operationalProcedure
    .input(z.object({ timezone: z.string().max(64).nullable() }))
    .mutation(async ({ ctx, input }) => {
      if (input.timezone !== null && !isValidTimeZone(input.timezone)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "That is not a timezone this system recognises." });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      await db.update(users).set({ timezone: input.timezone }).where(eq(users.id, ctx.user.id));
      return { success: true, timezone: input.timezone };
    }),

  /**
   * This user's own left-to-right order for the calendar's staff columns.
   *
   * Andy, 26/10/2026: "save it to their profile so any changes becomes
   * their default view." On the user row rather than in localStorage,
   * which is where the existing column FILTER lives — localStorage is
   * per-device, and he works on an iPad and a desktop.
   *
   * operationalProcedure, matching setTimezone: this is a person's own
   * view of their own screen, and a restricted groomer has as much right
   * to arrange their board as anyone.
   *
   * Null clears it and falls back to groomers-then-bathers alphabetical.
   * Ids are not validated against the roster on the way IN — staff come
   * and go, and applyStaffOrder reconciles a stale list on every read, so
   * rejecting an id here would only break saving when somebody leaves.
   */
  setStaffColumnOrder: operationalProcedure
    .input(z.object({ staffIds: z.array(z.number().int().positive()).max(100).nullable() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const stored = input.staffIds === null ? null : serialiseStaffOrder(input.staffIds);
      await db.update(users).set({ staffColumnOrder: stored }).where(eq(users.id, ctx.user.id));
      return { success: true, staffColumnOrder: stored };
    }),

  /** The saved order, for the calendar to apply on load. */
  getStaffColumnOrder: operationalProcedure
    .query(async ({ ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const [row] = await db
        .select({ staffColumnOrder: users.staffColumnOrder })
        .from(users).where(eq(users.id, ctx.user.id)).limit(1);
      return { staffIds: parseStaffOrder(row?.staffColumnOrder) };
    }),
});
