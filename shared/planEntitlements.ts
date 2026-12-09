/**
 * What a salon has paid for.
 *
 * Groomigo is sold in three stages, and the stages are the product:
 *
 *   1. The software      — booking, staff, analytics and reporting
 *   2. + Messaging       — SMS and email to clients, and moving those
 *                          clients onto a membership (subscription) model
 *   3. + Workflow        — the board that walks a dog through bathing,
 *                          drying and grooming. The main upsell, because
 *                          nothing else in dog grooming does it.
 *
 * The tenants table has carried `subscription_plan` and
 * `subscription_status` since the beginning and NOTHING has ever read
 * them. These are the rules that make them mean something.
 *
 * Pure, and tested, because the failure modes are commercial in both
 * directions: gate too much and a paying salon loses the board mid-groom;
 * gate too little and the upsell that the business depends on is free.
 */

export const PLANS = ["trial", "starter", "professional", "enterprise"] as const;
export type Plan = (typeof PLANS)[number];

export const SUBSCRIPTION_STATUSES = ["trialing", "active", "past_due", "cancelled"] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

/**
 * The sellable capabilities. `core` is everything stage one buys and is
 * never gated — a salon that stops paying still needs to open its diary
 * and get its own data out.
 */
export const FEATURES = ["core", "messaging", "memberships", "workflow"] as const;
export type Feature = (typeof FEATURES)[number];

/**
 * Stage to plan. The enum predates the three stages, so they are mapped
 * rather than renamed — renaming an enum in MySQL rewrites the column on
 * a live table, and the names are only ever seen by us.
 *
 * `trial` gets everything on purpose. A salon evaluating Groomigo should
 * see the workflow board, because that is the thing they will not find
 * anywhere else and the reason they will pay for stage three.
 */
export const PLAN_FEATURES: Record<Plan, readonly Feature[]> = {
  trial:        ["core", "messaging", "memberships", "workflow"],
  starter:      ["core"],
  professional: ["core", "messaging", "memberships"],
  enterprise:   ["core", "messaging", "memberships", "workflow"],
};

export const PLAN_LABELS: Record<Plan, string> = {
  trial: "Trial",
  starter: "Salon Essentials",
  professional: "Salon Connect",
  enterprise: "Salon Enterprise",
};

/**
 * A plan's name as people see it, from its stored key. Andy renamed the
 * plans on 08/12/2026; the keys (starter, professional, enterprise) stay,
 * because Stripe prices and the database enum are keyed on them. Anything
 * that shows a plan to a person goes through this, never the raw key.
 * An unknown key is shown as it is rather than hidden.
 */
export function planLabel(plan: string | null | undefined): string {
  if (!plan) return "No plan";
  return (PLAN_LABELS as Record<string, string>)[plan] ?? plan;
}

export const FEATURE_LABELS: Record<Feature, string> = {
  core: "Booking, staff and reporting",
  messaging: "Client messaging",
  memberships: "Memberships and subscriptions",
  workflow: "Workflow board and pet tracker",
};

/**
 * What a lapsed subscription still gets.
 *
 * Deliberately not nothing. A salon whose card failed is mid-service with
 * real dogs in the building; taking the diary away is a disaster for them
 * and a reputational one for us. `past_due` keeps everything and is
 * chased out of band — the card being declined is not the groomer's
 * fault and not the dog's.
 *
 * `cancelled` drops to core so the salon can still open the diary, read
 * its history and export, which is the decent floor for data that is
 * theirs.
 */
export function effectivePlan(plan: Plan, status: SubscriptionStatus): readonly Feature[] {
  if (status === "cancelled") return ["core"];
  return PLAN_FEATURES[plan] ?? ["core"];
}

/**
 * Everything the entitlement rules need to know about a salon.
 *
 * Shaped as the tenant row rather than loose arguments so a caller cannot
 * forget `billingExempt` and quietly start charging the people whose
 * concept this is.
 */
export type TenantEntitlementState = {
  subscriptionPlan?: Plan | string | null;
  subscriptionStatus?: SubscriptionStatus | string | null;
  /** Never billed, never chased, never downgraded. See isBillable. */
  billingExempt?: boolean | null;
  /** When a trial stops. Null means this salon is not on one. */
  trialEndsAt?: Date | string | null;
};


export const TRIAL_DAYS = 7;

/** When a trial starting now should stop. */
export function trialEndsAfter(from: Date = new Date()): Date {
  return new Date(from.getTime() + TRIAL_DAYS * 24 * 60 * 60 * 1000);
}

/**
 * Has this salon's trial run out?
 *
 * False when there is no trial at all — Barkin' Beautiful, and every
 * paid salon. "Not on a trial" and "trial expired" are different things
 * and conflating them would switch off a paying customer.
 */
