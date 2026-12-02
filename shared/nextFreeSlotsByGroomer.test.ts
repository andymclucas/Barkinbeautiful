import { describe, expect, it } from "vitest";
import { groomerList, nextFreeSlotsByGroomer, type DayAvailability } from "./nextAvailableSlot";

const day = (dateKey: string, busy: Array<[number, number]> = [], extra: Partial<DayAvailability> = {}): DayAvailability => ({
  dateKey, booked: 0, capacity: 6,
  busy: busy.map(([startMinutes, endMinutes]) => ({ startMinutes, endMinutes, kind: "appointment" as const, label: "A dog" })),
  ...extra,
});
const opts = { durationMinutes: 60, slotStartsFor: () => [450, 480, 510] };

describe("nextFreeSlotsByGroomer", () => {
  it("offers 7.30 only when someone's own diary is free then, and names them (Lauren, 03/12/2026)", () => {
    const slots = nextFreeSlotsByGroomer([
      { staffId: 1, days: [day("2026-12-03", [[450, 540]])] },
      { staffId: 2, days: [day("2026-12-03", [[420, 480]])] },
    ], opts);
    // 7.30: both busy. 8: groomer 2 only. 8.30: groomer 2 only.
    expect(slots.map((s) => [s.startMinutes, s.staffIds])).toEqual([[480, [2]], [510, [2]]]);
  });

  it("lists every groomer free at a time, in the order given, without choosing one", () => {
    const [first] = nextFreeSlotsByGroomer([
      { staffId: 4, days: [day("2026-12-03")] },
      { staffId: 3, days: [day("2026-12-03")] },
    ], opts);
    expect(first).toMatchObject({ dateKey: "2026-12-03", startMinutes: 450, daysAhead: 0, staffIds: [4, 3] });
  });

  it("skips a groomer on leave or full that day, and keeps two a day across later days", () => {
    const slots = nextFreeSlotsByGroomer([
      { staffId: 1, days: [day("2026-12-03", [], { closed: true }), day("2026-12-04")] },
      { staffId: 2, days: [day("2026-12-03", [], { booked: 6 }), day("2026-12-04")] },
    ], opts, 5);
    expect(slots.map((s) => [s.dateKey, s.startMinutes, s.daysAhead])).toEqual([["2026-12-04", 450, 1], ["2026-12-04", 480, 1]]);
  });
});

describe("nextFreeSlotsByGroomer with a groomer's own hours (ticket 0127)", () => {
  it("never offers a groomer a time outside their hours", () => {
    const slots = nextFreeSlotsByGroomer([
      { staffId: 1, days: [day("2026-12-03")], takesStart: (m) => m >= 480 },
      { staffId: 2, days: [day("2026-12-03", [[450, 600]])] },
    ], opts);
    expect(slots.map((s) => [s.startMinutes, s.staffIds])).toEqual([[480, [1]], [510, [1]]]);
  });
});

describe("groomerList", () => {
  it("reads out one, two or three names", () => {
    expect(groomerList(["Megs"])).toBe("Megs");
    expect(groomerList(["Megs", "Zee"])).toBe("Megs or Zee");
    expect(groomerList(["Ash", "Megs", "Zee"])).toBe("Ash, Megs or Zee");
  });
});
