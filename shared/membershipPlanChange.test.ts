import { describe, expect, it } from "vitest";
import { decidePlanChange, describePlanChange, parseDateKey, planChangesDue, planDirection } from "./membershipPlanChange";

const silver = { status: "active", tier: "silver", serviceType: "classic", name: "Silver VIP Classic - Medium", pricePerCycle: "27.00", prepaid: false };
const platinum = { tier: "platinum", serviceType: "classic", name: "Platinum VIP - Medium", price: 59 };

describe("decidePlanChange", () => {
  it("applies today's change now and schedules a later one", () => {
    const now = decidePlanChange({ membership: silver, target: platinum, effectiveOn: "2026-12-10", todayKey: "2026-12-10" });
    expect(now).toEqual({ ok: true, applyNow: true, direction: "upgrade", effectiveOn: "2026-12-10" });
    const later = decidePlanChange({ membership: silver, target: platinum, effectiveOn: "2027-01-21", todayKey: "2026-12-10" });
    expect(later).toMatchObject({ ok: true, applyNow: false, direction: "upgrade" });
  });

  it("reads a move to a lower tier as a downgrade", () => {
    const bronze = { tier: "bronze", serviceType: "classic", name: "Bronze VIP Classic - Medium", price: 24 };
    expect(decidePlanChange({ membership: silver, target: bronze, effectiveOn: "2026-12-10", todayKey: "2026-12-10" }))
      .toMatchObject({ ok: true, direction: "downgrade" });
  });

  it("refuses a day that has passed, a typo'd year and a day that does not exist", () => {
    expect(decidePlanChange({ membership: silver, target: platinum, effectiveOn: "2026-12-09", todayKey: "2026-12-10" }).ok).toBe(false);
    expect(decidePlanChange({ membership: silver, target: platinum, effectiveOn: "2028-12-10", todayKey: "2026-12-10" }).ok).toBe(false);
    expect(decidePlanChange({ membership: silver, target: platinum, effectiveOn: "2027-02-30", todayKey: "2026-12-10" }).ok).toBe(false);
  });

  it("refuses an ended membership, a prepaid one and the plan it is already on", () => {
    expect(decidePlanChange({ membership: { ...silver, status: "cancelled" }, target: platinum, effectiveOn: "2026-12-10", todayKey: "2026-12-10" }).ok).toBe(false);
    expect(decidePlanChange({ membership: { ...silver, prepaid: true }, target: platinum, effectiveOn: "2026-12-10", todayKey: "2026-12-10" }).ok).toBe(false);
    const same = { tier: "silver", serviceType: "classic", name: "Silver VIP Classic - Medium", price: "27" };
    expect(decidePlanChange({ membership: silver, target: same, effectiveOn: "2026-12-10", todayKey: "2026-12-10" }).ok).toBe(false);
  });

  it("allows a paused or not-yet-billing membership to change plan", () => {
    for (const status of ["paused", "pending_payment"]) {
      expect(decidePlanChange({ membership: { ...silver, status }, target: platinum, effectiveOn: "2026-12-10", todayKey: "2026-12-10" }).ok).toBe(true);
    }
  });
});

describe("planDirection", () => {
  it("uses price to separate Styled from Classic at the same tier", () => {
    expect(planDirection({ tier: "gold", serviceType: "classic", name: "a", price: 32 }, { tier: "gold", serviceType: "styled", name: "b", price: 36 })).toBe("upgrade");
  });
});

describe("planChangesDue", () => {
  it("returns only scheduled changes whose day has come, oldest first", () => {
    const rows = [
      { id: 3, status: "scheduled", effectiveOn: "2026-12-10" },
      { id: 1, status: "scheduled", effectiveOn: "2026-12-08" },
      { id: 2, status: "applied", effectiveOn: "2026-12-01" },
      { id: 4, status: "scheduled", effectiveOn: "2026-12-11" },
      { id: 5, status: "cancelled", effectiveOn: "2026-12-09" },
    ];
    expect(planChangesDue(rows, "2026-12-10").map((r) => r.id)).toEqual([1, 3]);
  });
});

describe("helpers", () => {
  it("parses real days only", () => {
    expect(parseDateKey("2027-01-21")).toEqual({ y: 2027, m: 1, d: 21 });
    expect(parseDateKey("21/01/2027")).toBeNull();
  });

  it("describes the change in plain words", () => {
    expect(describePlanChange({ ...silver, price: silver.pricePerCycle }, platinum)).toEqual({
      plans: "Silver VIP Classic - Medium → Platinum VIP - Medium",
      price: "$27.00 → $59.00 a week",
    });
  });
});
