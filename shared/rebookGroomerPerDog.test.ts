import { describe, expect, it } from "vitest";
import { rebookGroomerChoices, rebookGroomerFor, rebookGroomerIds } from "./rebookSlots";

describe("rebook groomer per dog (ticket 0131)", () => {
  const dogs = [{ petId: 1, staffId: 3 }, { petId: 2, staffId: 3 }];

  it("keeps each dog's own groomer until staff change one", () => {
    expect(rebookGroomerFor(dogs, {})).toEqual(dogs);
    expect(rebookGroomerFor(dogs, { 2: 5 })).toEqual([{ petId: 1, staffId: 3 }, { petId: 2, staffId: 5 }]);
  });

  it("checks free times against every groomer the visit uses, once each", () => {
    expect(rebookGroomerIds(rebookGroomerFor(dogs, { 2: 5 }))).toEqual([3, 5]);
    expect(rebookGroomerIds(dogs)).toEqual([3]);
    expect(rebookGroomerIds([{ staffId: null }])).toEqual([]);
  });

  it("offers only people who take clips", () => {
    const list = [{ id: 3, dailyClipCapacity: 8 }, { id: 7, dailyClipCapacity: null }, { id: 9, dailyClipCapacity: 0 }];
    expect(rebookGroomerChoices(list).map((s) => s.id)).toEqual([3]);
  });
});
