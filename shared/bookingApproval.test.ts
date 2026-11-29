import { describe, expect, it } from "vitest";
import { approvalToast } from "./bookingRequests";
import { buildBookingApprovedEmailBody, buildBookingApprovedEmailSubject } from "./onlineBookingConfirmation";
import { ESTIMATE_DISCLAIMER } from "./onlineBookingPrice";

const copy = {
  clientFirstName: "Sam",
  petNames: ["Poppy"],
  date: "Tuesday 13 January",
  time: "9:00 am",
  serviceLabel: "De-shed",
  estimatePrice: "330.00",
  salonName: "Barkin' Beautiful",
  salonPhone: "07 0000 0000",
};

describe("the approval email (ticket 0101)", () => {
  it("says confirmed, with the when, the service and the estimate's disclaimer", () => {
    expect(buildBookingApprovedEmailSubject(copy)).toBe("Poppy's booking is confirmed");
    const body = buildBookingApprovedEmailBody(copy);
    expect(body).toContain("Poppy's booking with Barkin' Beautiful is confirmed");
    expect(body).toContain("Tuesday 13 January at 9:00 am");
    expect(body).toContain("$330.00");
    expect(body).toContain(ESTIMATE_DISCLAIMER);
  });

  it("names both dogs of a family booking, and leaves out a missing price", () => {
    const body = buildBookingApprovedEmailBody({ ...copy, petNames: ["Poppy", "Milo"], estimatePrice: null });
    expect(buildBookingApprovedEmailSubject({ ...copy, petNames: ["Poppy", "Milo"] })).toBe("Poppy and Milo's booking is confirmed");
    expect(body).not.toContain("Estimate");
    expect(body).not.toContain(ESTIMATE_DISCLAIMER);
  });
});

describe("what staff are told after Approve", () => {
  it("says who was told", () => {
    expect(approvalToast({ approved: 1, texted: true, emailed: true })).toEqual({ title: "Booking approved", description: "Client texted and emailed." });
  });

  it("says why a text was held back", () => {
    expect(approvalToast({ approved: 2, texted: false, textSkipped: "the client has replied STOP", emailed: true }).description)
      .toBe("Client emailed. No text: the client has replied STOP.");
  });
});
