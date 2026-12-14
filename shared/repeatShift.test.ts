import { describe, expect, it } from "vitest";
import { repeatShiftHint, repeatShiftMs, shiftedVisit } from "./repeatShift";

const DAY = 86_400_000;

describe("repeatShiftMs", () => {
  it("is the move from Friday to the Tuesday before", () => {
    // Fri 29 Jan 2027 8:00 Brisbane = 28 Jan 22:00 UTC
    expect(repeatShiftMs("2027-01-28T22:00:00.000Z", "2027-01-26T08:00")).toBe(-3 * DAY);
  });
  it("includes a time change", () => {
    expect(repeatShiftMs("2027-01-28T22:00:00.000Z", "2027-01-29T09:30")).toBe(90 * 60_000);
  });
  it("is 0 when nothing moved or the input is unreadable", () => {
    expect(repeatShiftMs("2027-01-28T22:00:00.000Z", "2027-01-29T08:00")).toBe(0);
    expect(repeatShiftMs("not a date", "2027-01-29T08:00")).toBe(0);
    expect(repeatShiftMs("2027-01-28T22:00:00.000Z", "")).toBe(0);
  });
});

describe("shiftedVisit", () => {
  it("moves start and end together, keeping the length", () => {
    const moved = shiftedVisit({ scheduledStart: "2027-03-11T22:00:00.000Z", scheduledEnd: "2027-03-11T23:30:00.000Z" }, -3 * DAY);
    expect(moved.scheduledStart.toISOString()).toBe("2027-03-08T22:00:00.000Z");
    expect(moved.scheduledEnd.toISOString()).toBe("2027-03-08T23:30:00.000Z");
  });
});

describe("repeatShiftHint", () => {
  it("says days earlier and that later visits aren't texted", () => {
    expect(repeatShiftHint(-3 * DAY)).toBe("Each visit still to come moves 3 days earlier. Clients aren't texted about the later visits.");
  });
  it("names a time change", () => {
    expect(repeatShiftHint(DAY + 90 * 60_000)).toContain("1 day later and 1 hr 30 min later");
  });
  it("is empty when nothing moved", () => {
    expect(repeatShiftHint(0)).toBe("");
  });
});
