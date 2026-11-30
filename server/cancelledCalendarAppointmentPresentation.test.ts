import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("cancelled appointment calendar visibility", () => {
  const calendarSource = readFileSync(new URL("../client/src/pages/Calendar.tsx", import.meta.url), "utf8");

  it("keeps a cancelled booking at its existing scheduled time rather than rescheduling it during status save", () => {

    // Every dog's reschedule, the first dog's and its siblings', comes from
    // one call behind that guard (shared/familyGroomerSave.ts), so a
    // cancelled booking moves none of them. Counted, so a second call
    // site outside the guard fails here.
    expect(calendarSource.match(/familyRescheduleCalls\(/g)).toHaveLength(1);
    expect(calendarSource).toMatch(/const rescheduleCalls = keepOriginalCancelledSchedule \? \[\] : familyRescheduleCalls\(/);
    expect(calendarSource).toContain("Cancelled appointments stay at their original booked time for historical tracking.");
  });

  it("still marks a cancelled card clearly and refuses to let it be dragged", () => {


    expect(calendarSource).toContain("draggable={canDrag}");
    // Still labelled and struck through - it must remain identifiable.
    expect(calendarSource).toMatch(/>Cancelled<\/div>/);
    expect(calendarSource).toContain("line-through");
  });

  it("makes a cancelled card recede rather than dominate the board", () => {
    // Cancelled bookings used to be the loudest thing on the calendar: a red
    // wash, a red 4px spine, a red shadow and a white-on-red badge, so a dog
    // who was NOT coming drew more attention than the ones who were. They are
    // now faded and neutral. Asserted as the absence of the red treatment plus
    // the presence of the fade, rather than one exact gradient string.
    expect(calendarSource).toContain("opacity: isCancelled ? 0.45 : 1");
    // A 1px dashed outline since the soft tinted look (30/11/2026); was a 3px dashed left edge.
    expect(calendarSource).toContain('isCancelled ? "1px dashed #cbd5e1"');
    expect(calendarSource).not.toContain("bg-red-700 px-1.5 py-0.5 text-[9px] font-black uppercase");
    expect(calendarSource).not.toContain("decoration-red-700");
    expect(calendarSource).not.toContain('linear-gradient(135deg, #fee2e2 0%, #fff7f7 180%)');
  });
});
