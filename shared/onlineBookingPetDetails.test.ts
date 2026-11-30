import { describe, expect, it } from "vitest";
import { isUnknownBreed, onlineBookingClientFill, onlineBookingNewPetWeight, onlineBookingPetFill } from "./onlineBookingPetDetails";

describe("onlineBookingPetFill (ticket 0103)", () => {
  it("fills MoeGo's Unknown Dog and a missing weight from the booking", () => {
    expect(onlineBookingPetFill({ breed: "Unknown Dog", weightKg: null }, { breed: "Cavoodle", weightKg: 9.5 })).toEqual({
      breed: "Cavoodle",
      weightKg: "9.5",
      weight: "9.5",
      sizeBand: "small",
      sizeBandSource: "weighed",
    });
  });

  it("fills a blank breed", () => {
    expect(onlineBookingPetFill({ breed: "", weightKg: "12.00" }, { breed: " Kelpie ", weightKg: 20 })).toEqual({ breed: "Kelpie" });
  });

  it("never overwrites what the salon recorded", () => {
    expect(onlineBookingPetFill({ breed: "Poodle", weightKg: "8.00" }, { breed: "Labrador", weightKg: 30 })).toEqual({});
  });

  it("treats a zero weight as missing, and writes nothing unknown", () => {
    expect(onlineBookingPetFill({ breed: null, weightKg: "0.00" }, { breed: "unknown", weightKg: 0 })).toEqual({});
    expect(onlineBookingPetFill({ breed: null, weightKg: "0.00" }, { breed: "", weightKg: 14 })).toEqual({ weightKg: "14", weight: "14", sizeBand: "medium", sizeBandSource: "weighed" });
  });

  it("knows the placeholders", () => {
    expect(isUnknownBreed("Unknown Dog")).toBe(true);
    expect(isUnknownBreed(undefined)).toBe(true);
    expect(isUnknownBreed("Shih Tzu")).toBe(false);
  });
});

describe("onlineBookingClientFill and the dog's age (ticket 0104)", () => {
  it("fills a blank address and never overwrites one", () => {
    expect(onlineBookingClientFill({ address: null }, { address: " 1 Main St " })).toEqual({ address: "1 Main St" });
    expect(onlineBookingClientFill({ address: "2 Old Rd" }, { address: "1 Main St" })).toEqual({});
    expect(onlineBookingClientFill({ address: "" }, { address: "  " })).toEqual({});
  });

  it("fills a missing date of birth only", () => {
    const dob = new Date("2023-05-01T00:00:00Z");
    expect(onlineBookingPetFill({ breed: "Poodle", weightKg: "8", dateOfBirth: null }, { breed: "Poodle", weightKg: 8, dateOfBirth: dob })).toEqual({ dateOfBirth: dob });
    expect(onlineBookingPetFill({ breed: "Poodle", weightKg: "8", dateOfBirth: new Date("2020-01-01") }, { breed: "Poodle", weightKg: 8, dateOfBirth: dob })).toEqual({});
  });
});

describe("size band from the online weight (ticket 0112)", () => {
  it("gives a new online dog the band its weight falls in, as a weighed size", () => {
    expect(onlineBookingNewPetWeight(8)).toEqual({ weightKg: "8.0", weight: "8.0", sizeBand: "small", sizeBandSource: "weighed" });
    expect(onlineBookingNewPetWeight(40).sizeBand).toBe("giant");
  });

  it("writes no band when no weight was given", () => {
    expect(onlineBookingNewPetWeight(undefined)).toEqual({ weightKg: null, weight: null });
    expect(onlineBookingNewPetWeight(0)).toEqual({ weightKg: null, weight: null });
  });

  it("fills a missing band along with a missing weight on a dog already on file", () => {
    const fill = onlineBookingPetFill({ breed: "Cavoodle", weightKg: null, sizeBand: null }, { breed: "Cavoodle", weightKg: 8 });
    expect(fill.sizeBand).toBe("small");
    expect(fill.sizeBandSource).toBe("weighed");
  });

  it("never replaces a band the salon already set", () => {
    const fill = onlineBookingPetFill({ breed: "Cavoodle", weightKg: null, sizeBand: "medium" }, { breed: "Cavoodle", weightKg: 8 });
    expect(fill.weightKg).toBe("8");
    expect(fill.sizeBand).toBeUndefined();
  });
});
