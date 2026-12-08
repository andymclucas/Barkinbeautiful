import { describe, expect, it } from "vitest";
import { GROOMIGO_PLATFORM_DOMAIN, groomigoPageRedirect, moveSalonTo, platformStaffBase, salonLinkBases } from "./salonHosts";
import { hostTenantKey } from "./hostTenant";

const BB = { appBaseUrl: "https://staff.barkinbeautiful.com.au", portalBaseUrl: "https://clients.barkinbeautiful.com.au" };
const on = { ...BB, platformDomain: "groomigo.com.au" };

describe("where a salon's links point", () => {
  it("changes nothing for anyone while the platform domain is off", () => {
    for (const platformDomain of [null, "", "  "]) {
      expect(salonLinkBases({ ...BB, platformDomain, isHomeSalon: false, slug: "barber", customDomain: null }))
        .toEqual({ staff: BB.appBaseUrl, client: BB.portalBaseUrl });
    }
  });

  it("keeps Barkin' Beautiful on its own addresses once it is on", () => {
    expect(salonLinkBases({ ...on, isHomeSalon: true, slug: "barkin-beautiful", customDomain: null }))
      .toEqual({ staff: BB.appBaseUrl, client: BB.portalBaseUrl });
  });

  it("puts another salon's staff on Groomigo's door and its clients on its subdomain", () => {
    expect(salonLinkBases({ ...on, isHomeSalon: false, slug: "test-groomigo-salon", customDomain: null })).toEqual({
      staff: "https://app.groomigo.com.au",
      client: "https://test-groomigo-salon.groomigo.com.au",
    });
  });

  it("uses a salon's own domain for its clients when it has one", () => {
    expect(salonLinkBases({ ...on, isHomeSalon: false, slug: "barber", customDomain: "Book.TheBarber.com.au" }).client)
      .toBe("https://book.thebarber.com.au");
  });

  it("falls back to Groomigo's door for a salon with no usable slug", () => {
    expect(salonLinkBases({ ...on, isHomeSalon: false, slug: null, customDomain: null }).client).toBe("https://app.groomigo.com.au");
  });

  it("never builds a link to Barkin' Beautiful's address for another salon once on", () => {
    const links = salonLinkBases({ ...on, isHomeSalon: false, slug: "barber", customDomain: null });
    expect(JSON.stringify(links)).not.toMatch(/barkinbeautiful/);
  });
});

describe("the addresses it builds are the ones the server reads back", () => {
  it("a client subdomain resolves to that salon, and the staff door to none", () => {
    expect(hostTenantKey("test-groomigo-salon.groomigo.com.au", GROOMIGO_PLATFORM_DOMAIN)).toEqual({ kind: "slug", slug: "test-groomigo-salon" });
    expect(hostTenantKey(new URL(platformStaffBase(GROOMIGO_PLATFORM_DOMAIN)!).host, GROOMIGO_PLATFORM_DOMAIN)).toBeNull();
  });
});

describe("Groomigo's own pages on Barkin' Beautiful's address", () => {
  const salonHosts = ["staff.barkinbeautiful.com.au", "clients.barkinbeautiful.com.au"];
  const go = (requestHost: string, pathAndQuery: string, platformDomain: string | null = "groomigo.com.au") =>
    groomigoPageRedirect({ requestHost, pathAndQuery, platformDomain, salonHosts });

  it("sends sign-up and the setup steps to Groomigo's door, keeping the query", () => {
    expect(go("staff.barkinbeautiful.com.au", "/signup")).toBe("https://app.groomigo.com.au/signup");
    expect(go("staff.barkinbeautiful.com.au", "/welcome?x=1")).toBe("https://app.groomigo.com.au/welcome?x=1");
    expect(go("clients.barkinbeautiful.com.au", "/signup/")).toBe("https://app.groomigo.com.au/signup/");
    expect(go("staff.barkinbeautiful.com.au", "/groomigo-admin")).toBe("https://app.groomigo.com.au/groomigo-admin");
    expect(go("staff.barkinbeautiful.com.au", "/groomigo-admin/salon/7")).toBe("https://app.groomigo.com.au/groomigo-admin/salon/7");
  });

  it("leaves the salon's own pages, other hosts, and everything while off", () => {
    expect(go("staff.barkinbeautiful.com.au", "/calendar")).toBeNull();
    expect(go("staff.barkinbeautiful.com.au", "/signup-help")).toBeNull();
    expect(go("localhost:3000", "/signup")).toBeNull();
    expect(go("barkinbeautiful.onrender.com", "/signup")).toBeNull();
    expect(go("app.groomigo.com.au", "/signup")).toBeNull();
    expect(go("staff.barkinbeautiful.com.au", "/signup", null)).toBeNull();
  });
});

describe("moving another salon off Barkin' Beautiful's address", () => {
  it("moves it to Groomigo's door, keeping the page", () => {
    expect(moveSalonTo({ moveTo: "https://app.groomigo.com.au", currentHost: "staff.barkinbeautiful.com.au", currentPath: "/calendar?d=1" }))
      .toBe("https://app.groomigo.com.au/calendar?d=1");
  });
  it("stays when already there, when off, and on development hosts", () => {
    expect(moveSalonTo({ moveTo: "https://app.groomigo.com.au", currentHost: "app.groomigo.com.au", currentPath: "/" })).toBeNull();
    expect(moveSalonTo({ moveTo: null, currentHost: "staff.barkinbeautiful.com.au", currentPath: "/" })).toBeNull();
    expect(moveSalonTo({ moveTo: "https://app.groomigo.com.au", currentHost: "localhost:3000", currentPath: "/" })).toBeNull();
    expect(moveSalonTo({ moveTo: "https://app.groomigo.com.au", currentHost: "barkinbeautiful.onrender.com", currentPath: "/" })).toBeNull();
  });
});
