import { describe, expect, it, vi } from "vitest";

vi.mock("./groomQuoteExtras", () => ({
  loadApprovedQuoteExtrasForAppointments: async () => [],
  approvedQuoteExtrasTotal: () => "0.00",
}));

import { loadLastPrices } from "./lastPrices";

/** Each select() resolves to the next queued result, whatever the chain. */
function fakeDb(results: unknown[][]) {
  const queue = [...results];
  const chain = (rows: unknown[]): any => {
    const p: any = Promise.resolve(rows);
    for (const m of ["from", "where", "orderBy", "limit"]) p[m] = () => chain(rows);
    return p;
  };
  return { select: () => chain(queue.shift() ?? []) };
}

const now = new Date("2026-12-17T03:00:00Z");
const visit = (over: Record<string, unknown>) => ({
  id: 1, petId: 7, serviceType: "classic_groom", price: "145.00", billedTotalOverride: null,
  membershipId: null, scheduledStart: new Date("2026-12-17T00:00:00Z"), status: "confirmed", workflowState: "complete", ...over,
});

describe("loadLastPrices (fix desk 0181)", () => {
  it("quotes the price set by hand, not the old groom price", async () => {
    const db = fakeDb([[visit({ billedTotalOverride: "110.00" })], []]);
    expect((await loadLastPrices(db, 1, [7], now)).get(7)).toEqual({ classic_groom: "110.00" });
  });

  it("takes that visit's extras off the hand-set total", async () => {
    const db = fakeDb([
      [visit({ billedTotalOverride: "175.00" })],
      [{ appointmentId: 1, unitPrice: "65.00", quantity: 1, discountPercent: null, discountAmount: null }],
    ]);
    expect((await loadLastPrices(db, 1, [7], now)).get(7)).toEqual({ classic_groom: "110.00" });
  });

  it("is unchanged without a hand-set price", async () => {
    const db = fakeDb([[visit({})]]);
    expect((await loadLastPrices(db, 1, [7], now)).get(7)).toEqual({ classic_groom: "145.00" });
  });
});
