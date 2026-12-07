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
import { trialDaysLeft, trialHasEnded } from "./planEntitlements";
import { PLATFORM_HOME_TENANT_ID } from "./salonAccess";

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
};

export type SalonAccessLabel = {
  /** One word for the badge. */
  state: "home" | "suspended" | "free" | "trial" | "trial_ended" | "paying" | "past_due" | "cancelled";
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
  if (row.id === PLATFORM_HOME_TENANT_ID) return { state: "home", detail: "Groomigo's own salon; always on", canUse: true };
  if (row.suspendedAt) return { state: "suspended", detail: "Switched off from this screen", canUse: false };
  if (row.billingExempt) return { state: "free", detail: "Free; never billed", canUse: true };
  if (row.trialEndsAt) {
    const tenant = { subscriptionPlan: row.subscriptionPlan as never, subscriptionStatus: row.subscriptionStatus as never, trialEndsAt: row.trialEndsAt as never };
    if (trialHasEnded(tenant, now)) {
      return billingOpen
        ? { state: "trial_ended", detail: "Trial over; locked until they pay", canUse: false }
        : { state: "trial_ended", detail: "Trial over; not locked while billing is closed", canUse: true };
    }
    const days = trialDaysLeft(tenant, now) ?? 0;
    return { state: "trial", detail: `${days} day${days === 1 ? "" : "s"} of trial left`, canUse: true };
  }
  if (row.subscriptionStatus === "past_due") return { state: "past_due", detail: `${row.subscriptionPlan}, payment overdue`, canUse: true };
  if (row.subscriptionStatus === "cancelled") return { state: "cancelled", detail: `${row.subscriptionPlan}, cancelled`, canUse: true };
  return { state: "paying", detail: `${row.subscriptionPlan} plan`, canUse: true };
}

export const ADMIN_ACTIONS = ["suspend", "reactivate", "extend_trial", "set_free", "unset_free", "set_plan"] as const;
export type AdminAction = (typeof ADMIN_ACTIONS)[number];

export const PLANS = ["starter", "professional", "enterprise"] as const;

/** Why this change cannot be made, or null when it can. */
export function adminActionProblem(tenantId: number, action: AdminAction, opts: { days?: number; reason?: string } = {}): string | null {
  if (tenantId === PLATFORM_HOME_TENANT_ID && action !== "reactivate") {
    return "Barkin' Beautiful is Groomigo's own salon; its access is not changed from here.";
  }
  if (action === "extend_trial" && (!opts.days || opts.days < 1 || opts.days > 365)) return "Extend by 1 to 365 days.";
  if (action === "suspend" && !(opts.reason ?? "").trim()) return "Say why, so the next person knows.";
  return null;
}

/** The new trial end: from today if it has already passed, else from the old end. */
export function extendedTrialEnd(current: Date | string | null, days: number, now: Date = new Date()): Date {
  const from = current ? new Date(current) : now;
  const base = Number.isNaN(from.getTime()) || from.getTime() < now.getTime() ? now : from;
  return new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
}
