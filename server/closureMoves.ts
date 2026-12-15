/**
 * The dogs booked on days about to be closed, and where they would go
 * (fix desk 0171, shared/closureMoves.ts). Read by staff.closurePlan to
 * show the list, and again by staff.closeSalon to move them, so the move
 * is always worked out from the diary as it is at that moment.
 */
import { and, eq, gte, inArray, lt, lte, notInArray } from "drizzle-orm";
import { appointments, clients, pets, staff, staffBlockouts } from "../drizzle/schema";
import { appointmentsByDate } from "./appointmentIndexHints";
import { brisbaneLocalInputValue, parseBrisbaneLocalDateTime } from "../shared/localDateTime";
import { addDaysToDateKey, blockoutDateKey, blockoutDateValue } from "../shared/staffBlockouts";
import { CLOSURE_MOVE_LOOKAHEAD_DAYS, firstOpenDayAfter } from "../shared/closureMoves";

export type ClosureBooking = {
  id: number;
  petName: string | null;
  clientName: string;
  startLocal: string;
  scheduledStart: Date;
  scheduledEnd: Date;
  staffName: string | null;
  workflowState: string;
};

export type ClosurePlan = {
  bookings: ClosureBooking[];
  /** Where they would go, or null if no open day was found. */
  target: string | null;
  /** Dogs already booked on the target day. */
  alreadyOnTarget: number;
};

/** Days every active groomer is already blocked out, from `fromKey` for the lookahead. */
async function salonClosedDays(db: any, tenantId: number, fromKey: string): Promise<Set<string>> {
  const roster = await db.select({ id: staff.id }).from(staff)
    .where(and(eq(staff.tenantId, tenantId), eq(staff.isActive, true)));
  if (roster.length === 0) return new Set();
  const ids = new Set<number>(roster.map((r: { id: number }) => r.id));
  const blocks = await db.select({ staffId: staffBlockouts.staffId, blockoutDate: staffBlockouts.blockoutDate })
    .from(staffBlockouts).where(and(
      eq(staffBlockouts.tenantId, tenantId),
      eq(staffBlockouts.isFullDay, true),
      gte(staffBlockouts.blockoutDate, blockoutDateValue(fromKey)),
      lte(staffBlockouts.blockoutDate, blockoutDateValue(addDaysToDateKey(fromKey, CLOSURE_MOVE_LOOKAHEAD_DAYS))),
    ));
  const off = new Map<string, Set<number>>();
  for (const b of blocks) {
    if (!ids.has(b.staffId)) continue;
    const key = blockoutDateKey(b.blockoutDate as Date);
    if (!off.has(key)) off.set(key, new Set());
    off.get(key)!.add(b.staffId);
  }
  return new Set(Array.from(off.entries()).filter(([, who]) => who.size >= ids.size).map(([key]) => key));
}

const live = (tenantId: number) => and(
  eq(appointments.tenantId, tenantId),
  notInArray(appointments.status, ["cancelled", "no_show"]),
  notInArray(appointments.workflowState, ["cancelled", "no_show"]),
);

export async function closurePlan(db: any, tenantId: number, days: string[]): Promise<ClosurePlan> {
  const first = days[0];
  const last = days[days.length - 1];
  const rows = await db.select({
    id: appointments.id,
    scheduledStart: appointments.scheduledStart,
    scheduledEnd: appointments.scheduledEnd,
    workflowState: appointments.workflowState,
    petName: pets.name,
    firstName: clients.firstName,
    lastName: clients.lastName,
    staffName: staff.name,
  }).from(appointments, appointmentsByDate)
    .leftJoin(pets, eq(pets.id, appointments.petId))
    .leftJoin(clients, eq(clients.id, appointments.clientId))
    .leftJoin(staff, eq(staff.id, appointments.staffId))
    .where(and(
      live(tenantId),
      gte(appointments.scheduledStart, parseBrisbaneLocalDateTime(`${first}T00:00:00`)),
      lt(appointments.scheduledStart, parseBrisbaneLocalDateTime(`${addDaysToDateKey(last, 1)}T00:00:00`)),
    ))
    .orderBy(appointments.scheduledStart);

  const bookings: ClosureBooking[] = rows.map((r: any) => ({
    id: r.id,
    petName: r.petName ?? null,
    clientName: [r.firstName, r.lastName].filter(Boolean).join(" "),
    startLocal: brisbaneLocalInputValue(new Date(r.scheduledStart)),
    scheduledStart: new Date(r.scheduledStart),
    scheduledEnd: new Date(r.scheduledEnd),
    staffName: r.staffName ?? null,
    workflowState: r.workflowState,
  }));
  if (bookings.length === 0) return { bookings, target: null, alreadyOnTarget: 0 };

  const closed = await salonClosedDays(db, tenantId, addDaysToDateKey(last, 1));
  const target = firstOpenDayAfter(last, closed);
  let alreadyOnTarget = 0;
  if (target) {
    const onTarget = await db.select({ id: appointments.id }).from(appointments, appointmentsByDate).where(and(
      live(tenantId),
      gte(appointments.scheduledStart, parseBrisbaneLocalDateTime(`${target}T00:00:00`)),
      lt(appointments.scheduledStart, parseBrisbaneLocalDateTime(`${addDaysToDateKey(target, 1)}T00:00:00`)),
    ));
    alreadyOnTarget = onTarget.length;
  }
  return { bookings, target, alreadyOnTarget };
}

/** Ids only, for the inArray guard on the move. */
export const scheduledOnly = (ids: number[]) => and(inArray(appointments.id, ids), eq(appointments.workflowState, "scheduled"));
