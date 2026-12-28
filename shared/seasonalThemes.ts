/**
 * Seasonal themes: Christmas plus five more, on the same switch.
 *
 * Lauren, 28/12/2026: "Cause I will dearly miss the Xmas theme. We could
 * have season themes - summer beach, autumn, winter, spring, Halloween."
 * Andy: "Build it" (ticket 0197).
 *
 * A season is a RECOLOUR, exactly as Christmas always was: it replaces the
 * salon's primary, accent and sidebar while it is on, layers over light or
 * dark mode rather than replacing either, and turning it off puts back
 * whatever the salon had. Only one season can be on at a time.
 *
 * Christmas keeps everything it already had - the chime, the snow, the
 * garland - and none of those are copied to the others. Christmas is the
 * one with a date everybody counts down to; the jingle on a summer theme
 * would be the joke wearing thin.
 *
 * Seasons are the Southern Hemisphere's, because the salon is in Brisbane:
 * summer is the beach one, and it is the one that follows Christmas.
 */

import { FESTIVE_BRAND } from "./brandPalette";

export const SEASONS = ["christmas", "summer", "autumn", "easter", "winter", "spring", "halloween"] as const;
export type Season = (typeof SEASONS)[number];

export type SeasonalTheme = {
  season: Season;
  label: string;
  /** Shown on the header button and beside the menu item. */
  emoji: string;
  /** Painted over the salon's own colours while the season is on. */
  primary: string;
  accent: string;
  sidebar: string;
  /** The two colours of the stripe under the top bar. */
  stripe: readonly [string, string];
};

export const SEASONAL_THEMES: Readonly<Record<Season, SeasonalTheme>> = {
  christmas: {
    season: "christmas",
    label: "Christmas",
    emoji: "🎄",
    // FESTIVE_BRAND's values, copied as plain strings (its type allows null);
    // the test pins them equal so the two cannot drift.
    primary: FESTIVE_BRAND.primary as string,
    accent: FESTIVE_BRAND.accent as string,
    sidebar: FESTIVE_BRAND.sidebar as string,
    stripe: ["#e01835", "#ffffff"],
  },
  summer: {
    season: "summer",
    label: "Summer beach",
    emoji: "🏖️",
    // Ocean blue buttons, a sandy wash, and a deep-sea sidebar.
    primary: "#0077b6",
    accent: "#fdf0d5",
    sidebar: "#03324d",
    stripe: ["#00a6d6", "#f6d99a"],
  },
  autumn: {
    season: "autumn",
    label: "Autumn",
    emoji: "🍂",
    primary: "#b5501c",
    accent: "#fbe7d3",
    sidebar: "#3a1c0c",
    stripe: ["#c8641f", "#e8b04a"],
  },
  // Megs, via Lauren, 28/12/2026: "Megs was wondering about Easter?" (ticket
  // 0198). Pastels: a purple for the buttons, a soft yellow wash, a plum
  // sidebar, and a pink-and-yellow stripe.
  easter: {
    season: "easter",
    label: "Easter",
    emoji: "🐣",
    primary: "#8e44ad",
    accent: "#fff6d6",
    sidebar: "#3d2459",
    stripe: ["#f7b6d2", "#fde68a"],
  },
  winter: {
    season: "winter",
    label: "Winter",
    emoji: "❄️",
    primary: "#3d6a9e",
    accent: "#e6eff8",
    sidebar: "#16263a",
    stripe: ["#7fa8d1", "#ffffff"],
  },
  spring: {
    season: "spring",
    label: "Spring",
    emoji: "🌸",
    primary: "#277a44",
    accent: "#fde4ef",
    sidebar: "#183d27",
    stripe: ["#f28cb8", "#a8dba8"],
  },
  halloween: {
    season: "halloween",
    label: "Halloween",
    emoji: "🎃",
    primary: "#d35400",
    accent: "#f3e5f5",
    sidebar: "#1e1028",
    stripe: ["#ef7b14", "#2a1636"],
  },
};

/** A stored value back into a season, or null for "off" or anything unknown. */
export function parseSeason(stored: string | null | undefined): Season | null {
  return (SEASONS as readonly string[]).includes(stored ?? "") ? (stored as Season) : null;
}

/**
 * Which season to start on, from what this device has saved.
 *
 * Before seasons existed the only switch was the Christmas tree, saved as
 * `gsos-festive = "on"`. Anybody who had it on keeps Christmas, rather than
 * losing their theme the day this ships.
 */
export function initialSeason(storedSeason: string | null | undefined, storedFestive: string | null | undefined): Season | null {
  if (storedSeason != null) return parseSeason(storedSeason);
  return storedFestive === "on" ? "christmas" : null;
}

/** The class on <html> for a season, so CSS can draw its own touches. */
export function seasonClass(season: Season): string {
  return `season-${season}`;
}

