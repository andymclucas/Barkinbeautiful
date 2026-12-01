import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { getDb } = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock("./db", () => ({ getDb }));

import { forgetSalonLinks, getPlatformBaseUrl, getSalonLinks } from "./salonLinks";

function dbWith(row: Record<string, unknown> | null) {
  const chain: any = { from: () => chain, where: () => chain, limit: async () => (row ? [row] : []) };
  return { select: () => chain };
}

beforeEach(() => {
  forgetSalonLinks();
  getDb.mockReset();
  process.env.VITE_APP_URL = "https://staff.barkinbeautiful.com.au";
  process.env.VITE_PORTAL_URL = "https://clients.barkinbeautiful.com.au";
});
afterEach(() => {
  delete process.env.VITE_APP_URL;
  delete process.env.VITE_PORTAL_URL;
  delete process.env.PLATFORM_DOMAIN;
});

const BB = { staff: "https://staff.barkinbeautiful.com.au", client: "https://clients.barkinbeautiful.com.au" };

describe("a salon's link addresses", () => {
  it("are today's for every salon while PLATFORM_DOMAIN is unset, without touching the database", async () => {
    expect(await getSalonLinks(7)).toEqual(BB);
    expect(getPlatformBaseUrl()).toBe(BB.staff);
    expect(getDb).not.toHaveBeenCalled();
  });

  it("stay Barkin' Beautiful's own for Barkin' Beautiful and legacy rows once on", async () => {
    process.env.PLATFORM_DOMAIN = "groomigo.com.au";
    expect(await getSalonLinks(1)).toEqual(BB);
    expect(await getSalonLinks(null)).toEqual(BB);
  });

  it("move another salon to Groomigo's addresses once on", async () => {
    process.env.PLATFORM_DOMAIN = "groomigo.com.au";
    getDb.mockResolvedValue(dbWith({ slug: "test-groomigo-salon", customDomain: null }));
    expect(await getSalonLinks(7)).toEqual({
      staff: "https://app.groomigo.com.au",
      client: "https://test-groomigo-salon.groomigo.com.au",
    });
    expect(getPlatformBaseUrl()).toBe("https://app.groomigo.com.au");
  });

  it("still answer with Groomigo's door when the lookup fails", async () => {
    process.env.PLATFORM_DOMAIN = "groomigo.com.au";
    getDb.mockRejectedValue(new Error("down"));
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await getSalonLinks(7)).toEqual({ staff: "https://app.groomigo.com.au", client: "https://app.groomigo.com.au" });
    err.mockRestore();
  });
});
