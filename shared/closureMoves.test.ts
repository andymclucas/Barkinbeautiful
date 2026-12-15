import { describe, expect, it } from "vitest";
import { firstOpenDayAfter, movedLocalStart } from "./closureMoves";

describe("firstOpenDayAfter", () => {
  it("skips the Easter weekend and Easter Monday after Good Friday 2027", () => {
    expect(firstOpenDayAfter("2027-03-26")).toBe("2027-03-30");
  });
  it("skips the observed Christmas holidays after Christmas Eve 2027", () => {
    // Christmas Day is a Saturday: observed Mon 27, Boxing Day observed Tue 28.
    expect(firstOpenDayAfter("2027-12-24")).toBe("2027-12-29");
  });
  it("skips days the salon is already closed", () => {
    expect(firstOpenDayAfter("2027-12-24", new Set(["2027-12-29", "2027-12-30"]))).toBe("2027-12-31");
  });
  it("is the next day on an ordinary Tuesday", () => {
    expect(firstOpenDayAfter("2027-03-09")).toBe("2027-03-10");
  });
  it("gives up rather than looping forever", () => {
    const all = new Set<string>();
    for (let d = 1; d <= 80; d += 1) all.add(new Date(Date.UTC(2027, 0, d)).toISOString().slice(0, 10));
    expect(firstOpenDayAfter("2027-01-01", all)).toBeNull();
  });
});

describe("movedLocalStart", () => {
  it("keeps the wall-clock time", () => {
    expect(movedLocalStart("2027-03-26T09:30", "2027-03-30")).toBe("2027-03-30T09:30");
  });
});
