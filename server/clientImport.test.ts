import { beforeEach, describe, expect, it, vi } from "vitest";

const { getDb } = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock("./db", () => ({ getDb }));

import { appRouter } from "./routers";
import { clients, pets, tenants } from "../drizzle/schema";
import { forgetTrialState } from "./trialState";
import { readClientFile } from "@shared/clientImport";

type Insert = { table: unknown; values: any };

function database(rows: Map<unknown, any[]>, inserts: Insert[]) {
  let nextId = 500;
  const make = (table?: unknown): any => {
    const list = () => rows.get(table) ?? [];
    const chain: any = {
      from: (t: unknown) => make(t), where: () => chain, orderBy: () => chain, innerJoin: () => chain, leftJoin: () => chain,
      limit: (n: number) => Promise.resolve(list().slice(0, n)),
      then: (res: any, rej?: any) => Promise.resolve(list()).then(res, rej),
    };
    return chain;
  };
  const insert = (table: unknown) => ({ values: async (values: any) => { inserts.push({ table, values }); return [{ insertId: nextId++ }]; } });
  const db: any = { select: () => make(), insert, update: () => ({ set: () => ({ where: async () => {} }) }) };
  db.transaction = async (fn: any) => fn({ insert, select: () => make() });
  return db;
}

const SALON = { id: 7, name: "TEST Groomigo Salon", billingExempt: 1, trialEndsAt: null };
const owner = () => appRouter.createCaller({ user: { id: 5, role: "admin" }, tenantId: 7, accessibleTenantIds: [7] } as any);
const groomer = () => appRouter.createCaller({ user: { id: 6, role: "staff" }, tenantId: 7, accessibleTenantIds: [7] } as any);

const FILE = readClientFile([
  `"First name"\t,"Last name"\t,"Primary contact"\t,"email"\t,"notes"\t,"tags"\t,"pet(Breed)"`,
  `"Jo"\t,"Harding"\t,"0412345678"\t,""\t,"Side gate, not front"\t,"VIP"\t,"Toddy(Lhasa Apso),Rex(Kelpie)"`,
  `"Ann"\t,"Lee"\t,"0400000009"\t,""\t,""\t,""\t,"Bella(Poodle (Toy))"`,
].join("\n"));

beforeEach(() => { forgetTrialState(); vi.clearAllMocks(); });

describe("importing a client list", () => {
  it("adds new clients with their pets, in the caller's salon, and only the missing pet for one already here", async () => {
    const inserts: Insert[] = [];
    getDb.mockResolvedValue(database(new Map<unknown, any[]>([
      [tenants, [SALON]],
      [clients, [{ id: 40, firstName: "Ann", lastName: "Lee", phone: "+61 400 000 009", email: null, externalId: null }]],
      [pets, [{ id: 1, clientId: 40, name: "Bella" }]],
    ]), inserts));
    const r = await owner().clientImport.commit({ format: FILE.format, rows: FILE.clients });
    expect(r).toMatchObject({ createdClients: 1, createdPets: 2, matched: 1 });
    const client = inserts.find((i) => i.table === clients)!.values;
    expect(client).toMatchObject({ tenantId: 7, firstName: "Jo", lastName: "Harding", moegoNotes: "Side gate, not front", moegoTags: "VIP" });
    const petRows = inserts.filter((i) => i.table === pets).flatMap((i) => i.values);
    expect(petRows.map((p: any) => [p.tenantId, p.name])).toEqual([[7, "Toddy"], [7, "Rex"]]);
  });

  it("is the owner's job, not a groomer's", async () => {
    getDb.mockResolvedValue(database(new Map<unknown, any[]>([[tenants, [SALON]]]), []));
    await expect(groomer().clientImport.commit({ format: FILE.format, rows: FILE.clients })).rejects.toThrow();
  });
});
