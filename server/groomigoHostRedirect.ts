import type { NextFunction, Request, Response } from "express";
import { getAppBaseUrl, getPortalBaseUrl } from "./appUrl";
import { platformDomain } from "./hostTenant";
import { groomigoPageRedirect } from "@shared/salonHosts";

function hostOf(url: string): string | null {
  try { return new URL(url).host.toLowerCase(); } catch { return null; }
}

/**
 * Sign-up and the /welcome steps are Groomigo's, not Barkin' Beautiful's
 * (Andy, 01/12/2026), so a request for them on Barkin' Beautiful's address
 * goes to app.groomigo.com.au. The rule is groomigoPageRedirect in
 * shared/salonHosts.ts; off until PLATFORM_DOMAIN is set. 302 for the same
 * reason as portalHostRedirect: a cached 301 cannot be taken back.
 */
export function groomigoHostRedirect(req: Request, res: Response, next: NextFunction): void {
  if (req.method !== "GET" && req.method !== "HEAD") return next();
  const to = groomigoPageRedirect({
    requestHost: req.headers.host ?? "",
    pathAndQuery: req.originalUrl || req.url || "/",
    platformDomain: platformDomain(),
    salonHosts: [hostOf(getAppBaseUrl()), hostOf(getPortalBaseUrl())].filter((h): h is string => !!h),
  });
  if (!to) return next();
  res.redirect(302, to);
}
