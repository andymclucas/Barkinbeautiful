import { beforeEach, describe, expect, it } from "vitest";
import { captureBookingTouch, readBookingTouch } from "./bookingTouch";

describe("bookingTouch", () => {
  beforeEach(() => window.localStorage.clear());

  it("remembers an ad's tags and the referring host only", () => {
    captureBookingTouch("https://clients.example.com/book?utm_source=facebook&utm_medium=paid&utm_campaign=Dec&fbclid=abc", "https://l.facebook.com/l.php?u=secret");
    expect(readBookingTouch()).toEqual({ utmSource: "facebook", utmMedium: "paid", utmCampaign: "Dec", fbclid: true, referrerHost: "l.facebook.com" });
  });

  it("keeps the ad when they come back by typing the address", () => {
    captureBookingTouch("https://clients.example.com/book?fbclid=abc", "");
    captureBookingTouch("https://clients.example.com/book", "");
    expect(readBookingTouch()).toEqual({ fbclid: true });
  });

  it("ignores moving between the salon's own pages", () => {
    captureBookingTouch("https://clients.example.com/book", "https://clients.example.com/portal/login");
    expect(readBookingTouch()).toBeUndefined();
  });
});
