import { timingSafeEqual, createHash } from "crypto";

/**
 * Does this Authorization header carry the CRON_SECRET?
 *
 * Fails closed when CRON_SECRET is unset, exactly as the five inline
 * copies it replaces did. Compared in constant time — both sides are
 * hashed first so the lengths always match — rather than with `===`,
 * which returns sooner the earlier the first wrong character is.
 */
export function hasCronSecret(authHeader: unknown, secret: string | undefined = process.env.CRON_SECRET): boolean {
  if (!secret) return false;
  if (typeof authHeader !== "string") return false;
  const digest = (v: string) => createHash("sha256").update(v).digest();
  return timingSafeEqual(digest(authHeader), digest(`Bearer ${secret}`));
}
