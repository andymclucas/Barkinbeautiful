import { beforeEach, describe, expect, it, vi } from "vitest";

const { getDb, stripeFns } = vi.hoisted(() => ({
  getDb: vi.fn(),
  stripeFns: { pause: vi.fn(), resume: vi.fn(), cancel: vi.fn(), list: vi.fn(), configured: vi.fn(() => false) },
}));
vi.mock("./db", () => ({ getDb }));
vi.mock("./groomigoAdminStripe", () => ({
  groomigoStripeConfigured: stripeFns.configured,
  pauseSalonSubscription: stripeFns.pause,
  resumeSalonSubscription: stripeFns.resume,
  cancelSalonSubscriptionAtPeriodEnd: stripeFns.cancel,
  listSalonPayments: stripeFns.list,
}));

import { appRouter } from "./routers";
import { groomigoAdminEvents, staff, tenants, users } from "../drizzle/schema";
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
    await expect(caller("lauren@barkinbeautiful.com.au").groomigoAdmin.salons({})).rejects.toThrow(/Groomigo's operators/);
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

  it("switches off Barkin' Beautiful when asked, like any salon (Andy, 07/12/2026)", async () => {
    const writes: any[] = [];
    getDb.mockResolvedValue(database(new Map<unknown, any[]>([[tenants, [HOME]]]), writes));
    await expect(andy().groomigoAdmin.update({ salonId: 1, action: "suspend", reason: "Testing the lock screen" })).resolves.toMatchObject({ ok: true });
    expect(writes.length).toBeGreaterThan(0);
  });
});

describe("a salon's page in the console", () => {
  it("saves edited details, ABN formatted, owner's login changed", async () => {
    const writes: any[] = [];
    getDb.mockResolvedValue(database(new Map<unknown, any[]>([
      [tenants, [OTHER]], [staff, [{ id: 20, userId: 55 }]], [users, []],
    ]), writes));
    await andy().groomigoAdmin.updateDetails({
      salonId: 7, tradingName: "Paws", legalName: "Paws Pty Ltd", abn: "51824753556", gstRegistered: true,
      address: "", phone: "", email: "", ownerName: "Jo Harding", ownerMobile: "0412345678", ownerEmail: "Jo@Example.com",
    });
    expect(writes.find((w) => w.kind === "update" && w.table === tenants).values).toMatchObject({ name: "Paws", abn: "51 824 753 556" });
    expect(writes.find((w) => w.kind === "update" && w.table === users).values).toMatchObject({ email: "jo@example.com" });
  });

  it("refuses an owner sign-in email another login already uses", async () => {
    getDb.mockResolvedValue(database(new Map<unknown, any[]>([
      [tenants, [OTHER]], [staff, [{ id: 20, userId: 55 }]], [users, [{ id: 99 }]],
    ]), []));
    await expect(andy().groomigoAdmin.updateDetails({
      salonId: 7, tradingName: "Paws", legalName: "", abn: "", gstRegistered: false,
      address: "", phone: "", email: "", ownerName: "Jo Harding", ownerMobile: "", ownerEmail: "taken@example.com",
    })).rejects.toThrow(/already uses that email/);
  });

  it("pauses a salon that pays through Stripe in Stripe first, and refuses when the key is missing", async () => {
    const paying = { ...OTHER, stripeSubscriptionId: "sub_123" };
    stripeFns.configured.mockReturnValue(false);
    getDb.mockResolvedValue(database(new Map<unknown, any[]>([[tenants, [paying]]]), []));
    await expect(andy().groomigoAdmin.update({ salonId: 7, action: "pause" })).rejects.toThrow(/Stripe key is not set/);
    stripeFns.configured.mockReturnValue(true);
    await andy().groomigoAdmin.update({ salonId: 7, action: "cancel" });
    expect(stripeFns.cancel).toHaveBeenCalledWith("sub_123");
  });

  it("says payments are not connected while Groomigo's Stripe key is unset", async () => {
    stripeFns.configured.mockReturnValue(false);
    getDb.mockResolvedValue(database(new Map<unknown, any[]>([[tenants, [OTHER]]]), []));
    expect(await andy().groomigoAdmin.payments({})).toEqual({ configured: false, payments: [] });
  });
});
