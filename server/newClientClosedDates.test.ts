import { describe, expect, it } from "vitest";
import { asClosedTo, closedDayRefusal, isDateKey, isNewClient, refusedAsNewClient, upcomingClosedDates, upcomingClosedDays } from "../shared/newClientClosedDates";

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

describe("days closed to everyone online (22/12/2026)", () => {
  const days = [
    { date: "2027-01-05", closedTo: "everyone" as const },
    { date: "2027-01-06", closedTo: "new_clients" as const },
  ];

  it("refuses every client on a day closed to everyone", () => {
    expect(closedDayRefusal({ dateKey: "2027-01-05", days, completedGrooms: 0 })).toBe("everyone");
    expect(closedDayRefusal({ dateKey: "2027-01-05", days, completedGrooms: 12 })).toBe("everyone");
  });

  it("keeps a new-client day for regulars", () => {
    expect(closedDayRefusal({ dateKey: "2027-01-06", days, completedGrooms: 0 })).toBe("new_client");
    expect(closedDayRefusal({ dateKey: "2027-01-06", days, completedGrooms: 3 })).toBeNull();
  });

  it("leaves an open day open", () => {
    expect(closedDayRefusal({ dateKey: "2027-01-07", days, completedGrooms: 0 })).toBeNull();
  });

  it("reads anything but everyone as a new-client day", () => {
    expect(asClosedTo("everyone")).toBe("everyone");
    expect(asClosedTo("new_clients")).toBe("new_clients");
    expect(asClosedTo(null)).toBe("new_clients");
  });

  it("lists upcoming closed days in order, each once", () => {
    expect(upcomingClosedDays([
      { date: "2027-01-06", closedTo: "new_clients" },
      { date: "2026-12-01", closedTo: "everyone" },
      { date: "2027-01-05", closedTo: "everyone" },
    ], "2026-12-22")).toEqual([
      { date: "2027-01-05", closedTo: "everyone" },
      { date: "2027-01-06", closedTo: "new_clients" },
    ]);
  });
});
