import { describe, expect, it } from "vitest";
import { memberTagNote, showsMemberTag } from "./memberTag";

describe("showsMemberTag", () => {
  it("keeps the tag for every live status, including a declined card", () => {
    expect(showsMemberTag("active")).toBe(true);
    expect(showsMemberTag("paused")).toBe(true);
    expect(showsMemberTag("pending_payment")).toBe(true);
  });
  it("drops it once the membership has ended", () => {
    expect(showsMemberTag("cancelled")).toBe(false);
    expect(showsMemberTag("expired")).toBe(false);
  });
});

describe("memberTagNote", () => {
  it("says nothing for an active membership", () => {
    expect(memberTagNote({ status: "active" })).toBeNull();
  });
  it("says payment failed when a subscription's card declined", () => {
    expect(memberTagNote({ status: "pending_payment", stripeSubscriptionId: "sub_x", failedPaymentCount: 1 }))
      .toEqual({ label: "payment failed", tone: "warning" });
  });
  it("says payment failed on a failure count even without a subscription id", () => {
    expect(memberTagNote({ status: "pending_payment", stripeSubscriptionId: null, failedPaymentCount: 2 })?.label).toBe("payment failed");
  });
  it("does not call a membership that has not started billing a failure", () => {
    expect(memberTagNote({ status: "pending_payment", stripeSubscriptionId: null, failedPaymentCount: 0 }))
      .toEqual({ label: "not billing yet", tone: "muted" });
  });
  it("marks a paused membership", () => {
    expect(memberTagNote({ status: "paused" })?.label).toBe("paused");
  });
});
