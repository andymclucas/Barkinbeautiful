/**
 * Proof that a request to /api/twilio/* really came from Twilio.
 *
 * Until 10/12/2026 nothing checked. Anyone could post a fake "client
 * texted N" and the server cancelled that client's booking, post STOP and
 * opt them out, or post a fake voicemail whose recording link pointed at
 * their own server, which the audio player then fetched with the Twilio
 * account login attached.
 *
 * Twilio signs every webhook with the account's auth token, over the exact
 * URL it called plus the posted fields (X-Twilio-Signature). The URL is the
 * awkward part: it is whatever is configured on the number in Twilio's
 * console, and behind Cloudflare and Render the server cannot be sure which
 * host that was. So the signature is checked against each address this
 * salon could be reached at, and accepted if any one matches. A forger
 * cannot make a signature for ANY of them without the auth token.
 *
 * TWILIO_SIGNATURE_CHECK=log turns refusal into a logged warning, as an
 * escape hatch if a real webhook is ever refused after a host change. It is
 * deliberately not the default.
 */
import type { NextFunction, Request, Response } from "express";
import twilio from "twilio";
import { getAppBaseUrl } from "./appUrl";

const firstHeader = (value: string | string[] | undefined): string | undefined =>
  (Array.isArray(value) ? value[0] : value)?.split(",")[0]?.trim() || undefined;

/** Every full URL Twilio may have signed for this request, without duplicates. */
export function candidateWebhookUrls(input: {
  originalUrl: string;
  host?: string;
  forwardedHost?: string;
  appBaseUrl?: string;
  extraBaseUrl?: string;
}): string[] {
  const bases = new Set<string>();
  for (const host of [input.forwardedHost, input.host]) {
    if (host) bases.add(`https://${host}`);
  }
  for (const base of [input.appBaseUrl, input.extraBaseUrl]) {
    if (base) bases.add(base.replace(/\/+$/, ""));
  }
  return Array.from(bases, base => `${base}${input.originalUrl}`);
}

export function isSignedByTwilio(input: {
  authToken: string;
  signature: string | undefined;
  urls: string[];
  params: Record<string, unknown>;
}): boolean {
  if (!input.signature) return false;
  return input.urls.some(url => twilio.validateRequest(input.authToken, input.signature!, url, input.params as Record<string, any>));
}

/** Express middleware for the Twilio webhook routes. Put it after the urlencoded parser. */
export function requireTwilioSignature(req: Request, res: Response, next: NextFunction) {
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  if (!authToken) {
    // Nothing to check against, and nothing can be sent without it either.
    console.error(`[Twilio] Refused ${req.path}: TWILIO_AUTH_TOKEN is not set, so the webhook cannot be verified`);
    res.sendStatus(503);
    return;
  }
  let appBaseUrl: string | undefined;
  try { appBaseUrl = getAppBaseUrl(); } catch { appBaseUrl = undefined; }
  const urls = candidateWebhookUrls({
    originalUrl: req.originalUrl,
    host: firstHeader(req.headers.host),
    forwardedHost: firstHeader(req.headers["x-forwarded-host"]),
    appBaseUrl,
    extraBaseUrl: process.env.TWILIO_WEBHOOK_BASE_URL,
  });
  const signature = firstHeader(req.headers["x-twilio-signature"]);
  if (isSignedByTwilio({ authToken, signature, urls, params: (req.body ?? {}) as Record<string, unknown> })) {
    next();
    return;
  }
  const logOnly = process.env.TWILIO_SIGNATURE_CHECK === "log";
  console.error(`[Twilio] ${logOnly ? "UNVERIFIED (log mode, allowed)" : "Refused"} ${req.path}: ${signature ? "signature matched none of" : "no signature; checked"} ${urls.join(" | ")}`);
  if (logOnly) {
    next();
    return;
  }
  res.sendStatus(403);
}

/**
 * A voicemail recording link the server may fetch with the Twilio login.
 * Only Twilio's own API, in the shape of a recording: anything else would
 * hand the account credentials to whoever chose the link. The account in
 * the path is not pinned to TWILIO_ACCOUNT_SID, because the credentials
 * only ever go to api.twilio.com, which is what keeps them safe.
 */
const RECORDING_PATH = /^\/2010-04-01\/Accounts\/AC[0-9a-f]{32}\/Recordings\/RE[0-9a-f]{32}$/;

export function isTwilioRecordingUrl(url: string): boolean {
  let parsed: URL;
  try { parsed = new URL(url); } catch { return false; }
  return parsed.protocol === "https:"
    && parsed.hostname === "api.twilio.com"
    && parsed.port === ""
    && parsed.username === "" && parsed.password === ""
    && parsed.search === "" && parsed.hash === ""
    && RECORDING_PATH.test(parsed.pathname);
}
