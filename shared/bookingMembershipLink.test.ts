import { describe, it, expect } from "vitest";
import { membershipLinkBlocker, membershipLinkChanges } from "./bookingMembershipLink";

const booking = { membershipId: null, status: "pending", workflowState: "checked_in" };

describe("membershipLinkBlocker", () => {
  it("allows an unlinked booking that is still going ahead", () => {
    expect(membershipLinkBlocker(booking)).toBeNull();
    expect(membershipLinkBlocker({ ...booking, workflowState: "scheduled" })).toBeNull();
  });

  it("refuses one already on a membership", () => {
    expect(membershipLinkBlocker({ ...booking, membershipId: 4 })).toMatch(/already/);
  });

  it("refuses cancelled, no-show and finished bookings", () => {
    expect(membershipLinkBlocker({ ...booking, status: "cancelled" })).not.toBeNull();
    expect(membershipLinkBlocker({ ...booking, workflowState: "cancelled" })).not.toBeNull();
    expect(membershipLinkBlocker({ ...booking, workflowState: "no_show" })).not.toBeNull();
    expect(membershipLinkBlocker({ ...booking, workflowState: "complete" })).not.toBeNull();
  });
});

describe("membershipLinkBlocker, review follow-ups", () => {
  it("refuses a family booking", () => {
    expect(membershipLinkBlocker({ ...booking, otherDogsOnBooking: 1 })).toMatch(/family/);
  });

  it("clears only a hand-set price that stood in for the membership", () => {
    expect(membershipLinkBlocker({ ...booking, billedTotalOverride: "0.00", billedOverrideReason: "membership" })).toBeNull();
    expect(membershipLinkBlocker({ ...booking, billedTotalOverride: "60.00", billedOverrideReason: "goodwill" })).toMatch(/by hand/);
    expect(membershipLinkBlocker({ ...booking, billedTotalOverride: "60.00", billedOverrideReason: null })).toMatch(/by hand/);
  });

  it("refuses once money has been taken", () => {
    expect(membershipLinkBlocker({ ...booking, paymentsRecorded: 176 })).toMatch(/payment/);
  });
});

describe("membershipLinkChanges", () => {
  it("makes the groom $0 on the plan and clears a hand-set price", () => {
    const changes = membershipLinkChanges(480004);
    expect(changes.membershipId).toBe(480004);
    expect(changes.price).toBe("0.00");
    // The hand-set price is what hid the $35 extra in ticket 0124.
    expect(changes.billedTotalOverride).toBeNull();
    expect(changes.billedOverrideReason).toBeNull();
  });

  it("leaves extras alone: it names no add-on field", () => {
    expect(Object.keys(membershipLinkChanges(1)).some((k) => /addOn|extra/i.test(k))).toBe(false);
  });
});
