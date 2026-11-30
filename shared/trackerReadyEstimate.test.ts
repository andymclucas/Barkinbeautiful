import { describe, expect, it } from "vitest";
import { trackerReadyEstimate } from "./trackerReadyEstimate";

const now = new Date("2026-12-01T01:00:00Z"); // 11:00am Brisbane
const minsAgo = (m: number) => now.getTime() - m * 60000;

describe("trackerReadyEstimate (ticket 0115)", () => {
  it("counts down 45 minutes from the start of the groom", () => {
    const e = trackerReadyEstimate({ workflowState: "grooming", estimatedPickupAt: null, groomingStartedAt: minsAgo(0), stageStartedAt: null, now });
    expect(e).toMatchObject({ kind: "grooming", minutesLeft: 45 });
    expect(e && "at" in e ? e.at.toISOString() : "").toBe("2026-12-01T01:45:00.000Z");
  });

  it("rounds up to five minutes so it never reads sooner than it is", () => {
    expect(trackerReadyEstimate({ workflowState: "grooming", estimatedPickupAt: null, groomingStartedAt: minsAgo(12), stageStartedAt: null, now }))
      .toMatchObject({ kind: "grooming", minutesLeft: 35 });
    expect(trackerReadyEstimate({ workflowState: "grooming", estimatedPickupAt: null, groomingStartedAt: minsAgo(44), stageStartedAt: null, now }))
      .toMatchObject({ kind: "grooming", minutesLeft: 5 });
  });

  it("says nearly done once the 45 minutes have passed", () => {
    expect(trackerReadyEstimate({ workflowState: "grooming", estimatedPickupAt: null, groomingStartedAt: minsAgo(50), stageStartedAt: null, now }))
      .toEqual({ kind: "nearly-done" });
  });

  it("falls back to the stage start, then to now", () => {
    expect(trackerReadyEstimate({ workflowState: "grooming", estimatedPickupAt: null, groomingStartedAt: null, stageStartedAt: minsAgo(20), now }))
      .toMatchObject({ minutesLeft: 25 });
    expect(trackerReadyEstimate({ workflowState: "grooming", estimatedPickupAt: null, groomingStartedAt: null, stageStartedAt: null, now }))
      .toMatchObject({ minutesLeft: 45 });
  });

  it("promises nothing before grooming", () => {
    for (const state of ["scheduled", "checked_in", "bathing", "waiting_for_groom"]) {
      expect(trackerReadyEstimate({ workflowState: state, estimatedPickupAt: null, groomingStartedAt: null, stageStartedAt: minsAgo(5), now })).toBeNull();
    }
  });

  it("lets a pickup time somebody typed in win, at any stage", () => {
    const set = "2026-12-01T03:30:00Z";
    expect(trackerReadyEstimate({ workflowState: "bathing", estimatedPickupAt: set, groomingStartedAt: null, stageStartedAt: null, now }))
      .toEqual({ kind: "set", at: new Date(set) });
    expect(trackerReadyEstimate({ workflowState: "grooming", estimatedPickupAt: set, groomingStartedAt: minsAgo(10), stageStartedAt: null, now }))
      .toEqual({ kind: "set", at: new Date(set) });
  });

  it("shows nothing once the dog is ready or the visit is over", () => {
    for (const state of ["ready", "complete", "cancelled", "no_show"]) {
      expect(trackerReadyEstimate({ workflowState: state, estimatedPickupAt: "2026-12-01T03:30:00Z", groomingStartedAt: minsAgo(10), stageStartedAt: null, now })).toBeNull();
    }
  });
});
