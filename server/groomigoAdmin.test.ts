import { beforeEach, describe, expect, it, vi } from "vitest";

const { getDb } = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock("./db", () => ({ getDb }));

import { appRouter } from "./routers";
import { groomigoAdminEvents, tenants } from "../drizzle/schema";
import { forgetTrialState } from "./trialState";

function database(rows: Map<unknown, any[]>, writes: Array<{ kind: string; table: unknown; values: any }>) {
  const make = (table?: unknown): any => {
    const list = () => rows.get(table) ?? [];
    const chain: any = {
      from: (t: unknown) => make(t), where: () => chain, orderBy: () => chain, groupBy: () => chain, innerJoin: () => chain, leftJoin: () => chain,
      limit: (n: number) => Promise.resolve(list().slice(0, n)),
      then: (res: any, rej?: any) => Promise.resolve(list()).then(res, rej),
    };
    return chain;
  };
  return {
    select: () => make(),
    insert: (table: unknown) => ({ values: async (values: any) => { writes.push({ kind: "insert", table, values }); return [{ insertId: 1 }]; } }),
    update: (table: unknown) => ({ set: (values: any) => ({ where: async () => { writes.push({ kind: "update", table, values }); } }) }),
  };
}

const HOME = { id: 1, name: "Barkin' Beautiful", billingExempt: 1, trialEndsAt: null, suspendedAt: null };
const OTHER = { id: 7, name: "TEST Groomigo Salon", billingExempt: 0, trialEndsAt: null, suspendedAt: null };
const caller = (email: string, role = "admin") =>
  appRouter.createCaller({ user: { id: 3, role, email }, tenantId: 1, accessibleTenantIds: [1] } as any);
const andy = () => caller("mclucas.andy@gmail.com");

beforeEach(() => { forgetTrialState(); vi.clearAllMocks(); });

describe("the Groomigo admin screen", () => {
  it("is Andy's alone, not every Barkin' Beautiful admin's", async () => {
    getDb.mockResolvedValue(database(new Map<unknown, any[]>([[tenants, [HOME, OTHER]]]), []));
    await expect(caller("lauren@barkinbeautiful.com.au").groomigoAdmin.salons()).rejects.toThrow(/Groomigo's operators/);
    await expect(caller("lauren@barkinbeautiful.com.au").groomigoAdmin.update({ salonId: 7, action: "set_free" })).rejects.toThrow(/Groomigo's operators/);
    expect(await caller("lauren@barkinbeautiful.com.au").groomigoAdmin.amOperator()).toEqual({ operator: false });
    expect(await andy().groomigoAdmin.amOperator()).toEqual({ operator: true });
  });

  it("switches a salon off with a reason and records who did it", async () => {
    const writes: any[] = [];
    getDb.mockResolvedValue(database(new Map<unknown, any[]>([[tenants, [OTHER]]]), writes));
    await andy().groomigoAdmin.update({ salonId: 7, action: "suspend", reason: "Unpaid since November" });
    expect(writes.find((w) => w.kind === "update" && w.table === tenants).values).toMatchObject({ suspendedReason: "Unpaid since November" });
    expect(writes.find((w) => w.table === groomigoAdminEvents).values).toMatchObject({ tenantId: 7, actorUserId: 3, action: "suspend" });
  });

  it("never switches off Barkin' Beautiful", async () => {
    const writes: any[] = [];
    getDb.mockResolvedValue(database(new Map<unknown, any[]>([[tenants, [HOME]]]), writes));
    await expect(andy().groomigoAdmin.update({ salonId: 1, action: "suspend", reason: "x" })).rejects.toThrow(/Groomigo's own salon/);
    expect(writes).toEqual([]);
  });
});
