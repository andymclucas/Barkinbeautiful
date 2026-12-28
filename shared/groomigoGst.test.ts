import { describe, expect, it } from "vitest";
import { GROOMIGO_GST_RATE, pickGroomigoGstRate, type TaxRateLike } from "./groomigoGst";

const ours = (over: Partial<TaxRateLike> = {}): TaxRateLike => ({
  id: "txr_ours",
  active: true,
  percentage: 10,
  inclusive: false,
  metadata: { groomigo_tax: "gst_10" },
  ...over,
});

describe("finding Groomigo's GST rate", () => {
  it("picks the active, exclusive 10% rate carrying the marker", () => {
    expect(pickGroomigoGstRate([ours({ id: "txr_other", metadata: {} }), ours()])).toBe("txr_ours");
  });

  it("ignores a rate that has been archived, made inclusive or changed", () => {
    expect(pickGroomigoGstRate([ours({ active: false })])).toBeNull();
    expect(pickGroomigoGstRate([ours({ inclusive: true })])).toBeNull();
    expect(pickGroomigoGstRate([ours({ percentage: 15 })])).toBeNull();
  });

  it("ignores an unmarked 10% rate someone else made", () => {
    expect(pickGroomigoGstRate([ours({ metadata: null })])).toBeNull();
  });

  it("returns null for an account with no rates", () => {
    expect(pickGroomigoGstRate([])).toBeNull();
  });

  it("creates an exclusive 10% Australian GST rate that it will find again", () => {
    expect(GROOMIGO_GST_RATE).toMatchObject({ percentage: 10, inclusive: false, country: "AU", tax_type: "gst" });
    expect(pickGroomigoGstRate([{ id: "txr_new", active: true, ...GROOMIGO_GST_RATE }])).toBe("txr_new");
  });
});
