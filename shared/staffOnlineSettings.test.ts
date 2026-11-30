import { describe, expect, it } from "vitest";
import { onOnlineRoster, staffOnlineForm, staffOnlineUpdate } from "./staffOnlineSettings";

describe("staff online booking settings (Staff page, 30/11/2026)", () => {
  it("lists active groomers, bathers, owners and managers, not receptionists or past staff", () => {
    expect(onOnlineRoster({ role: "groomer", isActive: true })).toBe(true);
    expect(onOnlineRoster({ role: "bather", isActive: true })).toBe(true);
    expect(onOnlineRoster({ role: "owner", isActive: true })).toBe(true);
    expect(onOnlineRoster({ role: "receptionist", isActive: true })).toBe(false);
    expect(onOnlineRoster({ role: "groomer", isActive: false })).toBe(false);
  });

  it("reads a staff row into the form", () => {
    expect(staffOnlineForm({
      onlineBookable: true,
      onlineServices: '["classic_groom","bath_only","nonsense"]',
      onlineMaxDogsPerSlot: 2,
      onlineMaxDogsPerDay: 2,
      onlineMaxWeightKg: 16,
      onlineStartTimes: '["11:00","12:30"]',
    })).toEqual({ bookable: true, services: ["classic_groom", "bath_only"], perSlot: "2", perDay: "2", maxWeightKg: "16", startTimes: "11:00, 12:30" });
  });

  it("treats empty or broken settings as no limits", () => {
    expect(staffOnlineForm({ onlineBookable: null, onlineServices: "not json", onlineMaxDogsPerSlot: null, onlineMaxDogsPerDay: null, onlineMaxWeightKg: null, onlineStartTimes: null }))
      .toEqual({ bookable: false, services: [], perSlot: "1", perDay: "0", maxWeightKg: "", startTimes: "" });
  });

  it("writes back clamped values the server accepts", () => {
    expect(staffOnlineUpdate({ bookable: false, services: ["deshed"], perSlot: "40", perDay: "-3", maxWeightKg: "200", startTimes: "11:00, , 13:00" })).toEqual({
      onlineBookable: false,
      onlineServices: '["deshed"]',
      onlineMaxDogsPerSlot: 10,
      onlineMaxDogsPerDay: 0,
      onlineMaxWeightKg: 80,
      onlineStartTimes: ["11:00", "13:00"],
    });
    expect(staffOnlineUpdate({ bookable: true, services: [], perSlot: "", perDay: "", maxWeightKg: " ", startTimes: "" }).onlineMaxWeightKg).toBeNull();
  });
});
