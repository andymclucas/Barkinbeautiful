import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import { ForbiddenError } from "@shared/_core/errors";
import { parse as parseCookieHeader } from "cookie";
import type { Request } from "express";
import { SignJWT, jwtVerify } from "jose";
import type { User } from "../../drizzle/schema";
import * as db from "../db";
import { ENV } from "./env";
import { shouldRecordSignIn } from "@shared/signInTouch";
import { accountAccessFromStaffProfiles } from "@shared/staffAccessRules";
import { canAdministerStaff } from "@shared/staffAdministrators";

// Utility function
const isNonEmptyString = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0;

export type SessionPayload = {
  openId: string;
  appId: string;
  name: string;
  /** users.session_version when the token was issued. Absent on older tokens, read as 0. */
  sessionVersion?: number;
};

// Authentication is self-hosted email+password and does not require an external
// app identifier. This explicit, non-empty audience marker keeps the signed
// session validation contract intact, unchanged from before the migration away
// from Manus OAuth — so sessions issued previously still verify.
const SELF_HOSTED_PASSWORD_APP_ID = "groomigo-self-hosted-password";

class SDKServer {
  private parseCookies(cookieHeader: string | undefined) {
    if (!cookieHeader) {
      return new Map<string, string>();
    }

    const parsed = parseCookieHeader(cookieHeader);
    return new Map(Object.entries(parsed));
  }

  private getSessionSecret() {
    const secret = ENV.cookieSecret;
    return new TextEncoder().encode(secret);
  }

  /**
   * Create a signed session token for a user's openId.
   * @example
   * const sessionToken = await sdk.createSessionToken(user.openId, { name: user.name });
   */
  async createSessionToken(
    openId: string,
    options: { expiresInMs?: number; name?: string; sessionVersion?: number } = {}
  ): Promise<string> {
    return this.signSession(
      {
        openId,
        appId: ENV.appId || SELF_HOSTED_PASSWORD_APP_ID,
        name: options.name || "",
        sessionVersion: options.sessionVersion ?? 0,
      },
      options
    );
  }

  async signSession(
    payload: SessionPayload,
    options: { expiresInMs?: number } = {}
  ): Promise<string> {
    const issuedAt = Date.now();
    const expiresInMs = options.expiresInMs ?? ONE_YEAR_MS;
    const expirationSeconds = Math.floor((issuedAt + expiresInMs) / 1000);
    const secretKey = this.getSessionSecret();

    return new SignJWT({
      openId: payload.openId,
      appId: payload.appId,
      name: payload.name,
      sv: payload.sessionVersion ?? 0,
    })
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setExpirationTime(expirationSeconds)
      .sign(secretKey);
  }

  async verifySession(
    cookieValue: string | undefined | null
  ): Promise<{ openId: string; appId: string; name: string; sessionVersion: number } | null> {
    if (!cookieValue) {
      console.warn("[Auth] Missing session cookie");
      return null;
    }

    try {
      const secretKey = this.getSessionSecret();
      const { payload } = await jwtVerify(cookieValue, secretKey, {
        algorithms: ["HS256"],
      });
      const { openId, appId, name, sv } = payload as Record<string, unknown>;

      if (
        !isNonEmptyString(openId) ||
        !isNonEmptyString(appId) ||
        !isNonEmptyString(name)
      ) {
        console.warn("[Auth] Session payload missing required fields");
        return null;
      }

      return {
        openId,
        appId,
        name,
        // Tokens issued before session versions existed carry none; they
        // match the column's default of 0, so nobody was signed out by
        // the change itself.
        sessionVersion: typeof sv === "number" && Number.isInteger(sv) ? sv : 0,
      };
    } catch (error) {
      console.warn("[Auth] Session verification failed", String(error));
      return null;
    }
  }

  async authenticateRequest(req: Request): Promise<AuthenticatedUser> {
    // 1. Prefer the session cookie.
    const cookies = this.parseCookies(req.headers.cookie);
    let sessionToken = cookies.get(COOKIE_NAME);

    // 2. Fall back to a bearer token, for clients where the browser blocks
    //    cookies (Safari ITP, private browsing, iOS/Android WebView).
    if (!sessionToken) {
      const authHeader = req.headers.authorization;
      if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
        sessionToken = authHeader.slice(7);
      }
    }

    const session = await this.verifySession(sessionToken);

    if (!session) {
      throw ForbiddenError("Invalid session cookie");
    }

    const signedInAt = new Date();
    const user = await db.getUserByOpenId(session.openId);

    // Previously, an unknown openId was synced from the Manus OAuth server.
    // That server is no longer part of this deployment, and with self-hosted
    // password authentication every session belongs to a user row created at
    // sign-up — so an unknown openId now means a stale or forged session rather
    // than a user who simply has not been mirrored yet. Fail clearly.
    if (!user) {
      throw ForbiddenError("User not found for this session");
    }

    // A password change or reset bumps users.session_version, and every
    // token issued before it stops working here — on every device.
    if (session.sessionVersion !== (user.sessionVersion ?? 0)) {
      throw ForbiddenError("This session ended when the password was changed. Please sign in again.");
    }

    // A revoked or removed person is signed out on their next request,
    // whatever their session cookie says. See accountAccessFromStaffProfiles.
    // Fails closed: if the staff rows cannot be read, the user row above
    // could not have been either.
    const access = accountAccessFromStaffProfiles({
      role: user.role,
      isStaffAdministrator: canAdministerStaff(user),
      profileStatuses: await db.getStaffProfileStatuses(user.id),
    });
    if (!access.allowed) {
      throw ForbiddenError(access.reason);
    }

    // Every request used to rewrite this row — on the 5-second board polls
    // that was ~16,000 writes a day on a closed Sunday. Nothing reads it
    // finer than "recently", so touch it at most every few minutes.
    if (shouldRecordSignIn(user.lastSignedIn ?? null, signedInAt)) {
      await db.upsertUser({
        openId: user.openId,
        lastSignedIn: signedInAt,
      });
    }

    return user;
  }
}

/**
 * Result of `sdk.authenticateRequest`.
 *
 * `isCron` is retained on the type because scheduled handlers still check it,
 * but nothing sets it any more: cron callbacks authenticate with the
 * CRON_SECRET bearer token instead of a platform-issued cron session.
 */
export type AuthenticatedUser = User & {
  taskUid?: string;
  isCron?: boolean;
};

export const sdk = new SDKServer();
