import { describe, expect, it } from "vitest";
import { brisbaneDateKey } from "./localDateTime";
import {
  bookingsByDay,
  dayKeyToLocalDate,
  localDateToDayKey,
  openingMonth,
} from "./bookingCalendarDays";

describe("bookingsByDay", () => {
  it("keys an early-morning booking by the salon's day, not UTC's", () => {
    // 7:30am Brisbane on 17 Dec is 21:30 UTC on 16 Dec.
    const days = bookingsByDay(
      [{ id: 1, scheduledStart: "2026-12-16T21:30:00.000Z" }],
      brisbaneDateKey
    );
    expect([...days.keys()]).toEqual(["2026-12-17"]);
  });

  it("puts two dogs booked the same morning on one day", () => {
    const days = bookingsByDay(
      [
        { id: 1, scheduledStart: "2026-12-21T23:30:00.000Z" },
        { id: 2, scheduledStart: "2026-12-21T23:30:00.000Z" },
        { id: 3, scheduledStart: "2027-01-13T23:00:00.000Z" },
      ],
      brisbaneDateKey
    );
    expect(days.get("2026-12-22")?.map(b => b.id)).toEqual([1, 2]);
    expect(days.get("2027-01-14")?.map(b => b.id)).toEqual([3]);
  });
});

describe("openingMonth", () => {
  it("opens on the first booking in the list", () => {
    expect(
      openingMonth(
        [{ id: 1, scheduledStart: "2026-12-16T23:00:00.000Z" }],
        brisbaneDateKey,
        "2026-11-01"
      )
    ).toBe("2026-12");
  });

  it("opens on this month when there are no bookings", () => {
    expect(openingMonth([], brisbaneDateKey, "2026-12-09")).toBe("2026-12");
  });
});

describe("day keys and local dates", () => {
  it("round-trips", () => {
    expect(localDateToDayKey(dayKeyToLocalDate("2027-01-05"))).toBe(
      "2027-01-05"
    );
  });
});
