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
