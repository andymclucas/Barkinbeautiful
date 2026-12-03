import { describe, expect, it } from "vitest";
import { decidePortalBooking, isClientPickableAddOn, MEMBER_EXTRAS_MESSAGE, memberServiceFor, PLAN_NOT_USABLE_MESSAGE, memberExtrasFree, memberExtrasNote, portalExtraPrice } from "./portalSelfBooking";

describe("decidePortalBooking", () => {
  it("books a member's dog for its plan's groom, whatever was asked for", () => {
    expect(decidePortalBooking({ planState: "covered", memberService: "styled_groom", requestedService: "bath_only", addOnIds: [] }))
      .toEqual({ ok: true, serviceType: "styled_groom", member: true, addOnIds: [] });
  });

  it("lets a member add extras to the covered groom (ticket 0128)", () => {
    expect(decidePortalBooking({ planState: "covered", memberService: "classic_groom", requestedService: "styled_groom", addOnIds: [3, 3] }))
      .toEqual({ ok: true, serviceType: "classic_groom", member: true, addOnIds: [3] });
  });

  it("refuses a dog whose plan cannot be used right now", () => {
    expect(decidePortalBooking({ planState: "on_plan_not_usable", memberService: null, requestedService: "classic_groom", addOnIds: [] }))
      .toEqual({ ok: false, message: PLAN_NOT_USABLE_MESSAGE });
  });

  it("lets a dog with no plan book a listed service with extras", () => {
    expect(decidePortalBooking({ planState: "none", memberService: null, requestedService: "bath_only", addOnIds: [4, 4, 7] }))
      .toEqual({ ok: true, serviceType: "bath_only", member: false, addOnIds: [4, 7] });
  });

  it("refuses a service the portal does not offer", () => {
    expect(decidePortalBooking({ planState: "none", memberService: null, requestedService: "daycare", addOnIds: [] }).ok).toBe(false);
  });

  it("caps the number of extras", () => {
    const many = Array.from({ length: 11 }, (_, i) => i + 1);
    expect(decidePortalBooking({ planState: "none", memberService: null, requestedService: "classic_groom", addOnIds: many }).ok).toBe(false);
  });
});

describe("memberServiceFor", () => {
  it("maps a styled plan to a styled groom and anything else to classic", () => {
    expect(memberServiceFor("styled")).toBe("styled_groom");
    expect(memberServiceFor("classic")).toBe("classic_groom");
    expect(memberServiceFor(null)).toBe("classic_groom");
  });
});

describe("isClientPickableAddOn", () => {
  it("offers an active add-on with a fixed list price", () => {
    expect(isClientPickableAddOn({ isActive: 1, priceMode: "fixed", priceAud: "15.00" })).toBe(true);
  });
  it("hides quoted, inactive or unpriced add-ons", () => {
    expect(isClientPickableAddOn({ isActive: 1, priceMode: "quote", priceAud: null })).toBe(false);
    expect(isClientPickableAddOn({ isActive: 1, priceMode: "from", priceAud: "10.00" })).toBe(false);
    expect(isClientPickableAddOn({ isActive: 0, priceMode: "fixed", priceAud: "15.00" })).toBe(false);
    expect(isClientPickableAddOn({ isActive: true, priceMode: "fixed", priceAud: null })).toBe(false);
  });
});

describe("member extras pricing (ticket 0128)", () => {
  it("charges a member's extras at list price, free only on Platinum and Diamond", () => {
    expect(portalExtraPrice("35.00", { planState: "covered", membershipTier: "silver" })).toBe("35.00");
    expect(portalExtraPrice("35.00", { planState: "covered", membershipTier: "bronze" })).toBe("35.00");
    expect(portalExtraPrice("35.00", { planState: "covered", membershipTier: "platinum" })).toBe("0.00");
    expect(portalExtraPrice("35.00", { planState: "covered", membershipTier: "Diamond" })).toBe("0.00");
  });
  it("never makes a non-member's extras free, whatever tier is on file", () => {
    expect(portalExtraPrice("35.00", { planState: "none", membershipTier: "diamond" })).toBe("35.00");
    expect(portalExtraPrice("35.00", { planState: "on_plan_not_usable", membershipTier: "platinum" })).toBe("35.00");
  });
  it("tells the member which applies", () => {
    expect(memberExtrasFree("platinum")).toBe(true);
    expect(memberExtrasFree(null)).toBe(false);
    expect(memberExtrasNote("diamond")).toMatch(/included/);
    expect(memberExtrasNote("gold")).toMatch(/charged/);
  });
});
