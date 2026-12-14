import { describe, expect, it } from "vitest";
import { isDateKey, isNewClient, refusedAsNewClient, upcomingClosedDates } from "../shared/newClientClosedDates";

describe("days closed to new clients (ticket 0166)", () => {
  it("a client with no completed groom is new", () => {
    expect(isNewClient(0)).toBe(true);
    expect(isNewClient(null)).toBe(true);
    expect(isNewClient(3)).toBe(false);
  });

  it("refuses a new client on a closed day only", () => {
    const closedDates = ["2026-12-22", "2026-12-23"];
    expect(refusedAsNewClient({ dateKey: "2026-12-22", closedDates, completedGrooms: 0 })).toBe(true);
    expect(refusedAsNewClient({ dateKey: "2026-12-22", closedDates, completedGrooms: 5 })).toBe(false);
    expect(refusedAsNewClient({ dateKey: "2026-12-18", closedDates, completedGrooms: 0 })).toBe(false);
  });

  it("checks a real calendar date", () => {
    expect(isDateKey("2026-12-22")).toBe(true);
    expect(isDateKey("2026-02-30")).toBe(false);
    expect(isDateKey("22/12/2026")).toBe(false);
  });

  it("lists closed days from today on, once each, in order", () => {
    expect(upcomingClosedDates(["2026-12-23", "2026-12-01", "2026-12-22", "2026-12-23"], "2026-12-14"))
      .toEqual(["2026-12-22", "2026-12-23"]);
  });
});
