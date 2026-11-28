import { describe, expect, it } from "vitest";
import { isUnknownBreed, onlineBookingPetFill } from "./onlineBookingPetDetails";

describe("onlineBookingPetFill (ticket 0103)", () => {
  it("fills MoeGo's Unknown Dog and a missing weight from the booking", () => {
    expect(onlineBookingPetFill({ breed: "Unknown Dog", weightKg: null }, { breed: "Cavoodle", weightKg: 9.5 })).toEqual({
      breed: "Cavoodle",
      weightKg: "9.5",
      weight: "9.5",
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
    expect(onlineBookingPetFill({ breed: null, weightKg: "0.00" }, { breed: "", weightKg: 14 })).toEqual({ weightKg: "14", weight: "14" });
  });

  it("knows the placeholders", () => {
    expect(isUnknownBreed("Unknown Dog")).toBe(true);
    expect(isUnknownBreed(undefined)).toBe(true);
    expect(isUnknownBreed("Shih Tzu")).toBe(false);
  });
});
