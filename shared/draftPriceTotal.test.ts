import { describe, expect, it } from "vitest";
import { draftPriceDelta } from "./draftPriceTotal";

describe("draftPriceDelta", () => {
  it("is nothing when no price has been touched", () => {
    expect(draftPriceDelta([{ saved: "165.00", draft: undefined }])).toBe(0);
  });

  it("follows each dog's typed price", () => {
    // Saved 165 + 250; typed 145 + 200: the total drops by 70.
    expect(draftPriceDelta([
      { saved: "165.00", draft: "145.00" },
      { saved: "250.00", draft: "200" },
    ])).toBe(-70);
  });

  it("prices a dog that had none", () => {
    expect(draftPriceDelta([{ saved: null, draft: "126" }])).toBe(126);
  });

  it("counts a cleared box as $0", () => {
    expect(draftPriceDelta([{ saved: "90.00", draft: "" }])).toBe(-90);
  });

  it("ignores a half-typed number", () => {
    expect(draftPriceDelta([{ saved: "90.00", draft: "." }])).toBe(0);
  });

  it("adds in cents, not floats", () => {
    expect(draftPriceDelta([{ saved: "0.10", draft: "0.30" }, { saved: "0.10", draft: "0.10" }])).toBe(0.2);
  });
});