export function trialHasEnded(
  tenant: TenantEntitlementState,
  now: Date = new Date()
): boolean {
  if (!tenant.trialEndsAt) return false;
  const ends =
    tenant.trialEndsAt instanceof Date
      ? tenant.trialEndsAt
      : new Date(tenant.trialEndsAt);
  if (Number.isNaN(ends.getTime())) return false;
  return now.getTime() >= ends.getTime();
}

/**
 * Does an ended trial actually lock this salon out?
 *
 * Only when there is something to buy. Groomigo's own Stripe account and
 * its prices arrive after the product does (Andy, 17/11/2026), and until
 * they do a salon whose seven days have passed would be shut out of a
 * product it has no way to pay for. So while billing is closed the trial
 * date is kept but not enforced, and the day billing opens it bites.
 *
 * Exemption wins over everything: no date and no configuration can
 * switch off Barkin' Beautiful.
 */
export function trialLocksSalon(input: {
  trialEnded: boolean;
  billingExempt: boolean;
  billingOpen: boolean;
  /**
   * Switched off from the Groomigo admin screen (07/12/2026). Wins over
   * everything, exemption included: a free partner salon can be switched
   * off too. Since 07/12/2026 that includes Barkin' Beautiful, at Andy's
   * request: the console treats it like every other salon, and asks twice
   * before anything that would lock its team out.
   */
  suspended?: boolean;
}): boolean {
  if (input.suspended) return true;
  if (input.billingExempt) return false;
  return input.trialEnded && input.billingOpen;
}

/** Whole days left, floored. Zero once it has gone. */
export function trialDaysLeft(
  tenant: TenantEntitlementState,
  now: Date = new Date()
): number | null {
  if (!tenant.trialEndsAt) return null;
  const ends =
    tenant.trialEndsAt instanceof Date
      ? tenant.trialEndsAt
      : new Date(tenant.trialEndsAt);
  if (Number.isNaN(ends.getTime())) return null;
  return Math.max(
    0,
    Math.floor((ends.getTime() - now.getTime()) / (24 * 60 * 60 * 1000))
  );
}

/**
 * A salon can ALWAYS get its own records out.
 *
 * Separate from every other entitlement, and deliberately not a Feature,
 * so no plan check can ever take it away. Holding a salon's client list
 * hostage over an unpaid invoice is not a thing we do.
 */
export function canExportData(): boolean {
  return true;
}
/**
 * What this salon can use.
 *
 * An exempt salon gets everything, always. Barkin' Beautiful is not a
 * customer — Groomigo is being built for them and the idea is theirs —
 * so no plan, no lapsed status and no future dunning job may ever take a
 * feature away from them. Expressing that as "put them on the top plan"
 * would work until the day something downgrades an unpaid subscription.
 */
export function tenantFeatures(tenant: TenantEntitlementState, now: Date = new Date()): readonly Feature[] {
  if (tenant.billingExempt) return FEATURES;

  /*
   * CAUTION for a new caller: this reads the trial date alone and does
   * not know whether billing is open. The lockout itself (enforceTrial,
   * via getTrialState) goes through trialLocksSalon, which does. The two
   * agree today only because the one caller, smsUsage, never selects
   * trial_ends_at. Pass a full tenant row here and an ended trial takes
   * every feature away even while there is nothing to buy — decide the
   * lock with trialLocksSalon first.
   */

  // An expired trial loses EVERYTHING, core included — and that is the
  // one place core is gated.
  //
  // A cancelled paying customer keeps core, because they paid and the
  // diary is theirs. A trial that ran out never paid, so leaving them
  // core forever is not decency, it is giving the first tier away: the
  // Salon Essentials plan IS core. They keep their data and can export it; they
  // do not keep the product.
  if (trialHasEnded(tenant, now)) return [];

  return hasFeatureList(tenant.subscriptionPlan, tenant.subscriptionStatus);
}

export function tenantHasFeature(
  tenant: TenantEntitlementState,
  feature: Feature,
  now: Date = new Date(),
): boolean {
  // Core is never gated BY PLAN — see hasFeature — but an expired trial
  // is not a plan, and it takes everything.
  if (feature === "core" && !trialHasEnded(tenant, now)) return true;
  return tenantFeatures(tenant, now).includes(feature);
}

/**
 * Should this salon ever be charged, or chased?
 *
 * The other half of exemption, and the half that bites later: a dunning
 * job that emails every past_due tenant would otherwise one day email the
 * salon this was all built for.
 */
export function isBillable(tenant: TenantEntitlementState): boolean {
  return !tenant.billingExempt;
}

function hasFeatureList(
  plan: Plan | string | null | undefined,
  status: SubscriptionStatus | string | null | undefined,
): readonly Feature[] {
  const p = (PLANS as readonly string[]).includes(plan as string) ? (plan as Plan) : null;
  const st = (SUBSCRIPTION_STATUSES as readonly string[]).includes(status as string) ? (status as SubscriptionStatus) : null;
  if (p === null) return FEATURES; // unknown plan fails OPEN — see below
  return effectivePlan(p, st ?? "active");
}

