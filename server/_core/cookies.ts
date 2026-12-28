import type { CookieOptions, Request } from "express";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

function isIpAddress(host: string) {
  // Basic IPv4 check and IPv6 presence detection.
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return true;
  return host.includes(":");
}

function isSecureRequest(req: Request) {
  if (req.protocol === "https") return true;

  const forwardedProto = req.headers["x-forwarded-proto"];
  if (!forwardedProto) return false;

  const protoList = Array.isArray(forwardedProto)
    ? forwardedProto
    : forwardedProto.split(",");

  return protoList.some(proto => proto.trim().toLowerCase() === "https");
}

export function getSessionCookieOptions(
  req: Request
): Pick<CookieOptions, "domain" | "httpOnly" | "path" | "sameSite" | "secure"> {
  // const hostname = req.hostname;
  // const shouldSetDomain =
  //   hostname &&
  //   !LOCAL_HOSTS.has(hostname) &&
  //   !isIpAddress(hostname) &&
  //   hostname !== "127.0.0.1" &&
  //   hostname !== "::1";

  // const domain =
  //   shouldSetDomain && !hostname.startsWith(".")
  //     ? `.${hostname}`
  //     : shouldSetDomain
  //       ? hostname
  //       : undefined;

  const secure = isSecureRequest(req);

  // SameSite=None is only legal on a Secure cookie - browsers drop the cookie
  // outright otherwise. Over plain http://localhost that meant the session
  // cookie was never stored: sign in succeeded, the next request arrived
  // unauthenticated, and the app bounced back to /login forever. Local
  // development was effectively impossible to log into, which is why UI work
  // here has been so hard to verify in a real browser.
  //
  // Production was SameSite=None too, a leftover from the Manus days when
  // the app ran inside the builder's iframe. None means the browser
  // attaches the session to requests that OTHER websites start, which is
  // the precondition for cross-site request forgery. Nothing needs it now:
  // the staff app, the client portal and the API are all served from the
  // same site (staff. and clients.barkinbeautiful.com.au are one site to a
  // browser), and the Stripe, Xero and email-link returns are top-level GET
  // navigations, which Lax still carries the cookie on.
  return {
    httpOnly: true,
    path: "/",
    sameSite: "lax",
    secure,
  };
}
