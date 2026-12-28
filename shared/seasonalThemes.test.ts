import { describe, expect, it } from "vitest";
import { FESTIVE_BRAND, readableOn, sidebarIsDark } from "./brandPalette";
import { contrastRatio } from "./oklch";
import { SEASONAL_THEMES, SEASONS, initialSeason, parseSeason, seasonClass } from "./seasonalThemes";

describe("the seasons on offer", () => {
  it("are Christmas, the five Lauren asked for, and Easter", () => {
    // Lauren, 28/12/2026: "summer beach, autumn, winter, spring, Halloween".
    // Then, for Megs: "Megs was wondering about Easter?" (ticket 0198).
    expect(SEASONS).toEqual(["christmas", "summer", "autumn", "easter", "winter", "spring", "halloween"]);
  });

  it("leave Christmas looking exactly as it did", () => {
    const { primary, accent, sidebar } = SEASONAL_THEMES.christmas;
    expect({ primary, accent, sidebar }).toEqual(FESTIVE_BRAND);
  });

  it("each name a label and an emoji for the picker", () => {
    for (const s of SEASONS) {
      expect(SEASONAL_THEMES[s].season).toBe(s);
      expect(SEASONAL_THEMES[s].label.length).toBeGreaterThan(0);
      expect(SEASONAL_THEMES[s].emoji.length).toBeGreaterThan(0);
    }
  });
});

describe("every season stays readable", () => {
  // A theme is cosmetic; a button nobody can read is not.
  it.each(SEASONS)("%s: button lettering reads on its primary (AA, 4.5:1)", (s) => {
    const { primary } = SEASONAL_THEMES[s];
    expect(contrastRatio(primary, readableOn(primary))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(SEASONS)("%s: the sidebar is dark enough for white nav text (7:1)", (s) => {
    const { sidebar } = SEASONAL_THEMES[s];
    expect(contrastRatio(sidebar, "#ffffff")).toBeGreaterThanOrEqual(7);
    expect(sidebarIsDark({ sidebar })).toBe(true);
  });

  it.each(SEASONS)("%s: the accent wash is pale enough for dark text (7:1)", (s) => {
    const { accent } = SEASONAL_THEMES[s];
    if (s === "christmas") return; // Christmas's accent is its red, used as a colour not a wash.
    expect(contrastRatio(accent, "#111111")).toBeGreaterThanOrEqual(7);
  });
});

describe("reading a saved season", () => {
  it("accepts each season and nothing else", () => {
    for (const s of SEASONS) expect(parseSeason(s)).toBe(s);
    expect(parseSeason("off")).toBeNull();
    expect(parseSeason("diwali")).toBeNull();
    expect(parseSeason(null)).toBeNull();
    expect(parseSeason(undefined)).toBeNull();
  });

  it("keeps Christmas on for a device that had the old tree switched on", () => {
    expect(initialSeason(null, "on")).toBe("christmas");
    expect(initialSeason(null, "off")).toBeNull();
    expect(initialSeason(null, null)).toBeNull();
  });

  it("prefers the saved season over the old tree setting once there is one", () => {
    expect(initialSeason("summer", "on")).toBe("summer");
    expect(initialSeason("off", "on")).toBeNull();
  });

  it("names a class per season", () => {
    expect(seasonClass("halloween")).toBe("season-halloween");
  });
});
