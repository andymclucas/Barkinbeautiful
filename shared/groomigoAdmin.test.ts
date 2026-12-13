import { describe, expect, it } from "vitest";
import { adminActionProblem, describeSalonAccess, extendedTrialEnd, isGroomigoOperator, trialDaysToEnd } from "./groomigoAdmin";
import { trialLocksSalon } from "./planEntitlements";

const NOW = new Date("2026-12-07T00:00:00Z");
const base = { id: 7, subscriptionPlan: "trial", subscriptionStatus: "trialing", billingExempt: false, trialEndsAt: null, suspendedAt: null };

describe("who runs Groomigo", () => {
  it("is Andy's admin login only, whatever the case", () => {
    expect(isGroomigoOperator({ role: "admin", email: "McLucas.Andy@gmail.com" })).toBe(true);
  });
  it("is not any other Barkin' Beautiful admin, nor Andy's address on a non-admin login", () => {
    expect(isGroomigoOperator({ role: "admin", email: "lauren@barkinbeautiful.com.au" })).toBe(false);
    expect(isGroomigoOperator({ role: "staff", email: "mclucas.andy@gmail.com" })).toBe(false);
    expect(isGroomigoOperator(null)).toBe(false);
  });
});

describe("switching a salon off", () => {
  it("locks it whatever its trial, billing or free status", () => {
    expect(trialLocksSalon({ trialEnded: false, billingExempt: true, billingOpen: false, suspended: true })).toBe(true);
    expect(trialLocksSalon({ trialEnded: false, billingExempt: false, billingOpen: false })).toBe(false);
  });
  it("works on Barkin' Beautiful like any salon, and needs a reason", () => {
    expect(adminActionProblem(1, "suspend", { reason: "x" })).toBeNull();
    expect(adminActionProblem(1, "set_plan")).toBeNull();
    expect(adminActionProblem(7, "suspend", { reason: " " })).toMatch(/Say why/);
    expect(adminActionProblem(7, "suspend", { reason: "Unpaid since November" })).toBeNull();
  });
});

describe("what each salon's state reads as", () => {
  it("covers suspended, free, trial and paying, Barkin' Beautiful included", () => {
    expect(describeSalonAccess({ ...base, id: 1, billingExempt: 1 }, false, NOW).state).toBe("free");
    expect(describeSalonAccess({ ...base, id: 1, suspendedAt: NOW }, false, NOW).state).toBe("suspended");
    expect(describeSalonAccess({ ...base, suspendedAt: NOW }, false, NOW)).toMatchObject({ state: "suspended", canUse: false });
    expect(describeSalonAccess({ ...base, billingExempt: 1 }, false, NOW).state).toBe("free");
    expect(describeSalonAccess({ ...base, trialEndsAt: "2026-12-10T00:00:00Z" }, false, NOW)).toMatchObject({ state: "trial", detail: "3 days of trial left" });
    expect(describeSalonAccess({ ...base, subscriptionPlan: "professional", subscriptionStatus: "active" }, true, NOW).detail).toBe("Salon Connect");
    // Plan names, never the stored keys (renamed 08/12/2026).
    expect(describeSalonAccess({ ...base, subscriptionPlan: "enterprise", subscriptionStatus: "past_due" }, true, NOW).detail).toBe("Salon Enterprise, payment overdue");
    expect(describeSalonAccess({ ...base, subscriptionPlan: "starter", subscriptionStatus: "cancelled" }, true, NOW).detail).toBe("Salon Essentials, cancelled");
  });
  it("says an ended trial is not locked while billing is closed, and is once it opens", () => {
    const ended = { ...base, trialEndsAt: "2026-12-01T00:00:00Z" };
    expect(describeSalonAccess(ended, false, NOW).canUse).toBe(true);
    expect(describeSalonAccess(ended, true, NOW).canUse).toBe(false);
  });
});

describe("extending a trial", () => {
  it("adds to a trial still running, and counts from today for one already over", () => {
    expect(extendedTrialEnd("2026-12-10T00:00:00Z", 7, NOW).toISOString()).toBe("2026-12-17T00:00:00.000Z");
    expect(extendedTrialEnd("2026-11-01T00:00:00Z", 7, NOW).toISOString()).toBe("2026-12-14T00:00:00.000Z");
  });
});

