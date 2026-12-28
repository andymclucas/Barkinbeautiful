import { describe, expect, it, vi } from "vitest";

const { accessibleSalons, requireApprovedStaffTenant } = vi.hoisted(() => ({
  accessibleSalons: vi.fn(),
  requireApprovedStaffTenant: vi.fn(),
}));
vi.mock("./_core/context", () => ({ accessibleSalons }));
vi.mock("./staffAccess", () => ({ requireApprovedStaffTenant }));

import { callerCanReachTenant } from "./tenantReach";

const user = (role: string) => ({ id: 5, role }) as any;

describe("callerCanReachTenant — logged in is not the same as allowed", () => {
  it("lets an admin reach their own salon and not another one", async () => {
    // Anyone can make a salon at /signup and leave holding an admin
    // session for it. That admin must not see Barkin' Beautiful's dogs.
    requireApprovedStaffTenant.mockResolvedValue(null);
    accessibleSalons.mockResolvedValue([7]);
    expect(await callerCanReachTenant({}, user("admin"), 7)).toBe(true);
    expect(await callerCanReachTenant({}, user("admin"), 1)).toBe(false);
  });

  it("confines restricted staff to their profile's salon", async () => {
    requireApprovedStaffTenant.mockResolvedValue({ tenantId: 1 });
    expect(await callerCanReachTenant({}, user("staff"), 1)).toBe(true);
    expect(await callerCanReachTenant({}, user("staff"), 2)).toBe(false);
  });

  it("refuses an unapproved account and a row with no salon", async () => {
    requireApprovedStaffTenant.mockRejectedValue(new Error("awaiting approval"));
    expect(await callerCanReachTenant({}, user("staff"), 1)).toBe(false);
    expect(await callerCanReachTenant({}, user("admin"), null)).toBe(false);
  });
});
