import { describe, expect, it } from "vitest";
import {
  mobileMatchKey, mobileStoredForms, mobileToE164, normaliseAuMobile, phoneSignInAccounts,
  phoneSignInChoices, phoneSignInClaim, phoneSignInSms,
} from "./portalPhoneSignIn";

const base = { tenantId: 1, firstName: "Sam", lastName: "Lee", portalAccountStatus: "not_enabled", portalSessionVersion: 0, portalLastSignedInAt: null };

describe("portal sign-in by mobile (ticket 0108)", () => {
  it("reads an Australian mobile however it is typed", () => {
    expect(normaliseAuMobile("0412 345 678")).toBe("0412345678");
    expect(normaliseAuMobile("+61 412 345 678")).toBe("0412345678");
    expect(normaliseAuMobile("61412345678")).toBe("0412345678");
    expect(normaliseAuMobile("412345678")).toBe("0412345678");
  });

  it("refuses landlines and junk", () => {
    expect(normaliseAuMobile("07 4151 2345")).toBeNull();
    expect(normaliseAuMobile("12345")).toBeNull();
    expect(normaliseAuMobile("")).toBeNull();
  });

  it("matches on the last nine digits and texts in international form", () => {
    expect(mobileMatchKey("0412345678")).toBe("412345678");
    expect(mobileToE164("0412345678")).toBe("+61412345678");
  });

  it("matches only the stored forms of the same Australian mobile", () => {
    expect(mobileStoredForms("0412345678")).toEqual(["0412345678", "61412345678", "0061412345678", "412345678"]);
    expect(mobileStoredForms("0412345678")).not.toContain("447412345678");
  });

  it("leaves out revoked, blocked, held and STOPped clients", () => {
    const out = phoneSignInAccounts([
      { ...base, id: 3 },
      { ...base, id: 1, portalAccountStatus: "revoked" },
      { ...base, id: 258 },
      { ...base, id: 2, smsOptedOutAt: new Date() },
      { ...base, id: 4, portalAccountStatus: "active" },
      { ...base, id: 5, status: "blocked" },
      { ...base, id: 6, status: "lapsed" },
    ], (c) => c.id === 258);
    expect(out.map((c) => c.id)).toEqual([3, 4, 6]);
  });

  it("ties the code to every account's sign-in state, so one sign-in uses it up", () => {
    const before = phoneSignInClaim([{ ...base, id: 3 }, { ...base, id: 4 }]);
    const after = phoneSignInClaim([{ ...base, id: 3, portalLastSignedInAt: new Date("2026-11-30T03:00:00Z") }, { ...base, id: 4 }]);
    expect(before).not.toBe(after);
    expect(before).toBe("1:3:0:0|1:4:0:0");
  });

  it("shows only first name and last initial for a shared number", () => {
    expect(phoneSignInChoices([{ ...base, id: 3 }, { ...base, id: 4, firstName: "Alex", lastName: "" }]))
      .toEqual([{ clientId: 3, name: "Sam L." }, { clientId: 4, name: "Alex" }]);
  });

  it("fits the text in one message", () => {
    expect(phoneSignInSms("Barkin' Beautiful", "123456").length).toBeLessThanOrEqual(160);
  });
});
