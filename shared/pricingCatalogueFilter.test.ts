import { describe, expect, it } from "vitest";
import { filterCatalogue, groomCutOf } from "./pricingCatalogueFilter";

const rows = [
  { name: "Full Groom (Classic) - New Client - Small", legacyServiceType: "classic_groom" },
  { name: "Full Groom (Styled) - New Client - Medium", legacyServiceType: "styled_groom" },
  { name: "Full Groom (Classic) - VIP Client - Large", legacyServiceType: null },
  { name: "Full Groom (Styled) - VIP Client - Small", legacyServiceType: null },
  { name: "Full Groom (Classic) - Regular Client - Giant", legacyServiceType: "classic_groom" },
  { name: "Tidy - Small, short hair", legacyServiceType: "fft" },
];

describe("groomCutOf", () => {
  it("reads the stored type, else the name", () => {
    expect(rows.map(groomCutOf)).toEqual(["classic", "styled", "classic", "styled", "classic", null]);
  });
});

describe("filterCatalogue", () => {
  it("keeps everything with no filter", () => {
    expect(filterCatalogue(rows, { cut: "all", tier: "all" })).toHaveLength(6);
  });
  it("narrows to styled", () => {
    expect(filterCatalogue(rows, { cut: "styled", tier: "all" }).map((r) => r.name)).toEqual([rows[1].name, rows[3].name]);
  });
  it("narrows to new client classic", () => {
    expect(filterCatalogue(rows, { cut: "classic", tier: "new" }).map((r) => r.name)).toEqual([rows[0].name]);
  });
  it("narrows to VIP", () => {
    expect(filterCatalogue(rows, { cut: "all", tier: "vip" })).toHaveLength(2);
  });
});
