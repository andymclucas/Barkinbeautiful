import { beforeEach, describe, expect, it, vi } from "vitest";

// Ticket 0161: a client replaced a cancelled card and her membership went on
// declining, because the subscription kept charging the card it started on.

const { getDb, stripe } = vi.hoisted(() => ({
  getDb: vi.fn(),
  stripe: {
    paymentMethods: { retrieve: vi.fn() },
    customers: { update: vi.fn() },
    subscriptions: { list: vi.fn(), update: vi.fn() },
    invoices: { retrieve: vi.fn(), update: vi.fn(), pay: vi.fn() },
  },
}));
vi.mock("./db", () => ({ getDb }));
vi.mock("./clientStripe", () => ({ requireClientStripe: async () => stripe, tenantIdOfClient: async () => 1 }));

import { attachPaymentMethodToClient, payOpenInvoice } from "./stripeCards";

// The membership table knows these subscriptions; anything else is not ours.
let membershipSubscriptions: string[] = ["sub_live", "sub_ended"];
const db: any = {
  update: () => ({ set: () => ({ where: () => Promise.resolve() }) }),
  select: () => ({ from: () => ({ where: () => Promise.resolve(membershipSubscriptions.map((id) => ({ id }))) }) }),
};

beforeEach(() => {
  vi.clearAllMocks();
  membershipSubscriptions = ["sub_live", "sub_ended"];
  getDb.mockResolvedValue(db);
  stripe.paymentMethods.retrieve.mockResolvedValue({ id: "pm_new", customer: "cus_1", card: { brand: "visa", last4: "4242", exp_month: 1, exp_year: 2030 } });
  stripe.customers.update.mockResolvedValue({});
  stripe.subscriptions.update.mockResolvedValue({});
  stripe.invoices.update.mockResolvedValue({});
  stripe.invoices.pay.mockResolvedValue({ status: "paid", payment_intent: "pi_1" });
});

describe("saving a card moves the client's billing onto it", () => {
  it("puts a subscription still on the old card onto the new one", async () => {
    stripe.subscriptions.list.mockResolvedValue({ data: [
      { id: "sub_live", status: "past_due", default_payment_method: "pm_old" },
      { id: "sub_ended", status: "canceled", default_payment_method: "pm_old" },
    ] });
    await attachPaymentMethodToClient(76, "pm_new");
    expect(stripe.customers.update).toHaveBeenCalledWith("cus_1", { invoice_settings: { default_payment_method: "pm_new" } });
    expect(stripe.subscriptions.update).toHaveBeenCalledTimes(1);
    expect(stripe.subscriptions.update).toHaveBeenCalledWith("sub_live", { default_payment_method: "pm_new" });
  });

  it("leaves a subscription that is not a Groomigo membership alone", async () => {
    stripe.subscriptions.list.mockResolvedValue({ data: [
      { id: "sub_live", status: "active", default_payment_method: "pm_old" },
      { id: "sub_someone_else", status: "active", default_payment_method: "pm_other" },
    ] });
    await attachPaymentMethodToClient(76, "pm_new");
    expect(stripe.subscriptions.update).toHaveBeenCalledTimes(1);
    expect(stripe.subscriptions.update).toHaveBeenCalledWith("sub_live", { default_payment_method: "pm_new" });
  });

  it("still saves the card when Stripe will not move a subscription", async () => {
    stripe.subscriptions.list.mockResolvedValue({ data: [{ id: "sub_live", status: "active", default_payment_method: "pm_old" }] });
    stripe.subscriptions.update.mockRejectedValue(new Error("stripe down"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(attachPaymentMethodToClient(76, "pm_new")).resolves.toMatchObject({ last4: "4242" });
    spy.mockRestore();
  });

  it("charges nothing", async () => {
    stripe.subscriptions.list.mockResolvedValue({ data: [{ id: "sub_live", status: "past_due", default_payment_method: "pm_old" }] });
    await attachPaymentMethodToClient(76, "pm_new");
    expect(stripe.invoices.pay).not.toHaveBeenCalled();
  });
});

describe("Retry pays with the client's saved card", () => {
  it("uses the saved card when it belongs to the invoice's customer", async () => {
    stripe.invoices.retrieve.mockResolvedValue({ id: "in_1", customer: "cus_1" });
    await payOpenInvoice("in_1", 1, { staffPressed: true, paymentMethodId: "pm_new" });
    expect(stripe.invoices.pay).toHaveBeenCalledWith("in_1", { off_session: true, payment_method: "pm_new" });
  });

  it("falls back to the subscription's card when the invoice is on another customer (a family payment)", async () => {
    stripe.invoices.retrieve.mockResolvedValue({ id: "in_1", customer: "cus_other" });
    await payOpenInvoice("in_1", 1, { staffPressed: true, paymentMethodId: "pm_new" });
    expect(stripe.invoices.pay).toHaveBeenCalledWith("in_1", { off_session: true });
  });

  it("behaves as before when no card is given", async () => {
    await payOpenInvoice("in_1", 1, { scheduled: true });
    expect(stripe.invoices.retrieve).not.toHaveBeenCalled();
    expect(stripe.invoices.pay).toHaveBeenCalledWith("in_1", { off_session: true });
  });
});
