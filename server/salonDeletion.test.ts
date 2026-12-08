import { describe, expect, it } from "vitest";
import { getTableConfig, MySqlTable } from "drizzle-orm/mysql-core";
import { MySqlDialect } from "drizzle-orm/mysql-core";
import * as schema from "../drizzle/schema";
import { LEFT_ALONE_TABLES, PARENT_LINKED_TABLES, deleteSalonEverywhere, tenantTablesInDeleteOrder } from "./salonDeletion";

const tables = (Object.values(schema) as unknown[]).filter((v): v is MySqlTable => v instanceof MySqlTable);
const name = (t: MySqlTable) => getTableConfig(t).name;
const hasTenant = (t: MySqlTable) => getTableConfig(t).columns.some((c) => c.name === "tenant_id");

describe("which tables a salon deletion reaches", () => {
  it("classifies every table in the schema", () => {
    // A new table must be one of: tenant_id (found automatically), reached
    // through a parent, or deliberately left alone. Anything else is a
    // salon's rows that deleting the salon would silently leave behind.
    const linked = new Set(PARENT_LINKED_TABLES.map((p) => name(p.table)));
    const unclassified = tables.filter((t) => !hasTenant(t) && !linked.has(name(t)) && !LEFT_ALONE_TABLES.includes(name(t)));
    expect(unclassified.map(name)).toEqual([]);
  });

  it("deletes from every tenant table but users, which is handled on its own", () => {
    const ordered = new Set(tenantTablesInDeleteOrder().map(name));
    const expected = tables.filter(hasTenant).map(name).filter((n) => n !== "users" && !LEFT_ALONE_TABLES.includes(n));
    expect([...ordered].sort()).toEqual(expected.sort());
    expect(ordered.has("groomigo_admin_events")).toBe(false);
  });

  it("deletes a row before the row its foreign key points at", () => {
    const order = tenantTablesInDeleteOrder().map(name);
    for (const t of tenantTablesInDeleteOrder()) {
      for (const fk of getTableConfig(t).foreignKeys) {
        const target = name(fk.reference().foreignTable);
        if (target === name(t) || !order.includes(target)) continue;
        expect(order.indexOf(name(t)), `${name(t)} must go before ${target}`).toBeLessThan(order.indexOf(target));
      }
    }
  });

  it("reaches every parent-linked table through a tenant table", () => {
    for (const p of PARENT_LINKED_TABLES) {
      expect(hasTenant(p.parent)).toBe(true);
      expect(getTableConfig(p.table).columns.some((c) => c.name === p.column)).toBe(true);
    }
  });
});

/** A database that records the SQL it is sent and runs none of it. */
function recordingDb(logins: { id: number; email: string | null }[] = [], accessElsewhere: Record<number, number> = {}) {
  const dialect = new MySqlDialect();
  const statements: string[] = [];
  const updates: { userId: number; tenantId: number }[] = [];
  let selectCall = 0;
  const tx = {
    execute: async (q: any) => { statements.push(dialect.sqlToQuery(q).sql + " :: " + JSON.stringify(dialect.sqlToQuery(q).params)); return [{ affectedRows: 1 }]; },
    select: () => ({
      from: () => ({
        where: () => {
          const call = selectCall++;
          const rows = call === 0 ? logins : (() => {
            const login = logins[call - 1];
            return login && accessElsewhere[login.id] ? [{ tenantId: accessElsewhere[login.id] }] : [];
          })();
          return Object.assign(Promise.resolve(rows), { limit: async () => rows });
        },
      }),
    }),
    update: () => ({ set: (v: any) => ({ where: async (w: any) => { updates.push({ userId: Number(dialect.sqlToQuery(w).params[0]), tenantId: v.tenantId }); } }) }),
  };
  const db = { transaction: async (fn: any) => fn(tx) };
  return { db, statements, updates };
}

describe("deleteSalonEverywhere", () => {
  it("refuses Barkin' Beautiful and nonsense ids before touching anything", async () => {
    for (const id of [1, 0, -3, 1.5]) {
      const { db, statements } = recordingDb();
      await expect(deleteSalonEverywhere(db, id)).rejects.toThrow(/Refusing/);
      expect(statements).toEqual([]);
    }
  });

  it("names the salon in every delete, and deletes the tenant row last", async () => {
    const { db, statements } = recordingDb();
    await deleteSalonEverywhere(db, 42);
    expect(statements.length).toBe(PARENT_LINKED_TABLES.length + tenantTablesInDeleteOrder().length + 1);
    for (const s of statements) {
      expect(s.startsWith("delete from") || s.startsWith("DELETE FROM")).toBe(true);
      expect(s).toContain("[42]");
    }
    expect(statements.at(-1)).toMatch(/DELETE FROM `tenants` WHERE `tenants`.`id` = \?/);
  });

  it("moves a login that works elsewhere or is Groomigo's own, and deletes the rest", async () => {
    const { db, statements, updates } = recordingDb(
      [{ id: 10, email: "owner@test.com" }, { id: 11, email: "groomer@test.com" }, { id: 12, email: "mclucas.andy@gmail.com" }],
      { 11: 5 },
    );
    const result = await deleteSalonEverywhere(db, 42);
    expect(updates).toEqual([{ userId: 11, tenantId: 5 }, { userId: 12, tenantId: 1 }]);
    expect(result.loginsDeleted).toBe(1);
    expect(result.loginsKept).toBe(2);
    expect(statements.some((s) => s.includes("DELETE FROM `users`") && s.includes("[10]"))).toBe(true);
    expect(statements.some((s) => s.includes("DELETE FROM `users`") && (s.includes("[11]") || s.includes("[12]")))).toBe(false);
  });
});
