import { describe, expect, it } from "vitest";
import {
  clipCapacityOn, describeWeekdayCapacity, parseWeekdayCapacity,
  serializeWeekdayCapacity, weekdayOf, withClipCapacityOn,
} from "../shared/weekdayClipCapacity";
import { dayCapacity } from "../shared/dayCapacity";

describe("weekday clip capacity (fix desk 0179)", () => {
  const groomer = { id: 1, name: "G", dailyClipCapacity: 8, clipCapacityByWeekday: '{"thu":6}' };

  it("knows the weekday of a Brisbane date key", () => {
    expect(weekdayOf("2026-12-17")).toBe("thu");
    expect(weekdayOf("2026-12-21")).toBe("mon");
    expect(weekdayOf("2026-12-20")).toBe("sun");
  });

  it("uses the Thursday limit on a Thursday and the usual one otherwise", () => {
    expect(clipCapacityOn(groomer, "2026-12-17")).toBe(6);
    expect(clipCapacityOn(groomer, "2026-12-16")).toBe(8);
  });

  it("leaves a groomer who does not clip as not clipping", () => {
    expect(clipCapacityOn({ dailyClipCapacity: null, clipCapacityByWeekday: '{"thu":6}' }, "2026-12-17")).toBeNull();
  });

  it("ignores a weekday of zero: a day off is time off", () => {
    expect(clipCapacityOn({ dailyClipCapacity: 8, clipCapacityByWeekday: '{"fri":0}' }, "2026-12-18")).toBe(8);
  });

  it("ignores rubbish in the column rather than failing", () => {
    expect(parseWeekdayCapacity("not json")).toEqual({});
    expect(parseWeekdayCapacity('{"thu":-1,"xyz":3,"fri":"4","tue":5}')).toEqual({ tue: 5 });
    expect(clipCapacityOn({ dailyClipCapacity: 8, clipCapacityByWeekday: "[1,2]" }, "2026-12-17")).toBe(8);
  });

  it("stores only the days that differ, and null for none", () => {
    expect(serializeWeekdayCapacity({ thu: 6 })).toBe('{"thu":6}');
    expect(serializeWeekdayCapacity({})).toBeNull();
    expect(serializeWeekdayCapacity({ mon: 3, thu: 6 })).toBe('{"mon":3,"thu":6}');
  });

  it("describes the days for the staff list", () => {
    expect(describeWeekdayCapacity('{"thu":6,"mon":3}')).toBe("Mon 3, Thu 6");
    expect(describeWeekdayCapacity(null)).toBe("");
  });

  it("makes a Thursday read full at six in the day's capacity", () => {
    const six = Array.from({ length: 6 }, () => ({ staffId: 1 }));
    expect(dayCapacity(six, [withClipCapacityOn(groomer, "2026-12-17")]).hasRoom).toBe(false);
    expect(dayCapacity(six, [withClipCapacityOn(groomer, "2026-12-16")]).hasRoom).toBe(true);
  });
});
