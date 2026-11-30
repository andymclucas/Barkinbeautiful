import { describe, it, expect } from "vitest";
import {
  estimateOnlineBookingPrice, describeBookedWeight,
  ESTIMATE_DISCLAIMER, ESTIMATE_DISCLAIMER_SHORT,
} from "../shared/onlineBookingPrice";
import type { PriceCatalogueItem } from "../shared/groomPricing";

function row(p: Partial<PriceCatalogueItem> & { id: number; name: string }): PriceCatalogueItem {
  return {
    legacyServiceType: "classic_groom", weightBand: null,
    priceMode: "fixed", priceAud: null, sortOrder: 0, ...p,
  };
}

/** The live catalogue's shape for the two services this mostly serves. */
const TIERED = [
  row({ id: 1, name: "Full Groom (Classic) - VIP Client - Small", weightBand: "0-10kg", priceAud: "110.00" }),
  row({ id: 2, name: "Full Groom (Classic) - Regular Client - Small", weightBand: "0-10kg", priceAud: "125.00" }),
  row({ id: 3, name: "Full Groom (Classic) - New Client - Small", weightBand: "0-10kg", priceAud: "145.00" }),
];

describe("a stranger is priced as a new client", () => {
  it("picks the New Client row, not the VIP one", () => {
    // The dearest of the three. Quoting a member's rate to a stranger and
    // correcting it on the day is the error that feels like a bait and switch.
    const out = estimateOnlineBookingPrice({ serviceType: "classic_groom", weightKg: 8, catalogue: TIERED });
    expect(out).toMatchObject({ known: true, price: "145.00" });
  });

  it("always carries the disclaimer with the figure", () => {
    const out = estimateOnlineBookingPrice({ serviceType: "classic_groom", weightKg: 8, catalogue: TIERED });
    expect(out.known && out.disclaimer).toBe(ESTIMATE_DISCLAIMER);
  });

  it("quotes a signed-in member their own tier (ticket 0111)", () => {
    expect(estimateOnlineBookingPrice({ serviceType: "classic_groom", weightKg: 8, catalogue: TIERED, membershipTier: "Diamond" }))
      .toMatchObject({ known: true, price: "110.00", newClientRate: false });
    expect(estimateOnlineBookingPrice({ serviceType: "classic_groom", weightKg: 8, catalogue: TIERED, membershipTier: "bronze" }))
      .toMatchObject({ known: true, price: "125.00" });
    // No membership is the casual (New Client) rate, as at the counter.
    expect(estimateOnlineBookingPrice({ serviceType: "classic_groom", weightKg: 8, catalogue: TIERED, membershipTier: null }))
      .toMatchObject({ known: true, price: "145.00" });
  });
});

