import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import bcrypt from "bcryptjs";

const { getDb } = vi.hoisted(() => {
  // ENV reads JWT_SECRET when it is imported, so it has to be set first.
  process.env.JWT_SECRET ||= "test-only-session-secret-0123456789abcdef";
  return { getDb: vi.fn() };
});
vi.mock("./db", () => ({ getDb }));

import { appRouter } from "./routers";
import { COOKIE_NAME } from "../shared/const";

describe("self-hosted password session tokens", () => {
  const sdkSource = readFileSync(new URL("./_core/sdk.ts", import.meta.url), "utf8");

  it("uses a non-empty local app marker when Manus OAuth configuration is absent", () => {
    expect(sdkSource).toContain('const SELF_HOSTED_PASSWORD_APP_ID = "groomigo-self-hosted-password"');
    expect(sdkSource).toContain("appId: ENV.appId || SELF_HOSTED_PASSWORD_APP_ID");
  });
});

/**
 * auth.login, run for real against a stub database. Replaces a test that
 * only grepped auth.ts for the text of the bcrypt call — which broke the
 * first time that line legitimately changed, and could never have told
 * whether a wrong password was actually refused.
 */
describe("auth.login", async () => {
  const passwordHash = await bcrypt.hash("correct horse", 4);
  const userRow = { id: 3, openId: "u-3", email: "groomer@example.com", name: "Groomer", role: "admin", passwordHash };

  function database(rows: unknown[]) {
    const chain: any = {
      from: () => chain, where: () => chain, limit: () => Promise.resolve(rows),
      set: () => chain,
      then: (res: (v: unknown) => unknown) => Promise.resolve(undefined).then(res),
    };
    return { select: () => chain, update: () => chain };
  }

  function caller(ip: string) {
    const cookies: string[] = [];
    const ctx = {
      user: null, tenantId: null, accessibleTenantIds: [],
      req: { protocol: "https", headers: { "x-forwarded-for": ip } },
      res: { cookie: (name: string) => cookies.push(name) },
    } as any;
    return { call: appRouter.createCaller(ctx), cookies };
  }

  it("issues a session only for the right password", async () => {
    getDb.mockResolvedValue(database([userRow]));
    const ok = caller("198.51.100.1");
    await expect(ok.call.auth.login({ email: "groomer@example.com", password: "correct horse" })).resolves.toMatchObject({ success: true });
    expect(ok.cookies).toEqual([COOKIE_NAME]);

    const bad = caller("198.51.100.2");
    await expect(bad.call.auth.login({ email: "groomer@example.com", password: "wrong" })).rejects.toThrow("Invalid email or password");
    expect(bad.cookies).toEqual([]);
  });

  it("gives an unknown email the same answer as a wrong password", async () => {
    getDb.mockResolvedValue(database([]));
    await expect(caller("198.51.100.3").call.auth.login({ email: "nobody@example.com", password: "x" }))
      .rejects.toThrow("Invalid email or password");
  });

  it("stops guessing after ten failures from one address", async () => {
    getDb.mockResolvedValue(database([userRow]));
    const c = caller("198.51.100.4");
    for (let i = 0; i < 10; i++) {
      await expect(c.call.auth.login({ email: "groomer@example.com", password: `guess${i}` })).rejects.toThrow("Invalid email or password");
    }
    // Even the right password is refused until the window passes.
    await expect(c.call.auth.login({ email: "groomer@example.com", password: "correct horse" })).rejects.toThrow("Too many sign-in attempts");
  });
});
