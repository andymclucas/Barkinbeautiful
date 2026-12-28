import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { CHIME_MAX_MS, playFestiveChime, stopFestiveChime } from "@/lib/festiveChime";
import { SEASONS, initialSeason, seasonClass, type Season } from "@shared/seasonalThemes";

/**
 * Light / dark / follow-the-system, for the whole platform.
 *
 * Three states, not two, but the DEFAULT IS LIGHT and dark is opted into.
 * Following the device sounds better than it is here: the salon's staff have
 * always seen a light board, and half of them would have arrived to a dark
 * one purely because of a phone setting they made months ago for something
 * else. "Match my device" is offered in the menu for anyone who wants it,
 * and whatever is chosen is remembered per device.
 *
 * The class goes on <html> rather than a wrapper div so that portalled UI -
 * dialogs, popovers, dropdowns, toasts - is inside it. Radix renders those at
 * the end of <body>, so a wrapper would leave every dialog stubbornly light.
 *
 * The first paint is handled by an inline script in index.html, not here:
 * React mounts too late, and the flash of a white screen at 7am in a dim
 * salon is exactly what someone turns dark mode on to avoid.
 */

export type ThemeChoice = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

const STORAGE_KEY = "gsos-theme";
const FESTIVE_KEY = "gsos-festive";
const SEASON_KEY = "gsos-season";

interface ThemeContextType {
  /** What the user chose, which may be "system". */
  theme: ThemeChoice;
  /** What is actually on screen right now. Never "system". */
  resolvedTheme: ResolvedTheme;
  setTheme: (theme: ThemeChoice) => void;
  /** Flips between light and dark, settling "system" to its opposite. */
  toggleTheme: () => void;
  /**
   * Claim dark for a surface that must be dark whatever the user chose - the
   * wall-mounted TV board, which keeps its own per-device setting because the
   * salon TV should look the same regardless of who is signed in.
   *
   * Call from an effect and release in the cleanup. Reference counted, so two
   * such surfaces cannot switch each other off.
   */
  setDarkSurface: (active: boolean) => void;
  /**
   * Andy, 03/11/2026: "Add a little Christmas tree icon that then
   * switches it to a Christmas theme."
   *
   * Deliberately NOT a third value of ThemeChoice. It is a recolour,
   * not a light/dark decision, so it composes: Christmas in dark mode
   * is Christmas in dark mode, and turning the tree off leaves whatever
   * the user had before rather than guessing.
   */
  festive: boolean;
  setFestive: (on: boolean) => void;
  toggleFestive: () => void;
  /**
   * Which seasonal theme is on, or null for none. Christmas is one of them.
   *
   * Lauren, 28/12/2026, ticket 0197: "We could have season themes - summer
   * beach, autumn, winter, spring, Halloween." `festive` above is simply
   * `season === "christmas"`, kept so the Christmas extras (chime, snow,
   * garland) still hang off one obvious flag.
   */
  season: Season | null;
  setSeason: (season: Season | null) => void;
  /**
   * Snow is falling right now.
   *
   * Andy, 03/11/2026: "a Christmas snow effect when switching to
   * Christmas theme mode... for the duration of the audio that plays."
   *
   * Separate from `festive`: the theme stays on, the snow is a flourish
   * at the moment of switching. Owned here rather than by the component
   * for the same reason the chime is - both belong to the instant the
   * tree is pressed, and both have to stop if it is pressed off again.
   */
  snowing: boolean;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

const systemTheme = (): ResolvedTheme =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";

/** The saved choice, or null when the person has never picked one. */
function readStored(): ThemeChoice | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === "light" || stored === "dark" || stored === "system") return stored;
  } catch {
    // Private browsing, or storage blocked. Fall back to the default rather
    // than refusing to render.
  }
  return null;
}