describe("it refuses to guess when the catalogue cannot decide", () => {
  /**
   * The live de-shed rows on 21/10/2026: three prices, no weight bands,
   * told apart only by duration in the name. Picking the first quoted
   * $120 for a dog whose real price is $330.
   */
  const DESHED = [
    row({ id: 10, name: "De-shed - 1 hour, small dog or shorter double coat", legacyServiceType: "deshed", priceAud: "120.00" }),
    row({ id: 11, name: "De-shed - 2 hour, longer hair breed", legacyServiceType: "deshed", priceAud: "220.00" }),
    row({ id: 12, name: "De-shed - 3 hour, large long-haired breed", legacyServiceType: "deshed", priceAud: "330.00" }),
  ];

  it("quotes a de-shed by size: 1 hour small, 2 hours large, 3 hours giant (ticket 0101)", () => {
    expect(estimateOnlineBookingPrice({ serviceType: "deshed", weightKg: 8, catalogue: DESHED })).toMatchObject({ known: true, price: "120.00" });
    expect(estimateOnlineBookingPrice({ serviceType: "deshed", weightKg: 16, catalogue: DESHED })).toMatchObject({ known: true, price: "120.00" });
    expect(estimateOnlineBookingPrice({ serviceType: "deshed", weightKg: 20, catalogue: DESHED })).toMatchObject({ known: true, price: "220.00" });
    expect(estimateOnlineBookingPrice({ serviceType: "deshed", weightKg: 30, catalogue: DESHED })).toMatchObject({ known: true, price: "220.00" });
    expect(estimateOnlineBookingPrice({ serviceType: "deshed", sizeBand: "giant", catalogue: DESHED })).toMatchObject({ known: true, price: "330.00" });
  });

  it("never quotes $120 for a 45kg de-shed, and keeps the disclaimer", () => {
    const out = estimateOnlineBookingPrice({ serviceType: "deshed", weightKg: 45, catalogue: DESHED });
    expect(out).toMatchObject({ known: true, price: "330.00", newClientRate: false });
    expect(out.known && out.disclaimer).toBe(ESTIMATE_DISCLAIMER);
  });

  it("falls back to the range when no row names the hours", () => {
    const UNNAMED = DESHED.map((r) => ({ ...r, name: "De-shed" + r.id }));
    const out = estimateOnlineBookingPrice({ serviceType: "deshed", weightKg: 45, catalogue: UNNAMED });
    expect(out.known === false && out.range).toEqual({ low: "120.00", high: "330.00" });
  });

  it("refuses the same way for two overlapping products at one weight", () => {
    // bath_only carries both a blow-dry and a towel-dry row.
    const BATH = [
      row({ id: 20, name: "Bath & Blow-dry - Small", legacyServiceType: "bath_only", weightBand: "0-10kg", priceAud: "60.00" }),
      row({ id: 21, name: "Quick Clean (Towel Dry) - Small to Medium", legacyServiceType: "bath_only", weightBand: "0-16kg", priceAud: "50.00" }),
    ];
    const out = estimateOnlineBookingPrice({ serviceType: "bath_only", weightKg: 5, catalogue: BATH });
    expect(out.known).toBe(false);
    expect(out.known === false && out.range).toEqual({ low: "50.00", high: "60.00" });
  });

  it("still quotes a single unambiguous row, banded or not", () => {
    // One row, no band, flat price — a nail clip really is $25 for every dog.
    const NAILS = [row({ id: 30, name: "Nail Clipping", legacyServiceType: "nail_trim", priceAud: "25.00" })];
    expect(estimateOnlineBookingPrice({ serviceType: "nail_trim", weightKg: 45, catalogue: NAILS }))
      .toMatchObject({ known: true, price: "25.00" });
  });

  it("treats two rows at the SAME price as one answer", () => {
    // 11-13kg classic has New and Regular both at $163. That is not an
    // ambiguity — either way the client pays $163.
    const SAME = [
      row({ id: 40, name: "Full Groom (Classic) - New Client - Small-Medium", weightBand: "11-13kg", priceAud: "163.00" }),
      row({ id: 41, name: "Full Groom (Classic) - Regular Client - Small-Medium", weightBand: "11-13kg", priceAud: "163.00" }),
    ];
    expect(estimateOnlineBookingPrice({ serviceType: "classic_groom", weightKg: 12, catalogue: SAME }))
      .toMatchObject({ known: true, price: "163.00" });
  });
});

describe("it declines rather than inventing", () => {
  it("says nothing useful is known when the band has no row at all", () => {
    // 26-34kg classic carries VIP and Regular but no New Client row.
    const GAP = [
      row({ id: 50, name: "Full Groom (Classic) - VIP Client - Extra Large", weightBand: "26-34kg", priceAud: "260.00" }),
      row({ id: 51, name: "Full Groom (Classic) - Regular Client - Extra Large", weightBand: "26-34kg", priceAud: "290.00" }),
    ];
    const out = estimateOnlineBookingPrice({ serviceType: "classic_groom", weightKg: 30, catalogue: GAP });
    // Those two are a different TIER, so they are not this client's price;
    // showing their span would quote a member's rate to a stranger.
    expect(out.known).toBe(false);
  });

  it("asks for a weight rather than guessing one", () => {
    for (const bad of [0, -5, NaN, Infinity]) {
      const out = estimateOnlineBookingPrice({ serviceType: "classic_groom", weightKg: bad, catalogue: TIERED });
      expect(out).toMatchObject({ known: false });
      expect(out.known === false && out.reason).toContain("weight");
    }
  });

  it("declines a weight outside every band", () => {
    expect(estimateOnlineBookingPrice({ serviceType: "classic_groom", weightKg: 200, catalogue: TIERED }).known).toBe(false);
  });

  it("declines an empty catalogue instead of throwing", () => {
    expect(estimateOnlineBookingPrice({ serviceType: "classic_groom", weightKg: 8, catalogue: [] }).known).toBe(false);
  });

  it("ignores a row with no price", () => {
    const QUOTE = [row({ id: 60, name: "Full Groom (Classic) - New Client - Small", weightBand: "0-10kg", priceMode: "quote", priceAud: null })];
    expect(estimateOnlineBookingPrice({ serviceType: "classic_groom", weightKg: 8, catalogue: QUOTE }).known).toBe(false);
  });
});

