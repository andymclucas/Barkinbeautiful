import { describe, expect, it, vi } from "vitest";

const { getUserByOpenId, getStaffProfileStatuses } = vi.hoisted(() => {
  process.env.JWT_SECRET ||= "test-only-session-secret-0123456789abcdef";
  return { getUserByOpenId: vi.fn(), getStaffProfileStatuses: vi.fn() };
});
vi.mock("./db", () => ({ getUserByOpenId, getStaffProfileStatuses, upsertUser: vi.fn() }));

import { sdk } from "./_core/sdk";

describe("a revoked groomer's existing session stops working", () => {
  it("refuses the very next request once the profile is revoked", async () => {
    const token = await sdk.createSessionToken("staff_groomer", { name: "Groomer" });
    const req = { headers: {} } as any;
    const { COOKIE_NAME } = await import("@shared/const");
    req.headers.cookie = `${COOKIE_NAME}=${token}`;
    getUserByOpenId.mockResolvedValue({ id: 77, openId: "staff_groomer", role: "admin", email: "g@example.com", lastSignedIn: new Date() });

    getStaffProfileStatuses.mockResolvedValue(["approved"]);
    await expect(sdk.authenticateRequest(req)).resolves.toMatchObject({ id: 77 });

    getStaffProfileStatuses.mockResolvedValue(["revoked"]);
    await expect(sdk.authenticateRequest(req)).rejects.toThrow("revoked");
  });
});

describe("a password change signs the login out everywhere", async () => {
  const { COOKIE_NAME } = await import("@shared/const");
  const { SignJWT } = await import("jose");
  const reqWith = (token: string) => ({ headers: { cookie: `${COOKIE_NAME}=${token}` } }) as any;
  const account = (sessionVersion: number) => ({ id: 78, openId: "staff_lauren", role: "admin", email: "l@example.com", lastSignedIn: new Date(), sessionVersion });

  it("keeps tokens issued before session versions existed working", async () => {
    // Signed exactly as the old code did — no version claim at all.
    const legacy = await new SignJWT({ openId: "staff_lauren", appId: "groomigo-self-hosted-password", name: "L" })
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode(process.env.JWT_SECRET!));
    getUserByOpenId.mockResolvedValue(account(0));
    getStaffProfileStatuses.mockResolvedValue(["approved"]);
    await expect(sdk.authenticateRequest(reqWith(legacy))).resolves.toMatchObject({ id: 78 });
  });

  it("refuses every token from before the change once the version moves on", async () => {
    const before = await sdk.createSessionToken("staff_lauren", { name: "L", sessionVersion: 0 });
    getUserByOpenId.mockResolvedValue(account(1));
    getStaffProfileStatuses.mockResolvedValue(["approved"]);
    await expect(sdk.authenticateRequest(reqWith(before))).rejects.toThrow("password was changed");

    const after = await sdk.createSessionToken("staff_lauren", { name: "L", sessionVersion: 1 });
    await expect(sdk.authenticateRequest(reqWith(after))).resolves.toMatchObject({ id: 78 });
  });
});
