/**
 * Throttles for the password sign-ins and the staff password-reset email.
 *
 * Before this, staff login, client-portal login and the staff reset request
 * had no limit of any kind: a password could be guessed as fast as bcrypt
 * would answer, and a reset email could be sent to a staff member's inbox
 * in a loop.
 *
 * In memory, per process, like the portal throttles already in routers.ts.
 * It resets on deploy and is not shared between instances. That is enough
 * to turn unlimited guessing into a few dozen guesses per quarter hour,
 * which is the point; a shared store is the upgrade if Render ever runs
 * more than one instance.
 *
 * Only FAILED sign-ins count, so a person who types their password right is
 * never slowed. Two buckets:
 *
 * - (ip, email): the ordinary case, one person or one script hammering one
 *   account. Tight.
 * - email alone: the same account attacked from many addresses. Loose
 *   enough that a stranger cannot lock Lauren out of the salon with a
 *   handful of bad guesses, tight enough to cap a distributed attack.
 */
import type { IncomingMessage } from "http";

export type Clock = () => number;

/** Sliding-window counter over string keys. */
export class SlidingWindowLimiter {
  private hits = new Map<string, number[]>();

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
    private readonly now: Clock = Date.now,
  ) {}

  private recent(key: string, at: number): number[] {
    const kept = (this.hits.get(key) ?? []).filter((t) => at - t < this.windowMs);
    if (kept.length) this.hits.set(key, kept);
    else this.hits.delete(key);
    return kept;
  }

  /** True while `key` is under its limit. Does not record anything. */
  allowed(key: string): boolean {
    return this.recent(key, this.now()).length < this.max;
  }

  record(key: string): void {
    const at = this.now();
    const kept = this.recent(key, at);
    kept.push(at);
    this.hits.set(key, kept);
    // Bound memory against a flood of distinct keys.
    if (this.hits.size > 20_000) {
      for (const k of [...this.hits.keys()]) this.recent(k, at);
    }
  }

  clear(key: string): void {
    this.hits.delete(key);
  }
}

/**
 * The address Render saw the request come from.
 *
 * The LAST X-Forwarded-For entry, because Render's proxy appends the
 * connecting address to whatever the client sent. The first entry is
 * whatever the client chose to put there, so keying on it lets anyone
 * dodge a limit by inventing a new address each time. `trust proxy` is
 * deliberately not switched on to get this: it would also make Express
 * believe a client-supplied X-Forwarded-Host.
 */
export function throttleIp(req: Pick<IncomingMessage, "headers" | "socket"> | undefined | null): string {
  const raw = req?.headers?.["x-forwarded-for"];
  const header = Array.isArray(raw) ? raw.join(",") : String(raw ?? "");
  const parts = header.split(",").map((p) => p.trim()).filter(Boolean);
  return parts[parts.length - 1] ?? req?.socket?.remoteAddress ?? "unknown";
}

const FIFTEEN_MINUTES = 15 * 60 * 1000;
const ONE_HOUR = 60 * 60 * 1000;

export const SIGN_IN_REFUSED_MESSAGE = "Too many sign-in attempts. Please wait 15 minutes and try again.";

export function createSignInThrottle(now: Clock = Date.now) {
  const byIpAndEmail = new SlidingWindowLimiter(10, FIFTEEN_MINUTES, now);
  const byEmail = new SlidingWindowLimiter(50, FIFTEEN_MINUTES, now);
  const key = (ip: string, email: string) => `${ip}|${email}`;
  return {
    allowed(ip: string, email: string): boolean {
      return byIpAndEmail.allowed(key(ip, email)) && byEmail.allowed(email);
    },
    failed(ip: string, email: string): void {
      byIpAndEmail.record(key(ip, email));
      byEmail.record(email);
    },
    succeeded(ip: string, email: string): void {
      byIpAndEmail.clear(key(ip, email));
    },
  };
}

/** Staff "forgot password": three emails per address per hour, twenty per sender. */
export function createResetRequestThrottle(now: Clock = Date.now) {
  const byEmail = new SlidingWindowLimiter(3, ONE_HOUR, now);
  const byIp = new SlidingWindowLimiter(20, ONE_HOUR, now);
  return {
    /** Records the attempt and answers whether an email may go. */
    take(ip: string, email: string): boolean {
      if (!byEmail.allowed(email) || !byIp.allowed(ip)) return false;
      byEmail.record(email);
      byIp.record(ip);
      return true;
    },
  };
}

export const staffSignInThrottle = createSignInThrottle();
export const portalSignInThrottle = createSignInThrottle();
export const staffResetRequestThrottle = createResetRequestThrottle();

/**
 * A real bcrypt hash of a random string, compared against when no account
 * matches, so "no such email" takes as long as "wrong password" and the
 * login cannot be used to find out who has an account.
 */
export const DUMMY_BCRYPT_HASH = "$2b$12$07s8UTF6e4yF/oLcvNb4ueA4wrhp20g1BPvhJc3vukuwrqACbhmLi";
