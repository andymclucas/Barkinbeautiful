import { describe, expect, it } from "vitest";
import { rebookPromptAtCheckout } from "../shared/rebookPrompt";
import { nextVisitStatus } from "./rebookPrompt";

describe("rebookPromptAtCheckout (fix desk 0176)", () => {
  it("asks for a client with no membership and nothing in the diary", () => {
    expect(rebookPromptAtCheckout({ isMember: false, nextBookingStart: null })).toEqual({ show: true });
  });

  it("leaves members alone: their plan books them", () => {
    expect(rebookPromptAtCheckout({ isMember: true, nextBookingStart: null })).toEqual({ show: false, why: "member" });
  });

  it("leaves a client who is already booked alone", () => {
    expect(rebookPromptAtCheckout({ isMember: false, nextBookingStart: "2027-02-10T23:00:00.000Z" }))
      .toEqual({ show: false, why: "already_booked" });
  });

  it("says member before already booked, so the reason is the stronger one", () => {
    expect(rebookPromptAtCheckout({ isMember: true, nextBookingStart: new Date() })).toEqual({ show: false, why: "member" });
  });
});


/** A database that answers each select, in order, with the rows given. */
function fakeDb(results: unknown[][]) {
  const queue = [...results];
  return {
    select() {
      const rows = queue.shift() ?? [];
      const chain: any = {
        from: () => chain, where: () => chain, orderBy: () => chain, limit: () => chain,
        then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
          Promise.resolve(rows).then(resolve, reject),
      };
      return chain;
    },
  };
}

describe("nextVisitStatus (fix desk 0176)", () => {
  const now = new Date("2026-12-17T03:00:00.000Z"); // 1pm Brisbane
  const today = new Date("2026-12-17T00:00:00.000Z"); // 10am Brisbane
  const source = { id: 10, clientId: 7, petId: 3, sessionId: "s1", scheduledStart: today };
  const dogs = [{ petId: 3 }];

  it("prompts when the only later booking is the same day", async () => {
    const db = fakeDb([
      [source],
      [{ clientId: 7 }], [], // not a member
      dogs,
      [{ id: 11, sessionId: null, scheduledStart: new Date("2026-12-17T05:00:00.000Z") }], // 3pm today, another dog
    ]);
    const status = await nextVisitStatus(db, 1, 10, now);
    expect(status?.prompt).toEqual({ show: true });
    expect(status?.nextBookingStart).toBeNull();
  });

  it("ignores this visit's own rows and finds the real next one", async () => {
    const db = fakeDb([
      [source],
      [{ clientId: 7 }], [],
      dogs,
      [
        { id: 12, sessionId: "s1", scheduledStart: new Date("2026-12-17T04:00:00.000Z") },
        { id: 13, sessionId: null, scheduledStart: new Date("2027-02-10T23:00:00.000Z") },
      ],
    ]);
    const status = await nextVisitStatus(db, 1, 10, now);
    expect(status?.nextBookingStart).toBe("2027-02-10T23:00:00.000Z");
    expect(status?.prompt).toEqual({ show: false, why: "already_booked" });
  });

  it("does not prompt a member", async () => {
    const db = fakeDb([[source], [{ clientId: 7 }], [{ status: "active" }], dogs, []]);
    const status = await nextVisitStatus(db, 1, 10, now);
    expect(status?.isMember).toBe(true);
    expect(status?.prompt).toEqual({ show: false, why: "member" });
  });

  it("looks at this visit's dogs only, so a booked sibling does not hide the prompt", async () => {
    const db = fakeDb([[{ ...source, sessionId: null }], [{ clientId: 7 }], [], []]);
    const status = await nextVisitStatus(db, 1, 10, now);
    // A one-dog visit asks about that dog alone (no session query), and the
    // upcoming query comes back empty, as it does when only a sibling is booked.
    expect(status?.prompt).toEqual({ show: true });
  });

  it("returns null for a booking that is not there", async () => {
    expect(await nextVisitStatus(fakeDb([[]]), 1, 99, now)).toBeNull();
  });
});
