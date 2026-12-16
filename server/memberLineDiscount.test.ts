import { describe, expect, it } from "vitest";
import {
  MEMBER_LINE_DISCOUNT_REASON,
  isMemberDiscountLine,
  memberLineDiscount,
} from "@shared/memberLineDiscount";
import { applyLineDiscount } from "@shared/lineDiscount";

const treats = { retailProductId: 7, name: "Treats - Roo Jerky tendons", unitPrice: "20.00" };
const daycare = { retailProductId: null, name: "Daycare (per session)", unitPrice: "20.00" };
const glands = { retailProductId: null, name: "Anal Glands", unitPrice: "15.00" };

describe("isMemberDiscountLine", () => {
  it("covers retail products and daycare, not grooming extras", () => {
    expect(isMemberDiscountLine(treats)).toBe(true);
    expect(isMemberDiscountLine(daycare)).toBe(true);
    expect(isMemberDiscountLine({ name: "Daycare (per session): 2 hours after the 4-hour session" })).toBe(true);
    expect(isMemberDiscountLine(glands)).toBe(false);
  });
});

describe("memberLineDiscount", () => {
  it("gives a member 10% off treats with a reason", () => {
    expect(memberLineDiscount({ clientIsMember: true, line: treats })).toEqual({
      discountPercent: "10.00",
      discountReason: MEMBER_LINE_DISCOUNT_REASON,
    });
  });

  it("takes Lauren's two treats from $35 to $31.50", () => {
    const lines = [treats, { ...treats, unitPrice: "15.00" }];
    const net = lines.reduce((sum, line) => {
      const d = memberLineDiscount({ clientIsMember: true, line });
      return sum + applyLineDiscount(line.unitPrice, d ? { kind: "percent", value: Number(d.discountPercent) } : null).netCents;
    }, 0);
    expect(net).toBe(3150);
  });

  it("gives daycare the discount too", () => {
    expect(memberLineDiscount({ clientIsMember: true, line: daycare })).not.toBeNull();
  });

  it("gives nothing to a client who is not a member", () => {
    expect(memberLineDiscount({ clientIsMember: false, line: treats })).toBeNull();
  });

  it("leaves grooming extras at full price", () => {
    expect(memberLineDiscount({ clientIsMember: true, line: glands })).toBeNull();
  });

  it("never replaces a discount staff already set", () => {
    expect(memberLineDiscount({ clientIsMember: true, line: treats, existing: { discountAmount: "5.00" } })).toBeNull();
    expect(memberLineDiscount({ clientIsMember: true, line: treats, existing: { discountPercent: "20.00" } })).toBeNull();
  });

  it("puts no discount on a free line", () => {
    expect(memberLineDiscount({ clientIsMember: true, line: { ...treats, unitPrice: "0.00" } })).toBeNull();
  });
});
