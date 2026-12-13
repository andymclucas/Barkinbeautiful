/**
 * Running Groomigo's salons from one screen.
 *
 * Andy, 07/12/2026: "how will we be able to manage the subscriptions
 * clients from the backend - you'll need to build a system that houses all
 * the salon data so subs can be switched on and off."
 *
 * Pure rules for that screen: who may open it, what each salon's state
 * reads as, and which changes are allowed.
 */
import { planLabel, trialHasEnded } from "./planEntitlements";
import { isAustralianMobile, isValidAbn } from "./salonOnboarding";
import { brisbaneDateKey } from "./localDateTime";

/**
 * The people who run Groomigo. Andy, 07/12/2026: "just add
 * mclucas.andy@gmail.com as the only admin to login", until a Groomigo
 * email exists. Not "any admin at Barkin' Beautiful", which is what the
 * older isPlatformAdmin rule means and is too wide for switching other
 * businesses on and off.
 */
export const GROOMIGO_OPERATOR_EMAILS: readonly string[] = ["mclucas.andy@gmail.com"];

export function isGroomigoOperator(user: { role?: string | null; email?: string | null } | null | undefined): boolean {
  if (!user || user.role !== "admin") return false;
  const email = (user.email ?? "").trim().toLowerCase();
  return email !== "" && GROOMIGO_OPERATOR_EMAILS.includes(email);
}

export type SalonSubscriptionRow = {
  id: number;
  subscriptionPlan: string;
  subscriptionStatus: string;
  billingExempt: boolean | number | null;
  trialEndsAt: Date | string | null;
  suspendedAt: Date | string | null;
  suspendedReason?: string | null;
};

/** The reasons Pause and Cancel record, so the screen can tell them from a plain switch-off. */
export const PAUSED_REASON = "Paused";
export const CANCELLED_REASON = "Subscription cancelled";

export type SalonAccessLabel = {
  /** One word for the badge. */
  state: "home" | "suspended" | "paused" | "free" | "trial" | "trial_ended" | "paying" | "past_due" | "cancelled";
  /** The line under it. */
  detail: string;
  /** Whether the salon can use the app right now. */
  canUse: boolean;
};

/**
 * What a salon's subscription state reads as. `billingOpen` is whether
 * Groomigo is taking payments yet: an ended trial only locks once it is.
 */
export function describeSalonAccess(row: SalonSubscriptionRow, billingOpen: boolean, now: Date = new Date()): SalonAccessLabel {
  // Barkin' Beautiful reads like any other salon (Andy, 07/12/2026: "needs
  // to have all the same functionality as all salons so I can see what a
  // live salon will look like"). Its real row says free, which it is.
  if (row.suspendedAt) {
    if (row.suspendedReason === PAUSED_REASON) return { state: "paused", detail: "Paused; off until resumed", canUse: false };
    if (row.subscriptionStatus === "cancelled") return { state: "cancelled", detail: "Cancelled; switched off", canUse: false };
    return { state: "suspended", detail: "Switched off from this screen", canUse: false };
  }
  if (row.billingExempt) return { state: "free", detail: "Free; never billed", canUse: true };
  if (row.trialEndsAt) {
    const tenant = { subscriptionPlan: row.subscriptionPlan as never, subscriptionStatus: row.subscriptionStatus as never, trialEndsAt: row.trialEndsAt as never };
    if (trialHasEnded(tenant, now)) {
      return billingOpen
        ? { state: "trial_ended", detail: "Trial over; locked until they pay", canUse: false }
        : { state: "trial_ended", detail: "Trial over; not locked while billing is closed", canUse: true };
    }
    const days = trialDaysToEnd(row.trialEndsAt, now);
    const detail = days === 0 ? "Trial ends today" : days === 1 ? "Trial ends tomorrow" : `${days} days of trial left`;
    return { state: "trial", detail, canUse: true };
  }
  if (row.subscriptionStatus === "past_due") return { state: "past_due", detail: `${planLabel(row.subscriptionPlan)}, payment overdue`, canUse: true };
  if (row.subscriptionStatus === "cancelled") return { state: "cancelled", detail: `${planLabel(row.subscriptionPlan)}, cancelled`, canUse: true };
  return { state: "paying", detail: planLabel(row.subscriptionPlan), canUse: true };
}