describe("pause, cancel and the new actions", () => {
  it("reads a paused salon and a cancelled one apart from a plain switch-off", async () => {
    const { describeSalonAccess: d, PAUSED_REASON, CANCELLED_REASON } = await import("./groomigoAdmin");
    expect(d({ ...base, suspendedAt: NOW, suspendedReason: PAUSED_REASON }, false, NOW).state).toBe("paused");
    expect(d({ ...base, suspendedAt: NOW, suspendedReason: CANCELLED_REASON, subscriptionStatus: "cancelled" }, false, NOW)).toMatchObject({ state: "cancelled", canUse: false });
  });
  it("needs a real date to set a trial end", () => {
    expect(adminActionProblem(7, "set_trial_end", { date: "nonsense" })).toMatch(/Choose a date/);
    expect(adminActionProblem(7, "set_trial_end", { date: "2026-12-31" })).toBeNull();
    expect(adminActionProblem(1, "pause")).toBeNull(); // Barkin' Beautiful too, since 07/12/2026
  });
});

describe("editing a salon's details", () => {
  const ok = {
    tradingName: "Paws", legalName: "", abn: "", gstRegistered: false, address: "", phone: "", email: "",
    ownerName: "Jo Harding", ownerMobile: "", ownerEmail: "jo@example.com",
  };
  it("lets an operator fix one field without filling in the rest", async () => {
    const { salonDetailsProblem } = await import("./groomigoAdmin");
    expect(salonDetailsProblem(ok)).toBeNull();
  });
  it("still refuses what is entered wrongly", async () => {
    const { salonDetailsProblem } = await import("./groomigoAdmin");
    expect(salonDetailsProblem({ ...ok, abn: "12 345 678 901" })).toMatch(/ATO check/);
    expect(salonDetailsProblem({ ...ok, ownerEmail: "not-an-email" })).toMatch(/sign-in email/);
    expect(salonDetailsProblem({ ...ok, ownerMobile: "07 3000 0000" })).toMatch(/mobile/);
    expect(salonDetailsProblem({ ...ok, tradingName: " " })).toMatch(/trading name/);
  });
});

describe("Founder Salons", () => {
  it("are salons that signed up before 1 July 2027, Brisbane time", async () => {
    const { isFounderSalon } = await import("./groomigoAdmin");
    expect(isFounderSalon({ id: 7, createdAt: "2026-12-07T00:00:00Z" })).toBe(true);
    expect(isFounderSalon({ id: 7, createdAt: "2027-06-30T13:59:59Z" })).toBe(true);   // 11:59 pm 30 June in Brisbane
    expect(isFounderSalon({ id: 7, createdAt: "2027-06-30T14:00:00Z" })).toBe(false);  // midnight 1 July in Brisbane
  });
  it("includes Barkin' Beautiful, the first salon on Groomigo", async () => {
    const { isFounderSalon } = await import("./groomigoAdmin");
    expect(isFounderSalon({ id: 1, createdAt: "2026-08-03T00:00:00Z" })).toBe(true);
  });
});

describe("sorting the salon list", () => {
  const s = (name: string, owner: string | null, state: string, clients: number, createdAt: string) =>
    ({ name, owner: owner ? { name: owner } : null, access: { state }, counts: { clients }, createdAt });
  const list = [
    s("zest Grooming", "Amy Lee", "paying", 40, "2026-11-01"),
    s("Barkin' Beautiful", "Lauren Romari", "home", 10000, "2026-08-03"),
    s("Alpha Paws", null, "suspended", 5, "2026-12-01"),
  ];
  it("sorts by salon name alphabetically, ignoring case, and reverses", async () => {
    const { sortSalons } = await import("./groomigoAdmin");
    expect(sortSalons(list, "salon", "asc").map((x) => x.name)).toEqual(["Alpha Paws", "Barkin' Beautiful", "zest Grooming"]);
    expect(sortSalons(list, "salon", "desc").map((x) => x.name)).toEqual(["zest Grooming", "Barkin' Beautiful", "Alpha Paws"]);
  });
  it("sorts by owner name with a missing owner last, either way", async () => {
    const { sortSalons } = await import("./groomigoAdmin");
    expect(sortSalons(list, "owner", "asc").map((x) => x.owner?.name ?? "-")).toEqual(["Amy Lee", "Lauren Romari", "-"]);
    expect(sortSalons(list, "owner", "desc").map((x) => x.owner?.name ?? "-")).toEqual(["Lauren Romari", "Amy Lee", "-"]);
  });
  it("puts trouble first by subscription, and sorts by clients and sign-up date", async () => {
    const { sortSalons } = await import("./groomigoAdmin");
    expect(sortSalons(list, "subscription", "asc")[0].name).toBe("Alpha Paws");
    expect(sortSalons(list, "usage", "desc")[0].name).toBe("Barkin' Beautiful");
    expect(sortSalons(list, "signedUp", "desc")[0].name).toBe("Alpha Paws");
  });
});

