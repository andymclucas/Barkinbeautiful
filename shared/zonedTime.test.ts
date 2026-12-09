import { describe, expect, it } from "vitest";
import {
  addZonedMonths,
  parseZonedLocalDateTime,
  zonedCalendarPeriod,
  zonedDateKey,
  zonedDayBoundsForKey,
  zonedExplicitRange,
  zonedLocalInputValue,
  zonedRangeForDays,
  zonedWallTimeToInstant,
  zoneOffsetMs,
} from "./zonedTime";
import {
  brisbaneCalendarPeriod,
  brisbaneDateKey,
  brisbaneDayBounds,
  brisbaneDayBoundsForKey,
  brisbaneExplicitRange,
  brisbaneLocalInputValue,
  brisbaneRangeForDays,
  parseBrisbaneLocalDateTime,
} from "./localDateTime";

const iso = (d: Date) => d.toISOString();
const H = 3_600_000;

describe("zoneOffsetMs", () => {
  it("is +10 in Brisbane all year", () => {
    expect(
      zoneOffsetMs(new Date("2026-01-15T00:00:00Z"), "Australia/Brisbane")
    ).toBe(10 * H);
    expect(
      zoneOffsetMs(new Date("2026-07-15T00:00:00Z"), "Australia/Brisbane")
    ).toBe(10 * H);
  });
  it("follows daylight saving in Sydney and London", () => {
    expect(
      zoneOffsetMs(new Date("2026-01-15T00:00:00Z"), "Australia/Sydney")
    ).toBe(11 * H);
    expect(
      zoneOffsetMs(new Date("2026-07-15T00:00:00Z"), "Australia/Sydney")
    ).toBe(10 * H);
    expect(
      zoneOffsetMs(new Date("2026-01-15T12:00:00Z"), "Europe/London")
    ).toBe(0);
    expect(
      zoneOffsetMs(new Date("2026-07-15T12:00:00Z"), "Europe/London")
    ).toBe(1 * H);
  });
  it("falls back to Brisbane for an unknown zone", () => {
    expect(zoneOffsetMs(new Date("2026-07-15T00:00:00Z"), "Not/AZone")).toBe(
      10 * H
    );
  });
});

describe("zonedWallTimeToInstant", () => {
  it("reads an ordinary wall time", () => {
    expect(iso(zonedWallTimeToInstant("Europe/London", 2026, 7, 1, 9, 0))).toBe(
      "2026-07-01T08:00:00.000Z"
    );
    expect(
      iso(zonedWallTimeToInstant("America/New_York", 2026, 12, 1, 9, 0))
    ).toBe("2026-12-01T14:00:00.000Z");
  });
  it("puts a time skipped by clocks going forward just after the gap", () => {
    // Sydney, 4 Oct 2026: 2:00 jumps to 3:00. 2:30 does not exist; 3:30 AEDT.
    expect(
      iso(zonedWallTimeToInstant("Australia/Sydney", 2026, 10, 4, 2, 30))
    ).toBe("2026-10-03T16:30:00.000Z");
  });
  it("takes the first of a time repeated when clocks go back", () => {
    // Sydney, 5 Apr 2026: 3:00 AEDT goes back to 2:00 AEST. First 2:30 is +11.
    expect(
      iso(zonedWallTimeToInstant("Australia/Sydney", 2026, 4, 5, 2, 30))
    ).toBe("2026-04-04T15:30:00.000Z");
  });
  it("is exact either side of a change on the same day", () => {
    expect(
      iso(zonedWallTimeToInstant("Australia/Sydney", 2026, 10, 4, 9, 0))
    ).toBe("2026-10-03T22:00:00.000Z");
    expect(
      iso(zonedWallTimeToInstant("Australia/Sydney", 2026, 4, 5, 9, 0))
    ).toBe("2026-04-04T23:00:00.000Z");
  });
});

describe("parse and format round trip", () => {
  for (const tz of [
    "Australia/Brisbane",
    "Australia/Sydney",
    "Europe/London",
    "America/Los_Angeles",
    "Pacific/Auckland",
  ]) {
    it(`round-trips every half hour of a year in ${tz}`, () => {
      const start = Date.UTC(2026, 0, 1);
      for (let t = start; t < start + 366 * 24 * H; t += 30 * 60_000) {
        const d = new Date(t);
        const back = parseZonedLocalDateTime(zonedLocalInputValue(d, tz), tz);
        // A repeated hour maps back to its first occurrence, an hour earlier.
        expect([0, H]).toContain(t - back.getTime());
      }
    });
  }
  it("leaves a string with its own offset alone", () => {
    expect(
      iso(parseZonedLocalDateTime("2026-07-01T09:00:00Z", "Australia/Sydney"))
    ).toBe("2026-07-01T09:00:00.000Z");
  });
});

