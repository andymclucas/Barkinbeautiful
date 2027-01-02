import { describe, expect, it } from "vitest";
import {
  cancellationNoticeHours, depositHeld, depositRefundable, depositRequired, hasOnlineTerms,
  lateCancellationFeeLessDeposit, onlineBookingTerms, ONLINE_DEPOSIT_NOTE, ONLINE_TERMS_FROM,
} from "./onlineBookingDeposit";
import { isLateCancellation, lateCancellationWarning } from "./lateCancellation";

const after = new Date(ONLINE_TERMS_FROM.getTime() + 60_000);
const before = new Date(ONLINE_TERMS_FROM.getTime() - 60_000);
const HOUR = 60 * 60 * 1000;

describe("depositRequired", () => {
  it("needs a deposit at $100 or more", () => {
    expect(depositRequired([{ price: "100.00" }])).toBe(true);
    expect(depositRequired([{ price: 145 }])).toBe(true);
  });
  it("needs none under $100", () => {
    expect(depositRequired([{ price: "99.99" }])).toBe(false);
  });
  it("uses the top of the range when there is no single price", () => {
    expect(depositRequired([{ price: null, rangeHigh: "130.00" }])).toBe(true);
    expect(depositRequired([{ price: null, rangeHigh: "95.00" }])).toBe(false);
  });
  it("prefers a known price to the range", () => {
    expect(depositRequired([{ price: "80.00", rangeHigh: "130.00" }])).toBe(false);
  });
  it("decides on the booking's total, one deposit for several dogs", () => {
    expect(depositRequired([{ price: 60 }, { price: 60 }])).toBe(true);
  });
  it("counts a member's unpriced groom as nothing", () => {
    expect(depositRequired([{ price: "0.00" }, { price: null }])).toBe(false);
  });
});

describe("the notice period", () => {
  it("is 72 hours for an online booking made under the new terms", () => {
    expect(hasOnlineTerms({ bookedOnline: true, createdAt: after })).toBe(true);
    expect(cancellationNoticeHours({ bookedOnline: true, createdAt: after })).toBe(72);
  });
  it("stays 24 hours for a booking made online before the change", () => {
    expect(cancellationNoticeHours({ bookedOnline: true, createdAt: before })).toBe(24);
  });
  it("stays 24 hours for a booking staff made", () => {
    expect(cancellationNoticeHours({ bookedOnline: false, createdAt: after })).toBe(24);
  });
  it("makes a cancel 48 hours out late for an online booking only", () => {
    const now = new Date("2027-02-01T09:00:00+10:00");
    const start = new Date(now.getTime() + 48 * HOUR);
    expect(isLateCancellation({ scheduledStart: start, now, bookedOnline: true, createdAt: after })).toBe(true);
    expect(isLateCancellation({ scheduledStart: start, now })).toBe(false);
  });
  it("names the hours in the portal warning", () => {
    expect(lateCancellationWarning(null, 72)).toContain("less than 72 hours away");
    expect(lateCancellationWarning("120")).toContain("less than 24 hours away");
  });
});

describe("the deposit refund", () => {
  const now = new Date("2027-02-01T09:00:00+10:00");
  it("is refunded 72 hours or more ahead", () => {
    expect(depositRefundable({ scheduledStart: new Date(now.getTime() + 72 * HOUR), now })).toBe(true);
  });
  it("is kept inside 72 hours", () => {
    expect(depositRefundable({ scheduledStart: new Date(now.getTime() + 71 * HOUR), now })).toBe(false);
  });
  it("counts only deposit rows, less refunds of them", () => {
    expect(depositHeld([
      { amount: "50.00", note: ONLINE_DEPOSIT_NOTE },
      { amount: "70.00", note: "Cash" },
    ])).toBe(50);
    expect(depositHeld([
      { amount: "50.00", note: ONLINE_DEPOSIT_NOTE },
      { amount: "-50.00", note: `${ONLINE_DEPOSIT_NOTE} refunded` },
    ])).toBe(0);
  });
});

describe("onlineBookingTerms", () => {
  it("states the deposit, that it comes off the bill, and the 72 hours", () => {
    const t = onlineBookingTerms({ depositRequired: true }).lines.join(" ");
    expect(t).toContain("$50 deposit");
    expect(t).toContain("comes off your total bill");
    expect(t).toContain("within 72 hours");
    expect(t).toContain("Nothing is charged until the salon confirms");
  });
  it("states the 72 hours even with no deposit", () => {
    const t = onlineBookingTerms({ depositRequired: false });
    expect(t.lines.join(" ")).toContain("No deposit");
    expect(t.lines.join(" ")).toContain("within 72 hours");
  });
});

describe("lateCancellationFeeLessDeposit", () => {
  it("counts the kept deposit towards the fee", () => {
    expect(lateCancellationFeeLessDeposit("120.00", 50)).toBe("70.00");
  });
  it("leaves nothing to charge when the deposit covers it", () => {
    expect(lateCancellationFeeLessDeposit("50.00", 50)).toBeNull();
  });
  it("leaves a fee with no deposit as it was", () => {
    expect(lateCancellationFeeLessDeposit("85.00", 0)).toBe("85.00");
    expect(lateCancellationFeeLessDeposit(null, 50)).toBeNull();
  });
});

describe("depositHeld after a Stripe refund", () => {
  it("nets the webhook's refund row, which carries the deposit's payment intent", () => {
    expect(depositHeld([
      { amount: "50.00", note: ONLINE_DEPOSIT_NOTE, reference: "pi_dep" },
      { amount: "-50.00", note: "Refunded in Stripe", reference: "pi_dep" },
    ])).toBe(0);
  });
  it("ignores a refund of some other payment", () => {
    expect(depositHeld([
      { amount: "50.00", note: ONLINE_DEPOSIT_NOTE, reference: "pi_dep" },
      { amount: "-30.00", note: "Refunded in Stripe", reference: "pi_other" },
    ])).toBe(50);
  });
});