describe("deleting a salon", () => {
  const salon = { id: 7, name: "Test Salon", stripeSubscriptionId: null, subscriptionStatus: "trialing" };
  it("needs the salon's name typed, ignoring case and spaces", async () => {
    const { salonDeletionProblem } = await import("./groomigoAdmin");
    expect(salonDeletionProblem(salon, "")).toMatch(/Type the salon's name/);
    expect(salonDeletionProblem(salon, "Test")).toMatch(/Type the salon's name/);
    expect(salonDeletionProblem(salon, "  test salon ")).toBeNull();
  });
  it("never deletes Barkin' Beautiful, even with the name typed", async () => {
    const { salonDeletionProblem } = await import("./groomigoAdmin");
    expect(salonDeletionProblem({ ...salon, id: 1, name: "Barkin Beautiful" }, "Barkin Beautiful")).toMatch(/cannot be deleted/);
  });
  it("refuses while a Stripe subscription is still live", async () => {
    const { salonDeletionProblem } = await import("./groomigoAdmin");
    expect(salonDeletionProblem({ ...salon, stripeSubscriptionId: "sub_1", subscriptionStatus: "active" }, "Test Salon")).toMatch(/Cancel it first/);
    expect(salonDeletionProblem({ ...salon, stripeSubscriptionId: "sub_1", subscriptionStatus: "cancelled" }, "Test Salon")).toBeNull();
  });
});

describe("logins and temporary passwords", () => {
  it("gives owners and groomers the full app, everyone else the staff view", async () => {
    const { loginRoleForStaffRole } = await import("./groomigoAdmin");
    expect(loginRoleForStaffRole("owner")).toBe("admin");
    expect(loginRoleForStaffRole("groomer")).toBe("admin");
    expect(loginRoleForStaffRole("bather")).toBe("staff");
    expect(loginRoleForStaffRole("receptionist")).toBe("staff");
    expect(loginRoleForStaffRole("manager")).toBe("staff");
  });
  it("makes a 4-4-4 password with no look-alike characters", async () => {
    const { generateTempPassword } = await import("./groomigoAdmin");
    const { randomBytes } = await import("node:crypto");
    for (let i = 0; i < 200; i++) {
      const p = generateTempPassword((n) => randomBytes(n));
      expect(p).toMatch(/^[a-zA-Z2-9]{4}-[a-zA-Z2-9]{4}-[a-zA-Z2-9]{4}$/);
      expect(p).not.toMatch(/[01OolI]/);
    }
  });
  it("skips bytes that would bias the alphabet", async () => {
    const { generateTempPassword } = await import("./groomigoAdmin");
    // 224 and above are thrown away; 0 maps to the first letter.
    let calls = 0;
    const p = generateTempPassword((n) => { calls++; return new Uint8Array(n).fill(calls === 1 ? 250 : 0); });
    expect(p).toBe("aaaa-aaaa-aaaa");
    expect(calls).toBe(2);
  });
  it("won't reset Groomigo's own admin login, whatever its role", async () => {
    const { loginPasswordProblem } = await import("./groomigoAdmin");
    expect(loginPasswordProblem({ email: "Mclucas.Andy@gmail.com" })).toMatch(/can't be reset/);
    expect(loginPasswordProblem({ email: "owner@salon.com" })).toBeNull();
  });
  it("checks the shape of a new login email", async () => {
    const { loginEmailProblem } = await import("./groomigoAdmin");
    expect(loginEmailProblem("")).toMatch(/Enter/);
    expect(loginEmailProblem("nope")).toMatch(/doesn't look right/);
    expect(loginEmailProblem("a@b.co")).toBeNull();
  });
});

describe("searching and paging a long salon list", () => {
  const make = (i: number, over: Record<string, unknown> = {}) => ({
    name: `Salon ${String(i).padStart(4, "0")}`, slug: `salon-${i}`, email: null, abn: null, founder: i % 2 === 0,
    createdAt: "2026-12-01T00:00:00Z", owner: { name: `Owner ${i}`, email: `owner${i}@x.com` }, access: { state: i % 3 === 0 ? "paying" : "trial" },
    counts: { clients: i }, ...over,
  });
  const many = Array.from({ length: 1200 }, (_, i) => make(i + 1));

  it("finds by name, owner, email and an ABN typed with or without spaces", async () => {
    const { filterSalons } = await import("./groomigoAdmin");
    expect(filterSalons(many, { search: "salon 0007" }).map((s) => s.slug)).toEqual(["salon-7"]);
    expect(filterSalons(many, { search: "OWNER1199@" })).toHaveLength(1);
    const withAbn = [make(1, { abn: "51 824 753 556" })];
    expect(filterSalons(withAbn, { search: "51824753556" })).toHaveLength(1);
    expect(filterSalons(withAbn, { search: "824 753" })).toHaveLength(1);
  });
  it("filters to Founders and to one state, together", async () => {
    const { filterSalons } = await import("./groomigoAdmin");
    expect(filterSalons(many, { foundersOnly: true, state: "paying" }).every((s) => s.founder && s.access.state === "paying")).toBe(true);
    expect(filterSalons(many, { foundersOnly: true, state: "paying" })).toHaveLength(200);
  });
  it("pages 1,200 salons 50 at a time and clamps a page past the end", async () => {
    const { pageOf } = await import("./groomigoAdmin");
    expect(pageOf(many, 1, 50)).toMatchObject({ page: 1, pages: 24 });
    expect(pageOf(many, 24, 50).items).toHaveLength(50);
    expect(pageOf(many, 99, 50).page).toBe(24);
    expect(pageOf([], 3, 50)).toEqual({ items: [], page: 1, pages: 1 });
  });
});

describe("trialDaysToEnd", () => {
  // Andy, 13/12/2026: "0 days of trial left" beside "Trial ends 14 Dec" on the 13th.
  const at = (iso: string) => new Date(iso);
  it("counts Brisbane calendar days, not 24-hour blocks", () => {
    expect(trialDaysToEnd("2026-12-14T02:00:00Z", at("2026-12-13T05:00:00Z"))).toBe(1); // 3pm 13th -> noon 14th
    expect(trialDaysToEnd("2026-12-13T12:00:00Z", at("2026-12-13T01:00:00Z"))).toBe(0); // same Brisbane day
    expect(trialDaysToEnd("2026-12-13T14:30:00Z", at("2026-12-13T13:30:00Z"))).toBe(1); // 11:30pm -> 12:30am next day
    expect(trialDaysToEnd("2026-12-01T00:00:00Z", at("2026-12-13T00:00:00Z"))).toBe(0); // never negative
  });

  it("reads as today or tomorrow on the salon list when that close", () => {
    const base = { id: 2, billingExempt: 0, suspendedAt: null, suspendedReason: null, subscriptionPlan: null, subscriptionStatus: "trialing" } as never as Parameters<typeof describeSalonAccess>[0];
    const now = at("2026-12-13T05:00:00Z");
    expect(describeSalonAccess({ ...base, trialEndsAt: "2026-12-14T02:00:00Z" }, false, now).detail).toBe("Trial ends tomorrow");
    expect(describeSalonAccess({ ...base, trialEndsAt: "2026-12-13T12:00:00Z" }, false, now).detail).toBe("Trial ends today");
  });
});
