import { describe, expect, it } from "vitest";
import { groomerOffersOnlineService, groomersByStart, groomersToSearch, shareAmongGroomers } from "./onlineNextAvailable";

describe("groomerOffersOnlineService", () => {
  it("treats no list, an empty list and unreadable JSON as no restriction", () => {
    expect(groomerOffersOnlineService(null, "classic_groom")).toBe(true);
    expect(groomerOffersOnlineService("", "classic_groom")).toBe(true);
    expect(groomerOffersOnlineService("[]", "classic_groom")).toBe(true);
    expect(groomerOffersOnlineService("not json", "classic_groom")).toBe(true);
    expect(groomerOffersOnlineService('{"a":1}', "classic_groom")).toBe(true);
  });

  it("allows only the listed services once a list is set", () => {
    const services = JSON.stringify(["classic_groom", "styled_groom"]);
    expect(groomerOffersOnlineService(services, "styled_groom")).toBe(true);
    expect(groomerOffersOnlineService(services, "bath_only")).toBe(false);
  });
});

describe("groomersToSearch", () => {
  const groomers = [
    { id: 1, services: null },
    { id: 2, services: JSON.stringify(["bath_only"]) },
    { id: 3, services: JSON.stringify(["classic_groom"]) },
  ];

  it("searches everyone who takes the service when no groomer is chosen", () => {
    expect(groomersToSearch(groomers, "classic_groom", null)).toEqual([1, 3]);
    expect(groomersToSearch(groomers, "bath_only", undefined)).toEqual([1, 2]);
  });

  it("searches only the chosen groomer", () => {
    expect(groomersToSearch(groomers, "classic_groom", 3)).toEqual([3]);
  });

  it("searches nobody when the chosen groomer does not take the service", () => {
    expect(groomersToSearch(groomers, "classic_groom", 2)).toEqual([]);
  });

  it("searches nobody for a groomer who is not on the online list", () => {
    expect(groomersToSearch(groomers, "classic_groom", 99)).toEqual([]);
  });
});

describe("groomersByStart", () => {
  const at = (h: number) => new Date(Date.UTC(2026, 11, 8, h));

  it("lists each time once, earliest first, with its groomers in the order given", () => {
    const grouped = groomersByStart([
      { scheduledStart: at(3), staffId: 2 },
      { scheduledStart: at(1), staffId: 1 },
      { scheduledStart: at(1), staffId: 3 },
      { scheduledStart: at(3), staffId: 1 },
    ]);
    expect(grouped).toEqual([
      { scheduledStart: at(1), staffIds: [1, 3] },
      { scheduledStart: at(3), staffIds: [2, 1] },
    ]);
  });

  it("does not repeat a groomer at the same time, and copes with nothing", () => {
    expect(groomersByStart([{ scheduledStart: at(1), staffId: 1 }, { scheduledStart: at(1), staffId: 1 }])).toEqual([{ scheduledStart: at(1), staffIds: [1] }]);
    expect(groomersByStart([])).toEqual([]);
  });
});

describe("shareAmongGroomers", () => {
  const all = [6, 5, 3, 2, 4]; // Ash, Brooke, Charlie, Megs, Zee: the page's order
  const halfHour = (n: number) => new Date(n * 1_800_000);
  const none = new Map<number, number>();

  it("puts the groomer with the fewest dogs that day first", () => {
    const counts = new Map([[6, 4], [5, 1], [3, 2]]);
    expect(shareAmongGroomers({ staffIds: [6, 5, 3], scheduledStart: halfHour(0), allGroomerIds: all, dayBookingCounts: counts })).toEqual([5, 3, 6]);
  });

  it("counts a groomer with no bookings as the lightest", () => {
    const counts = new Map([[6, 1], [5, 1]]);
    expect(shareAmongGroomers({ staffIds: [6, 5, 4], scheduledStart: halfHour(0), allGroomerIds: all, dayBookingCounts: counts })[0]).toBe(4);
  });

  it("gives every groomer first call in turn when the day is level", () => {
    const first = [0, 1, 2, 3, 4].map((n) => shareAmongGroomers({ staffIds: all, scheduledStart: halfHour(1000 + n), allGroomerIds: all, dayBookingCounts: none })[0]);
    expect([...first].sort()).toEqual([...all].sort());
    expect(new Set(first).size).toBe(5);
  });

  it("gives the same answer for the same time, so the list and the button agree", () => {
    const input = { staffIds: [4, 2, 6], scheduledStart: halfHour(987_654), allGroomerIds: all, dayBookingCounts: none };
    expect(shareAmongGroomers(input)).toEqual(shareAmongGroomers({ ...input, staffIds: [6, 4, 2] }));
  });

  it("does not hand Ash every first time of the day across a fortnight", () => {
    // 8:00 am Brisbane on eight consecutive open days, nobody booked.
    const days = [8, 9, 10, 11, 15, 16, 17, 18].map((d) => new Date(Date.UTC(2026, 11, d - 1, 22)));
    const first = days.map((scheduledStart) => shareAmongGroomers({ staffIds: all, scheduledStart, allGroomerIds: all, dayBookingCounts: none })[0]);
    expect(new Set(first).size).toBeGreaterThanOrEqual(4);
    expect(first.filter((id) => id === 6).length).toBeLessThanOrEqual(2);
  });

  it("copes with a groomer outside the rotation and with nobody free", () => {
    expect(shareAmongGroomers({ staffIds: [99, 5], scheduledStart: halfHour(3), allGroomerIds: all, dayBookingCounts: none })).toEqual([5, 99]);
    expect(shareAmongGroomers({ staffIds: [], scheduledStart: halfHour(3), allGroomerIds: all, dayBookingCounts: none })).toEqual([]);
  });
});
