import { describe, expect, it } from "vitest";
import { repeatSummaryLine, summariseRepeat } from "./repeatSummary";

// Fridays 8am Brisbane, six-weekly, with one visit moved to a Tuesday.
const visits = [
  "2027-01-28T22:00:00.000Z", // Fri 29 Jan
  "2027-03-08T22:00:00.000Z", // Tue 9 Mar (moved)
  "2027-04-22T22:00:00.000Z", // Fri 23 Apr
  "2027-06-03T22:00:00.000Z", // Fri 4 Jun
  "2027-07-15T22:00:00.000Z", // Fri 16 Jul
];

describe("summariseRepeat", () => {
  it("counts the visits after this one and finds the cadence despite a moved visit", () => {
    expect(summariseRepeat(visits, visits[1])).toEqual({ toCome: 3, everyWeeks: 6, lastKey: "2027-07-16" });
  });
  it("has no cadence with a single visit", () => {
    expect(summariseRepeat([visits[0]], visits[0])).toEqual({ toCome: 0, everyWeeks: null, lastKey: "2027-01-29" });
  });
  it("is null with no visits", () => {
    expect(summariseRepeat([], visits[0])).toBeNull();
  });
});

describe("repeatSummaryLine", () => {
  it("reads naturally", () => {
    expect(repeatSummaryLine({ toCome: 7, everyWeeks: 6, lastKey: "2027-12-31" })).toBe("Every 6 weeks · 7 more visits, the last on Fri 31 Dec 2027");
  });
  it("says when this is the last one", () => {
    expect(repeatSummaryLine({ toCome: 0, everyWeeks: 1, lastKey: "2027-12-31" })).toBe("Every week · This is the last visit");
  });
});
