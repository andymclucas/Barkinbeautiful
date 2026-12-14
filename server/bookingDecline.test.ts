import { describe, expect, it } from "vitest";
import { declineTextToSend, defaultDeclineText, DECLINE_TEXT_MAX } from "../shared/bookingDecline";

describe("defaultDeclineText", () => {
  it("is Andy's wording after the client's first name", () => {
    expect(defaultDeclineText({ clientFirstName: "Sam", petNames: ["Rex"], date: "Tuesday 22 December" }))
      .toBe("Hi Sam, at this time, we are currently not able to confirm your booking. This could be for a number of reasons. Please select another date and time, or call the salon during business hours.");
  });
  it("copes with a missing name", () => {
    expect(defaultDeclineText({ clientFirstName: null, petNames: [null], date: "Monday" }))
      .toMatch(/^Hi there, at this time/);
  });
});

describe("declineTextToSend", () => {
  it("sends nothing when left blank", () => {
    expect(declineTextToSend("   ")).toBeNull();
    expect(declineTextToSend(null)).toBeNull();
  });
  it("trims and caps the text", () => {
    expect(declineTextToSend("  Sorry, full that day.  ")).toBe("Sorry, full that day.");
    expect(declineTextToSend("x".repeat(DECLINE_TEXT_MAX + 50))).toHaveLength(DECLINE_TEXT_MAX);
  });
});
