import { beforeAll, describe, expect, it } from "vitest";
import { decryptToken, encryptToken, signState, verifyState, authEventIdOf, xeroReturnBases, xeroReturnBaseFor } from "./xero";
import { orgsFromConnections, parseXeroOrgs, xeroAuthorizeUrl, xeroTokenNeedsRefresh, XERO_STATE_TTL_MS } from "@shared/xeroConnection";
import { staffMayOpen } from "@shared/staffRoutes";

beforeAll(() => { process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret-for-xero"; });

describe("Xero tokens are stored encrypted", () => {
  it("round-trips, and never stores the token in the clear", () => {
    const stored = encryptToken("eyJ.secret.token");
    expect(stored).not.toContain("secret");
    expect(decryptToken(stored)).toBe("eyJ.secret.token");
  });

  it("refuses a tampered value", () => {
    const [v, iv, tag, body] = encryptToken("abc").split(":");
    const flipped = body.slice(0, -1) + (body.endsWith("A") ? "B" : "A");
    expect(() => decryptToken([v, iv, tag, flipped].join(":"))).toThrow();
  });
});

const st = () => ({ tenantId: 7, userId: 42, nonce: "n1", base: xeroReturnBases()[0] });

describe("the signed state on Xero's round trip", () => {
  it("names the salon, person, browser nonce and return address it was made for", () => {
    expect(verifyState(signState(st()))).toEqual(st());
  });

  it("only returns to a Groomigo address", () => {
    expect(verifyState(signState({ ...st(), base: "https://evil.test" }))).toBe("invalid");
    expect(xeroReturnBaseFor("https://evil.test")).toBe(xeroReturnBases()[0]);
    expect(xeroReturnBaseFor(`${xeroReturnBases()[0]}/`)).toBe(xeroReturnBases()[0]);
  });

  it("is refused once ten minutes have passed", () => {
    const made = Date.now();
    expect(verifyState(signState(st(), made), made + XERO_STATE_TTL_MS + 1)).toBe("expired");
  });

  it("cannot be edited to point at another salon", () => {
    const [payload, mac] = signState(st()).split(".");
    const p = JSON.parse(Buffer.from(payload, "base64url").toString());
    const forged = Buffer.from(JSON.stringify({ ...p, t: 8 })).toString("base64url");
    expect(verifyState(`${forged}.${mac}`)).toBe("invalid");
    expect(verifyState(undefined)).toBe("invalid");
    expect(verifyState("garbage")).toBe("invalid");
  });
});

describe("which organisations a sign-in authorised", () => {
  const connections = [
    { id: "c1", tenantId: "t1", tenantName: "Barkin' Beautiful", tenantType: "ORGANISATION", authEventId: "ev2" },
    { id: "c2", tenantId: "t2", tenantName: "Another business", tenantType: "ORGANISATION", authEventId: "ev1" },
    { id: "c3", tenantId: "t3", tenantName: "Practice", tenantType: "PRACTICEMANAGER", authEventId: "ev2" },
  ];

  it("keeps only this sign-in's organisations", () => {
    expect(orgsFromConnections(connections, "ev2")).toEqual([{ connectionId: "c1", tenantId: "t1", name: "Barkin' Beautiful" }]);
  });

  it("offers nothing when the sign-in can't be told apart, never another client's books", () => {
    expect(orgsFromConnections(connections, null)).toEqual([]);
    expect(orgsFromConnections(connections, "unknown")).toEqual([]);
  });

  it("reads back what it stored, and ignores anything malformed", () => {
    const orgs = orgsFromConnections(connections, "ev2");
    expect(parseXeroOrgs(JSON.stringify(orgs))).toEqual(orgs);
    expect(parseXeroOrgs("not json")).toEqual([]);
    expect(parseXeroOrgs(JSON.stringify([{ name: "x" }]))).toEqual([]);
  });

  it("reads the sign-in's event id from the access token", () => {
    const token = ["h", Buffer.from(JSON.stringify({ authentication_event_id: "ev2" })).toString("base64url"), "s"].join(".");
    expect(authEventIdOf(token)).toBe("ev2");
    expect(authEventIdOf("not-a-jwt")).toBeNull();
  });
});

describe("Xero sign-in address and token timing", () => {
  it("sends the app's id, return address, permissions and state", () => {
    const url = new URL(xeroAuthorizeUrl({ clientId: "abc", redirectUri: "https://x.test/api/xero/callback", scopes: "offline_access accounting.settings.read", state: "s1" }));
    expect(url.origin + url.pathname).toBe("https://login.xero.com/identity/connect/authorize");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      response_type: "code", client_id: "abc", redirect_uri: "https://x.test/api/xero/callback",
      scope: "offline_access accounting.settings.read", state: "s1",
    });
  });

  it("refreshes a token with under two minutes left", () => {
    const now = new Date("2026-12-14T05:00:00Z");
    expect(xeroTokenNeedsRefresh(new Date(now.getTime() + 60_000), now)).toBe(true);
    expect(xeroTokenNeedsRefresh(new Date(now.getTime() + 10 * 60_000), now)).toBe(false);
  });
});

describe("which pages a restricted staff login may open", () => {
  it("opens Accounting only with the Accounting & Xero grant", () => {
    expect(staffMayOpen("/accounting", ["accounting"])).toBe(true);
    expect(staffMayOpen("/accounting/", ["accounting"])).toBe(true);
    expect(staffMayOpen("/accounting", ["clients"])).toBe(false);
    expect(staffMayOpen("/accounting", null)).toBe(false);
  });

  it("still opens the floor pages, and nothing else, without a grant", () => {
    expect(staffMayOpen("/calendar", null)).toBe(true);
    expect(staffMayOpen("/settings", ["accounting"])).toBe(false);
    expect(staffMayOpen("/reporting", ["reporting"])).toBe(false);
  });
});
