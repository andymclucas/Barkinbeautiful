/**
 * The steps a new salon finishes before it gets into Groomigo.
 *
 * Andy, 01/12/2026: "more steps on board, rather than just straight into
 * the platform - ABN, company details - business owner - all the details
 * need to be entered before they can enter the platform. And the last
 * thing before they get access is asking do they need to merge from an
 * existing platform (MoeGo, PetLinks etc) and see if we can somehow give
 * them a how to export guide. Or, they can pay the fee for us to do it."
 *
 * Sign-up stays one short page (name, email, code, password) so nobody
 * gives up before they have an account; these steps come straight after,
 * at /welcome, and the app stays closed until the last one is done.
 */

export const ONBOARDING_STEPS = ["business", "owner", "migration"] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

export const ONBOARDING_STEP_LABELS: Record<OnboardingStep, string> = {
  business: "Your business",
  owner: "About you",
  migration: "Bringing your clients",
};

/**
 * Whether this salon still has to go through /welcome.
 *
 * Barkin' Beautiful never does: it is the platform's own salon and was
 * running long before these steps existed. Every salon that predates them
 * is marked done by migration 0182, so this only ever stops a new one.
 */
export function onboardingRequired(input: { tenantId: number; homeTenantId: number; onboardedAt: Date | string | null | undefined }): boolean {
  if (input.tenantId === input.homeTenantId) return false;
  return !input.onboardedAt;
}

/** Digits only. "51 824 753 556" and "51824753556" are the same ABN. */
export function normaliseAbn(raw: string): string {
  return raw.replace(/\D/g, "");
}

/**
 * The ATO's ABN check: subtract 1 from the first digit, weight the eleven
 * digits 10,1,3,5,7,9,11,13,15,17,19, and the sum divides by 89.
 *
 * It catches a typo, not a made-up number: a valid-looking ABN can still
 * belong to somebody else. Looking it up on the ABN register is a later
 * step if it is ever needed.
 */
export function isValidAbn(raw: string): boolean {
  const digits = normaliseAbn(raw);
  if (!/^\d{11}$/.test(digits)) return false;
  const weights = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19];
  const sum = digits.split("").reduce((total, d, i) => total + (Number(d) - (i === 0 ? 1 : 0)) * weights[i], 0);
  return sum % 89 === 0;
}

/** "51824753556" -> "51 824 753 556", the way the ATO prints it. */
export function formatAbn(raw: string): string {
  const d = normaliseAbn(raw);
  return d.length === 11 ? `${d.slice(0, 2)} ${d.slice(2, 5)} ${d.slice(5, 8)} ${d.slice(8)}` : raw.trim();
}

/** Australian mobile, digits only, 04xxxxxxxx or +614xxxxxxxx. */
export function isAustralianMobile(raw: string): boolean {
  const d = raw.replace(/[^\d+]/g, "");
  return /^04\d{8}$/.test(d) || /^\+?614\d{8}$/.test(d);
}

export type BusinessDetails = {
  tradingName: string;
  legalName: string;
  abn: string;
  gstRegistered: boolean;
  address: string;
  phone: string;
  email: string;
};

export type OwnerDetails = { name: string; mobile: string };

/** The first thing wrong with the business step, said the way the form says it. */
export function businessProblem(d: BusinessDetails): string | null {
  if (!d.tradingName.trim()) return "Your salon needs a trading name.";
  if (!d.legalName.trim()) return "Enter the legal name the ABN is registered to.";
  if (!d.abn.trim()) return "Enter your ABN.";
  if (!isValidAbn(d.abn)) return "That ABN does not check out. It is 11 digits; check for a typo.";
  if (!d.address.trim()) return "Enter the salon's address.";
  if (!d.phone.trim()) return "Enter a phone number clients can call.";
  if (!/^\S+@\S+\.\S+$/.test(d.email.trim())) return "Enter an email address clients can write to.";
  return null;
}

export function ownerProblem(d: OwnerDetails): string | null {
  if (d.name.trim().split(/\s+/).length < 2) return "Enter your first and last name.";
  if (!isAustralianMobile(d.mobile)) return "Enter an Australian mobile, starting 04.";
  return null;
}

/** Where a salon might be coming from. */
export const MIGRATION_SOURCES = ["moego", "petlinks", "gingr", "daysmart", "spreadsheet", "paper", "other"] as const;
export type MigrationSource = (typeof MIGRATION_SOURCES)[number];

export const MIGRATION_SOURCE_LABELS: Record<MigrationSource, string> = {
  moego: "MoeGo",
  petlinks: "PetLinx (PetLinks)",
  gingr: "Gingr",
  daysmart: "DaySmart Pet",
  spreadsheet: "A spreadsheet",
  paper: "Paper or a diary",
  other: "Something else",
};

/**
 * What the salon wants done about it.
 *
 *  none          starting fresh, nothing to bring
 *  self          they export it and import it here, with the guide
 *  done_for_you  Groomigo does it, for a fee; a request, nothing charged here
 */
export const MIGRATION_PLANS = ["none", "self", "done_for_you"] as const;
export type MigrationPlan = (typeof MIGRATION_PLANS)[number];

export function migrationProblem(d: { plan: MigrationPlan | null; source: MigrationSource | null }): string | null {
  if (!d.plan) return "Choose one to finish.";
  if (d.plan !== "none" && !d.source) return "Tell us what you are using now.";
  return null;
}

/**
 * Where a salon got to in the setup steps, for Groomigo's admin console.
 * Andy, 07/12/2026: "Show what steps were unfinished when setting up a
 * subscription salon in the card of the salon."
 *
 * Read from what each step saves, the same tests /welcome uses to decide
 * which step to open: business is saved once the legal name and ABN are,
 * the owner once their mobile is, and the last step once a migration
 * choice is recorded (which is also when onboardedAt is set).
 */
export type OnboardingProgress = {
  done: number;
  total: number;
  finished: boolean;
  steps: { step: OnboardingStep; label: string; done: boolean; missing: string[] }[];
};

export function onboardingProgress(t: {
  legalName?: string | null; abn?: string | null; address?: string | null; phone?: string | null;
  ownerMobile?: string | null; migrationPlan?: string | null; onboardedAt?: Date | string | null;
}): OnboardingProgress {
  const blank = (v: string | null | undefined) => !(v ?? "").trim();
  const businessMissing = [
    blank(t.legalName) && "legal name", blank(t.abn) && "ABN", blank(t.address) && "address", blank(t.phone) && "phone",
  ].filter(Boolean) as string[];
  const steps = [
    { step: "business" as const, done: !blank(t.legalName) && !blank(t.abn), missing: businessMissing },
    { step: "owner" as const, done: !blank(t.ownerMobile), missing: blank(t.ownerMobile) ? ["mobile"] : [] },
    { step: "migration" as const, done: Boolean(t.onboardedAt) || !blank(t.migrationPlan), missing: [] as string[] },
  ].map((s) => ({ ...s, label: ONBOARDING_STEP_LABELS[s.step] }));
  const done = steps.filter((s) => s.done).length;
  return { done, total: steps.length, finished: Boolean(t.onboardedAt) || done === steps.length, steps };
}
