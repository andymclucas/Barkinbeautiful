import { describe, expect, it } from "vitest";
import { adminActionProblem, describeSalonAccess, extendedTrialEnd, isGroomigoOperator } from "./groomigoAdmin";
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
  it("is refused for Barkin' Beautiful, and needs a reason", () => {
    expect(adminActionProblem(1, "suspend", { reason: "x" })).toMatch(/Groomigo's own salon/);
    expect(adminActionProblem(7, "suspend", { reason: " " })).toMatch(/Say why/);
    expect(adminActionProblem(7, "suspend", { reason: "Unpaid since November" })).toBeNull();
  });
});

describe("what each salon's state reads as", () => {
  it("covers home, suspended, free, trial and paying", () => {
    expect(describeSalonAccess({ ...base, id: 1 }, false, NOW).state).toBe("home");
    expect(describeSalonAccess({ ...base, suspendedAt: NOW }, false, NOW)).toMatchObject({ state: "suspended", canUse: false });
    expect(describeSalonAccess({ ...base, billingExempt: 1 }, false, NOW).state).toBe("free");
    expect(describeSalonAccess({ ...base, trialEndsAt: "2026-12-10T00:00:00Z" }, false, NOW)).toMatchObject({ state: "trial", detail: "3 days of trial left" });
    expect(describeSalonAccess({ ...base, subscriptionPlan: "professional", subscriptionStatus: "active" }, true, NOW).detail).toBe("professional plan");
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
