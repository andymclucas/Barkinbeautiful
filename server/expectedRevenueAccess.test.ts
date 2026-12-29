import { describe, expect, it, vi, beforeEach } from "vitest";

const { getDb } = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock("./db", () => ({ getDb }));

import { appRouter } from "./routers";
import { TARGET_DENIED } from "./routers/expectedRevenue";

function emptyDatabase() {
  const chain: any = {
    from: () => chain,
    where: () => chain,
    set: () => chain,
    limit: () => Promise.resolve([]),
    then: (res: (v: unknown[]) => unknown, rej?: (r: unknown) => unknown) => Promise.resolve([]).then(res, rej),
  };
  return { select: vi.fn(() => chain), update: vi.fn(() => chain) };
}

// Owners, by the ids shared/staffAdministrators.ts lists; and a groomer who
// holds users.role = "admin", as most of the floor does.
const LAUREN = { id: 1, role: "admin", email: "barkinbeautiful@hotmail.com.au" } as any;
const GROOMER_ADMIN = { id: 105570008, role: "admin", email: "groomer@example.com" } as any;
const RESTRICTED = { id: 999, role: "staff", email: "bather@example.com" } as any;

const caller = (user: any) => appRouter.createCaller({ user, tenantId: 1 } as any);
const RANGE = { fromKey: "2027-01-04", toKey: "2027-01-10" };

beforeEach(() => {
  getDb.mockResolvedValue(emptyDatabase());
  vi.clearAllMocks();
});

describe("expected revenue (fix desk 0200)", () => {
  it("reads a week, says the owner may set the target", async () => {
    const r = await caller(LAUREN).expectedRevenue.get(RANGE);
    expect(r.days).toBe(7);
    expect(r.expected).toBe(0);
    expect(r.canSetTarget).toBe(true);
  });

  it("tells a non-owner they cannot set it", async () => {
    const r = await caller(GROOMER_ADMIN).expectedRevenue.get(RANGE);
    expect(r.canSetTarget).toBe(false);
  });

  it("restricted staff cannot read it", async () => {
    await expect(caller(RESTRICTED).expectedRevenue.get(RANGE)).rejects.toThrow();
  });

  it("only the owner can set the target", async () => {
    await expect(caller(GROOMER_ADMIN).expectedRevenue.setTarget({ weeklyTarget: 15600 })).rejects.toThrow(
      TARGET_DENIED,
    );
    await expect(caller(LAUREN).expectedRevenue.setTarget({ weeklyTarget: 15600 })).resolves.toEqual({
      weeklyTarget: 15600,
    });
  });
});
