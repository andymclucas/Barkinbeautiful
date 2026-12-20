import { describe, expect, it } from "vitest";
import { alignToDropOff, collidesWithFamily, followOnFitsSalonDay, planFamilyPlacement, portalBookingDogs, portalBookingTotal, type FamilyPlacement, type PlacementCheck } from "./portalFamilyPlacement";

const dropOff = new Date("2026-12-18T22:00:00.000Z"); // 8am Brisbane
const dog = (petId: number, minutes = 120) => ({ petId, serviceType: "classic_groom", durationMinutes: minutes });

/** A diary where each groomer is either free or busy at the drop-off, and free afterwards. */
function diary(opts: { busyAtDropOff?: number[]; neverFree?: number[] } = {}): { check: PlacementCheck; calls: string[] } {
  const calls: string[] = [];
  const check: PlacementCheck = async ({ dog, staffId, scheduledStart, placed, followOn }) => {
    calls.push(`${dog.petId}@${staffId}${followOn ? "+" : ""}`);
    if (opts.neverFree?.includes(staffId)) return null;
    if (!followOn && opts.busyAtDropOff?.includes(staffId)) return null;
    const end = new Date(scheduledStart.getTime() + dog.durationMinutes * 60000);
    if (collidesWithFamily(placed, staffId, scheduledStart, end)) return null;
    return end;
  };
  return { check, calls };
}

describe("planFamilyPlacement (ticket 0111, whichever fits)", () => {
  it("puts two dogs with two different groomers at the same drop-off when both are free", async () => {
    const { check } = diary();
    const plan = await planFamilyPlacement({ dogs: [dog(1), dog(2)], dropOff, groomerIds: [10, 20], check });
    expect(plan?.map((p) => [p.petId, p.staffId, p.scheduledStart.toISOString()])).toEqual([
      [1, 10, dropOff.toISOString()],
      [2, 20, dropOff.toISOString()],
    ]);
  });

  it("follows on with the same groomer when nobody else is free at that time", async () => {
    const { check } = diary({ busyAtDropOff: [20] });
    const plan = await planFamilyPlacement({ dogs: [dog(1, 120), dog(2, 60)], dropOff, groomerIds: [10, 20], check });
    expect(plan).not.toBeNull();
    const [first, second] = plan as FamilyPlacement[];
    expect(first.staffId).toBe(10);
    expect(second.staffId).toBe(10);
    expect(second.scheduledStart.getTime()).toBe(first.scheduledEnd.getTime());
    expect(second.scheduledEnd.getTime() - second.scheduledStart.getTime()).toBe(60 * 60000);
  });

  it("follows on when the client chose one groomer", async () => {
    const { check } = diary();
    const plan = await planFamilyPlacement({ dogs: [dog(1), dog(2), dog(3, 30)], dropOff, groomerIds: [10], check });
    expect(plan?.map((p) => p.staffId)).toEqual([10, 10, 10]);
    expect(plan?.[2].scheduledStart.getTime()).toBe(plan?.[1].scheduledEnd.getTime());
  });

  it("is null when a dog fits nowhere", async () => {
    const { check } = diary({ neverFree: [10, 20] });
    expect(await planFamilyPlacement({ dogs: [dog(1), dog(2)], dropOff, groomerIds: [10, 20], check })).toBeNull();
  });

  it("is null when the first dog fits but the second cannot follow on", async () => {
    const check: PlacementCheck = async ({ dog, scheduledStart, followOn }) =>
      followOn || dog.petId === 2 ? null : new Date(scheduledStart.getTime() + dog.durationMinutes * 60000);
    expect(await planFamilyPlacement({ dogs: [dog(1), dog(2)], dropOff, groomerIds: [10], check })).toBeNull();
  });

  it("is a single-dog booking exactly as before for one dog", async () => {
    const { check, calls } = diary({ busyAtDropOff: [10] });
    const plan = await planFamilyPlacement({ dogs: [dog(1)], dropOff, groomerIds: [10, 20], check });
    expect(plan?.map((p) => p.staffId)).toEqual([20]);
    expect(calls).toEqual(["1@10", "1@20"]);
  });

  it("never asks a groomer already busy with the family at that time", async () => {
    const { check, calls } = diary({ busyAtDropOff: [20] });
    await planFamilyPlacement({ dogs: [dog(1), dog(2)], dropOff, groomerIds: [10, 20], check });
    expect(calls).toEqual(["1@10", "2@20", "2@10+"]);
  });

  it("is null with no dogs or no groomers", async () => {
    const { check } = diary();
    expect(await planFamilyPlacement({ dogs: [], dropOff, groomerIds: [10], check })).toBeNull();
    expect(await planFamilyPlacement({ dogs: [dog(1)], dropOff, groomerIds: [], check })).toBeNull();
  });
});

