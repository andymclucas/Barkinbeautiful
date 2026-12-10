import { describe, it, expect } from "vitest";
import { subscriptionsToMoveOntoCard } from "./subscriptionCard";

describe("subscriptionsToMoveOntoCard (0161)", () => {
  it("moves a billing subscription still on the old card", () => {
    expect(subscriptionsToMoveOntoCard([{ id: "sub_1", status: "past_due", defaultPaymentMethodId: "pm_old" }], "pm_new")).toEqual(["sub_1"]);
  });
  it("moves one with no card of its own", () => {
    expect(subscriptionsToMoveOntoCard([{ id: "sub_1", status: "active", defaultPaymentMethodId: null }], "pm_new")).toEqual(["sub_1"]);
  });
  it("leaves one already on the new card", () => {
    expect(subscriptionsToMoveOntoCard([{ id: "sub_1", status: "active", defaultPaymentMethodId: "pm_new" }], "pm_new")).toEqual([]);
  });
  it("leaves ended subscriptions alone", () => {
    expect(subscriptionsToMoveOntoCard([
      { id: "sub_c", status: "canceled", defaultPaymentMethodId: "pm_old" },
      { id: "sub_x", status: "incomplete_expired", defaultPaymentMethodId: "pm_old" },
      { id: "sub_t", status: "trialing", defaultPaymentMethodId: "pm_old" },
    ], "pm_new")).toEqual(["sub_t"]);
  });
});
