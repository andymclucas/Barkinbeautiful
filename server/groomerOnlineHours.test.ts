import { describe, expect, it } from "vitest";
import { groomerHoursCoverStart, groomerTakesDogWeight, groomerTakesFollowOnStart, groomerTakesOnlineStart, normaliseStartTimes, parseStartTimes } from "@shared/groomerOnlineHours";

// 27/11/2026 is a Friday. Brisbane is UTC+10 all year.
const at = (hhmm: string) => new Date(`2026-11-27T${hhmm}:00+10:00`);

describe("normaliseStartTimes", () => {
  it("reads the ways Lauren writes times", () => {
    expect(normaliseStartTimes(["11", "12", "12:30", "1pm"])).toEqual(["11:00", "12:00", "12:30", "13:00"]);
  });
  it("sorts, de-duplicates and drops what it cannot read", () => {
    expect(normaliseStartTimes(["13:00", "9:30", "13:00", "lunch", "25:00", ""])).toEqual(["09:30", "13:00"]);
  });
  it("treats 12am as midnight and 12pm as noon", () => {
    expect(normaliseStartTimes(["12pm", "12am"])).toEqual(["00:00", "12:00"]);
  });
});

describe("parseStartTimes", () => {
  it("is null (no limit) for nothing, an empty list or junk", () => {
    expect(parseStartTimes(null)).toBeNull();
    expect(parseStartTimes("[]")).toBeNull();
    expect(parseStartTimes("not json")).toBeNull();
    expect(parseStartTimes('{"a":1}')).toBeNull();
  });
  it("reads a stored list", () => {
    expect(parseStartTimes('["12:30","11:00"]')).toEqual(["11:00", "12:30"]);
  });
});

describe("groomerTakesOnlineStart", () => {
  const lauren = JSON.stringify(["11:00", "12:00", "12:30", "13:00"]);
  const ash = JSON.stringify(["08:00", "08:30", "09:00", "09:30", "11:00", "11:30", "12:00", "12:30"]);

  it("lets a groomer with no list take every start", () => {
    expect(groomerTakesOnlineStart(null, at("08:00"))).toBe(true);
    expect(groomerTakesOnlineStart(null, at("13:00"))).toBe(true);
  });

  it("gives Lauren her four afternoon starts and nothing else", () => {
    expect(["11:00", "12:00", "12:30", "13:00"].map((t) => groomerTakesOnlineStart(lauren, at(t)))).toEqual([true, true, true, true]);
    expect(["08:00", "09:30", "11:30"].map((t) => groomerTakesOnlineStart(lauren, at(t)))).toEqual([false, false, false]);
  });

  it("stops Ash at 12:30", () => {
    expect(groomerTakesOnlineStart(ash, at("12:30"))).toBe(true);
    expect(groomerTakesOnlineStart(ash, at("13:00"))).toBe(false);
  });

  it("reads the time in Brisbane, not the server's zone", () => {
    // 03:00 UTC is 13:00 in Brisbane.
    expect(groomerTakesOnlineStart(lauren, new Date("2026-11-27T03:00:00Z"))).toBe(true);
    expect(groomerTakesOnlineStart(ash, new Date("2026-11-27T03:00:00Z"))).toBe(false);
  });
});

describe("groomerTakesDogWeight (Lauren, 27/11/2026)", () => {
  it("refuses a dog over the groomer's limit, as Poppy (40kg) would have been", () => {
    expect(groomerTakesDogWeight(16, 40)).toBe(false);
    expect(groomerTakesDogWeight(16, "40.00")).toBe(false);
  });
  it("allows a dog at or under the limit", () => {
    expect(groomerTakesDogWeight(16, 16)).toBe(true);
    expect(groomerTakesDogWeight(16, 8)).toBe(true);
  });
  it("allows anything when no limit is set", () => {
    expect(groomerTakesDogWeight(null, 60)).toBe(true);
    expect(groomerTakesDogWeight(undefined, 60)).toBe(true);
    expect(groomerTakesDogWeight(0, 60)).toBe(true);
  });
  it("allows a dog whose weight is not known; staff approve it anyway", () => {
    expect(groomerTakesDogWeight(16, undefined)).toBe(true);
    expect(groomerTakesDogWeight(16, null)).toBe(true);
  });
});

describe("groomerTakesFollowOnStart (ticket 0111)", () => {
  // Times are Brisbane; 02:30 UTC is 12:30 pm, 04:30 UTC is 2:30 pm.
  it("lets a follow-on start off the list but no later than the latest listed time", () => {
    const upTo1230 = JSON.stringify(["08:00", "12:30"]);
    expect(groomerTakesFollowOnStart(upTo1230, new Date("2026-12-18T00:15:00Z"))).toBe(true);
    expect(groomerTakesFollowOnStart(upTo1230, new Date("2026-12-18T02:30:00Z"))).toBe(true);
    expect(groomerTakesFollowOnStart(upTo1230, new Date("2026-12-18T04:30:00Z"))).toBe(false);
  });
  it("has no limit for a groomer with no list", () => {
    expect(groomerTakesFollowOnStart(null, new Date("2026-12-18T05:00:00Z"))).toBe(true);
  });
});

describe("groomerHoursCoverStart (ticket 0127)", () => {
  const lauren = '["11:00","12:00","12:30","13:00"]';
  const ash = '["08:00","08:30","09:00","09:30","11:00","11:30","12:00","12:30"]';
  it("keeps Lauren to her afternoons on Next available", () => {
    expect(groomerHoursCoverStart(lauren, 9 * 60)).toBe(false);
    expect(groomerHoursCoverStart(lauren, 7 * 60 + 30)).toBe(false);
    expect(groomerHoursCoverStart(lauren, 11 * 60)).toBe(true);
    expect(groomerHoursCoverStart(lauren, 13 * 60)).toBe(true);
  });
  it("reads Ash's list as 8 to 12.30, gap included, and nothing later", () => {
    expect(groomerHoursCoverStart(ash, 10 * 60)).toBe(true);
    expect(groomerHoursCoverStart(ash, 7 * 60 + 30)).toBe(false);
    expect(groomerHoursCoverStart(ash, 13 * 60)).toBe(false);
  });
  it("leaves a groomer with no hours set unlimited", () => {
    expect(groomerHoursCoverStart(null, 7 * 60 + 30)).toBe(true);
    expect(groomerHoursCoverStart("not json", 16 * 60)).toBe(true);
  });
});
