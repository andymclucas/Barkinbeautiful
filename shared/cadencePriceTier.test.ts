import { describe, expect, it } from "vitest";
import { cadenceKind, cadenceWeeks, cataloguePriceFor, cataloguePricesFor, tierFromCadence } from "./cadencePriceTier";

describe("cadenceWeeks", () => {
  it("measures back to the previous visit", () => {
    expect(cadenceWeeks("2026-12-08", ["2026-10-27", "2026-11-10", "2027-01-19"])).toBe(4);
  });
  it("uses the next visit when there is none before", () => {
    expect(cadenceWeeks("2026-12-08", ["2027-02-02"])).toBe(8);
  });
  it("ignores the same day and returns null with nothing else", () => {
    expect(cadenceWeeks("2026-12-08T09:00:00Z", ["2026-12-08T11:00:00Z"])).toBeNull();
    expect(cadenceWeeks("2026-12-08", [])).toBeNull();
  });
});

describe("tierFromCadence", () => {
  it("6 weeks or less is VIP, 7-8 Regular, longer or unknown New", () => {
    expect([4, 6, 7, 8, 9, 12, null].map(tierFromCadence)).toEqual(["vip", "vip", "regular", "regular", "new", "new", "new"]);
  });
});

const catalogue = [
  { id: 1, name: "Full Groom (Classic) - VIP Client - Small", priceAud: "110.00", priceMode: "fixed", legacyServiceType: "classic_groom", weightBand: "0-10kg", sortOrder: 1 },
  { id: 2, name: "Full Groom (Classic) - New Client - Small", priceAud: "145.00", priceMode: "fixed", legacyServiceType: "classic_groom", weightBand: "0-10kg", sortOrder: 2 },
  { id: 3, name: "Full Groom (Classic) - Regular Client - Small", priceAud: "120.00", priceMode: "fixed", legacyServiceType: "classic_groom", weightBand: "0-10kg", sortOrder: 3 },
] as any;

describe("cataloguePriceFor", () => {
  it("takes the row for the dog's size and rate", () => {
    expect(cataloguePriceFor({ serviceType: "classic_groom", sizeBand: "small", tier: "regular", catalogue })).toMatchObject({ ok: true, priceAud: "120.00" });
    expect(cataloguePriceFor({ serviceType: "classic_groom", sizeBand: "small", tier: "vip", catalogue })).toMatchObject({ ok: true, priceAud: "110.00" });
  });
  it("holds a dog with no size", () => {
    expect(cataloguePriceFor({ serviceType: "classic_groom", sizeBand: null, tier: "new", catalogue })).toEqual({ ok: false, reason: "no size on file" });
  });
  it("holds a service the price list does not carry", () => {
    expect(cataloguePriceFor({ serviceType: "styled_groom", sizeBand: "small", tier: "new", catalogue }).ok).toBe(false);
  });
});

describe("cadenceKind and cataloguePricesFor", () => {
  it("counts classic and styled together, baths apart", () => {
    expect([cadenceKind("classic_groom"), cadenceKind("styled_groom"), cadenceKind("bath_only")]).toEqual(["groom", "groom", "bath_only"]);
  });
  it("lists every valid price at the rate", () => {
    const two = [...catalogue, { id: 4, name: "Full Groom (Classic) - VIP Client - Small, long", priceAud: "125.00", priceMode: "fixed", legacyServiceType: "classic_groom", weightBand: "0-10kg", sortOrder: 4 }];
    expect(cataloguePricesFor({ serviceType: "classic_groom", sizeBand: "small", tier: "vip", catalogue: two as any })).toEqual([110, 125]);
  });
});
