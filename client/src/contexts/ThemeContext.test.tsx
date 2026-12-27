import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

/*
 * vi.hoisted, because vi.mock is lifted above every other statement in the
 * file and the factory here returns the spy directly - so a plain `const`
 * is still in its temporal dead zone when the factory runs. The trpc mocks
 * elsewhere get away with a bare const only because they reference their
 * spies from INSIDE a function, which is not called until render.
 */
const { playFestiveChime, stopFestiveChime } = vi.hoisted(() => ({
  playFestiveChime: vi.fn(), stopFestiveChime: vi.fn(),
}));
const CHIME_MAX_MS = 8_000;
vi.mock("@/lib/festiveChime", () => ({ playFestiveChime, stopFestiveChime, CHIME_MAX_MS: 8_000 }));

import { ThemeProvider, useTheme } from "./ThemeContext";

const setupUser = () => userEvent.setup({ delay: null });

/** A stand-in for the header's tree button, plus a direct setter. */
function Tree() {
  const { festive, toggleFestive, setFestive, snowing } = useTheme();
  return (
    <>
      <button onClick={toggleFestive}>{festive ? "Turn off" : "Turn on"}</button>
      <button onClick={() => setFestive(true)}>Set on</button>
      <span data-testid="snowing">{snowing ? "snowing" : "clear"}</span>
    </>
  );
}
const show = () => render(<ThemeProvider><Tree /></ThemeProvider>);

beforeEach(() => {
  playFestiveChime.mockReset();
  stopFestiveChime.mockReset();
  localStorage.clear();
});

describe("the festive chime", () => {
  it("plays when the tree is switched on", async () => {
    const user = setupUser();
    show();
    await user.click(screen.getByRole("button", { name: "Turn on" }));
    expect(playFestiveChime).toHaveBeenCalledTimes(1);
  });

  it("stops the music when the tree is switched off mid-play", async () => {
    // The recording runs about seven and a half seconds, so somebody who
    // turns it on and straight off again would otherwise be left with
    // Jingle Bells playing over a theme that is no longer on.
    const user = setupUser();
    show();
    await user.click(screen.getByRole("button", { name: "Turn on" }));
    await user.click(screen.getByRole("button", { name: "Turn off" }));
    expect(stopFestiveChime).toHaveBeenCalled();
  });

  it("stays silent when the tree is switched off", async () => {
    // Somebody switching the theme off may well be doing it because they
    // have had enough, and a jingle on the way out is the joke wearing
    // thin in the one moment it was never going to land.
    const user = setupUser();
    show();
    await user.click(screen.getByRole("button", { name: "Turn on" }));
    playFestiveChime.mockReset();
    await user.click(screen.getByRole("button", { name: "Turn off" }));
    expect(playFestiveChime).not.toHaveBeenCalled();
  });

  it("does NOT play on load when the theme is already on", () => {
    /*
     * The one that matters. The salon's wall TV reloads itself whenever a
     * new build ships and it sits in festive mode, so a chime on mount
     * would mean the board playing Jingle Bells to an empty room at every
     * deploy, with nobody near it to work out why.
     *
     * This holds because the initial value comes from useState's lazy
     * initialiser and never goes through setFestive - so it is a guard
     * against somebody later moving the chime into an effect, rather than
     * a test of the `!festive` condition. The test below covers that.
     */
    localStorage.setItem("gsos-festive", "on");
    show();
    expect(playFestiveChime).not.toHaveBeenCalled();
  });

  it("does not play again when something sets it on while it is already on", async () => {
    /*
     * This is what the `!festive` guard in setFestive is actually for, and
     * it is the only thing that exercises it - mounting never calls
     * setFestive at all, so the load case above passes with or without it.
     *
     * Nothing in the app sets it twice today. The guard is here because a
     * future caller that re-asserts the theme - a settings page, a URL
     * parameter, a sync between tabs - would otherwise chime every time it
     * confirmed what was already true.
     */
    const user = setupUser();
    localStorage.setItem("gsos-festive", "on");
    show();
    await user.click(screen.getByRole("button", { name: "Set on" }));
    expect(playFestiveChime).not.toHaveBeenCalled();
  });

  it("plays once per switch, not once per render", async () => {
    const user = setupUser();
    show();
    await user.click(screen.getByRole("button", { name: "Turn on" }));
    await user.click(screen.getByRole("button", { name: "Turn off" }));
    await user.click(screen.getByRole("button", { name: "Turn on" }));
    expect(playFestiveChime).toHaveBeenCalledTimes(2);
  });
});

