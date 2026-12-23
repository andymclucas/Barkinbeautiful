import { describe, expect, it } from "vitest";
import { formatOutstanding, outstandingCentsByMembership, type OutstandingRow } from "./failedPaymentOutstanding";

const row = (o: Partial<OutstandingRow> & Pick<OutstandingRow, "id" | "status" | "createdAt">): OutstandingRow =>
  ({ membershipId: 1, amount: "17.00", stripeInvoiceId: null, stripePaymentIntentId: null, ...o });

describe("outstandingCentsByMembership", () => {
  it("counts a declined week once, however many times it was retried", () => {
    const owed = outstandingCentsByMembership([
      row({ id: 1, status: "paid", stripeInvoiceId: "in_a", createdAt: "2026-12-16T00:01:00Z" }),
      row({ id: 2, status: "failed", stripeInvoiceId: "in_b", createdAt: "2026-12-23T00:02:00Z" }),
      row({ id: 3, status: "failed", stripeInvoiceId: "in_b", createdAt: "2026-12-23T01:08:00Z" }),
    ]);
    expect(owed.get(1)).toBe(1700);
  });

  it("adds up two different unpaid weeks", () => {
    const owed = outstandingCentsByMembership([
      row({ id: 1, status: "failed", stripeInvoiceId: "in_a", createdAt: "2026-12-16T00:01:00Z" }),
      row({ id: 2, status: "failed", stripeInvoiceId: "in_b", createdAt: "2026-12-23T00:02:00Z" }),
    ]);
    expect(owed.get(1)).toBe(3400);
  });

  it("owes nothing for an invoice that was paid on a later retry", () => {
    const owed = outstandingCentsByMembership([
      row({ id: 1, status: "failed", stripeInvoiceId: "in_a", createdAt: "2026-12-23T00:02:00Z" }),
      row({ id: 2, status: "paid", stripeInvoiceId: "in_a", createdAt: "2026-12-23T03:00:00Z" }),
    ]);
    expect(owed.get(1)).toBe(0);
  });

  it("ignores declines settled before the last successful payment", () => {
    const owed = outstandingCentsByMembership([
      row({ id: 1, status: "failed", stripeInvoiceId: "in_old", createdAt: "2026-10-01T00:00:00Z" }),
      row({ id: 2, status: "paid", stripeInvoiceId: "in_new", createdAt: "2026-12-16T00:00:00Z" }),
      row({ id: 3, status: "failed", stripeInvoiceId: "in_x", amount: "22.00", createdAt: "2026-12-23T00:00:00Z" }),
    ]);
    expect(owed.get(1)).toBe(2200);
  });

  it("keeps each membership's amount apart", () => {
    const owed = outstandingCentsByMembership([
      row({ id: 1, membershipId: 7, status: "failed", stripeInvoiceId: "in_a", createdAt: "2026-12-23T00:00:00Z" }),
      row({ id: 2, membershipId: 8, status: "failed", stripeInvoiceId: "in_a", amount: "22.00", createdAt: "2026-12-23T00:00:00Z" }),
    ]);
    expect(owed.get(7)).toBe(1700);
    expect(owed.get(8)).toBe(2200);
  });

  it("keys a charge with no invoice by its payment intent", () => {
    const owed = outstandingCentsByMembership([
      row({ id: 1, status: "failed", stripePaymentIntentId: "pi_a", createdAt: "2026-12-23T00:00:00Z" }),
      row({ id: 2, status: "failed", stripePaymentIntentId: "pi_a", createdAt: "2026-12-23T01:00:00Z" }),
    ]);
    expect(owed.get(1)).toBe(1700);
  });
});

describe("formatOutstanding", () => {
  it("shows dollars and cents", () => {
    expect(formatOutstanding(1700)).toBe("$17.00");
    expect(formatOutstanding(5)).toBe("$0.05");
  });
});
