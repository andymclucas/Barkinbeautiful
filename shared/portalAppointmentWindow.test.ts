import { describe, it, expect } from "vitest";
import { isLiveUpcoming, mergePortalAppointments } from "./portalAppointmentWindow";

const now = new Date("2026-12-02T05:00:00Z");

describe("isLiveUpcoming", () => {
  it("is a future booking still going ahead", () => {
    expect(isLiveUpcoming({ scheduledStart: "2027-01-05T02:30:00Z", status: "confirmed", workflowState: "scheduled" }, now)).toBe(true);
  });

  it("is not a cancelled, no-show or past one", () => {
    expect(isLiveUpcoming({ scheduledStart: "2027-01-05T02:30:00Z", status: "cancelled", workflowState: "cancelled" }, now)).toBe(false);
    expect(isLiveUpcoming({ scheduledStart: "2027-01-05T02:30:00Z", status: "pending", workflowState: "no_show" }, now)).toBe(false);
    expect(isLiveUpcoming({ scheduledStart: "2026-11-24T22:30:00Z", status: "confirmed", workflowState: "complete" }, now)).toBe(false);
  });
});

describe("mergePortalAppointments", () => {
  it("keeps the soonest booking a far-ahead client has (5 Jan)", () => {
    // 30 later rows would have filled the old window and pushed this out.
    const later = Array.from({ length: 30 }, (_, i) => ({ id: 100 + i, scheduledStart: new Date(Date.UTC(2027, 1, 1 + i)) }));
    const soonest = { id: 3300017, scheduledStart: new Date("2027-01-05T02:30:00Z") };
    const merged = mergePortalAppointments([soonest, ...later], later);
    expect(merged.map((r) => r.id)).toContain(3300017);
    expect(merged).toHaveLength(31);
  });

  it("lists each booking once, newest first", () => {
    const a = { id: 1, scheduledStart: "2027-01-05T02:30:00Z" };
    const b = { id: 2, scheduledStart: "2026-11-24T22:30:00Z" };
    expect(mergePortalAppointments([a], [b, a]).map((r) => r.id)).toEqual([1, 2]);
  });
});
