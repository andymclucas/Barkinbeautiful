import { describe, expect, it } from "vitest";
import { summariseDashboard, type DashboardSalon } from "./groomigoDashboard";

// Monday 7 December 2026, 3 pm Brisbane.
const NOW = new Date("2026-12-07T05:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();
const daysAhead = (n: number) => new Date(NOW.getTime() + n * 86_400_000).toISOString();

const salon = (over: Partial<DashboardSalon> & { id: number }): DashboardSalon => ({
  name: `Salon ${over.id}`, createdAt: daysAgo(100), state: "trial", founder: true, onboardedAt: daysAgo(99),
  migrationPlan: null, trialEndsAt: null, counts: { clients: 10, pets: 12, bookingsLast30Days: 5, staff: 2 }, ...over,
});

const HOME = salon({ id: 1, name: "Barkin Beautiful", state: "home", counts: { clients: 10000, pets: 12000, bookingsLast30Days: 3000, staff: 14 } });

describe("summariseDashboard", () => {
  it("leaves the home salon out of the business figures but reports it separately", () => {
    const s = summariseDashboard([HOME, salon({ id: 2 })], [], null, NOW);
    expect(s.salons.total).toBe(1);
    expect(s.usage.clients).toBe(10);
    expect(s.homeSalon).toEqual({ clients: 10000, pets: 12000, bookingsLast30Days: 3000 });
  });

  it("counts active salons as trial, paying, free and overdue, and lists states healthiest first", () => {
    const s = summariseDashboard([
      salon({ id: 2, state: "paying" }), salon({ id: 3, state: "trial" }), salon({ id: 4, state: "paused" }),
      salon({ id: 5, state: "cancelled" }), salon({ id: 6, state: "past_due" }), salon({ id: 7, state: "trial_ended" }),
    ], [], null, NOW);
    expect(s.salons.active).toBe(3);
    expect(s.salons.byState.map((x) => x.state)).toEqual(["paying", "trial", "past_due", "trial_ended", "paused", "cancelled"]);
  });

  it("counts sign-ups in the last 7 and 30 days against the 30 before", () => {
    const s = summariseDashboard([
      salon({ id: 2, createdAt: daysAgo(2) }), salon({ id: 3, createdAt: daysAgo(10) }),
      salon({ id: 4, createdAt: daysAgo(40) }), salon({ id: 5, createdAt: daysAgo(70) }),
    ], [], null, NOW);
    expect(s.signups).toMatchObject({ last7Days: 1, last30Days: 2, previous30Days: 1 });
  });

  it("buckets sign-ups into twelve Brisbane weeks starting Monday, this week last", () => {
    const s = summariseDashboard([
      salon({ id: 2, createdAt: "2026-12-06T15:00:00Z" }), // 1 am Monday 7 Dec in Brisbane: this week
      salon({ id: 3, createdAt: "2026-12-06T13:00:00Z" }), // 11 pm Sunday 6 Dec in Brisbane: last week
    ], [], null, NOW);
    expect(s.signups.byWeek).toHaveLength(12);
    expect(s.signups.byWeek.at(-1)).toEqual({ weekStarting: "2026-12-07", count: 1 });
    expect(s.signups.byWeek.at(-2)).toEqual({ weekStarting: "2026-11-30", count: 1 });
    expect(s.signups.byWeek[0].weekStarting).toBe("2026-09-21");
  });

  it("counts the last 30 days' cancels, pauses and the rest from the console history", () => {
    const s = summariseDashboard([salon({ id: 2 })], [
      { tenantId: 2, action: "cancel", detail: null, createdAt: daysAgo(3) },
      { tenantId: 2, action: "cancel", detail: null, createdAt: daysAgo(45) },
      { tenantId: 2, action: "pause", detail: null, createdAt: daysAgo(1) },
      { tenantId: 2, action: "resume", detail: null, createdAt: daysAgo(1) },
      { tenantId: 2, action: "extend_trial", detail: null, createdAt: daysAgo(5) },
      { tenantId: 2, action: "set_trial_end", detail: null, createdAt: daysAgo(5) },
    ], null, NOW);
    expect(s.changes).toMatchObject({ cancelled: 1, paused: 1, resumed: 1, trialsExtended: 2 });
  });

  it("calls a subscription new when its first paid invoice is in the last 30 days, or a plan was set here", () => {
    const s = summariseDashboard([salon({ id: 2 }), salon({ id: 3 }), salon({ id: 4 })], [
      { tenantId: 4, action: "set_plan", detail: null, createdAt: daysAgo(2) },
    ], [
      { salonId: 2, amount: 99, status: "paid", paidAt: daysAgo(5), createdAt: daysAgo(5) },
      { salonId: 3, amount: 99, status: "paid", paidAt: daysAgo(5), createdAt: daysAgo(5) },
      { salonId: 3, amount: 99, status: "paid", paidAt: daysAgo(40), createdAt: daysAgo(40) }, // paying since before
    ], NOW);
    expect(s.changes.newSubscriptions).toBe(2); // salon 2 (Stripe) and salon 4 (set here)
  });

  it("totals payments by 30 days and by Brisbane month, and counts unpaid ones", () => {
    const s = summariseDashboard([salon({ id: 2 })], [], [
      { salonId: 2, amount: 100, status: "paid", paidAt: daysAgo(3), createdAt: daysAgo(3) },
      { salonId: 2, amount: 50.5, status: "paid", paidAt: daysAgo(40), createdAt: daysAgo(40) },
      { salonId: 2, amount: 70, status: "open", paidAt: null, createdAt: daysAgo(1) },
      { salonId: 2, amount: 70, status: "uncollectible", paidAt: null, createdAt: daysAgo(1) },
    ], NOW);
    expect(s.payments).toMatchObject({ paidLast30Days: 100, paidPrevious30Days: 50.5, failedOrOpen: 2, payingSalons: 1 });
    expect(s.payments!.byMonth.map((m) => m.month)).toEqual(["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
    expect(s.payments!.byMonth.at(-1)!.total).toBe(100);
    expect(s.payments!.byMonth.at(-3)!.total).toBe(50.5); // 28 October
    expect(s.payments!.byMonth.at(-2)!.total).toBe(0);
  });

  it("says nothing about payments when Stripe isn't connected", () => {
    expect(summariseDashboard([salon({ id: 2 })], [], null, NOW).payments).toBeNull();
  });

  it("lists trials ending within a week, soonest first", () => {
    const s = summariseDashboard([
      salon({ id: 2, trialEndsAt: daysAhead(5) }), salon({ id: 3, trialEndsAt: daysAhead(1.5) }),
      salon({ id: 4, trialEndsAt: daysAhead(20) }), salon({ id: 5, state: "paying", trialEndsAt: daysAhead(2) }),
    ], [], null, NOW);
    expect(s.trialsEndingSoon.map((t) => [t.id, t.daysLeft])).toEqual([[3, 2], [2, 5]]); // Brisbane calendar days, like the salon list: 3pm on the 7th to 3am on the 9th is 2
  });

  it("flags what needs a person: setup, import requests, overdue and lapsed trials", () => {
    const s = summariseDashboard([
      salon({ id: 2, onboardedAt: null }), salon({ id: 3, migrationPlan: "done_for_you" }),
      salon({ id: 4, state: "past_due" }), salon({ id: 5, state: "trial_ended" }),
    ], [], null, NOW);
    expect(s.attention.setupNotFinished.salons.map((x) => x.id)).toEqual([2]);
    expect(s.attention.importRequests.salons.map((x) => x.id)).toEqual([3]);
    expect(s.attention.overdue.salons.map((x) => x.id)).toEqual([4]);
    expect(s.attention.trialOver.salons.map((x) => x.id)).toEqual([5]);
  });

  it("names at most 8 salons in a list but counts them all, for 1000+ salons", () => {
    const many = Array.from({ length: 1500 }, (_, i) => salon({ id: i + 2, onboardedAt: null, trialEndsAt: daysAhead(3) }));
    const s = summariseDashboard(many, [], null, NOW);
    expect(s.attention.setupNotFinished).toMatchObject({ count: 1500 });
    expect(s.attention.setupNotFinished.salons).toHaveLength(8);
    expect(s.trialsEndingSoon).toHaveLength(8);
    expect(s.trialsEndingSoonCount).toBe(1500);
    expect(s.salons.total).toBe(1500);
  });
});
