import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  isNotComing,
  isCancelledAppointment,
  preservesOriginalSchedule,
  canDragAppointment,
} from "@shared/cancelledAppointment";

describe("isCancelledAppointment", () => {
  it("accepts either column saying so", () => {
    // A booking cancelled through the MoeGo sync sets both columns; one
    // cancelled from the board may set only the workflow state. Checking
    // one misses the other.
    expect(isCancelledAppointment({ status: "cancelled", workflowState: "scheduled" })).toBe(true);
    expect(isCancelledAppointment({ status: "confirmed", workflowState: "cancelled" })).toBe(true);
    expect(isCancelledAppointment({ status: "cancelled", workflowState: "cancelled" })).toBe(true);
  });

  it("does not treat a no-show as a cancellation", () => {
    // Different thing commercially: a no-show was not called off, the dog
    // simply never arrived, and the salon may still charge for it.
    expect(isCancelledAppointment({ status: "no_show", workflowState: "no_show" })).toBe(false);
  });

  it("leaves a live booking alone", () => {
    expect(isCancelledAppointment({ status: "confirmed", workflowState: "grooming" })).toBe(false);
    expect(isCancelledAppointment({})).toBe(false);
    expect(isCancelledAppointment(null)).toBe(false);
    expect(isCancelledAppointment(undefined)).toBe(false);
  });
});

describe("isNotComing", () => {
  it("is true for a cancelled dog and a no-show, by either column", () => {
    expect(isNotComing({ status: "cancelled" })).toBe(true);
    expect(isNotComing({ workflowState: "cancelled" })).toBe(true);
    expect(isNotComing({ status: "no_show" })).toBe(true);
    expect(isNotComing({ status: "confirmed", workflowState: "no_show" })).toBe(true);
  });

  it("is false for a dog on its way, at the salon or done", () => {
    expect(isNotComing({ status: "confirmed", workflowState: "scheduled" })).toBe(false);
    expect(isNotComing({ status: "pending", workflowState: "checked_in" })).toBe(false);
    expect(isNotComing({ status: "confirmed", workflowState: "complete" })).toBe(false);
    expect(isNotComing(null)).toBe(false);
  });
});

describe("preservesOriginalSchedule", () => {
  it("keeps an already-cancelled booking at its booked time", () => {
    // Cancelled appointments stay put for historical tracking: the timing
    // analytics and the day's revenue read those slots, so moving one
    // rewrites history.
    expect(preservesOriginalSchedule({ workflowState: "cancelled" }, "cancelled")).toBe(true);
  });

  it("also holds when the edit in progress is the cancellation", () => {
    // The dog is being cancelled at the time it was booked for, not at
    // whatever the form happens to be showing.
    expect(preservesOriginalSchedule({ status: "confirmed", workflowState: "ready" }, "cancelled")).toBe(true);
  });

  it("lets a live booking be rescheduled", () => {
    expect(preservesOriginalSchedule({ status: "confirmed", workflowState: "scheduled" }, "scheduled")).toBe(false);
    expect(preservesOriginalSchedule({ status: "confirmed", workflowState: "scheduled" }, null)).toBe(false);
  });
});

describe("canDragAppointment", () => {
  it("refuses to drag a cancelled dog", () => {
    expect(canDragAppointment({ workflowState: "cancelled" }, true)).toBe(false);
  });

  it("allows a live one when the board offers dragging", () => {
    expect(canDragAppointment({ workflowState: "scheduled" }, true)).toBe(true);
  });

  it("stays off where the surface does not drag at all", () => {
    // The wall display and the TV overlay pass no drag handler.
    expect(canDragAppointment({ workflowState: "scheduled" }, false)).toBe(false);
  });
});

describe("the rule has one copy", () => {
  it("Calendar.tsx no longer spells it out", () => {
    // It was written out four times there and three of those were pinned
    // as literal source strings by the old contract test — so a fifth copy,
    // or a changed one, was free to disagree with the rest.
    const calendar = readFileSync(
      new URL("../client/src/pages/Calendar.tsx", import.meta.url), "utf8");
    expect(calendar).not.toMatch(/status === "cancelled" \|\|[^\n]*workflowState === "cancelled"/);
    // Nine call sites: the appointment card, the day-grid cell, the
    // Unassigned strip under the board, the drag-and-drop clash check,
    // the two day-capacity counts (drag and edit), the Agenda row added
    // on 04/11/2026, the stack-picker row added on 05/11/2026, and the
    // "Recurring appt" control added on 06/11/2026. The strip was the
    // one place a cancelled dog looked exactly like a live one, because
    // it did not ask; the capacity counts are the places a cancelled
    // dog would have eaten a groomer's day without being there; the
    // agenda row and the picker row are two more lists a cancelled dog
    // could have hidden in.
    //
    // The recurring control asks as WELL as reading
    // preservesCancelledSchedule, which is about the Status dropdown
    // rather than the stored row: part-way through reinstating a
    // cancelled booking that flag goes false while the row is still
    // cancelled, and the server would refuse the repeat.
    // The import carries no paren so it does not count.
    //
    // Eleven since 17/11/2026: the two long-day checks (the edit form and
    // drag-and-drop) each ask whether the booking being changed was
    // cancelled, because a cancelled dog was not being counted in its
    // groomer's day and so "arrives" wherever it is put back.
    expect(calendar.split("isCancelledAppointment(").length - 1).toBe(11);
    // The wider "not coming" question, three times: the stack picker's
    // list, (30/11/2026, ticket 0109) whether a booking can be charged the
    // late-cancellation fee, and (01/12/2026, ticket 0116) leaving
    // cancelled and no-show dogs out of a groomer's header count.
    expect(calendar.split("isNotComing(").length - 1).toBe(3);
    expect(calendar).toContain("preservesOriginalSchedule(editAppt, editForm.workflowState)");
  });
});
