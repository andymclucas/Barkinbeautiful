import { describe, expect, it } from "vitest";
import { petHoverFacts } from "./petHoverProfile";

const NOW = new Date("2026-11-30T02:00:00Z");

describe("calendar hover dog profile (30/11/2026)", () => {
  it("shows weight, age and sex", () => {
    expect(petHoverFacts({ weightKg: "9.50", dateOfBirth: "2023-05-01", gender: "female" }, NOW)).toEqual(["9.5 kg", "3 yrs", "Female"]);
  });

  it("says months for a puppy and one year at one", () => {
    expect(petHoverFacts({ dateOfBirth: "2026-06-15" }, NOW)).toEqual(["5 mo"]);
    expect(petHoverFacts({ dateOfBirth: "2025-10-01" }, NOW)).toEqual(["1 yr"]);
  });

  it("leaves out what nobody recorded", () => {
    expect(petHoverFacts({ weightKg: "0.00", dateOfBirth: null, gender: "unknown" }, NOW)).toEqual([]);
    expect(petHoverFacts({ dateOfBirth: "2030-01-01" }, NOW)).toEqual([]);
  });
});
