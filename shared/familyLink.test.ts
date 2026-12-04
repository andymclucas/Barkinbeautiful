import { describe, expect, it } from "vitest";
import { planFamilyLink, strandedAfterUnlink } from "./familyLink";

describe("planFamilyLink (ticket 0146)", () => {
  it("creates a family when no chosen dog has one", () => {
    expect(planFamilyLink([{ id: 1, familyGroupId: null }, { id: 2, familyGroupId: undefined }])).toEqual({ keepGroupId: null, absorbGroupIds: [] });
  });

  it("joins a dog to the family the other is already in", () => {
    expect(planFamilyLink([{ id: 29, familyGroupId: null }, { id: 30, familyGroupId: 930009 }])).toEqual({ keepGroupId: 930009, absorbGroupIds: [] });
  });

  it("merges two families rather than leaving one behind", () => {
    // Billy alone in an old group, Chloe in the family with two others.
    expect(planFamilyLink([{ id: 29, familyGroupId: 450004 }, { id: 30, familyGroupId: 930009 }])).toEqual({ keepGroupId: 450004, absorbGroupIds: [930009] });
  });

  it("ignores the same group named twice", () => {
    expect(planFamilyLink([{ id: 1, familyGroupId: 7 }, { id: 2, familyGroupId: 7 }, { id: 3, familyGroupId: 3 }])).toEqual({ keepGroupId: 3, absorbGroupIds: [7] });
  });
});

describe("strandedAfterUnlink", () => {
  it("unlinks the last dog left", () => {
    expect(strandedAfterUnlink([{ id: 9 }])).toEqual([9]);
  });
  it("leaves a family of two or more alone", () => {
    expect(strandedAfterUnlink([{ id: 9 }, { id: 10 }])).toEqual([]);
    expect(strandedAfterUnlink([])).toEqual([]);
  });
});
