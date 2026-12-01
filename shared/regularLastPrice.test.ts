import { describe, expect, it } from "vitest";
import { lastPricesByService, quoteWithLastPrice } from "./regularLastPrice";

const now = new Date("2026-12-01T03:00:00Z");

describe("lastPricesByService", () => {
  it("takes the newest priced visit per dog and service", () => {
    const map = lastPricesByService([
      { petId: 1, serviceType: "classic_groom", price: "100.00", scheduledStart: "2026-03-18T00:00:00Z", workflowState: "complete" },
      { petId: 1, serviceType: "classic_groom", price: "110.00", scheduledStart: "2026-11-30T00:00:00Z", workflowState: "checked_in" },
      { petId: 1, serviceType: "fft", price: "88.00", scheduledStart: "2026-10-19T00:00:00Z", workflowState: "complete" },
      { petId: 2, serviceType: "classic_groom", price: "125.00", scheduledStart: "2026-09-01T00:00:00Z", workflowState: "complete" },
    ], now);
    expect(map.get(1)).toEqual({ classic_groom: "110.00", fft: "88.00" });
    expect(map.get(2)).toEqual({ classic_groom: "125.00" });
  });

  it("ignores future bookings, cancelled or missed visits, and $0 covered grooms", () => {
    const map = lastPricesByService([
      { petId: 1, serviceType: "classic_groom", price: "110.00", scheduledStart: "2027-01-11T00:00:00Z", workflowState: "scheduled" },
      { petId: 1, serviceType: "classic_groom", price: "99.00", scheduledStart: "2026-11-01T00:00:00Z", status: "cancelled" },
      { petId: 1, serviceType: "classic_groom", price: "98.00", scheduledStart: "2026-10-25T00:00:00Z", workflowState: "no_show" },
      { petId: 1, serviceType: "classic_groom", price: "0.00", scheduledStart: "2026-10-20T00:00:00Z", workflowState: "complete" },
      { petId: 1, serviceType: "classic_groom", price: "105.00", scheduledStart: "2026-08-01T00:00:00Z", workflowState: "complete" },
    ], now);
    expect(map.get(1)).toEqual({ classic_groom: "105.00" });
  });

  it("has nothing for a dog with no priced history", () => {
    expect(lastPricesByService([], now).get(1)).toBeUndefined();
  });
});

describe("quoteWithLastPrice", () => {
  it("quotes a regular non-member their last price", () => {
    expect(quoteWithLastPrice({ membershipTier: null, lastPrice: "110.00", listPrice: "145.00" })).toBe("110.00");
  });

  it("falls back to the price list with no history", () => {
    expect(quoteWithLastPrice({ membershipTier: null, lastPrice: null, listPrice: "145.00" })).toBe("145.00");
  });

  it("leaves a member on their tier's price", () => {
    expect(quoteWithLastPrice({ membershipTier: "silver", lastPrice: "90.00", listPrice: "110.00" })).toBe("110.00");
  });
});
