import { describe, expect, it } from "vitest";
import {
  BILLING_STATE_LABEL,
  billingStateHint,
  canStartBilling,
  membershipBillingState,
  needsAttention,
  needsPaymentRetry,
  suspendedForPayment,
} from "./membershipBillingState";
import { billingSourceOf, membershipListFilter } from "./membershipBillingSource";
import { calculateMembershipAccount } from "./membershipAccountsReceivable";
import { familyBillingOffer, planFamilyBilling, type FamilyBillingCandidate } from "./familyBilling";

/**
 * Andy, 04/12/2026: prepaid clients are members "in all regards except for
 * payments. The money is already there and accounted for so [no] need to
 * try and chase." Every rule that bills or chases a membership is asked
 * here, with a prepaid (`cash`) plan, and every one of them stands down.
 */
describe("a prepaid membership is never billed or chased", () => {
  it("reads Prepaid, needs nobody's attention and is not offered Set Weekly Billing", () => {
    for (const status of ["active", "pending_payment"]) {
      const state = membershipBillingState({ status, nextBillingDate: null, paymentGateway: "cash" });
      expect(state).toBe("prepaid");
      expect(BILLING_STATE_LABEL[state]).toBe("Prepaid");
      expect(needsAttention(state)).toBe(false);
      expect(canStartBilling(state)).toBe(false);
      expect(billingStateHint(state)).toBeNull();
    }
  });

  it("still ends and pauses like any membership", () => {
    expect(membershipBillingState({ status: "cancelled", nextBillingDate: null, paymentGateway: "cash" })).toBe("ended");
    expect(membershipBillingState({ status: "paused", nextBillingDate: null, paymentGateway: "cash" })).toBe("paused");
  });

  it("leaves every other gateway exactly as it was", () => {
    expect(membershipBillingState({ status: "active", nextBillingDate: null, paymentGateway: "other" })).toBe("needs_migration");
    expect(membershipBillingState({ status: "pending_payment", nextBillingDate: null, paymentGateway: "square" })).toBe("added_not_live");
  });

  it("is never offered a payment retry, even with a failure count on the row", () => {
    const row = { status: "paused", stripeSubscriptionId: "sub_1", failedPaymentCount: 2, paymentGateway: "cash" };
    expect(needsPaymentRetry(row)).toBe(false);
    expect(suspendedForPayment(row)).toBe(false);
  });

  it("is listed as Prepaid, not as To be migrated", () => {
    expect(billingSourceOf({ stripeSubscriptionId: null, gatewaySubscriptionId: null, paymentGateway: "cash" })).toBe("prepaid");
    expect(billingSourceOf({ stripeSubscriptionId: null, paymentGateway: "other" })).toBe("moego");
    expect(membershipListFilter("prepaid")).toEqual({ status: "active", billing: "prepaid" });
    expect(membershipListFilter("prepaid_low")).toEqual({ status: "active", billing: "prepaid", prepaidLow: true });
  });

  it("shows no arrears and no grace period in accounts receivable", () => {
    const account = calculateMembershipAccount({
      membershipStatus: "pending_payment",
      failedPaymentCount: 1,
      bookingSuspended: false,
      paymentAmount: 0,
      ledgerPaymentAmount: 0,
      appointmentGroomValue: 450,
      ledgerGroomValue: 0,
      unvaluedCompletedGrooms: 0,
      prepaid: true,
    });
    expect(account).toMatchObject({
      accountStatus: "up_to_date",
      arrearsAmount: 0,
      requiresBookingReview: false,
      invoiceReady: false,
      prepaid: true,
    });
  });

  it("is never put on a household payment, nor offered for one", () => {
    const m = (id: number, over: Partial<FamilyBillingCandidate> = {}): FamilyBillingCandidate => ({
      id, clientId: 7, tenantId: 1, status: "active", stripeSubscriptionId: null, cycle: "weekly", amountCents: 2500, ...over,
    });
    const plan = planFamilyBilling([m(1), m(2, { paymentGateway: "cash" })]);
    expect(plan.ok).toBe(false);

    const rows = [
      { id: 1, status: "active", stripeSubscriptionId: null, pricePerCycle: "25.00", paymentGateway: "cash" },
      { id: 2, status: "active", stripeSubscriptionId: null, pricePerCycle: "25.00", paymentGateway: "cash" },
    ];
    expect(familyBillingOffer(rows)).toBeNull();
  });
});
