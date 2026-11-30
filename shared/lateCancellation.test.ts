import { describe, expect, it } from "vitest";
import { isLateCancellation, lateCancellationFee, lateCancellationWarning } from "./lateCancellation";
import { daycareOverstay, daycareOverstayLabel } from "./daycareOverstay";

const start = new Date("2026-12-01T22:00:00Z"); // Wed 2 Dec, 8am Brisbane

describe("late cancellation (ticket 0109)", () => {
  it("is late inside 24 hours, and a no-show always", () => {
    expect(isLateCancellation({ scheduledStart: start, now: new Date("2026-12-01T00:00:00Z") })).toBe(true);
    expect(isLateCancellation({ scheduledStart: start, now: new Date("2026-11-30T21:00:00Z") })).toBe(false);
    expect(isLateCancellation({ scheduledStart: start, now: new Date("2026-11-20T00:00:00Z"), noShow: true })).toBe(true);
  });

  it("charges the full booked price of every dog, and nothing for a covered groom", () => {
    expect(lateCancellationFee(["95.00", "110.00"])).toBe("205.00");
    expect(lateCancellationFee(["0.00", null, ""])).toBeNull();
  });

  it("warns with the amount", () => {
    expect(lateCancellationWarning("95")).toContain("$95.00");
    expect(lateCancellationWarning(null)).toContain("full appointment fee");
  });
});

describe("daycare after the 4-hour session (ticket 0109)", () => {
  it("matches the agreement's example: 8am booking, collected 3pm = 3 hours, $30", () => {
    expect(daycareOverstay({ scheduledStart: start, pickedUpAt: new Date("2026-12-02T05:00:00Z"), dogs: 1 }))
      .toEqual({ hours: 3, dogs: 1, amount: "30.00" });
  });

  it("charges per dog and rounds part hours up after 15 minutes' grace", () => {
    expect(daycareOverstay({ scheduledStart: start, pickedUpAt: new Date("2026-12-02T02:40:00Z"), dogs: 2 }))
      .toEqual({ hours: 1, dogs: 2, amount: "20.00" });
    expect(daycareOverstay({ scheduledStart: start, pickedUpAt: new Date("2026-12-02T02:10:00Z"), dogs: 1 })).toBeNull();
  });

  it("offers nothing without a pickup time or inside the session", () => {
    expect(daycareOverstay({ scheduledStart: start, pickedUpAt: null, dogs: 1 })).toBeNull();
    expect(daycareOverstay({ scheduledStart: start, pickedUpAt: new Date("2026-12-02T01:00:00Z"), dogs: 1 })).toBeNull();
  });

  it("labels the line", () => {
    expect(daycareOverstayLabel({ hours: 3, dogs: 2, amount: "60.00" })).toBe("Daycare after the 4-hour session: 3 hours x 2 dogs");
  });
});
