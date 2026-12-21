/**
 * Enforcing closed days on every online booking path: the public /book
 * page, its staff preview, and the client portal. Staff bookings never
 * call this.
 *
 * Two kinds of day share one list (shared/newClientClosedDates.ts): closed
 * to new clients (ticket 0166) and closed to everyone (22/12/2026).
 */
import { and, eq, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { appointments, onlineBookingClosedDates } from "../drizzle/schema";
import { brisbaneDateKey } from "../shared/localDateTime";
import {
  NEW_CLIENT_CLOSED_MESSAGE,
  ONLINE_CLOSED_MESSAGE,
  asClosedTo,
  closedDayRefusal,
  type ClosedDay,
} from "../shared/newClientClosedDates";

export async function closedDaysFor(db: any, tenantId: number): Promise<ClosedDay[]> {
  const rows = await db.select({ date: onlineBookingClosedDates.date, closedTo: onlineBookingClosedDates.closedTo })
    .from(onlineBookingClosedDates)
    .where(eq(onlineBookingClosedDates.tenantId, tenantId));
  return rows.map((r: { date: string; closedTo: string | null }) => ({ date: r.date, closedTo: asClosedTo(r.closedTo) }));
}

/** The days closed to new clients only, as the booking page has always read them. */
export async function closedDatesFor(db: any, tenantId: number): Promise<string[]> {
  return (await closedDaysFor(db, tenantId)).filter((d) => d.closedTo === "new_clients").map((d) => d.date);
}

/** Is this Brisbane day closed to everyone online? One indexed lookup. */
export async function isClosedToEveryone(db: any, tenantId: number, dateKey: string): Promise<boolean> {
  const [row] = await db.select({ id: onlineBookingClosedDates.id }).from(onlineBookingClosedDates)
    .where(and(
      eq(onlineBookingClosedDates.tenantId, tenantId),
      eq(onlineBookingClosedDates.date, dateKey),
      eq(onlineBookingClosedDates.closedTo, "everyone"),
    )).limit(1);
  return Boolean(row);
}

export async function completedGroomsFor(db: any, tenantId: number, clientId: number | null): Promise<number> {
  if (!clientId) return 0;
  const [row] = await db.select({ n: sql<number>`COUNT(*)` }).from(appointments)
    .where(and(eq(appointments.tenantId, tenantId), eq(appointments.clientId, clientId), eq(appointments.workflowState, "complete")));
  return Number(row?.n ?? 0);
}

/**
 * Throws, with the message the booking page shows, when the day is closed
 * to everyone, or closed to new clients and this client is new. `clientId`
 * is null for someone with no record yet, who is new by definition. Call
 * BEFORE anything is written.
 */
export async function assertOpenToClient(db: any, tenantId: number, clientId: number | null, scheduledStart: Date): Promise<void> {
  const days = await closedDaysFor(db, tenantId);
  const dateKey = brisbaneDateKey(scheduledStart);
  if (!days.some((d) => d.date === dateKey)) return;
  const completedGrooms = await completedGroomsFor(db, tenantId, clientId);
  const refusal = closedDayRefusal({ dateKey, days, completedGrooms });
  if (refusal === "everyone") throw new TRPCError({ code: "BAD_REQUEST", message: ONLINE_CLOSED_MESSAGE });
  if (refusal === "new_client") throw new TRPCError({ code: "BAD_REQUEST", message: NEW_CLIENT_CLOSED_MESSAGE });
}
