import { describe, expect, it } from "vitest";
import { TAIL_STYLES, TAIL_STYLE_OTHER, tailStyleChoice } from "./tailStyles";

describe("tailStyleChoice", () => {
  it("offers the four styles the salon asked for", () => {
    expect(TAIL_STYLES).toEqual([
      "Long / leave tail",
      "Trim",
      "Shave",
      "Lion's tail",
    ]);
  });

  it("is empty when nothing is set", () => {
    expect(tailStyleChoice("")).toBe("");
    expect(tailStyleChoice(null)).toBe("");
    expect(tailStyleChoice("  ")).toBe("");
  });

  it("finds a listed style whatever its case", () => {
    expect(tailStyleChoice("Shave")).toBe("Shave");
    expect(tailStyleChoice("lion's tail")).toBe("Lion's tail");
  });

  it("keeps an older free-text style as Other", () => {
    expect(tailStyleChoice("Pom-pom")).toBe(TAIL_STYLE_OTHER);
  });
});
