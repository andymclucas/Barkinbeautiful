/**
 * The numbers on the Groomigo admin home screen. Andy, 07/12/2026: "a
 * dashboard for the home screen of Groomigo admin that shows payments,
 * active salons, new subscriptions, cancelled, paused etc. Make it
 * detailed", under the home banner.
 *
 * Pure, so every figure is testable without a database or Stripe. The
 * home salon (Barkin' Beautiful, id 1) is left out of the business
 * figures: it pays nothing and would swamp the usage numbers. It is
 * counted separately where it helps.
 */
import { trialDaysToEnd } from "./groomigoAdmin";

export type DashboardSalon = {
  id: number;
  name: string;
  createdAt: Date | string;
  state: string; // describeSalonAccess(...).state
  founder: boolean;
  onboardedAt: Date | string | null;
  migrationPlan: string | null;
  trialEndsAt: Date | string | null;
  counts: { clients: number; pets: number; bookingsLast30Days: number; staff: number };
};

export type DashboardEvent = { tenantId: number; action: string; detail: string | null; createdAt: Date | string };

export type DashboardPayment = {
  amount: number;
  status: string;
  paidAt: string | null;
  createdAt: string;
  salonId: number | null;
};

const DAY = 24 * 60 * 60 * 1000;
const HOME_SALON_ID = 1;
const time = (d: Date | string | null | undefined) => (d ? new Date(d).getTime() : NaN);

/** Salons that are using Groomigo and allowed to: everything but off, paused, cancelled and a lapsed trial. */
export const ACTIVE_STATES = ["trial", "paying", "free", "past_due"] as const;

/** The order states are listed in, most healthy first. */
export const STATE_ORDER = ["paying", "trial", "free", "past_due", "trial_ended", "paused", "cancelled", "suspended"] as const;

export type SalonSample = { count: number; salons: { id: number; name: string }[] };

/** How many salons a dashboard list names before it says "and N more". */
export const LIST_CAP = 8;

export type DashboardSummary = {
  salons: {
    total: number;
    active: number;
    byState: { state: string; count: number }[];
    founders: number;
  };
  signups: {
    last7Days: number;
    last30Days: number;
    previous30Days: number;
    /** Oldest first: 12 weeks, each starting Monday (Brisbane), the last being this week. */
    byWeek: { weekStarting: string; count: number }[];
  };
  changes: {
    /** In the last 30 days, from the console's own history and Stripe. */
    newSubscriptions: number;
    cancelled: number;
    paused: number;
    resumed: number;
    switchedOff: number;
    trialsExtended: number;
  };
  payments: null | {
    paidLast30Days: number;
    paidPrevious30Days: number;
    failedOrOpen: number;
    /** Oldest first, six calendar months ending this month (Brisbane). */
    byMonth: { month: string; total: number }[];
    payingSalons: number;
  };
  /** Soonest first; at most LIST_CAP, with the full count beside it. */
  trialsEndingSoon: { id: number; name: string; endsAt: string; daysLeft: number }[];
  trialsEndingSoonCount: number;
  /** Each a count and the first LIST_CAP salons: at 1000+ salons the screen shows a sample, the Salons tab the rest. */
  attention: {
    setupNotFinished: SalonSample;
    importRequests: SalonSample;
    overdue: SalonSample;
    trialOver: SalonSample;
  };
  usage: { clients: number; pets: number; bookingsLast30Days: number; staff: number };
  homeSalon: { clients: number; pets: number; bookingsLast30Days: number } | null;
};

/** YYYY-MM-DD of the Monday starting the Brisbane week that holds `ms`. */
function brisbaneWeekStart(ms: number): string {
  const local = new Date(ms + 10 * 60 * 60 * 1000); // Brisbane has no daylight saving
  const dow = (local.getUTCDay() + 6) % 7; // Monday = 0
  return new Date(local.getTime() - dow * DAY).toISOString().slice(0, 10);
}

/** YYYY-MM of the Brisbane month that holds `ms`. */
function brisbaneMonth(ms: number): string {
  return new Date(ms + 10 * 60 * 60 * 1000).toISOString().slice(0, 7);
}

