/**
 * The database half of shared/rebookPrompt: is this client a member, and
 * do they already have a next booking? Read by the "Mark as Out?" dialog
 * (fix desk 0176) to decide whether to offer the rebook.
 */
import { and, asc, eq, gt, inArray, notInArray } from "drizzle-orm";
import { appointments } from "../drizzle/schema";
import { dayInZone } from "../shared/calendarDay";
import { NOT_A_NEXT_BOOKING, rebookPromptAtCheckout, type RebookPrompt } from "../shared/rebookPrompt";
import { clientIsMemberForAppointment } from "./memberLineDiscount";

export type NextVisitStatus = {
  isMember: boolean;
  /** ISO instant of their earliest later booking, or null. */
  nextBookingStart: string | null;
  prompt: RebookPrompt;
};

export async function nextVisitStatus(
  db: any,
  tenantId: number,
  appointmentId: number,
  now: Date = new Date(),
  timeZone = "Australia/Brisbane",
): Promise<NextVisitStatus | null> {
  const [source] = await db
    .select({
      id: appointments.id,
      clientId: appointments.clientId,
      petId: appointments.petId,
      sessionId: appointments.sessionId,
      scheduledStart: appointments.scheduledStart,
    })
    .from(appointments)
    .where(and(eq(appointments.id, appointmentId), eq(appointments.tenantId, tenantId)))
    .limit(1);
  if (!source?.clientId) return null;

  const isMember = await clientIsMemberForAppointment(db, tenantId, appointmentId);

  /*
   * The dogs on THIS visit, not the whole household. A sibling booked for
   * next month says nothing about the dog going home today with nothing,
   * which is the dog Lauren means by "fall off the radar".
   */
  const visitDogs: Array<{ petId: number }> = source.sessionId
    ? await db.select({ petId: appointments.petId })
        .from(appointments)
        .where(and(eq(appointments.tenantId, tenantId), eq(appointments.sessionId, source.sessionId)))
    : [{ petId: source.petId }];
  const petIds = Array.from(new Set(visitDogs.map((row) => Number(row.petId)).filter(Boolean)));
  if (petIds.length === 0) petIds.push(Number(source.petId));

  /*
   * These dogs' bookings from now on, soonest first. Today's visit, and any
   * other booking on the same day, is this visit and not the next one: a
   * second dog dropped later the same afternoon must not hide the prompt.
   */
  const upcoming: Array<{ id: number; sessionId: string | null; scheduledStart: Date }> = await db
    .select({ id: appointments.id, sessionId: appointments.sessionId, scheduledStart: appointments.scheduledStart })
    .from(appointments)
    .where(and(
      eq(appointments.tenantId, tenantId),
      eq(appointments.clientId, source.clientId),
      inArray(appointments.petId, petIds),
      gt(appointments.scheduledStart, now),
      notInArray(appointments.workflowState, [...NOT_A_NEXT_BOOKING]),
    ))
    .orderBy(asc(appointments.scheduledStart))
    .limit(20);

  const visitDay = dayInZone(source.scheduledStart, timeZone);
  const next = upcoming.find((row) =>
    row.id !== source.id
    && !(source.sessionId && row.sessionId === source.sessionId)
    && dayInZone(row.scheduledStart, timeZone) !== visitDay,
  );
  const nextBookingStart = next ? new Date(next.scheduledStart).toISOString() : null;

  return { isMember, nextBookingStart, prompt: rebookPromptAtCheckout({ isMember, nextBookingStart }) };
}
