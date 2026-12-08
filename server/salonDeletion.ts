/**
 * Deleting a salon from Groomigo, for good. Andy, 07/12/2026: "Add in
 * feature to delete salons". The rules on WHEN it may happen are in
 * shared/groomigoAdmin.ts (salonDeletionProblem); this file is HOW.
 *
 * Every table with a tenant_id is found from drizzle/schema.ts itself, not
 * listed by hand, so a table added next month is deleted too without
 * anyone remembering this file. The tables that hold a salon's rows
 * WITHOUT a tenant_id (an invoice's lines, an appointment's workflow log)
 * are listed below, and salonDeletion.test.ts fails when a new table is
 * neither of the two, so it has to be classified before it ships.
 *
 * Order matters: the database enforces foreign keys with ON DELETE NO
 * ACTION, so a row must go before the row it points at. The order is
 * worked out from the schema's own foreign keys. All of it runs in one
 * transaction: if any delete is refused, nothing at all is deleted.
 */
import { sql } from "drizzle-orm";
import { getTableConfig, MySqlTable } from "drizzle-orm/mysql-core";
import * as schema from "../drizzle/schema";
import {
  appointments, emailCampaigns, emailCampaignSends, invoiceLineItems, invoices, massTextBatches, massTextRecipientRows,
  membershipPayments, memberships, salonAccess, tenants, users, workflowLogs,
} from "../drizzle/schema";
import { GROOMIGO_OPERATOR_EMAILS } from "@shared/groomigoAdmin";

const HOME_SALON_ID = 1;

/** A salon's rows that carry no tenant_id, reached through their parent. */
export const PARENT_LINKED_TABLES: readonly { table: MySqlTable; column: string; parent: MySqlTable }[] = [
  { table: invoiceLineItems, column: "invoice_id", parent: invoices },
  { table: membershipPayments, column: "membership_id", parent: memberships },
  { table: workflowLogs, column: "appointment_id", parent: appointments },
  { table: emailCampaignSends, column: "campaign_id", parent: emailCampaigns },
  { table: massTextRecipientRows, column: "batch_id", parent: massTextBatches },
];

/**
 * Tables that belong to no salon, or that are deliberately left alone:
 * - signup_verifications, client_error_logs: platform-wide, keyed by email or page.
 * - uploaded_images, issue_report_video_chunks: file bytes keyed by storage
 *   key. A deleted salon's images are left orphaned, never shown, rather
 *   than risk deleting a key another salon's row still names.
 * - groomigo_admin_events: Groomigo's own history of what was done to the
 *   salon, the deletion included. It has no foreign key, so it can outlive it.
 */
export const LEFT_ALONE_TABLES: readonly string[] = [
  "tenants", "signup_verifications", "client_error_logs", "uploaded_images", "issue_report_video_chunks", "groomigo_admin_events",
];

function allTables(): MySqlTable[] {
  return (Object.values(schema) as unknown[]).filter((v): v is MySqlTable => v instanceof MySqlTable);
}

const nameOf = (t: MySqlTable) => getTableConfig(t).name;

/**
 * Every table with a tenant_id except users (handled on its own, below)
 * and the ones left alone, ordered so that a table is deleted from before
 * any table its foreign keys point at.
 */
export function tenantTablesInDeleteOrder(): MySqlTable[] {
  const scoped = allTables().filter((t) => {
    const c = getTableConfig(t);
    return c.columns.some((col) => col.name === "tenant_id") && c.name !== "users" && !LEFT_ALONE_TABLES.includes(c.name);
  });
  const names = new Set(scoped.map(nameOf));
  // For each table, the other scoped tables it points at.
  const pointsAt = new Map<string, Set<string>>();
  for (const t of scoped) {
    const targets = new Set<string>();
    for (const fk of getTableConfig(t).foreignKeys) {
      const target = nameOf(fk.reference().foreignTable);
      if (target !== nameOf(t) && names.has(target)) targets.add(target);
    }
    pointsAt.set(nameOf(t), targets);
  }
  // Repeatedly take the tables nothing remaining points at.
  const ordered: MySqlTable[] = [];
  let remaining = [...scoped];
  while (remaining.length) {
    const left = new Set(remaining.map(nameOf));
    const free = remaining.filter((t) => ![...left].some((other) => pointsAt.get(other)!.has(nameOf(t))));
    if (!free.length) throw new Error(`Foreign-key cycle among: ${[...left].join(", ")}`);
    // Alphabetical within a round, so the order is the same on every run.
    free.sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
    ordered.push(...free);
    remaining = remaining.filter((t) => !free.includes(t));
  }
  return ordered;
}

