/**
 * Enforcing days closed to new clients (ticket 0166) on every online
 * booking path: the public /book page, its staff preview, and the client
 * portal. Staff bookings never call this.
 */
import { and, eq, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { appointments, onlineBookingClosedDates } from "../drizzle/schema";
import { brisbaneDateKey } from "../shared/localDateTime";
import { NEW_CLIENT_CLOSED_MESSAGE, refusedAsNewClient } from "../shared/newClientClosedDates";

export async function closedDatesFor(db: any, tenantId: number): Promise<string[]> {
  const rows = await db.select({ date: onlineBookingClosedDates.date })
    .from(onlineBookingClosedDates)
    .where(eq(onlineBookingClosedDates.tenantId, tenantId));
  return rows.map((r: { date: string }) => r.date);
}

export async function completedGroomsFor(db: any, tenantId: number, clientId: number | null): Promise<number> {
  if (!clientId) return 0;
  const [row] = await db.select({ n: sql<number>`COUNT(*)` }).from(appointments)
    .where(and(eq(appointments.tenantId, tenantId), eq(appointments.clientId, clientId), eq(appointments.workflowState, "complete")));
  return Number(row?.n ?? 0);
}

/**
 * Throws, with the message the booking page shows, when a new client asks
 * for a day closed to new clients. `clientId` is null for someone with no
 * record yet, who is new by definition. Call BEFORE anything is written.
 */
export async function assertOpenToClient(db: any, tenantId: number, clientId: number | null, scheduledStart: Date): Promise<void> {
  const closedDates = await closedDatesFor(db, tenantId);
  const dateKey = brisbaneDateKey(scheduledStart);
  if (!closedDates.includes(dateKey)) return;
  const completedGrooms = await completedGroomsFor(db, tenantId, clientId);
  if (refusedAsNewClient({ dateKey, closedDates, completedGrooms })) {
    throw new TRPCError({ code: "BAD_REQUEST", message: NEW_CLIENT_CLOSED_MESSAGE });
  }
}