describe("the disclaimer text", () => {
  it("names both things that move the price, as Andy asked", () => {
    // "price is dependant on dog weight and appt duration, this is
    // subject to change" — 21/10/2026.
    expect(ESTIMATE_DISCLAIMER).toMatch(/weight/i);
    expect(ESTIMATE_DISCLAIMER).toMatch(/long|duration|time/i);
    expect(ESTIMATE_DISCLAIMER).toMatch(/change/i);
  });

  it("keeps the short form short enough for a text message", () => {
    expect(ESTIMATE_DISCLAIMER_SHORT.length).toBeLessThanOrEqual(80);
    expect(ESTIMATE_DISCLAIMER_SHORT).toMatch(/estimate/i);
  });
});

describe("describeBookedWeight", () => {
  it("says the weight was entered by the owner, not measured", () => {
    expect(describeBookedWeight(12)).toContain("as entered");
    expect(describeBookedWeight(12)).toContain("12kg");
  });

  it("still reads as a sentence for a weight outside every band", () => {
    expect(describeBookedWeight(120)).toBe("120kg, as entered");
  });
});

/**
 * A dog the salon knows but has never weighed.
 *
 * 4,478 active dogs have a size band and no weight. Through the portal
 * they reached the estimator as `Number(null)` — 0 — and got no price
 * at all, while the eligibility guard above them read that same null as
 * "Small" and let them book anyway. Price is decided by band, so a
 * banded dog can be quoted exactly as accurately as a weighed one.
 */
describe("pricing a dog that has a band and no weight", () => {
  const BY_BAND = [
    row({ id: 70, name: "Full Groom (Classic) - New Client - Small", weightBand: "0-10kg", priceAud: "145.00" }),
    row({ id: 71, name: "Full Groom (Classic) - New Client - Giant", weightBand: "36-80kg", priceAud: "320.00" }),
  ];

  it("prices from the recorded band when there is no weight", () => {
    expect(estimateOnlineBookingPrice({ serviceType: "classic_groom", sizeBand: "giant", catalogue: BY_BAND }))
      .toMatchObject({ known: true, price: "320.00" });
  });

  it("still asks for a weight when there is no band either", () => {
    const out = estimateOnlineBookingPrice({ serviceType: "classic_groom", catalogue: BY_BAND });
    expect(out).toMatchObject({ known: false });
    expect(out.known === false && out.reason).toContain("weight");
  });

  it("lets the scales beat a band somebody set by hand", () => {
    // A band is the fallback, never an override — the same rule
    // getAutoDurationMinutes applies to the same dogs.
    expect(estimateOnlineBookingPrice({ serviceType: "classic_groom", weightKg: 8, sizeBand: "giant", catalogue: BY_BAND }))
      .toMatchObject({ known: true, price: "145.00" });
  });
});

describe("what the salon is told the dog weighs", () => {
  it("never claims a weight nobody entered", () => {
    // It used to read "Small (0–10 kg) (0kg, as entered)" for every
    // unweighed dog, which is a Giant announced as small.
    expect(describeBookedWeight(null, "giant")).toBe("Giant (36–80 kg) (recorded size, not weighed)");
    expect(describeBookedWeight(0, "large")).toContain("recorded size, not weighed");
    expect(describeBookedWeight(null, null)).toBe("no weight on file");
    expect(describeBookedWeight(null)).toBe("no weight on file");
  });

  it("still reports a real weight as entered", () => {
    expect(describeBookedWeight(8)).toContain("8kg, as entered");
    expect(describeBookedWeight(8, "giant")).toContain("8kg, as entered");
  });
});

describe("the new customer price label (Lauren, 26/11/2026)", () => {
  it("says the figure is the new-client rate and gives the lowest member price", () => {
    const out = estimateOnlineBookingPrice({ serviceType: "classic_groom", weightKg: 8, catalogue: TIERED });
    expect(out).toMatchObject({ known: true, price: "145.00", newClientRate: true, regularFrom: "110.00" });
  });

  it("gives no member price when none is cheaper", () => {
    const flat = [
      row({ id: 1, name: "Full Groom (Classic) - VIP Client - Small", weightBand: "0-10kg", priceAud: "145.00" }),
      row({ id: 3, name: "Full Groom (Classic) - New Client - Small", weightBand: "0-10kg", priceAud: "145.00" }),
    ];
    expect(estimateOnlineBookingPrice({ serviceType: "classic_groom", weightKg: 8, catalogue: flat }))
      .toMatchObject({ newClientRate: true, regularFrom: null });
  });

  it("makes no new-client claim for a service with one price for everyone", () => {
    const bath = [row({ id: 20, name: "Bath & Blow-dry - Small", legacyServiceType: "bath_only", weightBand: "0-10kg", priceAud: "60.00" })];
    expect(estimateOnlineBookingPrice({ serviceType: "bath_only", weightKg: 8, catalogue: bath }))
      .toMatchObject({ known: true, price: "60.00", newClientRate: false, regularFrom: null });
  });
});