export function summariseDashboard(
  allSalons: readonly DashboardSalon[],
  events: readonly DashboardEvent[],
  payments: readonly DashboardPayment[] | null,
  now: Date = new Date(),
): DashboardSummary {
  const nowMs = now.getTime();
  const salons = allSalons.filter((s) => s.id !== HOME_SALON_ID);
  const home = allSalons.find((s) => s.id === HOME_SALON_ID) ?? null;
  const within = (d: Date | string | null | undefined, fromDaysAgo: number, toDaysAgo = 0) => {
    const t = time(d);
    return t >= nowMs - fromDaysAgo * DAY && t < nowMs - toDaysAgo * DAY;
  };

  const stateCounts = new Map<string, number>();
  for (const s of salons) stateCounts.set(s.state, (stateCounts.get(s.state) ?? 0) + 1);
  const byState = [...stateCounts.entries()]
    .map(([state, count]) => ({ state, count }))
    .sort((a, b) => {
      const ai = (STATE_ORDER as readonly string[]).indexOf(a.state), bi = (STATE_ORDER as readonly string[]).indexOf(b.state);
      return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
    });

  // Twelve weeks of sign-ups, this week last.
  const thisWeek = brisbaneWeekStart(nowMs);
  const weeks: string[] = [];
  for (let i = 11; i >= 0; i--) weeks.push(brisbaneWeekStart(new Date(`${thisWeek}T00:00:00+10:00`).getTime() - i * 7 * DAY));
  const weekCounts = new Map(weeks.map((w) => [w, 0]));
  for (const s of salons) {
    const w = brisbaneWeekStart(time(s.createdAt));
    if (weekCounts.has(w)) weekCounts.set(w, weekCounts.get(w)! + 1);
  }

  const recent = events.filter((e) => within(e.createdAt, 30));
  const countAction = (action: string) => recent.filter((e) => e.action === action).length;

  // A new subscription is a salon whose FIRST paid invoice fell in the last
  // 30 days, or a plan the console switched on (billed outside Stripe).
  const firstPaid = new Map<number, number>();
  for (const p of payments ?? []) {
    if (p.status !== "paid" || p.salonId == null) continue;
    const t = time(p.paidAt ?? p.createdAt);
    if (!firstPaid.has(p.salonId) || t < firstPaid.get(p.salonId)!) firstPaid.set(p.salonId, t);
  }
  const newBySalon = new Set<number>();
  for (const [salonId, t] of firstPaid) if (t >= nowMs - 30 * DAY) newBySalon.add(salonId);
  for (const e of recent) if (e.action === "set_plan") newBySalon.add(e.tenantId);

  let paymentSummary: DashboardSummary["payments"] = null;
  if (payments) {
    const months: string[] = [];
    const [y, m] = brisbaneMonth(nowMs).split("-").map(Number);
    for (let i = 5; i >= 0; i--) {
      const d = new Date(Date.UTC(y, m - 1 - i, 1));
      months.push(d.toISOString().slice(0, 7));
    }
    const monthTotals = new Map(months.map((mo) => [mo, 0]));
    let last30 = 0, prev30 = 0, failedOrOpen = 0;
    const payers = new Set<number>();
    for (const p of payments) {
      if (p.status === "open" || p.status === "uncollectible") failedOrOpen++;
      if (p.status !== "paid") continue;
      const when = p.paidAt ?? p.createdAt;
      if (within(when, 30)) { last30 += p.amount; if (p.salonId != null) payers.add(p.salonId); }
      else if (within(when, 60, 30)) prev30 += p.amount;
      const mo = brisbaneMonth(time(when));
      if (monthTotals.has(mo)) monthTotals.set(mo, monthTotals.get(mo)! + p.amount);
    }
    paymentSummary = {
      paidLast30Days: round2(last30),
      paidPrevious30Days: round2(prev30),
      failedOrOpen,
      byMonth: months.map((month) => ({ month, total: round2(monthTotals.get(month)!) })),
      payingSalons: payers.size,
    };
  }

  const endingSoon = salons
    .filter((s) => s.state === "trial" && time(s.trialEndsAt) >= nowMs && time(s.trialEndsAt) < nowMs + 7 * DAY)
    .map((s) => ({ id: s.id, name: s.name, endsAt: new Date(s.trialEndsAt!).toISOString(), // Calendar days, as the salon list counts them, so both say the same.
      daysLeft: trialDaysToEnd(s.trialEndsAt!, now) }))
    .sort((a, b) => a.endsAt.localeCompare(b.endsAt));

  const sample = (list: DashboardSalon[]): SalonSample => ({ count: list.length, salons: list.slice(0, LIST_CAP).map((s) => ({ id: s.id, name: s.name })) });
  const sum = (key: keyof DashboardSalon["counts"]) => salons.reduce((n, s) => n + (s.counts[key] ?? 0), 0);

  return {
    salons: {
      total: salons.length,
      active: salons.filter((s) => (ACTIVE_STATES as readonly string[]).includes(s.state)).length,
      byState,
      founders: salons.filter((s) => s.founder).length,
    },
    signups: {
      last7Days: salons.filter((s) => within(s.createdAt, 7)).length,
      last30Days: salons.filter((s) => within(s.createdAt, 30)).length,
      previous30Days: salons.filter((s) => within(s.createdAt, 60, 30)).length,
      byWeek: weeks.map((weekStarting) => ({ weekStarting, count: weekCounts.get(weekStarting)! })),
    },
    changes: {
      newSubscriptions: newBySalon.size,
      cancelled: countAction("cancel"),
      paused: countAction("pause"),
      resumed: countAction("resume"),
      switchedOff: countAction("suspend"),
      trialsExtended: countAction("extend_trial") + countAction("set_trial_end"),
    },
    payments: paymentSummary,
    trialsEndingSoon: endingSoon.slice(0, LIST_CAP),
    trialsEndingSoonCount: endingSoon.length,
    attention: {
      setupNotFinished: sample(salons.filter((s) => !s.onboardedAt)),
      importRequests: sample(salons.filter((s) => s.migrationPlan === "done_for_you")),
      overdue: sample(salons.filter((s) => s.state === "past_due")),
      trialOver: sample(salons.filter((s) => s.state === "trial_ended")),
    },
    usage: { clients: sum("clients"), pets: sum("pets"), bookingsLast30Days: sum("bookingsLast30Days"), staff: sum("staff") },
    homeSalon: home ? { clients: home.counts.clients, pets: home.counts.pets, bookingsLast30Days: home.counts.bookingsLast30Days } : null,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
