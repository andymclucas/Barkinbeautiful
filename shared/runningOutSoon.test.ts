import { describe, expect, it } from "vitest";
import { brisbaneDateKey } from "./localDateTime";
import { lastBookingByPet, runningOutSoon } from "./runningOutSoon";

describe("lastBookingByPet", () => {
  it("keeps each dog's latest booking and counts them", () => {
    const last = lastBookingByPet([
      { petId: 1, appointmentId: 10, scheduledStart: "2026-12-16T23:00:00Z" },
      {
        petId: 1,
        appointmentId: 11,
        scheduledStart: "2027-01-13T23:00:00Z",
        recurringGroupId: "g",
      },
      { petId: 2, appointmentId: 20, scheduledStart: "2026-12-20T23:00:00Z" },
    ]);
    expect(last.get(1)).toMatchObject({
      appointmentId: 11,
      futureCount: 2,
      inSeries: true,
    });
    expect(last.get(2)).toMatchObject({
      appointmentId: 20,
      futureCount: 1,
      inSeries: false,
    });
  });
});

describe("runningOutSoon", () => {
  const base = {
    todayKey: "2026-12-09",
    windowWeeks: 6,
    toDayKey: brisbaneDateKey,
  };
  const run = (
    bookings: Parameters<typeof lastBookingByPet>[0],
    gaps: [number, number | null][] = [],
    members: number[] = []
  ) =>
    runningOutSoon({
      ...base,
      lastByPet: lastBookingByPet(bookings),
      usualGapByPet: new Map(gaps),
      memberPetIds: new Set(members),
    });

  it("lists the end of an imported run: booked in August for December", () => {
    const rows = run(
      [
        {
          petId: 1,
          appointmentId: 11,
          scheduledStart: "2027-01-13T23:00:00Z",
          createdAt: "2026-08-02T00:00:00Z",
        },
      ],
      [[1, 6]]
    );
    expect(rows).toMatchObject([
      { petId: 1, appointmentId: 11, lastDayKey: "2027-01-14", daysLeft: 36 },
    ]);
  });

  it("leaves out a client who rebooked at their last visit, one gap ahead", () => {
    // Six-weekly dog, next visit booked at the last one.
    const rows = run(
      [
        {
          petId: 2,
          appointmentId: 21,
          scheduledStart: "2026-12-16T23:00:00Z",
          createdAt: "2026-11-05T00:00:00Z",
        },
      ],
      [[2, 6]]
    );
    expect(rows).toEqual([]);
  });

  it("leaves out a casual one-off booked a week ahead", () => {
    const rows = run([
      {
        petId: 3,
        appointmentId: 31,
        scheduledStart: "2026-12-16T23:00:00Z",
        createdAt: "2026-12-08T00:00:00Z",
      },
    ]);
    expect(rows).toEqual([]);
  });

  it("always lists members and Groomigo repeat series, soonest first, members ahead on a tie", () => {
    const rows = run(
      [
        {
          petId: 4,
          appointmentId: 41,
          scheduledStart: "2026-12-16T23:00:00Z",
          createdAt: "2026-12-08T00:00:00Z",
          recurringGroupId: "g",
        },
        {
          petId: 5,
          appointmentId: 51,
          scheduledStart: "2026-12-16T23:00:00Z",
          createdAt: "2026-12-08T00:00:00Z",
        },
      ],
      [],
      [5]
    );
    expect(rows.map(r => r.petId)).toEqual([5, 4]);
  });

  it("ignores runs ending after the window, and widens with it", () => {
    const bookings = [
      {
        petId: 6,
        appointmentId: 61,
        scheduledStart: "2027-03-01T23:00:00Z",
        createdAt: "2026-08-02T00:00:00Z",
      },
    ];
    expect(run(bookings)).toEqual([]);
    expect(
      runningOutSoon({
        ...base,
        windowWeeks: 12,
        lastByPet: lastBookingByPet(bookings),
        usualGapByPet: new Map(),
        memberPetIds: new Set(),
      }).map(r => r.petId)
    ).toEqual([6]);
  });
});
