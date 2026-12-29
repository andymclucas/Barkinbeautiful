import { describe, expect, it } from "vitest";
import { describeBlockout, formatBlockoutTime } from "./blockoutDescription";

describe("formatBlockoutTime", () => {
  it("writes a 12-hour time", () => {
    expect(formatBlockoutTime("09:00")).toBe("9:00 am");
    expect(formatBlockoutTime("12:00")).toBe("12:00 pm");
    expect(formatBlockoutTime("15:00")).toBe("3:00 pm");
    expect(formatBlockoutTime("00:30")).toBe("12:30 am");
  });
  it("leaves anything it cannot read alone", () => {
    expect(formatBlockoutTime("soon")).toBe("soon");
    expect(formatBlockoutTime(null)).toBe("");
  });
});

describe("describeBlockout", () => {
  it("puts the reason first on the bar, so a narrow column still shows it", () => {
    const d = describeBlockout({
      isFullDay: false,
      startTime: "15:00",
      endTime: "17:00",
      reason: " Dr appointment ",
    });
    expect(d.barLabel).toBe("Dr appointment · 15:00–17:00");
    expect(d.reason).toBe("Dr appointment");
    expect(d.when).toBe("3:00 pm – 5:00 pm");
  });
  it("keeps the old wording when no reason was given", () => {
    expect(
      describeBlockout({
        isFullDay: false,
        startTime: "11:30",
        endTime: "17:00",
        reason: null,
      }).barLabel
    ).toBe("11:30–17:00 Blocked");
    expect(
      describeBlockout({
        isFullDay: true,
        startTime: null,
        endTime: null,
        reason: "  ",
      })
    ).toEqual({ reason: null, when: "All day", barLabel: "Day Off" });
  });
  it("a full day with a reason shows just the reason", () => {
    expect(
      describeBlockout({
        isFullDay: true,
        startTime: null,
        endTime: null,
        reason: "Annual leave",
      }).barLabel
    ).toBe("Annual leave");
  });
});
