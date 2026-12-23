import { describe, expect, it } from "vitest";
import {
  dropOffTime,
  earliestReadyTextAt,
  formatReadyTextTime,
  heldTextStillWanted,
  readyTextSendAtProblem,
  readyTextSendTimes,
} from "./scheduledPickupText";

// 8:30am Brisbane on 23/12/2026 is 22:30 UTC the day before.
const dropOff = new Date("2026-12-22T22:30:00Z");
const at = (brisbane: string) => new Date(`${brisbane}+10:00`);

describe("the held ready-for-pickup text (fix desk 0189)", () => {
  it("uses the recorded check-in as drop-off, else the booked start", () => {
    expect(dropOffTime({ checkedInAt: at("2026-12-23T08:10:00").getTime(), scheduledStart: at("2026-12-23T08:30:00") }).toISOString())
      .toBe(at("2026-12-23T08:10:00").toISOString());
    expect(dropOffTime({ checkedInAt: null, scheduledStart: at("2026-12-23T08:30:00") }).toISOString())
      .toBe(at("2026-12-23T08:30:00").toISOString());
  });

  it("goes no earlier than 2.5 hours after drop-off", () => {
    expect(earliestReadyTextAt(dropOff).toISOString()).toBe(at("2026-12-23T11:00:00").toISOString());
  });

  it("offers quarter hours from the earliest time to 6pm", () => {
    const times = readyTextSendTimes({ dropOff, now: at("2026-12-23T10:00:00") });
    expect(formatReadyTextTime(times[0])).toBe("11:00am");
    expect(formatReadyTextTime(times[1])).toBe("11:15am");
    expect(formatReadyTextTime(times[times.length - 1])).toBe("6:00pm");
  });

  it("starts after now when the earliest time has passed", () => {
    const times = readyTextSendTimes({ dropOff, now: at("2026-12-23T13:02:00") });
    expect(formatReadyTextTime(times[0])).toBe("1:15pm");
  });

  it("offers nothing after 6pm", () => {
    expect(readyTextSendTimes({ dropOff, now: at("2026-12-23T18:01:00") })).toEqual([]);
  });

  it("refuses a time too soon, past, or on another day", () => {
    const now = at("2026-12-23T10:00:00");
    expect(readyTextSendAtProblem({ sendAt: at("2026-12-23T10:45:00"), dropOff, now })).toMatch(/2.5 hours/);
    expect(readyTextSendAtProblem({ sendAt: at("2026-12-23T11:30:00"), dropOff, now })).toBeNull();
    expect(readyTextSendAtProblem({ sendAt: at("2026-12-23T11:30:00"), dropOff, now: at("2026-12-23T12:00:00") })).toMatch(/passed/);
    expect(readyTextSendAtProblem({ sendAt: at("2026-12-23T18:30:00"), dropOff, now })).toMatch(/before 6pm/);
    expect(readyTextSendAtProblem({ sendAt: at("2026-12-24T11:30:00"), dropOff, now })).toMatch(/before 6pm/);
  });

  it("is dropped once the owner has collected", () => {
    expect(heldTextStillWanted(["ready", "ready"])).toBe(true);
    expect(heldTextStillWanted(["ready", "complete"])).toBe(false);
  });
});
