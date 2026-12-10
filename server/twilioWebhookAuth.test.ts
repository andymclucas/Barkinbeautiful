import { describe, it, expect, vi, afterEach } from "vitest";
import twilio from "twilio";
import { candidateWebhookUrls, isSignedByTwilio, isTwilioRecordingUrl, requireTwilioSignature } from "./twilioWebhookAuth";

const TOKEN = "test-auth-token-not-real";
const params = { From: "+61400000000", To: "+61700000000", Body: "N" };
const LIVE = "https://staff.example.test/api/twilio/inbound";

describe("candidateWebhookUrls", () => {
  it("covers the forwarded host, the request host and the app URL, once each", () => {
    expect(candidateWebhookUrls({
      originalUrl: "/api/twilio/inbound?x=1",
      host: "staff.example.test",
      forwardedHost: "staff.example.test",
      appBaseUrl: "https://app.example.test/",
    })).toEqual([
      "https://staff.example.test/api/twilio/inbound?x=1",
      "https://app.example.test/api/twilio/inbound?x=1",
    ]);
  });
});

describe("isSignedByTwilio", () => {
  const signature = twilio.getExpectedTwilioSignature(TOKEN, LIVE, params);

  it("accepts a signature Twilio made for one of the candidate URLs", () => {
    expect(isSignedByTwilio({ authToken: TOKEN, signature, urls: ["https://other.test/x", LIVE], params })).toBe(true);
  });

  it("refuses a missing signature", () => {
    expect(isSignedByTwilio({ authToken: TOKEN, signature: undefined, urls: [LIVE], params })).toBe(false);
  });

  it("refuses when a posted field was changed", () => {
    expect(isSignedByTwilio({ authToken: TOKEN, signature, urls: [LIVE], params: { ...params, Body: "STOP" } })).toBe(false);
  });

  it("refuses a signature made with a different token", () => {
    const forged = twilio.getExpectedTwilioSignature("guessed", LIVE, params);
    expect(isSignedByTwilio({ authToken: TOKEN, signature: forged, urls: [LIVE], params })).toBe(false);
  });
});

describe("requireTwilioSignature", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

  function run(headers: Record<string, string>) {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const req: any = { path: "/api/twilio/inbound", originalUrl: "/api/twilio/inbound", headers: { host: "staff.example.test", ...headers }, body: params };
    const res: any = { status: 0, sendStatus(code: number) { this.status = code; return this; } };
    const next = vi.fn();
    requireTwilioSignature(req, res, next);
    return { status: res.status, passed: next.mock.calls.length === 1 };
  }

  it("lets a genuine Twilio request through", () => {
    vi.stubEnv("TWILIO_AUTH_TOKEN", TOKEN);
    expect(run({ "x-twilio-signature": twilio.getExpectedTwilioSignature(TOKEN, LIVE, params) })).toEqual({ status: 0, passed: true });
  });

  it("refuses a forged request with 403", () => {
    vi.stubEnv("TWILIO_AUTH_TOKEN", TOKEN);
    expect(run({ "x-twilio-signature": "bm9wZQ==" })).toEqual({ status: 403, passed: false });
  });

  it("refuses everything when the auth token is not set", () => {
    vi.stubEnv("TWILIO_AUTH_TOKEN", "");
    expect(run({ "x-twilio-signature": "anything" })).toEqual({ status: 503, passed: false });
  });

  it("only logs in the escape-hatch mode", () => {
    vi.stubEnv("TWILIO_AUTH_TOKEN", TOKEN);
    vi.stubEnv("TWILIO_SIGNATURE_CHECK", "log");
    expect(run({})).toEqual({ status: 0, passed: true });
  });
});

describe("isTwilioRecordingUrl", () => {
  const sid = "AC" + "a".repeat(32);
  const good = `https://api.twilio.com/2010-04-01/Accounts/${sid}/Recordings/RE${"b".repeat(32)}`;

  it("accepts a Twilio recording link", () => {
    expect(isTwilioRecordingUrl(good)).toBe(true);
  });

  it.each([
    ["another host", good.replace("api.twilio.com", "attacker.test")],
    ["a look-alike host", good.replace("api.twilio.com", "api.twilio.com.attacker.test")],
    ["plain http", good.replace("https:", "http:")],
    ["credentials in the link", good.replace("https://", "https://x:y@")],
    ["a different path", `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages/x`],
    ["a query string", `${good}?redirect=https://attacker.test`],
    ["not a URL", "not a url"],
  ])("refuses %s", (_label, url) => {
    expect(isTwilioRecordingUrl(url)).toBe(false);
  });
});
