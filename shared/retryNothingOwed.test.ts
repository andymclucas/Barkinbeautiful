import { describe, expect, it } from "vitest";
import { intentFailureIsStrike, invoiceToRetry, retryAction } from "./stripeBilling";

describe("retry payment button (ticket 0143)", () => {
  it("pays an open invoice when there is one", () => {
    expect(retryAction({ openInvoiceId: "in_1", subscriptionId: "sub_1" })).toBe("pay_invoice");
  });

  it("charges nothing on a subscription whose latest invoice is paid", () => {
    // The family membership: declined, then paid at 6:10 am; the button four seconds later.
    const open = invoiceToRetry([{ stripeInvoiceId: "in_week" }], ["in_week"]);
    expect(open).toBeNull();
    expect(retryAction({ openInvoiceId: open, subscriptionId: "sub_family" })).toBe("nothing_owed");
  });

  it("still charges the card for a membership with no subscription", () => {
    expect(retryAction({ openInvoiceId: null, subscriptionId: null })).toBe("charge_card");
    expect(retryAction({ openInvoiceId: null, subscriptionId: "  " })).toBe("charge_card");
  });
});

describe("a declined one-off charge as a strike (ticket 0143)", () => {
  it("is not a strike when the staff button made it", () => {
    expect(intentFailureIsStrike({ payment_kind: "membership_manual", membership_id: "300004" })).toBe(false);
  });

  it("is a strike for any other charge", () => {
    expect(intentFailureIsStrike({ membership_id: "1" })).toBe(true);
    expect(intentFailureIsStrike(null)).toBe(true);
  });
});