export function ThemeProvider({
  children,
  defaultTheme = "light",
}: {
  children: React.ReactNode;
  defaultTheme?: ThemeChoice;
}) {
  const [theme, setThemeState] = useState<ThemeChoice>(() => readStored() ?? defaultTheme);
  const [snowing, setSnowing] = useState(false);
  const snowTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [season, setSeasonState] = useState<Season | null>(() => {
    try {
      return initialSeason(localStorage.getItem(SEASON_KEY), localStorage.getItem(FESTIVE_KEY));
    } catch {
      return null;
    }
  });
  const festive = season === "christmas";
  const [systemPref, setSystemPref] = useState<ResolvedTheme>(systemTheme);
  const [darkSurfaces, setDarkSurfaces] = useState(0);

  // Follow the device while the choice is "system" - someone whose phone
  // switches at sunset should see the app switch with it, not on next load.
  useEffect(() => {
    const media = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!media) return;
    const onChange = (e: MediaQueryListEvent) => setSystemPref(e.matches ? "dark" : "light");
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  const resolvedTheme: ResolvedTheme = theme === "system" ? systemPref : theme;

  // ONE owner of the class on <html>.
  //
  // The TV board and TV display used to set it themselves and remove it on
  // unmount, so opening the workflow board switched the whole app back to
  // light and leaving it stripped dark from every other page. React also runs
  // child effects before parent ones, so a page could never win against this
  // effect anyway. Surfaces now ask; this decides.
  const showDark = resolvedTheme === "dark" || darkSurfaces > 0;
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", showDark);
    // Darkens the browser's own furniture too: scrollbars, form controls,
    // the text caret.
    root.style.colorScheme = showDark ? "dark" : "light";
  }, [showDark]);

  // Its own class, so it layers over light or dark rather than replacing
  // either. The CSS lives beside the brand tokens it overrides.
  //
  // `festive` stays the Christmas class, so none of the Christmas CSS has to
  // change. Every season also gets `seasonal` and its own `season-*` class.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("festive", festive);
    root.classList.toggle("seasonal", season !== null);
    for (const s of SEASONS) root.classList.toggle(seasonClass(s), s === season);
  }, [festive, season]);

  const setTheme = useCallback((next: ThemeChoice) => {
    setThemeState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Not worth failing the click over; the theme still applies this session.
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(resolvedTheme === "dark" ? "light" : "dark");
  }, [resolvedTheme, setTheme]);

  const setSeason = useCallback((next: Season | null) => {
    const on = next === "christmas";
    /*
     * Eight notes of Jingle Bells, on the way IN only.
     *
     * Andy, 03/11/2026: "Can you play a quick Christmas song snippet when
     * switching to Xmas mode?"
     *
     * Turning it off plays nothing. Somebody switching the theme off is
     * quite possibly doing it because they have had enough, and a jingle
     * on the way out is the joke wearing thin in the one moment it was
     * never going to land.
     *
     * Synthesised rather than a recording - see client/src/lib/festiveChime
     * for why that is a licensing decision. It is deliberately NOT awaited
     * and cannot throw: a browser that refuses to make a sound still gets
     * the theme.
     */
    if (on && !festive) {
      playFestiveChime();
      // Snow for exactly as long as the music, from the same constant, so
      // the two cannot drift apart if the recording is ever replaced.
      setSnowing(true);
      if (snowTimer.current) clearTimeout(snowTimer.current);
      snowTimer.current = setTimeout(() => setSnowing(false), CHIME_MAX_MS);
    }
    // Switching the tree off silences it: the music belongs to the theme
    // being on, and the recording runs long enough that somebody turning
    // it straight back off would otherwise be left listening to it. The
    // snow goes with it, for the same reason.
    if (!on) {
      stopFestiveChime();
      if (snowTimer.current) { clearTimeout(snowTimer.current); snowTimer.current = null; }
      setSnowing(false);
    }
    setSeasonState(next);
    try {
      localStorage.setItem(SEASON_KEY, next ?? "off");
      // Kept in step so a device rolled back to the old build still shows
      // Christmas when Christmas is what was chosen.
      localStorage.setItem(FESTIVE_KEY, on ? "on" : "off");
    } catch {
      // Same as the theme: not worth failing a click over.
    }
  }, [festive]);

  const setFestive = useCallback((on: boolean) => setSeason(on ? "christmas" : null), [setSeason]);
  const toggleFestive = useCallback(() => setFestive(!festive), [festive, setFestive]);

  useEffect(() => () => {
    if (snowTimer.current) clearTimeout(snowTimer.current);
  }, []);

  const setDarkSurface = useCallback((active: boolean) => {
    setDarkSurfaces((n) => Math.max(0, n + (active ? 1 : -1)));
  }, []);

  const value = useMemo(
    () => ({ theme, resolvedTheme, setTheme, toggleTheme, setDarkSurface, festive, setFestive, toggleFestive, season, setSeason, snowing }),
    [theme, resolvedTheme, setTheme, toggleTheme, setDarkSurface, festive, setFestive, toggleFestive, season, setSeason, snowing],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextType {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("useTheme must be used within a ThemeProvider");
  return context;
}
