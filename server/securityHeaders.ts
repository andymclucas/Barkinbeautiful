/**
 * Baseline security headers on every response.
 *
 * Before this the app sent none at all: no HSTS, no framing rule, no
 * referrer policy. Deliberately conservative — nothing here can stop a
 * script, a style, Stripe or Google Maps loading, because a full script
 * CSP needs testing against every page and a mistake would blank the
 * salon's screens. What it does:
 *
 * - HSTS: once a browser has seen the site over https it refuses plain
 *   http for a year, so a café Wi-Fi cannot downgrade a staff login.
 *   No includeSubDomains — other barkinbeautiful.com.au hosts are not
 *   ours to commit to https.
 * - Framing: the app cannot be put inside another site's iframe, which is
 *   what clickjacking needs (a hidden "Charge card" button under a decoy).
 *   /book and /join are left frameable in case the salon's own website
 *   embeds them; they hold nothing a click could abuse.
 * - Referrer-Policy: links carry tokens in the PATH — /track/<token>,
 *   /portal/<token>, /card/<token>. Without a policy, following any
 *   outside link from those pages could hand the full URL, token and all,
 *   to that site. Now only the origin leaves.
 * - nosniff: a response is only ever treated as the type it says it is.
 *
 * Routes that set their own Content-Security-Policy afterwards (the image
 * routes' sandbox) replace this one, which is what they want.
 */
import type { NextFunction, Request, Response } from "express";

const FRAMEABLE_PATHS = [/^\/book(\/|$)/, /^\/join(\/|$)/];

export function isFrameablePath(path: string): boolean {
  return FRAMEABLE_PATHS.some((re) => re.test(path));
}

function isHttps(req: Request): boolean {
  if (req.protocol === "https") return true;
  const proto = req.headers["x-forwarded-proto"];
  const list = Array.isArray(proto) ? proto : String(proto ?? "").split(",");
  return list.some((p) => p.trim().toLowerCase() === "https");
}

export function securityHeaders(req: Request, res: Response, next: NextFunction): void {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  if (isHttps(req)) res.setHeader("Strict-Transport-Security", "max-age=31536000");
  if (isFrameablePath(req.path)) {
    res.setHeader("Content-Security-Policy", "base-uri 'self'; object-src 'none'");
  } else {
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.setHeader("Content-Security-Policy", "frame-ancestors 'self'; base-uri 'self'; object-src 'none'");
  }
  next();
}