export function hasFeature(
  plan: Plan | string | null | undefined,
  status: SubscriptionStatus | string | null | undefined,
  feature: Feature,
): boolean {
  // An unrecognised plan or status is treated as the fullest reading, not
  // the emptiest. A typo in a column, or an enum value added later and
  // not mapped here, must never be the reason a salon's board goes dark
  // in the middle of a Saturday.
  const p = (PLANS as readonly string[]).includes(plan as string) ? (plan as Plan) : null;
  const s = (SUBSCRIPTION_STATUSES as readonly string[]).includes(status as string) ? (status as SubscriptionStatus) : null;
  if (p === null) return true;
  if (feature === "core") return true;
  return effectivePlan(p, s ?? "active").includes(feature);
}

/** What to say when a salon reaches for something they have not bought. */
export function upgradeMessage(feature: Feature): string {
  if (feature === "workflow") {
    return "The workflow board is part of the Salon Enterprise plan. It walks every dog through bathing, drying and grooming, and shows the salon who is where at a glance.";
  }
  if (feature === "messaging") {
    return "Client messaging is part of the Salon Connect plan — reminders, pickup texts and campaigns to your clients.";
  }
  if (feature === "memberships") {
    return "Memberships are part of the Salon Connect plan — move your regulars onto a weekly subscription instead of paying per groom.";
  }
  return "That is not included in your current plan.";
}

/** The smallest plan that includes a feature, for an upgrade prompt. */
export function smallestPlanWith(feature: Feature): Plan {
  const order: Plan[] = ["starter", "professional", "enterprise"];
  return order.find(p => PLAN_FEATURES[p].includes(feature)) ?? "enterprise";
}

/**
 * What an expired salon may still reach.
 *
 * Signing in and out, seeing what has happened and why, and taking their
 * own records with them. Everything else waits until they pay.
 *
 * Public procedures are deliberately NOT on this list, because they never
 * reach the check at all. A dog owner's tracker link and online booking
 * page keep working when the salon's trial runs out. The backlog risk is
 * real — a client books a slot the locked-out salon cannot see — but a
 * seven-day trial salon has essentially no client traffic yet, and showing
 * a dog owner a billing error for someone else's unpaid account is the
 * worse failure. Revisit if trials ever start with migrated clients
 * already in place.
 */
const ALLOWED_WHEN_EXPIRED = [
  "auth.", // sign in, sign out, change password
  "system.", // health and version
  "salonSignup.", // public anyway, but harmless here
  "settings.getTenantInfo",
  "stripeConnect.", // so their CLIENTS can pay them — not how they pay us
  /*
   * How the salon pays Groomigo. Missing until 17/11/2026, which meant
   * the "Choose a plan" button led to a page whose every call was
   * refused: an expired salon could not pay to stop being expired.
   *
   * The whole namespace, because all of it is the salon's own bill —
   * every procedure acts on the caller's own tenant (tenantOf(ctx)) and
   * takes no salon id, `status` only reads, and the two that spend money
   * only open Stripe's hosted pages. Anything added to platformBilling
   * later is reachable by a salon that has not paid, so it must stay
   * that narrow.
   */
  "platformBilling.",
  /*
   * The salon switcher. An owner with two salons who is standing in the
   * expired one has to be able to step back into the other — without
   * these the switcher gets no data, renders nothing, and Lauren is
   * stuck in The Pet Pad with Barkin' Beautiful's diary out of reach.
   * Both only read the caller's own list of salons. Exact paths: the
   * rest of `salons.` creates salons and grants access.
   */
  "salons.mine",
  "salons.canAccess",
  "trial.", // the screen telling them what happened
  "clients.exportCsv", // THE data export — see canExportData() in planEntitlements
  "issueReports.submit", // a salon whose trial ended can still tell us something is wrong
  "supportChat.", // and can still ask support for help, which is when they most need it
];

/**
 * An entry ending in "." is a whole namespace; anything else must match the
 * procedure path exactly.
 *
 * A plain `startsWith` would have let "clients.exportCsvAnythingElse"
 * through on the back of "clients.exportCsv", so a procedure added later
 * with an unlucky name would silently open while the trial is expired.
 */
export function allowedWhileExpired(path: string): boolean {
  return ALLOWED_WHEN_EXPIRED.some(entry =>
    entry.endsWith(".") ? path.startsWith(entry) : path === entry
  );
}

/** What a suspended salon's staff are told, in place of TRIAL_ENDED_MESSAGE. */
export const SALON_SUSPENDED_MESSAGE =
  "Groomigo is switched off for this salon. Your records are safe and you can still export them — get in touch with Groomigo to switch it back on.";

export const TRIAL_ENDED_MESSAGE =
  "Your Groomigo trial has ended. Your salon's records are safe and you can still export them — choose a plan to pick up where you left off.";
