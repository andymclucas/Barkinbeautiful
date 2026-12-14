/**
 * Where Xero sends the person back after they approve (or refuse) the link.
 *
 * The signed state names the salon, the person and the Groomigo address
 * they started from; the httpOnly nonce cookie set when they pressed
 * Connect Xero must match it, so a link started in one browser cannot be
 * finished by someone else in another. Their right to connect is checked
 * again here. Always ends by sending them to /accounting with a short
 * outcome word that the page turns into a message (shared/xeroConnection.ts).
 */
import type { Express, Request, Response } from "express";
import { parse as parseCookieHeader } from "cookie";
import { timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { users } from "../drizzle/schema";
import { getDb } from "./db";
import { XERO_CALLBACK_PATH, XERO_NONCE_COOKIE } from "@shared/xeroConnection";
import { completeXeroConnection, mayManageXero, verifyState, xeroConfig, xeroReturnBases } from "./xero";

function sameNonce(a: string | undefined, b: string): boolean {
  if (!a) return false;
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function registerXeroRoutes(app: Express) {
  app.get(XERO_CALLBACK_PATH, async (req: Request, res: Response) => {
    let base = xeroReturnBases()[0];
    const back = (outcome: string) => {
      res.clearCookie(XERO_NONCE_COOKIE, { path: XERO_CALLBACK_PATH });
      return res.redirect(302, `${base}/accounting?xero=${outcome}`);
    };
    try {
      const config = xeroConfig();
      if (!config) return back("failed");
      const state = verifyState(typeof req.query.state === "string" ? req.query.state : undefined);
      if (state === "expired") return back("expired");
      if (state === "invalid") return back("failed");
      base = state.base;
      const cookieNonce = parseCookieHeader(req.headers.cookie ?? "")[XERO_NONCE_COOKIE];
      if (!sameNonce(cookieNonce, state.nonce)) return back("browser");
      if (typeof req.query.error === "string") return back("denied");
      const code = typeof req.query.code === "string" ? req.query.code : "";
      if (!code) return back("failed");
      const db = await getDb();
      if (!db) return back("failed");
      const [user] = await db.select({ id: users.id, email: users.email }).from(users).where(eq(users.id, state.userId)).limit(1);
      if (!(await mayManageXero(db, user, state.tenantId))) return back("forbidden");
      return back(await completeXeroConnection(db, config, { code, state }));
    } catch (error) {
      console.error("[xero] callback failed:", error);
      return back("failed");
    }
  });
}
