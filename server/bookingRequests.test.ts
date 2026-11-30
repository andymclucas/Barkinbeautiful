import { describe, expect, it } from "vitest";
import { countOnlineBookingOutcomes, isOpenBookingRequest, onlineBookingOutcome, REQUEST_STALE_AFTER_MS } from "@shared/bookingRequests";

const now = new Date("2026-11-27T02:00:00Z");
const base = { bookedOnline: true, status: "pending", workflowState: "scheduled", scheduledStart: new Date("2026-12-04T23:30:00Z") };

describe("isOpenBookingRequest (Andy, 27/11/2026)", () => {
  it("is a client-made booking still pending", () => {
    expect(isOpenBookingRequest(base, now)).toBe(true);
    expect(isOpenBookingRequest({ ...base, bookedOnline: 1 }, now)).toBe(true);
  });
  it("is never a MoeGo import or a staff booking, even when pending", () => {
    expect(isOpenBookingRequest({ ...base, bookedOnline: false }, now)).toBe(false);
    expect(isOpenBookingRequest({ ...base, bookedOnline: 0 }, now)).toBe(false);
    expect(isOpenBookingRequest({ ...base, bookedOnline: null }, now)).toBe(false);
  });
  it("is done once approved, cancelled or a no-show", () => {
    expect(isOpenBookingRequest({ ...base, status: "confirmed" }, now)).toBe(false);
    expect(isOpenBookingRequest({ ...base, status: "cancelled" }, now)).toBe(false);
    expect(isOpenBookingRequest({ ...base, workflowState: "cancelled" }, now)).toBe(false);
    expect(isOpenBookingRequest({ ...base, workflowState: "no_show" }, now)).toBe(false);
  });
  it("drops off a day after its time has passed", () => {
    expect(isOpenBookingRequest({ ...base, scheduledStart: new Date(now.getTime() - REQUEST_STALE_AFTER_MS + 60_000) }, now)).toBe(true);
    expect(isOpenBookingRequest({ ...base, scheduledStart: new Date(now.getTime() - REQUEST_STALE_AFTER_MS - 60_000) }, now)).toBe(false);
  });
});

describe("onlineBookingOutcome (full online booking history, 01/12/2026)", () => {
  const now = new Date("2026-12-01T01:00:00Z");
  const future = "2026-12-05T00:00:00Z";
  const longAgo = "2026-11-20T00:00:00Z";

  it("names each outcome", () => {
    expect(onlineBookingOutcome({ status: "pending", workflowState: "scheduled", scheduledStart: future }, now)).toBe("waiting");
    expect(onlineBookingOutcome({ status: "confirmed", workflowState: "scheduled", scheduledStart: future }, now)).toBe("approved");
    expect(onlineBookingOutcome({ status: "confirmed", workflowState: "complete", scheduledStart: longAgo }, now)).toBe("completed");
    expect(onlineBookingOutcome({ status: "cancelled", workflowState: "scheduled", scheduledStart: future }, now)).toBe("cancelled");
    expect(onlineBookingOutcome({ status: "confirmed", workflowState: "no_show", scheduledStart: longAgo }, now)).toBe("no_show");
  });

  it("calls a request nobody approved before its time 'never approved', not waiting", () => {
    expect(onlineBookingOutcome({ status: "pending", workflowState: "scheduled", scheduledStart: longAgo }, now)).toBe("not_approved");
  });

  it("treats a dog already in the workflow as approved", () => {
    expect(onlineBookingOutcome({ status: "confirmed", workflowState: "grooming", scheduledStart: now }, now)).toBe("approved");
  });

  it("a cancellation wins over everything else", () => {
    expect(onlineBookingOutcome({ status: "pending", workflowState: "cancelled", scheduledStart: longAgo }, now)).toBe("cancelled");
  });

  it("counts outcomes in a fixed order and leaves out empty ones", () => {
    expect(countOnlineBookingOutcomes(["approved", "waiting", "approved", "cancelled"])).toEqual([
      { outcome: "waiting", label: "Waiting", n: 1 },
      { outcome: "approved", label: "Approved", n: 2 },
      { outcome: "cancelled", label: "Cancelled", n: 1 },
    ]);
  });
});
