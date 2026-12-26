import { describe, it, expect, vi } from "vitest";

const notifyOwner = vi.fn(async () => {});
vi.mock("./ownerNotification", () => ({ notifyOwner: (...a: unknown[]) => notifyOwner(...(a as [])) }));

import { handlePortalAppointmentPayment } from "./portalAppointmentPayment";

// Fix desk 0193: paying toward upcoming grooms is the portal checkout with
// no bookings named. All of it must land on store credit, with the Stripe
// reference a refund finds it by, and without the "more went to credit
// than they chose" alert meant for a bill already paid.
describe("a portal payment toward upcoming grooms", () => {
  it("puts it all on store credit, quietly", async () => {
    const values = vi.fn(async () => {});
    const db = { transaction: async (cb: (tx: unknown) => unknown) => cb({ insert: () => ({ values }) }) };
    const result = await handlePortalAppointmentPayment(db, {
      tenantId: 1, clientId: 42, paidCents: 15000, appointmentIdsCsv: "", intendedCreditCents: 15000, reference: "pi_test123",
    });
    expect(result).toEqual({ handled: "portal_appointment", postedCents: 0, creditCents: 15000 });
    expect(values).toHaveBeenCalledWith(expect.objectContaining({
      tenantId: 1, clientId: 42, amount: "150.00", type: "credit_added", method: "card",
      note: "Paid online in the client portal, toward upcoming grooms (Stripe pi_test123)",
    }));
    expect(notifyOwner).not.toHaveBeenCalled();
  });
});

describe("a top-up that cannot be recorded", () => {
  it("tells the salon to add store credit, not to post it to a booking", async () => {
    notifyOwner.mockClear();
    const db = { transaction: async () => { throw new Error("connection lost"); } };
    const result = await handlePortalAppointmentPayment(db, {
      tenantId: 1, clientId: 42, paidCents: 5000, appointmentIdsCsv: "", intendedCreditCents: 5000, reference: "pi_x",
    });
    expect(result).toMatchObject({ failed: true, creditCents: 0 });
    const [[alert]] = notifyOwner.mock.calls as unknown as [[{ content: string }]];
    expect(alert.content).toContain("toward their upcoming grooms");
    expect(alert.content).toContain("add $50.00 to their store credit by hand");
    expect(alert.content).not.toContain("today's appointment");
  });
});
