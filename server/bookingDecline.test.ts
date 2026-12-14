import { describe, expect, it } from "vitest";
import { declineTextToSend, defaultDeclineText, DECLINE_TEXT_MAX } from "../shared/bookingDecline";

describe("defaultDeclineText", () => {
  it("names the client, the dog and the day", () => {
    expect(defaultDeclineText({ clientFirstName: "Sam", petNames: ["Rex"], date: "Tuesday 22 December" }))
      .toBe("Hi Sam, thanks for booking Rex in for Tuesday 22 December. Unfortunately we can't fit that booking in. Reply here or give us a call and we'll find another time.");
  });
  it("lists a family's dogs", () => {
    expect(defaultDeclineText({ clientFirstName: "Sam", petNames: ["Rex", "Bo", "Ziggy"], date: "Monday" }))
      .toContain("booking Rex, Bo & Ziggy in");
  });
  it("copes with missing names", () => {
    expect(defaultDeclineText({ clientFirstName: null, petNames: [null], date: "Monday" }))
      .toContain("Hi there, thanks for booking your dog in");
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
