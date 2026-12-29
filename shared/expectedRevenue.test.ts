import { describe, expect, it } from "vitest";
import { expectedRevenue, parseWeeklyTarget } from "./expectedRevenue";

describe("expectedRevenue", () => {
  it("adds the bookings to a week of membership fees and compares with the target", () => {
    const r = expectedRevenue({
      bookedTotal: 12072,
      membershipWeekly: 4662,
      days: 7,
      weeklyTarget: 15600,
    });
    expect(r).toEqual({
      booked: 12072,
      memberships: 4662,
      expected: 16734,
      target: 15600,
      gap: 1134,
      percentOfTarget: 107,
    });
  });

  it("scales the membership fees and the target to the period", () => {
    const r = expectedRevenue({
      bookedTotal: 5000,
      membershipWeekly: 700,
      days: 14,
      weeklyTarget: 3500,
    });
    expect(r.memberships).toBe(1400);
    expect(r.target).toBe(7000);
    expect(r.gap).toBe(-600);
  });

  it("a shortfall is negative", () => {
    expect(
      expectedRevenue({
        bookedTotal: 10000,
        membershipWeekly: 0,
        days: 7,
        weeklyTarget: 15600,
      }).gap
    ).toBe(-5600);
  });

  it("without a target there is no gap", () => {
    const r = expectedRevenue({
      bookedTotal: 100,
      membershipWeekly: 70,
      days: 7,
      weeklyTarget: null,
    });
    expect(r.expected).toBe(170);
    expect(r.target).toBeNull();
    expect(r.gap).toBeNull();
    expect(r.percentOfTarget).toBeNull();
  });
});

describe("parseWeeklyTarget", () => {
  it("reads the ways a target gets typed", () => {
    expect(parseWeeklyTarget("$15,600")).toBe(15600);
    expect(parseWeeklyTarget(" 15600.50 ")).toBe(15600.5);
    expect(parseWeeklyTarget("")).toBeNull();
    expect(parseWeeklyTarget("lots")).toBeNaN();
  });
});
