import { describe, expect, it } from "vitest";
import { futureBookingsToReprice, groomPriceFromHandSetTotal } from "../shared/futurePriceCarry";

describe("carrying a hand-set price forward (fix desk 0181)", () => {
  it("takes the visit's extras off the total", () => {
    expect(groomPriceFromHandSetTotal({ handSetTotal: 110, addOnsTotal: 0, approvedExtrasTotal: 0 })).toBe(110);
    expect(groomPriceFromHandSetTotal({ handSetTotal: 175, addOnsTotal: 65, approvedExtrasTotal: 0 })).toBe(110);
    expect(groomPriceFromHandSetTotal({ handSetTotal: 50, addOnsTotal: 65, approvedExtrasTotal: 0 })).toBeNull();
  });

  const source = { appointmentId: 1, petId: 7, serviceType: "classic_groom", scheduledStart: "2026-12-17T00:00:00Z" };
  const row = (over: Partial<Parameters<typeof futureBookingsToReprice>[0][number]>) => ({
    id: 2, petId: 7, serviceType: "classic_groom", scheduledStart: "2027-01-05T00:00:00Z",
    workflowState: "scheduled", status: "scheduled", membershipId: null, price: "145.00", ...over,
  });

  it("picks this dog's later bookings of the same service at another price", () => {
    expect(futureBookingsToReprice([row({})], source, 110).map((r) => r.id)).toEqual([2]);
  });

  it("leaves everything else alone", () => {
    const rows = [
      row({ id: 3, petId: 8 }),
      row({ id: 4, serviceType: "styled_groom" }),
      row({ id: 5, scheduledStart: "2026-12-01T00:00:00Z" }),
      row({ id: 6, workflowState: "cancelled", status: "cancelled" }),
      row({ id: 7, workflowState: "complete" }),
      row({ id: 8, membershipId: 300002, price: "0.00" }),
      row({ id: 9, price: "110.00" }),
      row({ id: 1 }),
      row({ id: 10, billedTotalOverride: "180.00" }),
      row({ id: 11, status: "pending" }),
    ];
    expect(futureBookingsToReprice(rows, source, 110, new Date("2026-12-17T03:00:00Z"))).toEqual([]);
  });

  it("counts from now when an old visit is settled late", () => {
    const old = { ...source, scheduledStart: "2026-11-01T00:00:00Z" };
    const stale = row({ id: 12, scheduledStart: "2026-11-20T00:00:00Z" });
    const ahead = row({ id: 13 });
    expect(futureBookingsToReprice([stale, ahead], old, 110, new Date("2026-12-17T03:00:00Z")).map((r) => r.id)).toEqual([13]);
  });
});