describe("portalBookingDogs", () => {
  it("reads the old single-dog shape, so an open page from before still books", () => {
    expect(portalBookingDogs({ petId: 5, serviceType: "fft" })).toEqual([{ petId: 5, serviceType: "fft" }]);
  });

  it("prefers the dogs list and drops a repeated dog", () => {
    expect(portalBookingDogs({ petId: 5, serviceType: "fft", dogs: [{ petId: 1, serviceType: "classic_groom" }, { petId: 1, serviceType: "fft" }, { petId: 2, serviceType: "fft" }] }))
      .toEqual([{ petId: 1, serviceType: "classic_groom" }, { petId: 2, serviceType: "fft" }]);
  });

  it("is empty when nothing usable was sent", () => {
    expect(portalBookingDogs({})).toEqual([]);
  });
});

describe("portalBookingTotal", () => {
  it("adds every dog and the extras", () => {
    expect(portalBookingTotal([{ price: "163.00", member: false }, { price: "88.00", member: false }], [{ price: "25.00" }])).toBe(276);
  });

  it("counts a member's covered groom as nothing", () => {
    expect(portalBookingTotal([{ price: "0.00", member: true }, { price: "88.00", member: false }], [])).toBe(88);
    expect(portalBookingTotal([{ price: null, member: true }], [])).toBe(0);
  });

  it("is null when any dog is priced on the day, or no dog is chosen", () => {
    expect(portalBookingTotal([{ price: "163.00", member: false }, { price: null, member: false }], [])).toBeNull();
    expect(portalBookingTotal([], [])).toBeNull();
  });
});

describe("followOnFitsSalonDay", () => {
  const close = 17 * 60;
  it("allows a follow-on that finishes by 5pm Brisbane", () => {
    // 1pm drop-off, ends 5:00pm Brisbane (07:00 UTC).
    expect(followOnFitsSalonDay(new Date("2026-12-18T03:00:00Z"), new Date("2026-12-18T07:00:00Z"), close)).toBe(true);
  });
  it("refuses one that runs past 5pm", () => {
    expect(followOnFitsSalonDay(new Date("2026-12-18T03:00:00Z"), new Date("2026-12-18T08:00:00Z"), close)).toBe(false);
  });
  it("refuses one that runs into the next day", () => {
    expect(followOnFitsSalonDay(new Date("2026-12-18T03:00:00Z"), new Date("2026-12-18T15:00:00Z"), close)).toBe(false);
  });
});

describe("alignToDropOff (Andy, 21/12/2026: make the times the same)", () => {
  const at = (h: number, m = 0) => new Date(Date.UTC(2027, 1, 17, h - 10, m));
  const dropOff = at(8, 30);
  const plan: FamilyPlacement[] = [
    { petId: 1, serviceType: "classic", staffId: 5, scheduledStart: at(8, 30), scheduledEnd: at(10, 30) },
    { petId: 2, serviceType: "classic", staffId: 5, scheduledStart: at(10, 30), scheduledEnd: at(12, 30) },
  ];

  it("starts every dog at the drop-off time", () => {
    const aligned = alignToDropOff(plan, dropOff);
    expect(aligned.map((p) => p.scheduledStart.getTime())).toEqual([dropOff.getTime(), dropOff.getTime()]);
  });

  it("keeps each dog's groomer and the follow-on's end, so that time stays held", () => {
    const aligned = alignToDropOff(plan, dropOff);
    expect(aligned.map((p) => p.staffId)).toEqual([5, 5]);
    expect(aligned[1].scheduledEnd.getTime()).toBe(at(12, 30).getTime());
    expect(aligned[0]).toBe(plan[0]);
  });
});