/**
 * Brisbane calendar days from today to the day the trial ends: 0 is today,
 * 1 is tomorrow. Counted by date, not by 24-hour blocks, because Andy,
 * 13/12/2026, saw "0 days of trial left" beside "Trial ends 14 Dec" on the
 * 13th: flooring the hours read as already over while a day remained.
 */
export function trialDaysToEnd(endsAt: Date | string | number, now: Date = new Date()): number {
  const day = (d: Date) => Date.parse(`${brisbaneDateKey(d)}T00:00:00Z`);
  return Math.max(0, Math.round((day(new Date(endsAt)) - day(now)) / (24 * 60 * 60 * 1000)));
}

export const ADMIN_ACTIONS = [
  "suspend", "reactivate", "extend_trial", "set_trial_end", "set_free", "unset_free", "set_plan",
  // Andy, 07/12/2026: "a way to extend trial, pause, cancel etc."
  "pause", "resume", "cancel",
] as const;
export type AdminAction = (typeof ADMIN_ACTIONS)[number];

export const PLANS = ["starter", "professional", "enterprise"] as const;

/** Why this change cannot be made, or null when it can. */
export function adminActionProblem(tenantId: number, action: AdminAction, opts: { days?: number; reason?: string; date?: string } = {}): string | null {
  if (action === "extend_trial" && (!opts.days || opts.days < 1 || opts.days > 365)) return "Extend by 1 to 365 days.";
  if (action === "suspend" && !(opts.reason ?? "").trim()) return "Say why, so the next person knows.";
  if (action === "set_trial_end") {
    const d = opts.date ? new Date(opts.date) : null;
    if (!d || Number.isNaN(d.getTime())) return "Choose a date for the trial to end.";
  }
  return null;
}

/** The new trial end: from today if it has already passed, else from the old end. */
export function extendedTrialEnd(current: Date | string | null, days: number, now: Date = new Date()): Date {
  const from = current ? new Date(current) : now;
  const base = Number.isNaN(from.getTime()) || from.getTime() < now.getTime() ? now : from;
  return new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
}

