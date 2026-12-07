import { describe, expect, it } from "vitest";
import {
  businessProblem, formatAbn, isAustralianMobile, isValidAbn, migrationProblem, onboardingRequired, ownerProblem,
} from "./salonOnboarding";

describe("who has to go through /welcome", () => {
  it("never Barkin' Beautiful, even with no date recorded", () => {
    expect(onboardingRequired({ tenantId: 1, homeTenantId: 1, onboardedAt: null })).toBe(false);
  });
  it("a new salon until it finishes, and not after", () => {
    expect(onboardingRequired({ tenantId: 9, homeTenantId: 1, onboardedAt: null })).toBe(true);
    expect(onboardingRequired({ tenantId: 9, homeTenantId: 1, onboardedAt: new Date() })).toBe(false);
  });
});

describe("the ABN check", () => {
  it("accepts real ABNs however they are spaced", () => {
    // The ATO's own published example, and the ATO's ABN.
    expect(isValidAbn("51 824 753 556")).toBe(true);
    expect(isValidAbn("51824753556")).toBe(true);
  });
  it("catches a typo and the wrong length", () => {
    expect(isValidAbn("51 824 753 557")).toBe(false);
    expect(isValidAbn("5182475355")).toBe(false);
    expect(isValidAbn("")).toBe(false);
  });
  it("prints it the ATO's way", () => {
    expect(formatAbn("51824753556")).toBe("51 824 753 556");
  });
});

describe("the steps' checks", () => {
  const ok = {
    tradingName: "Paws & Whiskers", legalName: "Harding Pty Ltd", abn: "51 824 753 556", gstRegistered: true,
    address: "1 Main St, Brisbane QLD 4000", phone: "07 3000 0000", email: "jo@paws.com.au",
  };
  it("pass when everything is there", () => {
    expect(businessProblem(ok)).toBeNull();
    expect(ownerProblem({ name: "Jo Harding", mobile: "0412 345 678" })).toBeNull();
  });
  it("say what is missing, one thing at a time", () => {
    expect(businessProblem({ ...ok, legalName: " " })).toMatch(/legal name/);
    expect(businessProblem({ ...ok, abn: "12 345 678 901" })).toMatch(/ABN does not check out/);
    expect(ownerProblem({ name: "Jo", mobile: "0412345678" })).toMatch(/first and last/);
    expect(ownerProblem({ name: "Jo Harding", mobile: "07 3000 0000" })).toMatch(/mobile/);
  });
  it("knows an Australian mobile", () => {
    expect(isAustralianMobile("+61 412 345 678")).toBe(true);
    expect(isAustralianMobile("0412345678")).toBe(true);
    expect(isAustralianMobile("0312345678")).toBe(false);
  });
  it("asks where from unless starting fresh", () => {
    expect(migrationProblem({ plan: null, source: null })).toMatch(/Choose/);
    expect(migrationProblem({ plan: "none", source: null })).toBeNull();
    expect(migrationProblem({ plan: "self", source: null })).toMatch(/using now/);
    expect(migrationProblem({ plan: "done_for_you", source: "moego" })).toBeNull();
  });
});

describe("onboardingProgress", () => {
  it("reads a salon that has done nothing past sign-up", async () => {
    const { onboardingProgress } = await import("./salonOnboarding");
    const p = onboardingProgress({ legalName: null, abn: null, address: null, phone: null, ownerMobile: null, migrationPlan: null, onboardedAt: null });
    expect(p).toMatchObject({ done: 0, total: 3, finished: false });
    expect(p.steps.map((s) => [s.label, s.done, s.missing])).toEqual([
      ["Your business", false, ["legal name", "ABN", "address", "phone"]],
      ["About you", false, ["mobile"]],
      ["Bringing your clients", false, []],
    ]);
  });
  it("counts the business step saved by legal name and ABN, as /welcome does", async () => {
    const { onboardingProgress } = await import("./salonOnboarding");
    const p = onboardingProgress({ legalName: "Test Pty Ltd", abn: "51 824 753 556", address: "", phone: "", ownerMobile: "0412345678" });
    expect(p.done).toBe(2);
    expect(p.steps[0]).toMatchObject({ done: true, missing: ["address", "phone"] });
  });
  it("is finished once onboarded, whatever else is blank", async () => {
    const { onboardingProgress } = await import("./salonOnboarding");
    expect(onboardingProgress({ onboardedAt: "2026-12-01T00:00:00Z" }).finished).toBe(true);
  });
});
