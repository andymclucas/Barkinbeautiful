import { describe, expect, it } from "vitest";
import { approvalToast } from "./bookingRequests";
import { buildBookingApprovedEmailBody, buildBookingApprovedEmailSubject } from "./onlineBookingConfirmation";
import { ESTIMATE_DISCLAIMER } from "./onlineBookingPrice";

const copy = {
  clientFirstName: "Sam",
  dogs: [{ name: "Poppy", serviceLabel: "De-shed", price: "330.00" }],
  date: "Tuesday 13 January",
  time: "9:00 am",
  salonName: "Barkin' Beautiful",
  salonPhone: "07 0000 0000",
};

describe("the approval email (ticket 0101)", () => {
  it("says confirmed, with the when, the service and the estimate's disclaimer", () => {
    expect(buildBookingApprovedEmailSubject(copy)).toBe("Poppy's booking is confirmed");
    const body = buildBookingApprovedEmailBody(copy);
    expect(body).toContain("Poppy's booking with Barkin' Beautiful is confirmed for Tuesday 13 January at 9:00 am");
    expect(body).toContain("Poppy: De-shed, estimate $330.00");
    expect(body).toContain(ESTIMATE_DISCLAIMER);
  });

  it("lists each dog with its own service, and totals only when every dog is priced", () => {
    const both = { ...copy, dogs: [{ name: "Poppy", serviceLabel: "De-shed", price: "330.00" }, { name: "Milo", serviceLabel: "Bath", price: "80.00" }] };
    expect(buildBookingApprovedEmailSubject(both)).toBe("Poppy and Milo's booking is confirmed");
    const body = buildBookingApprovedEmailBody(both);
    expect(body).toContain("Milo: Bath, estimate $80.00");
    expect(body).toContain("Total estimate: $410.00");
  });

  it("never shows a household total with an unpriced dog missing from it", () => {
    const body = buildBookingApprovedEmailBody({ ...copy, dogs: [{ name: "Poppy", serviceLabel: "De-shed", price: "0.00" }, { name: "Milo", serviceLabel: "Bath", price: "80.00" }] });
    expect(body).toContain("Poppy: De-shed\n");
    expect(body).not.toContain("Total");
  });

  it("leaves the disclaimer out when nothing is priced", () => {
    expect(buildBookingApprovedEmailBody({ ...copy, dogs: [{ name: "Poppy", serviceLabel: "De-shed", price: null }] })).not.toContain(ESTIMATE_DISCLAIMER);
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