export type SalonDetails = {
  tradingName: string;
  legalName: string;
  abn: string;
  gstRegistered: boolean;
  address: string;
  phone: string;
  email: string;
  ownerName: string;
  ownerMobile: string;
  /** What the owner signs in with. */
  ownerEmail: string;
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * The first thing wrong with an edit to a salon's details, or null.
 *
 * Looser than the /welcome steps on purpose: an operator fixing one field
 * should not be stopped by another the salon never filled in. What IS
 * entered must be right, though: an ABN that fails the ATO check, or an
 * email that cannot receive mail, is refused.
 */
export function salonDetailsProblem(d: SalonDetails, opts: { hasOwner?: boolean } = {}): string | null {
  if (!d.tradingName.trim()) return "The salon needs a trading name.";
  if (d.abn.trim() && !isValidAbn(d.abn)) return "That ABN does not pass the ATO check. It is 11 digits; check for a typo.";
  if (d.email.trim() && !EMAIL.test(d.email.trim())) return "The salon email is not a valid address.";
  // A salon with nobody marked owner can still have its business fixed.
  if (opts.hasOwner === false) return null;
  if (!d.ownerName.trim()) return "The owner needs a name.";
  if (!EMAIL.test(d.ownerEmail.trim())) return "The owner's sign-in email is not a valid address.";
  if (d.ownerMobile.trim() && !isAustralianMobile(d.ownerMobile)) return "The owner's mobile should be an Australian mobile, starting 04.";
  return null;
}

/**
 * Founder Salons: Andy, 07/12/2026, "for now, any salons that are coming
 * on sub, will be founders. I would say this will be active until 1 July,
 * 2027." Those salons "may be eligible for discounts or something (to be
 * worked out later)", so this only marks them for now.
 *
 * Decided by when the salon signed up, so it never changes after the
 * fact. Barkin' Beautiful is a Founder too (Andy, 07/12/2026: "Barkin'
 * Beautiful needs to have Founder Salon badge also") — the first salon on
 * Groomigo.
 */
export const FOUNDER_WINDOW_ENDS = "2027-07-01T00:00:00+10:00";

export function isFounderSalon(salon: { id: number; createdAt: Date | string | null | undefined }): boolean {
  if (!salon.createdAt) return false;
  const joined = new Date(salon.createdAt).getTime();
  return !Number.isNaN(joined) && joined < new Date(FOUNDER_WINDOW_ENDS).getTime();
}

/** How the console's salon list can be ordered (Andy, 07/12/2026: "sort alphabetically, owner name etc."). */
export const SALON_SORTS = ["salon", "owner", "subscription", "usage", "signedUp"] as const;
export type SalonSort = (typeof SALON_SORTS)[number];

/** Subscription states in the order an operator wants to see them: trouble first. */
const STATE_ORDER = ["suspended", "past_due", "trial_ended", "paused", "trial", "paying", "free", "cancelled", "home"];

export type SortableSalon = {
  name: string;
  createdAt: Date | string | null;
  owner: { name: string } | null;
  access: { state: string };
  counts: { clients: number };
};

/**
 * A sorted copy of the list. Names compare without case or accents, so
 * "barkin" sorts beside "Barkin"; ties fall back to the salon's name so
 * the order never jumps between reloads. A missing owner sorts last.
 */
export function sortSalons<T extends SortableSalon>(salons: readonly T[], by: SalonSort, direction: "asc" | "desc"): T[] {
  const text = (v: string | null | undefined) => (v ?? "").trim();
  const collate = (a: string, b: string) => a.localeCompare(b, "en-AU", { sensitivity: "base" });
  const sign = direction === "asc" ? 1 : -1;
  const compare = (a: T, b: T): number => {
    switch (by) {
      case "salon": return collate(text(a.name), text(b.name));
      case "owner": {
        const ao = text(a.owner?.name), bo = text(b.owner?.name);
        if (!ao !== !bo) return ao ? -1 * sign : 1 * sign; // no owner always last
        return collate(ao, bo);
      }
      case "subscription": return STATE_ORDER.indexOf(a.access.state) - STATE_ORDER.indexOf(b.access.state);
      case "usage": return a.counts.clients - b.counts.clients;
      case "signedUp": return new Date(a.createdAt ?? 0).getTime() - new Date(b.createdAt ?? 0).getTime();
    }
  };
  return [...salons].sort((a, b) => compare(a, b) * sign || collate(text(a.name), text(b.name)));
}

// ─── Searching and paging the salon list ─────────────────────────────────
// Andy, 07/12/2026: "Always think there could be 1000+ salons here
// eventually." The list is searched, sorted and paged on the server and
// the browser only ever holds one page.

export const SALON_PAGE_SIZES = [25, 50, 100] as const;

export type FilterableSalon = SortableSalon & {
  slug?: string | null; email?: string | null; abn?: string | null; founder?: boolean;
  owner: { name: string; email?: string | null } | null;
};

/** The salons matching a search (name, link name, owner, emails, ABN), Founders only, and/or one state. */
export function filterSalons<T extends FilterableSalon>(salons: readonly T[], opts: { search?: string; foundersOnly?: boolean; state?: string }): T[] {
  const q = (opts.search ?? "").trim().toLowerCase();
  const digits = q.replace(/\s/g, "");
  return salons.filter((s) => {
    if (opts.foundersOnly && !s.founder) return false;
    if (opts.state && s.access.state !== opts.state) return false;
    if (!q) return true;
    if ([s.name, s.slug, s.owner?.name, s.owner?.email, s.email].some((v) => (v ?? "").toLowerCase().includes(q))) return true;
    // An ABN typed with or without its spaces.
    return /^\d+$/.test(digits) && (s.abn ?? "").replace(/\s/g, "").includes(digits);
  });
}

/** One page of a list, the page clamped into range so a stale page number still shows something. */
export function pageOf<T>(items: readonly T[], page: number, pageSize: number): { items: T[]; page: number; pages: number } {
  const size = Math.max(1, Math.floor(pageSize));
  const pages = Math.max(1, Math.ceil(items.length / size));
  const p = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  return { items: items.slice((p - 1) * size, p * size), page: p, pages };
}

// ─── Deleting a salon ──────────────────────────────────────────────────────
// Andy, 07/12/2026: "Add in feature to delete salons". It removes the
// salon and every row it owns, for good (server/salonDeletion.ts), so it
// asks for the salon's name typed out and refuses the cases where a
// delete would cost money or the home salon.

/**
 * Why this salon cannot be deleted as asked, or null when it can.
 * `typedName` is what the operator typed to confirm; it must match the
 * salon's trading name, ignoring case and surrounding spaces.
 */
export function salonDeletionProblem(salon: {
  id: number;
  name: string;
  stripeSubscriptionId: string | null | undefined;
  subscriptionStatus: string | null | undefined;
}, typedName: string): string | null {
  if (salon.id === 1) return "Barkin' Beautiful is Groomigo's own salon and cannot be deleted.";
  if (typedName.trim().toLowerCase() !== salon.name.trim().toLowerCase()) {
    return `Type the salon's name exactly, "${salon.name}", to delete it.`;
  }
  // A live Stripe subscription would go on charging a salon that no longer
  // exists, and nothing here could stop it once the row is gone.
  if (salon.stripeSubscriptionId && salon.subscriptionStatus !== "cancelled") {
    return "This salon still has a Stripe subscription. Cancel it first, then delete the salon.";
  }
  return null;
}

// ─── Logins: access and temporary passwords ───────────────────────────────
// Andy, 07/12/2026: "being able to set up their access & change their
// password for a temp one if they get locked out or forget it."

/**
 * The platform role a new login gets from its salon role. Owners and
 * groomers get the full app, as the staff invitation already gives
 * groomers (routers.ts, acceptStaffInvitation); everyone else gets the
 * restricted staff view.
 */
export function loginRoleForStaffRole(staffRole: string): "admin" | "staff" {
  return staffRole === "owner" || staffRole === "groomer" ? "admin" : "staff";
}

/** No 0/O, 1/l/I: it is read aloud or typed off a screen. */
const TEMP_PASSWORD_ALPHABET = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/**
 * A temporary password in three groups of four, e.g. "kq7P-xm3T-9bWe":
 * 12 characters from a 56-letter alphabet, about 70 bits. `randomBytes`
 * is injected so the rule is testable; the server passes crypto's.
 */
export function generateTempPassword(randomBytes: (n: number) => Uint8Array): string {
  const out: string[] = [];
  // Rejection sampling: 56 does not divide 256, so bytes of 224 and above
  // are skipped rather than folded, which would favour the first letters.
  while (out.length < 12) {
    for (const b of randomBytes(24)) {
      if (b >= 224) continue;
      out.push(TEMP_PASSWORD_ALPHABET[b % TEMP_PASSWORD_ALPHABET.length]);
      if (out.length === 12) break;
    }
  }
  return `${out.slice(0, 4).join("")}-${out.slice(4, 8).join("")}-${out.slice(8).join("")}`;
}

/**
 * Why this login's password cannot be set from the admin console, or null.
 * Groomigo's own operator accounts are refused: a console that can reset
 * the console's own login is one stolen session away from a takeover.
 */
export function loginPasswordProblem(target: { email: string | null | undefined }): string | null {
  // By email alone, whatever the role: an operator's address demoted to
  // staff is still the console's own login.
  if (GROOMIGO_OPERATOR_EMAILS.includes((target.email ?? "").trim().toLowerCase())) {
    return "Groomigo admin logins can't be reset from here.";
  }
  return null;
}

/** A login email the console may create: one address, sensibly shaped. */
export function loginEmailProblem(email: string): string | null {
  const e = email.trim();
  if (!e) return "Enter the email they will sign in with.";
  if (e.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return "That email doesn't look right.";
  return null;
}
