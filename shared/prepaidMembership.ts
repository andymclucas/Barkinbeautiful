/**
 * Prepaid memberships: a member in every way except how they pay.
 *
 * Andy, 04/12/2026: "Clients that have pre-paid aren't actually on a
 * 'membership' so to speak, but they need to be treated like one in all
 * regards except for payments. The money is already there and accounted
 * for so [no] need to try and chase. Once the money is used (or close to)
 * up from the store credit, it needs to be flagged in the system so Lauren
 * can contact them and get them to decide on how they want to proceed."
 *
 * His answers on the detail: the credit is drawn down PER GROOM, and the
 * flag goes up when what is left is UNDER ONE GROOM CYCLE.
 *
 * So a prepaid membership is an ordinary `active` membership — it covers
 * its grooms at $0, prices like a member, shows in the portal, invoices the
 * extras — whose `payment_gateway` is `cash`. Nothing bills it: no
 * subscription, no retry, no failed-payment strike, no arrears, no "add a
 * card" nudge. The money sits in the client's store credit and each
 * covered groom takes one groom's worth out of it when the dog goes home.
 *
 * `cash` was already in the enum and unused for anything else, so this
 * needs no schema change. Every place that bills or chases asks
 * `isPrepaidMembership` rather than comparing the string itself, so the
 * rule lives in one place.
 */
import { intervalWeeksForTier } from "./membershipPackages";

/** The `memberships.payment_gateway` value that means "paid up front". */
export const PREPAID_PAYMENT_GATEWAY = "cash" as const;

/**
 * The note on every prepaid draw-down row in `store_credit_transactions`.
 *
 * Load-bearing, not decoration: the payment panel also writes
 * `appointment_deduction` rows against an appointment when somebody pays
 * the extras from credit, so the type and appointment alone cannot say
 * whether THIS groom has been drawn down yet. The note can.
 */
export const PREPAID_GROOM_NOTE = "Prepaid groom";

/** Weeks between grooms when nothing else says. Six-weekly is the salon's commonest cadence. */
export const DEFAULT_PREPAID_INTERVAL_WEEKS = 6;

export function isPrepaidMembership(m: { paymentGateway?: string | null } | null | undefined): boolean {
  return m?.paymentGateway === PREPAID_PAYMENT_GATEWAY;
}

export type PrepaidValueInput = {
  /** Always the WEEKLY rate, whatever billingCycle says. */
  pricePerCycle?: string | number | null;
  appointmentIntervalWeeks?: number | null;
  tier?: string | null;
};

/**
 * Weeks between this membership's grooms.
 *
 * 1. `appointment_interval_weeks` when it is set — the plan's own cadence.
 * 2. Otherwise the TIER's cadence (Silver six-weekly, Bronze eight-weekly,
 *    and so on), the same fallback shared/membershipVisitValue.ts uses,
 *    because that column is null on almost every membership.
 * 3. Six weeks if there is no tier at all.
 *
 * Deliberately NOT `billing_cycle_weeks`. That is how often the fee is
 * CHARGED (1 = weekly), it is NOT NULL with a default of 1, and using it
 * would value a six-weekly groom at one week's fee.
 */
export function prepaidIntervalWeeks(m: PrepaidValueInput): number {
  const own = Number(m.appointmentIntervalWeeks);
  if (Number.isInteger(own) && own > 0) return own;
  if (typeof m.tier === "string" && m.tier.trim() !== "") return intervalWeeksForTier(m.tier);
  return DEFAULT_PREPAID_INTERVAL_WEEKS;
}

const toCents = (value: string | number | null | undefined): number => {
  if (value === null || value === undefined || value === "") return 0;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
};

/**
 * What one groom on this plan takes out of the prepaid credit, in cents:
 * the weekly rate times the weeks between grooms. A $25/week six-weekly
 * plan draws $150 a groom.
 */
export function prepaidGroomValueCents(m: PrepaidValueInput): number {
  const weekly = toCents(m.pricePerCycle);
  if (weekly <= 0) return 0;
  return weekly * prepaidIntervalWeeks(m);
}

export type PrepaidCreditState = "ok" | "running_low" | "used_up";

export type PrepaidCreditPosition = {
  state: PrepaidCreditState;
  balanceCents: number;
  /** One family visit: a groom's worth from every active prepaid plan. */
  thresholdCents: number;
  /** Whole grooms the balance still pays for, at the average groom value. */
  groomsLeft: number;
  /** How many active prepaid plans the threshold is made of. */
  plans: number;
};

export type PrepaidPlanRow = PrepaidValueInput & {
  status?: string | null;
  paymentGateway?: string | null;
};

/**
 * Where a client's prepaid credit stands. Null when they have no ACTIVE
 * prepaid plan, so the question does not arise.
 *
 * Running low when the balance is under one family visit — a groom's
 * worth from each active prepaid plan — because the next visit is the one
 * it would not cover. Used up at zero or below.
 */
export function prepaidCreditPosition(input: {
  balance: string | number | null | undefined;
  memberships: readonly PrepaidPlanRow[];
}): PrepaidCreditPosition | null {
  const plans = input.memberships.filter((m) => isPrepaidMembership(m) && m.status === "active");
  if (plans.length === 0) return null;
  const balanceCents = toCents(input.balance);
  const thresholdCents = plans.reduce((sum, m) => sum + prepaidGroomValueCents(m), 0);
  const averageGroom = thresholdCents / plans.length;
  const groomsLeft = averageGroom > 0 && balanceCents > 0 ? Math.floor(balanceCents / averageGroom) : 0;
  const state: PrepaidCreditState =
    balanceCents <= 0 ? "used_up"
    : balanceCents < thresholdCents ? "running_low"
    : "ok";
  return { state, balanceCents, thresholdCents, groomsLeft, plans: plans.length };
}

