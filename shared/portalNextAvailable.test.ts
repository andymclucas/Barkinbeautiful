import { describe, expect, it } from "vitest";
import { clearCandidatesOnDay, distinctDropOffs, firstPassingCandidate, NEXT_AVAILABLE_SEARCH_DAYS, searchDayKeys, type CandidateVerdict } from "./portalNextAvailable";

// Brisbane is UTC+10 all year, so 08:00 Brisbane is 22:00 UTC the day before.
const bne = (dateKey: string, hh: number, mm = 0) => {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, hh - 10, mm));
};

describe("searchDayKeys", () => {
  it("lists consecutive calendar days across a month end", () => {
    expect(searchDayKeys("2026-11-29", 4)).toEqual(["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02"]);
  });
});

describe("clearCandidatesOnDay", () => {
  const day = "2026-12-02"; // a Wednesday
  const early = new Date(Date.UTC(2026, 0, 1));

  it("offers nothing on a day the salon is closed", () => {
    expect(clearCandidatesOnDay({ dateKey: "2026-12-05", durationMinutes: 30, groomerIds: [1], bookingsByGroomer: new Map(), notBefore: early })).toEqual([]);
  });

  // Ticket 0147: the 30 minutes sit between drop-offs, so the next
  // drop-off is half an hour later even while the first dog is groomed.
  it("skips a drop-off at the same time as another and takes the next one 30 minutes on", () => {
    const booked = new Map([[1, [{ scheduledStart: bne(day, 8), scheduledEnd: bne(day, 9) }]]]);
    const [first] = clearCandidatesOnDay({ dateKey: day, durationMinutes: 30, groomerIds: [1], bookingsByGroomer: booked, notBefore: early });
    expect(first).toEqual({ scheduledStart: bne(day, 8, 30), staffId: 1 });
  });

  it("pairs a time with whichever groomer is clear then", () => {
    const booked = new Map([[1, [{ scheduledStart: bne(day, 8), scheduledEnd: bne(day, 12) }]]]);
    const [first] = clearCandidatesOnDay({ dateKey: day, durationMinutes: 30, groomerIds: [1, 2], bookingsByGroomer: booked, notBefore: early });
    expect(first).toEqual({ scheduledStart: bne(day, 8), staffId: 2 });
  });

  it("respects the notice period", () => {
    const [first] = clearCandidatesOnDay({ dateKey: day, durationMinutes: 30, groomerIds: [1], bookingsByGroomer: new Map(), notBefore: bne(day, 11) });
    expect(first.scheduledStart).toEqual(bne(day, 11));
  });
});

// Ticket 0195: a regular client was told nothing was free while the slot
// list offered 11am, because the search stopped after 12 candidates a day.
describe("firstPassingCandidate", () => {
  const day = "2027-02-10";
  const groomers = [1, 2, 3, 4, 5, 6];
  // Every time x every groomer, as clearCandidatesOnDay gives them.
  const times = [8, 8.5, 11, 11.5, 12];
  const candidates = times.flatMap((t) => groomers.map((staffId) => ({ scheduledStart: bne(day, Math.floor(t), (t % 1) * 60), staffId })));

  it("finds a time past the twelfth candidate", async () => {
    const free = { scheduledStart: bne(day, 11), staffId: 4 };
    const found = await firstPassingCandidate(candidates, async (c) =>
      ({ available: c.staffId === free.staffId && c.scheduledStart.getTime() === free.scheduledStart.getTime() }) as CandidateVerdict);
    expect(candidates.findIndex((c) => c === found)).toBeGreaterThan(12);
    expect(found).toEqual(free);
  });

  it("asks once per groomer ruled out for the day", async () => {
    const asked: number[] = [];
    const found = await firstPassingCandidate(candidates, async (c) => {
      asked.push(c.staffId);
      return c.staffId === 6 && c.scheduledStart.getTime() === bne(day, 11, 30).getTime()
        ? { available: true }
        : c.staffId === 6 ? { available: false } : { available: false, scope: "groomerDay" };
    });
    expect(found).toEqual({ scheduledStart: bne(day, 11, 30), staffId: 6 });
    expect(asked.filter((id) => id !== 6)).toEqual([1, 2, 3, 4, 5]);
  });

  it("stops the day at a refusal for everyone", async () => {
    let asked = 0;
    const found = await firstPassingCandidate(candidates, async () => (asked++, { available: false, scope: "day" }));
    expect(found).toBeNull();
    expect(asked).toBe(1);
  });

  it("gives null when nothing passes", async () => {
    expect(await firstPassingCandidate(candidates, async () => ({ available: false }))).toBeNull();
  });
});

describe("the search window", () => {
  it("reaches as far as the portal's 90-day date picker", () => {
    expect(NEXT_AVAILABLE_SEARCH_DAYS).toBe(90);
    expect(searchDayKeys("2026-12-26").at(-1)).toBe("2027-03-25");
  });
});

describe("distinctDropOffs", () => {
  it("keeps every drop-off time once, in order", () => {
    const day = "2027-02-25";
    const list = [8, 8, 11, 11, 12].map((h, i) => ({ scheduledStart: bne(day, h), staffId: i }));
    expect(distinctDropOffs(list)).toEqual([bne(day, 8), bne(day, 11), bne(day, 12)]);
  });
});
