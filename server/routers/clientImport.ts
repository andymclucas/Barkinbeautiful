/**
 * Importing a salon's client list from MoeGo, or any spreadsheet saved as
 * CSV. Rules: shared/clientImport.ts.
 *
 * The browser reads the file and sends the rows; the server plans again
 * from those rows against the salon's own records before writing, so a
 * stale or tampered preview cannot create anything the plan would not.
 *
 * protectedProcedure: the owner brings their list across, not a groomer.
 * Every read and write is scoped to the caller's salon. Nothing here sends
 * a text or an email.
 */
import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { router, protectedProcedure, tenantOf } from "../_core/trpc";
import { getDb } from "../db";
import { clients, pets } from "../../drizzle/schema";
import { properName } from "@shared/personName";
import { MAX_IMPORT_ROWS, planClientImport, type ImportClient, type PlannedClient } from "@shared/clientImport";

const petInput = z.object({ name: z.string().min(1).max(100), breed: z.string().max(100) });
const rowInput = z.object({
  line: z.number().int(),
  firstName: z.string().max(100),
  lastName: z.string().max(100),
  phone: z.string().max(30),
  email: z.string().max(320),
  address: z.string().max(2000),
  notes: z.string().max(10000),
  tags: z.string().max(2000),
  externalId: z.string().max(100),
  pets: z.array(petInput).max(30),
});
const importInput = z.object({
  format: z.enum(["moego", "spreadsheet"]),
  rows: z.array(rowInput).min(1).max(MAX_IMPORT_ROWS),
});

async function database() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Database unavailable" });
  return db;
}

async function planFor(db: any, tenantId: number, rows: ImportClient[]) {
  const [existingClients, existingPets] = await Promise.all([
    db.select({
      id: clients.id, firstName: clients.firstName, lastName: clients.lastName,
      phone: clients.phone, email: clients.email, externalId: clients.moegoClientId,
    }).from(clients).where(eq(clients.tenantId, tenantId)),
    db.select({ id: pets.id, clientId: pets.clientId, name: pets.name }).from(pets).where(eq(pets.tenantId, tenantId)),
  ]);
  return planClientImport(rows, { clients: existingClients, pets: existingPets });
}

/** What the screen lists: enough to check, not the whole file back again. */
function summarise(item: PlannedClient) {
  const name = `${item.row.firstName} ${item.row.lastName}`.trim();
  return {
    line: item.row.line,
    name,
    action: item.action,
    matchedBy: item.action === "match" ? item.matchedBy : null,
    newPets: item.action === "skip" ? [] : item.newPets.map((p) => p.breed ? `${p.name} (${p.breed})` : p.name),
    reason: item.action === "skip" ? item.reason : null,
  };
}

export const clientImportRouter = router({
  preview: protectedProcedure.input(importInput).mutation(async ({ input, ctx }) => {
    const tenantId = tenantOf(ctx, undefined);
    const db = await database();
    const plan = await planFor(db, tenantId, input.rows);
    return { counts: plan.counts, items: plan.items.slice(0, 300).map(summarise), total: plan.items.length };
  }),

  commit: protectedProcedure.input(importInput).mutation(async ({ input, ctx }) => {
    const tenantId = tenantOf(ctx, undefined);
    const db = await database();
    const plan = await planFor(db, tenantId, input.rows);
    const fromMoego = input.format === "moego";
    let createdClients = 0;
    let createdPets = 0;

    // In chunks, each its own transaction: one bad row rolls back its
    // chunk, not an hour's work, and a re-run picks the rest up because
    // the plan matches what is already in.
    const work = plan.items.filter((i) => i.action !== "skip");
    for (let start = 0; start < work.length; start += 200) {
      const chunk = work.slice(start, start + 200);
      await db.transaction(async (tx: any) => {
        for (const item of chunk) {
          let clientId: number;
          if (item.action === "create") {
            const r = item.row;
            const [res] = await tx.insert(clients).values({
              tenantId,
              ...properName({ firstName: r.firstName, lastName: r.lastName }),
              phone: r.phone || null,
              email: r.email || null,
              address: r.address || null,
              // MoeGo's own notes and tags keep their MoeGo columns, the
              // way the earlier imports filed them, so they can be told
              // apart from notes written in Groomigo.
              ...(fromMoego
                ? { moegoNotes: r.notes || null, moegoTags: r.tags || null, moegoClientId: r.externalId || null }
                : { notes: r.notes || null }),
              referralSource: fromMoego ? "MoeGo import" : "Spreadsheet import",
            });
            clientId = Number((res as { insertId?: number }).insertId);
            if (!clientId) throw new Error(`Could not create ${r.firstName} ${r.lastName} (line ${r.line})`);
            createdClients++;
          } else if (item.action === "match") {
            clientId = item.clientId;
          } else continue;
          if (item.newPets.length) {
            await tx.insert(pets).values(item.newPets.map((p) => ({
              tenantId, clientId, name: p.name, breed: p.breed || null, species: "dog" as const,
            })));
            createdPets += item.newPets.length;
          }
        }
      });
    }
    console.log(`[clientImport] salon ${tenantId}: ${createdClients} clients and ${createdPets} pets from a ${input.format} file of ${input.rows.length} rows`);
    return { createdClients, createdPets, matched: plan.counts.matchedClients, skipped: plan.counts.skipped };
  }),
});
