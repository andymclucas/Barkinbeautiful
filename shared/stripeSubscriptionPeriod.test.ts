import { describe, expect, it } from "vitest";
import { subscriptionPeriodEnd } from "./stripeSubscriptionPeriod";

describe("subscriptionPeriodEnd", () => {
  it("reads the item, where API 2025-03-31 onwards puts it", () => {
    expect(subscriptionPeriodEnd({ items: { data: [{ current_period_end: 1_800_000_000 }] } }))
      .toEqual(new Date(1_800_000_000 * 1000));
  });
  it("still reads the old top-level field", () => {
    expect(subscriptionPeriodEnd({ current_period_end: 1_700_000_000, items: { data: [] } }))
      .toEqual(new Date(1_700_000_000 * 1000));
  });
  it("is null when neither is there", () => {
    expect(subscriptionPeriodEnd({ items: { data: [] } })).toBeNull();
    expect(subscriptionPeriodEnd({})).toBeNull();
    expect(subscriptionPeriodEnd(null)).toBeNull();
  });
});