describe("day bounds", () => {
  it("are 24 hours in Brisbane", () => {
    const b = zonedDayBoundsForKey("2026-10-04", "Australia/Brisbane");
    expect(iso(b.start)).toBe("2026-10-03T14:00:00.000Z");
    expect(iso(b.end)).toBe("2026-10-04T14:00:00.000Z");
  });
  it("are 23 hours on the day Sydney's clocks go forward, 25 when they go back", () => {
    const f = zonedDayBoundsForKey("2026-10-04", "Australia/Sydney");
    expect(f.end.getTime() - f.start.getTime()).toBe(23 * H);
    const b = zonedDayBoundsForKey("2026-04-05", "Australia/Sydney");
    expect(b.end.getTime() - b.start.getTime()).toBe(25 * H);
  });
  it("name the right day in a zone behind UTC", () => {
    expect(
      zonedDateKey(new Date("2026-07-01T03:00:00Z"), "America/Los_Angeles")
    ).toBe("2026-06-30");
  });
});

describe("periods and ranges in a daylight-saving zone", () => {
  const now = new Date("2026-10-08T01:00:00Z"); // Thu 8 Oct, 12pm Sydney (AEDT)
  it("starts this week on Monday at midnight local", () => {
    expect(iso(zonedCalendarPeriod("week", now, "Australia/Sydney").from)).toBe(
      "2026-10-04T13:00:00.000Z"
    );
  });
  it("starts this month before the change at the old offset", () => {
    expect(
      iso(zonedCalendarPeriod("month", now, "Australia/Sydney").from)
    ).toBe("2026-09-30T14:00:00.000Z");
  });
  it("ends today at 23:59:59 local", () => {
    expect(iso(zonedRangeForDays(7, now, "Australia/Sydney").to)).toBe(
      "2026-10-08T12:59:59.000Z"
    );
    expect(
      iso(zonedExplicitRange("2026-10-01", "2026-10-08", "Australia/Sydney").to)
    ).toBe("2026-10-08T12:59:59.000Z");
  });
});

describe("addZonedMonths", () => {
  it("clamps to the month end", () => {
    expect(
      iso(addZonedMonths(new Date("2026-01-31T09:00:00Z"), 1, "Europe/London"))
    ).toBe("2026-02-28T09:00:00.000Z");
  });
});

/**
 * The Brisbane functions now delegate. These pin their results to what the
 * old flat +10 code gave, so Barkin' Beautiful sees no change.
 */
describe("Brisbane helpers are unchanged", () => {
  const plus10 = (d: Date) => new Date(d.getTime() + 10 * H);
  const instants = Array.from(
    { length: 200 },
    (_, i) => new Date(Date.UTC(2026, 0, 1) + i * 43_801_337)
  );
  it("date key and input value match the +10 arithmetic", () => {
    for (const d of instants) {
      expect(brisbaneDateKey(d)).toBe(plus10(d).toISOString().slice(0, 10));
      expect(brisbaneLocalInputValue(d)).toBe(
        plus10(d).toISOString().slice(0, 16)
      );
    }
  });
  it("parse matches the +10 arithmetic", () => {
    expect(iso(parseBrisbaneLocalDateTime("2026-09-03T10:30"))).toBe(
      "2026-09-03T00:30:00.000Z"
    );
    expect(iso(parseBrisbaneLocalDateTime("2026-01-01T00:00:00"))).toBe(
      "2025-12-31T14:00:00.000Z"
    );
  });
  it("day bounds, ranges and periods match", () => {
    expect(brisbaneDayBoundsForKey("2026-03-01")).toEqual({
      start: new Date("2026-02-28T14:00:00Z"),
      end: new Date("2026-03-01T14:00:00Z"),
    });
    expect(brisbaneDayBounds(new Date("2026-03-01T21:30:00Z")).start).toEqual(
      new Date("2026-03-01T14:00:00Z")
    );
    expect(brisbaneExplicitRange("2026-10-08", "2026-10-01")).toEqual({
      from: new Date("2026-09-30T14:00:00Z"),
      to: new Date("2026-10-08T13:59:59Z"),
    });
    const now = new Date("2026-10-08T01:00:00Z");
    expect(brisbaneRangeForDays(30, now)).toEqual({
      from: new Date("2026-09-07T14:00:00Z"),
      to: new Date("2026-10-08T13:59:59Z"),
    });
    expect(brisbaneCalendarPeriod("week", now).from).toEqual(
      new Date("2026-10-04T14:00:00Z")
    );
    expect(brisbaneCalendarPeriod("year", now).from).toEqual(
      new Date("2025-12-31T14:00:00Z")
    );
  });
});