export type SalonDeletionResult = {
  rowsDeleted: number;
  tables: { table: string; rows: number }[];
  loginsDeleted: number;
  loginsKept: number;
};

const affected = (result: unknown): number => {
  const header = Array.isArray(result) ? result[0] : result;
  return Number((header as { affectedRows?: number } | undefined)?.affectedRows ?? 0);
};

/**
 * Delete the salon and everything it owns. The caller has already checked
 * salonDeletionProblem; the home salon is refused here as well, because
 * this is the one function that can do it.
 */
export async function deleteSalonEverywhere(db: any, salonId: number): Promise<SalonDeletionResult> {
  if (!Number.isInteger(salonId) || salonId <= 0 || salonId === HOME_SALON_ID) {
    throw new Error("Refusing to delete this salon.");
  }
  const tables: { table: string; rows: number }[] = [];
  let loginsDeleted = 0;
  let loginsKept = 0;

  await db.transaction(async (tx: any) => {
    // Logins first, while salon_access still says who else they work for.
    const logins: { id: number; email: string | null }[] = await tx.select({ id: users.id, email: users.email })
      .from(users).where(sql`${users.tenantId} = ${salonId}`);
    const otherSalonOf = new Map<number, number>();
    for (const login of logins) {
      const [elsewhere] = await tx.select({ tenantId: salonAccess.tenantId }).from(salonAccess)
        .where(sql`${salonAccess.userId} = ${login.id} AND ${salonAccess.tenantId} <> ${salonId}`).limit(1);
      const isOperator = GROOMIGO_OPERATOR_EMAILS.includes((login.email ?? "").trim().toLowerCase());
      if (elsewhere) otherSalonOf.set(login.id, Number(elsewhere.tenantId));
      else if (isOperator) otherSalonOf.set(login.id, HOME_SALON_ID);
    }

    for (const { table, column, parent } of PARENT_LINKED_TABLES) {
      const r = await tx.execute(sql`DELETE FROM ${table} WHERE ${sql.identifier(column)} IN (SELECT ${sql.identifier("id")} FROM ${parent} WHERE ${sql.identifier("tenant_id")} = ${salonId})`);
      tables.push({ table: nameOf(table), rows: affected(r) });
    }
    for (const table of tenantTablesInDeleteOrder()) {
      const r = await tx.execute(sql`DELETE FROM ${table} WHERE ${sql.identifier("tenant_id")} = ${salonId}`);
      tables.push({ table: nameOf(table), rows: affected(r) });
    }

    // A login that also works at another salon (or is Groomigo's own) is
    // moved there, not deleted; the rest go with the salon.
    for (const login of logins) {
      const moveTo = otherSalonOf.get(login.id);
      if (moveTo) {
        await tx.update(users).set({ tenantId: moveTo }).where(sql`${users.id} = ${login.id}`);
        loginsKept++;
      } else {
        await tx.execute(sql`DELETE FROM ${users} WHERE ${users.id} = ${login.id}`);
        loginsDeleted++;
      }
    }
    await tx.execute(sql`DELETE FROM ${tenants} WHERE ${tenants.id} = ${salonId}`);
  });

  const nonEmpty = tables.filter((t) => t.rows > 0);
  return {
    rowsDeleted: nonEmpty.reduce((n, t) => n + t.rows, 0) + loginsDeleted + 1,
    tables: nonEmpty,
    loginsDeleted,
    loginsKept,
  };
}