/** True when the flag should be raised: a prepaid client who needs a call. */
export function prepaidNeedsContact(position: PrepaidCreditPosition | null | undefined): boolean {
  return position != null && position.state !== "ok";
}

/**
 * Whether a draw-down has just taken the balance under the line.
 *
 * Edge-triggered: true only when it was at or above one visit before and
 * is below it after, so the push goes once, at the groom that crossed it,
 * and needs no stored "already told them" flag.
 */
export function crossedIntoLow(beforeCents: number, afterCents: number, thresholdCents: number): boolean {
  return beforeCents >= thresholdCents && afterCents < thresholdCents;
}

export type PrepaidDrawDecision =
  | { draw: true; amountCents: number }
  | { draw: false; reason: "not_complete" | "not_covered" | "not_prepaid" | "not_active" | "already_drawn" | "same_visit" | "no_value" };

/**
 * Whether completing this groom takes credit, and how much.
 *
 * - Only a groom that is `complete`, covered by a membership, on an active
 *   prepaid plan.
 * - Never twice for one appointment: complete -> ready -> complete is an
 *   ordinary morning on the board.
 * - Never twice for one VISIT on one plan. One fee covers a household's
 *   two dogs on a multi-dog plan, so two dogs groomed the same day on the
 *   same plan are one groom's worth, not two (shared/membershipVisitValue.ts
 *   makes the same point for revenue).
 */
export function prepaidDrawDecision(input: {
  workflowState: string | null | undefined;
  membership: PrepaidPlanRow | null | undefined;
  alreadyDrawnForAppointment: boolean;
  alreadyDrawnForVisit: boolean;
}): PrepaidDrawDecision {
  if (input.workflowState !== "complete") return { draw: false, reason: "not_complete" };
  if (!input.membership) return { draw: false, reason: "not_covered" };
  if (!isPrepaidMembership(input.membership)) return { draw: false, reason: "not_prepaid" };
  if (input.membership.status !== "active") return { draw: false, reason: "not_active" };
  if (input.alreadyDrawnForAppointment) return { draw: false, reason: "already_drawn" };
  if (input.alreadyDrawnForVisit) return { draw: false, reason: "same_visit" };
  const amountCents = prepaidGroomValueCents(input.membership);
  if (amountCents <= 0) return { draw: false, reason: "no_value" };
  return { draw: true, amountCents };
}

export function formatPrepaidCents(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  return `${sign}$${(Math.abs(cents) / 100).toFixed(2)}`;
}

/** The client page banner, or null when there is nothing to say. */
export function prepaidCreditBanner(position: PrepaidCreditPosition | null | undefined): string | null {
  if (!position || position.state === "ok") return null;
  if (position.state === "used_up") {
    return position.balanceCents < 0
      ? `Prepaid credit used up: ${formatPrepaidCents(-position.balanceCents)} over`
      : "Prepaid credit used up";
  }
  const left = formatPrepaidCents(position.balanceCents);
  if (position.groomsLeft === 0) return `Prepaid credit running low: ${left} left — not enough for another full groom`;
  return `Prepaid credit running low: ${left} left — enough for about ${position.groomsLeft} groom${position.groomsLeft === 1 ? "" : "s"}`;
}

/** The short form, for a booking and the Memberships list. */
export function prepaidCreditShortLabel(position: PrepaidCreditPosition | null | undefined): string | null {
  if (!position || position.state === "ok") return null;
  if (position.state === "used_up") return "Prepaid used up";
  return `Prepaid low: ${formatPrepaidCents(position.balanceCents)} left`;
}

/** Where one booking's prepaid groom stands, for the line under its price. */
export type PrepaidGroomStatus = {
  /** One groom's worth on this booking's prepaid plan. */
  groomCents: number;
  /** Taken from credit for THIS booking (0 when not yet). */
  drawnCents: number;
  /** Another dog's groom on the same plan, same day, already took the visit's draw. */
  coveredByVisit: boolean;
  balanceCents: number;
};

/**
 * The line under a prepaid booking's $0 price (ticket 0164, Lauren,
 * 11/12/2026: she saw the credit on the account and a $0 groom, and could
 * not see that the groom was being paid from it).
 *
 * The groom is never charged at checkout: completing the dog takes it from
 * credit by itself (server/prepaidCredit.ts). So this only says so. Pricing
 * the groom as well would take the credit twice.
 */
export function prepaidGroomLine(status: PrepaidGroomStatus | null | undefined): string | null {
  if (!status || status.groomCents <= 0) return null;
  const left = `${formatPrepaidCents(status.balanceCents)} left`;
  if (status.drawnCents > 0) return `Prepaid groom: ${formatPrepaidCents(status.drawnCents)} taken from credit · ${left}`;
  if (status.coveredByVisit) return `Prepaid groom: covered by today's visit on the same plan · ${left}`;
  return `Prepaid groom: ${formatPrepaidCents(status.groomCents)} comes out of credit when the dog is marked complete · ${formatPrepaidCents(status.balanceCents)} in credit now`;
}
