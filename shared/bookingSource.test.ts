import { describe, expect, it } from "vitest";
import { classifyBookingSource, summariseBookingSources } from "./bookingSource";

const hosts = { websiteHosts: ["barkinbeautiful.com.au"], appHosts: ["staff.barkinbeautiful.com.au", "clients.barkinbeautiful.com.au"] };
const c = (t: Parameters<typeof classifyBookingSource>[0]) => classifyBookingSource(t, hosts);

describe("booking source (30/11/2026)", () => {
  it("reads a tagged Meta ad, with its campaign", () => {
    expect(c({ utmSource: "facebook", utmMedium: "paid", utmCampaign: "Summer groom" })).toEqual({ source: "Meta ad", campaign: "Summer groom" });
    expect(c({ utmSource: "ig", fbclid: true })).toEqual({ source: "Meta ad", campaign: null });
  });

  it("calls an untagged Facebook click Facebook / Instagram", () => {
    expect(c({ fbclid: true }).source).toBe("Facebook / Instagram");
    expect(c({ referrerHost: "l.facebook.com" }).source).toBe("Facebook / Instagram");
    expect(c({ referrerHost: "www.instagram.com" }).source).toBe("Facebook / Instagram");
  });

  it("knows Google ads from Google search", () => {
    expect(c({ gclid: true }).source).toBe("Google ad");
    expect(c({ utmSource: "google", utmMedium: "cpc" }).source).toBe("Google ad");
    expect(c({ referrerHost: "www.google.com.au" }).source).toBe("Google search");
  });

  it("tells the salon's website from its own app", () => {
    expect(c({ referrerHost: "www.barkinbeautiful.com.au" }).source).toBe("Salon website");
    expect(c({ referrerHost: "clients.barkinbeautiful.com.au" }).source).toBe("Direct");
  });

  it("names email, text and anything else", () => {
    expect(c({ utmMedium: "email", utmCampaign: "December" })).toEqual({ source: "Email", campaign: "December" });
    expect(c({ utmSource: "sms" }).source).toBe("Text message");
    expect(c({ referrerHost: "linktr.ee" })).toEqual({ source: "Other", campaign: "linktr.ee" });
    expect(c(undefined)).toEqual({ source: "Direct", campaign: null });
  });

  it("totals sources, counting old bookings as Not recorded", () => {
    expect(summariseBookingSources([{ source: "Meta ad", n: 2 }, { source: null, n: 5 }, { source: "", n: 1 }, { source: "Direct", n: 2 }]))
      .toEqual([{ source: "Not recorded", n: 6 }, { source: "Direct", n: 2 }, { source: "Meta ad", n: 2 }]);
  });
});