describe("the festive theme itself", () => {
  it("remembers the choice per device", async () => {
    const user = setupUser();
    show();
    await user.click(screen.getByRole("button", { name: "Turn on" }));
    expect(localStorage.getItem("gsos-festive")).toBe("on");
  });

  it("puts its own class on the document, layered over light or dark", async () => {
    const user = setupUser();
    show();
    await user.click(screen.getByRole("button", { name: "Turn on" }));
    expect(document.documentElement.classList.contains("festive")).toBe(true);
    await user.click(screen.getByRole("button", { name: "Turn off" }));
    expect(document.documentElement.classList.contains("festive")).toBe(false);
  });
});

describe("the snow", () => {
  const snow = () => screen.getByTestId("snowing").textContent;

  it("is not falling to begin with", () => {
    show();
    expect(snow()).toBe("clear");
  });

  it("starts when the tree goes on", async () => {
    const user = setupUser();
    show();
    await user.click(screen.getByRole("button", { name: "Turn on" }));
    expect(snow()).toBe("snowing");
  });

  it("stops when the music would have finished, and not before", async () => {
    /*
     * Andy: "for the duration of the audio that plays." Both come from
     * the same constant so they cannot drift apart if the recording is
     * ever swapped for a longer one.
     */
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ delay: null, advanceTimers: vi.advanceTimersByTime });
    show();
    await user.click(screen.getByRole("button", { name: "Turn on" }));
    expect(snow()).toBe("snowing");

    await act(async () => { vi.advanceTimersByTime(CHIME_MAX_MS - 200); });
    expect(snow()).toBe("snowing");

    await act(async () => { vi.advanceTimersByTime(400); });
    expect(snow()).toBe("clear");
    vi.useRealTimers();
  });

  it("stops early when the tree is switched back off", async () => {
    // The snow belongs to the theme being switched on. Leaving it falling
    // over a theme that is no longer on would be the same mistake as
    // leaving the music playing.
    const user = setupUser();
    show();
    await user.click(screen.getByRole("button", { name: "Turn on" }));
    await user.click(screen.getByRole("button", { name: "Turn off" }));
    expect(snow()).toBe("clear");
  });

  it("does not fall on load when the theme is already on", () => {
    // The wall TV reloads itself at every deploy and sits in festive
    // mode. Snow on mount would mean the board snowing at an empty room
    // every time something ships.
    localStorage.setItem("gsos-festive", "on");
    show();
    expect(snow()).toBe("clear");
  });
});

describe("seasonal themes (ticket 0197)", () => {
  function Seasons() {
    const { season, setSeason, festive } = useTheme();
    return (
      <>
        <span data-testid="season">{season ?? "none"}</span>
        <span data-testid="festive">{festive ? "festive" : "plain"}</span>
        <button onClick={() => setSeason("summer")}>Summer</button>
        <button onClick={() => setSeason("christmas")}>Christmas</button>
        <button onClick={() => setSeason(null)}>None</button>
      </>
    );
  }
  const showSeasons = () => render(<ThemeProvider><Seasons /></ThemeProvider>);
  const root = () => document.documentElement.classList;

  it("puts the season's class on <html> and takes the last one off", async () => {
    const user = setupUser();
    showSeasons();
    await user.click(screen.getByRole("button", { name: "Christmas" }));
    expect(root().contains("season-christmas")).toBe(true);
    expect(root().contains("festive")).toBe(true);
    await user.click(screen.getByRole("button", { name: "Summer" }));
    expect(root().contains("season-summer")).toBe(true);
    expect(root().contains("season-christmas")).toBe(false);
    expect(root().contains("festive")).toBe(false);
    expect(root().contains("seasonal")).toBe(true);
    await user.click(screen.getByRole("button", { name: "None" }));
    expect(root().contains("seasonal")).toBe(false);
    expect(root().contains("season-summer")).toBe(false);
  });

  it("plays the Christmas chime only for Christmas", async () => {
    const user = setupUser();
    showSeasons();
    await user.click(screen.getByRole("button", { name: "Summer" }));
    expect(playFestiveChime).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Christmas" }));
    expect(playFestiveChime).toHaveBeenCalledTimes(1);
  });

  it("remembers the season on this device", async () => {
    const user = setupUser();
    const { unmount } = showSeasons();
    await user.click(screen.getByRole("button", { name: "Summer" }));
    unmount();
    showSeasons();
    expect(screen.getByTestId("season")).toHaveTextContent("summer");
  });

  it("starts on Christmas for a device that had the old tree on", () => {
    localStorage.setItem("gsos-festive", "on");
    showSeasons();
    expect(screen.getByTestId("season")).toHaveTextContent("christmas");
    expect(screen.getByTestId("festive")).toHaveTextContent("festive");
  });
});
