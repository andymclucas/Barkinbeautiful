import { beforeEach, describe, expect, it, vi } from "vitest";

const { getDb, notifyOwner } = vi.hoisted(() => ({ getDb: vi.fn(), notifyOwner: vi.fn() }));
vi.mock("./db", () => ({ getDb }));
vi.mock("./ownerNotification", () => ({ notifyOwner }));

import { appRouter } from "./routers";
import { tenants, users } from "../drizzle/schema";
import { forgetTrialState } from "./trialState";

/** Rows per table; records every update's values. */
function database(rows: Map<unknown, Array<Record<string, unknown>>>, updates: Array<{ table: unknown; values: Record<string, unknown> }>) {
  const make = (table?: unknown): any => {
    const list = () => rows.get(table) ?? [];
    const chain: any = {
      from: (t: unknown) => make(t), where: () => chain, orderBy: () => chain, innerJoin: () => chain, leftJoin: () => chain,
      limit: (n: number) => Promise.resolve(list().slice(0, n)),
      then: (res: any, rej?: any) => Promise.resolve(list()).then(res, rej),
    };
    return chain;
  };
  return {
    select: () => make(),
    update: (table: unknown) => ({ set: (values: Record<string, unknown>) => ({ where: async () => { updates.push({ table, values }); } }) }),
  };
}

const NEW_SALON = { id: 7, name: "TEST Groomigo Salon", slug: "test-groomigo-salon", billingExempt: 1, trialEndsAt: null, onboardedAt: null };
const owner = () => appRouter.createCaller({ user: { id: 5, role: "admin" }, tenantId: 7, accessibleTenantIds: [7] } as any);
const groomer = () => appRouter.createCaller({ user: { id: 6, role: "staff" }, tenantId: 7, accessibleTenantIds: [7] } as any);

beforeEach(() => {
  forgetTrialState();
  vi.clearAllMocks();
  notifyOwner.mockResolvedValue(true);
});

describe("the /welcome steps", () => {
  it("send a new salon through them, and never Barkin' Beautiful", async () => {
    getDb.mockResolvedValue(database(new Map<unknown, any[]>([[tenants, [NEW_SALON]], [users, [{ name: "Andy TEST", email: "a@b.c" }]]]), []));
    expect((await owner().salonOnboarding.status()).required).toBe(true);
    const home = appRouter.createCaller({ user: { id: 1, role: "admin" }, tenantId: 1, accessibleTenantIds: [1] } as any);
    getDb.mockResolvedValue(database(new Map<unknown, any[]>([[tenants, [{ ...NEW_SALON, id: 1 }]]]), []));
    expect((await home.salonOnboarding.status()).required).toBe(false);
  });

  it("refuse an ABN that does not check out, and save one that does", async () => {
    const updates: any[] = [];
    getDb.mockResolvedValue(database(new Map<unknown, any[]>([[tenants, [NEW_SALON]]]), updates));
    const details = {
      tradingName: "TEST Groomigo Salon", legalName: "Test Pty Ltd", abn: "12 345 678 901", gstRegistered: false,
      address: "1 Main St, Brisbane QLD 4000", phone: "07 3000 0000", email: "salon@example.com",
    };
    await expect(owner().salonOnboarding.saveBusiness(details)).rejects.toThrow(/ABN does not check out/);
    await owner().salonOnboarding.saveBusiness({ ...details, abn: "51824753556" });
    expect(updates.at(-1)).toMatchObject({ table: tenants, values: { abn: "51 824 753 556", legalName: "Test Pty Ltd" } });
  });

  it("will not let a salon finish by skipping the earlier steps", async () => {
    getDb.mockResolvedValue(database(new Map<unknown, any[]>([[tenants, [NEW_SALON]]]), []));
    await expect(owner().salonOnboarding.finish({ plan: "none", source: null })).rejects.toThrow(/business details first/);
  });

  it("tell Groomigo when a salon asks for the import to be done for them, and charge nothing", async () => {
    const updates: any[] = [];
    const done = { ...NEW_SALON, legalName: "Test Pty Ltd", abn: "51 824 753 556", ownerMobile: "0412345678", email: "s@e.com" };
    getDb.mockResolvedValue(database(new Map<unknown, any[]>([[tenants, [done]], [users, [{ name: "Andy TEST", email: "a@b.c" }]]]), updates));
    await owner().salonOnboarding.finish({ plan: "done_for_you", source: "moego" });
    expect(updates.at(-1)?.values).toMatchObject({ migrationPlan: "done_for_you", migrationSource: "moego" });
    expect(updates.at(-1)?.values.onboardedAt).toBeInstanceOf(Date);
    expect(notifyOwner).toHaveBeenCalledWith(expect.objectContaining({ title: expect.stringContaining("moving from MoeGo") }));
  });

  it("leave the steps to the owner, not a groomer", async () => {
    getDb.mockResolvedValue(database(new Map<unknown, any[]>([[tenants, [NEW_SALON]]]), []));
    await expect(groomer().salonOnboarding.finish({ plan: "none", source: null })).rejects.toThrow();
  });
});
