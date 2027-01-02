/**
 * Booking requests: bookings clients made themselves, waiting for the salon.
 *
 * Andy, 27/11/2026 (see shared/bookingRequests.ts). A client's booking from
 * /book or the portal lands as "pending"; staff see it here, open it on the
 * calendar, and approve it, which makes it "confirmed" and tells the client
 * by text and email (ticket 0101, server/bookingApproval.ts).
 *
 * protectedProcedure: owners and admins, the people who take bookings.
 * Restricted staff (groomers on their own diary) neither see nor approve.
 */
import { z } from "zod";
import { and, asc, desc, eq, gt, inArray, notInArray, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { router, protectedProcedure, requireCallerTenant } from "../_core/trpc";
import { getDb } from "../db";
import { appointments, clients, pets, smsLogs, staff, workflowLogs } from "../../drizzle/schema";
import { DECLINE_TEXT_MAX, declineTextToSend } from "@shared/bookingDecline";
import { sendSms } from "../sms";
import { onlineBookingOutcome, REQUEST_STALE_AFTER_MS } from "@shared/bookingRequests";
import { brisbaneDateKey } from "@shared/localDateTime";
import { calendarAppointmentHref } from "@shared/calendarDeepLink";
import { summariseBookingSources } from "@shared/bookingSource";
import { notifyBookingApproved } from "../bookingApproval";
import { chargeOnlineDeposit } from "../onlineBookingDeposit";

/** The one definition of an open request in SQL; the sidebar count uses it too. */
export function openRequestWhere(tenantId: number) {
  return and(
    eq(appointments.tenantId, tenantId),
    eq(appointments.bookedOnline, true),
    eq(appointments.status, "pending"),
    notInArray(appointments.workflowState, ["cancelled", "no_show"]),
    gt(appointments.scheduledStart, new Date(Date.now() - REQUEST_STALE_AFTER_MS)),
  );
}

export const bookingRequestsRouter = router({
  /** Every open request, soonest first. */
  list: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return [];
    const tenantId = requireCallerTenant(ctx);
    const rows = await db.select({
      id: appointments.id,
      sessionId: appointments.sessionId,
      scheduledStart: appointments.scheduledStart,
      scheduledEnd: appointments.scheduledEnd,
      serviceType: appointments.serviceType,
      price: appointments.price,
      notes: appointments.notes,
      bookingSource: appointments.bookingSource,
      bookingCampaign: appointments.bookingCampaign,
      createdAt: appointments.createdAt,
      clientId: appointments.clientId,
      clientFirstName: clients.firstName,
      clientLastName: clients.lastName,
      clientPhone: clients.phone,
      petId: appointments.petId,
      petName: pets.name,
      petBreed: pets.breed,
      petWeightKg: pets.weightKg,
      staffName: staff.name,
    })
      .from(appointments)
      .innerJoin(clients, eq(clients.id, appointments.clientId))
      .innerJoin(pets, eq(pets.id, appointments.petId))
      .leftJoin(staff, eq(staff.id, appointments.staffId))
      .where(openRequestWhere(tenantId))
      .orderBy(asc(appointments.scheduledStart))
      .limit(200);
    return rows.map((r) => ({
      ...r,
      calendarHref: calendarAppointmentHref(r.id, brisbaneDateKey(new Date(r.scheduledStart))),
    }));
  }),

  /**
   * Every online booking, whatever became of it, newest request first
   * (Andy, 01/12/2026: "Need to keep track of all online bookings. Have a
   * full history of booked - including any that didn't get approved").
   * The outcome is worked out by onlineBookingOutcome in shared/.
   *
   * A booking somebody DELETES is gone from the table, so it is not here;
   * cancelled, no-show and never-approved ones all are.
   */
  history: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return [];
    const tenantId = requireCallerTenant(ctx);
    const rows = await db.select({
      id: appointments.id,
      sessionId: appointments.sessionId,
      scheduledStart: appointments.scheduledStart,
      serviceType: appointments.serviceType,
      price: appointments.price,
      status: appointments.status,
      workflowState: appointments.workflowState,
      bookingSource: appointments.bookingSource,
      bookingCampaign: appointments.bookingCampaign,
      createdAt: appointments.createdAt,
      clientId: appointments.clientId,
      clientFirstName: clients.firstName,
      clientLastName: clients.lastName,
      petName: pets.name,
      petBreed: pets.breed,
      staffName: staff.name,
    })
      .from(appointments)
      .innerJoin(clients, eq(clients.id, appointments.clientId))
      .innerJoin(pets, eq(pets.id, appointments.petId))
      .leftJoin(staff, eq(staff.id, appointments.staffId))
      .where(and(eq(appointments.tenantId, tenantId), eq(appointments.bookedOnline, true)))
      .orderBy(desc(appointments.createdAt), desc(appointments.id))
      .limit(500);
    const now = new Date();
    return rows.map((r) => ({
      ...r,
      outcome: onlineBookingOutcome(r, now),
      calendarHref: calendarAppointmentHref(r.id, brisbaneDateKey(new Date(r.scheduledStart))),
    }));
  }),

  /**
   * Where the last 30 days of online bookings came from (Andy, 30/11/2026:
   * booking source tracking). Every online booking, approved or not.
   * Grouped by the plain column, which ONLY_FULL_GROUP_BY accepts.
   */
  sourceSummary: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return [];
    const tenantId = requireCallerTenant(ctx);
    const rows = await db.select({ source: appointments.bookingSource, n: sql<number>`COUNT(*)` })
      .from(appointments)
      .where(and(
        eq(appointments.tenantId, tenantId),
        eq(appointments.bookedOnline, true),
        gt(appointments.createdAt, new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)),
      ))
      .groupBy(appointments.bookingSource);
    return summariseBookingSources(rows.map((r) => ({ source: r.source, n: Number(r.n) })));
  }),

  /**
   * Approve one request. Any other dogs booked in the same request (a
   * family booking shares a session) are approved with it, so a household
   * is never left half confirmed.
   */
  approve: protectedProcedure
    .input(z.object({ appointmentId: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const tenantId = requireCallerTenant(ctx);
      const [appt] = await db.select({ id: appointments.id, sessionId: appointments.sessionId })
        .from(appointments)
        .where(and(eq(appointments.id, input.appointmentId), openRequestWhere(tenantId)))
        .limit(1);
      if (!appt) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "That booking is not waiting for approval any more." });
      }
      const ids = [appt.id];
      if (appt.sessionId) {
        const family = await db.select({ id: appointments.id }).from(appointments)
          .where(and(eq(appointments.sessionId, appt.sessionId), openRequestWhere(tenantId)));
        for (const f of family) if (!ids.includes(f.id)) ids.push(f.id);
      }
      const result = await db.update(appointments).set({ status: "confirmed" })
        .where(and(inArray(appointments.id, ids), openRequestWhere(tenantId)));
      // Only the approval that actually moved the rows tells the client, so
      // a double tap or two staff approving at once sends one message.
      const moved = Number((result as any)?.[0]?.affectedRows ?? (result as any)?.affectedRows ?? 0);
      const notice = moved > 0 ? await notifyBookingApproved(db, tenantId, ids) : null;
      // Ticket 0201: the $50 deposit on a $100+ online booking is taken
      // now, from the card saved at booking. Only the approval that moved
      // the rows charges, and chargeOnlineDeposit never charges twice.
      const deposit = moved > 0 ? await chargeOnlineDeposit(db, tenantId, ids) : null;
      return {
        depositCharged: deposit?.state === "charged",
        depositProblem: deposit?.state === "not_charged" ? deposit.reason : null,
        approved: ids.length,
        ids,
        texted: notice?.text.sent === true,
        textSkipped: notice && !notice.text.sent ? notice.text.reason : null,
        emailed: notice?.emailed === true,
        emailSkipped: notice?.emailSkipped ?? null,
      };
    }),

  /**
   * Decline one request (ticket 0166): the booking and any other dogs in
   * the same request are cancelled, freeing their time, and the client is
   * texted the words the person declining chose, or nothing if they left
   * it blank. Only the decline that actually moved the rows texts, so a
   * double tap sends one message.
   */
  decline: protectedProcedure
    .input(z.object({
      appointmentId: z.number().int().positive(),
      text: z.string().max(DECLINE_TEXT_MAX).nullable().default(null),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const tenantId = requireCallerTenant(ctx);
      const [appt] = await db.select({
        id: appointments.id, sessionId: appointments.sessionId, clientId: appointments.clientId,
        phone: clients.phone,
      })
        .from(appointments)
        .leftJoin(clients, and(eq(clients.id, appointments.clientId), eq(clients.tenantId, tenantId)))
        .where(and(eq(appointments.id, input.appointmentId), openRequestWhere(tenantId)))
        .limit(1);
      if (!appt) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "That booking is not waiting for approval any more." });
      }
      const rows = [{ id: appt.id }];
      if (appt.sessionId) {
        const family = await db.select({ id: appointments.id }).from(appointments)
          .where(and(eq(appointments.sessionId, appt.sessionId), openRequestWhere(tenantId)));
        for (const f of family) if (!rows.some(r => r.id === f.id)) rows.push(f);
      }
      const ids = rows.map(r => r.id);
      // cancellationSmsSentAt is stamped so the automated cancellation
      // notice, which groups a client's same-time bookings, never names a
      // declined dog later: the person declining has already told them.
      const result = await db.update(appointments).set({ workflowState: "cancelled", status: "cancelled", cancellationSmsSentAt: new Date() })
        .where(and(inArray(appointments.id, ids), openRequestWhere(tenantId)));
      // Only the decline that actually moved rows logs and texts, so a
      // double tap or two people declining at once sends one message.
      const moved = Number((result as any)?.[0]?.affectedRows ?? (result as any)?.affectedRows ?? 0);
      if (moved === 0) return { declined: 0, texted: false, textError: null as string | null };
      // Only the rows this decline actually moved. A dog approved by
      // someone else in between stays approved, and is neither logged nor
      // texted about.
      const declinedRows = await db.select({ id: appointments.id }).from(appointments)
        .where(and(inArray(appointments.id, ids), eq(appointments.tenantId, tenantId), eq(appointments.status, "cancelled")));
      const declinedIds = declinedRows.map(r => r.id);
      if (declinedIds.length === 0) return { declined: 0, texted: false, textError: null };

      const userId = ctx.user?.id ? Number(ctx.user.id) : null;
      const [me] = userId
        ? await db.select({ id: staff.id }).from(staff).where(and(eq(staff.userId, userId), eq(staff.tenantId, tenantId))).limit(1)
        : [];
      // A pending request has not arrived, so it was still "scheduled".
      await db.insert(workflowLogs).values(declinedIds.map(id => ({
        appointmentId: id, fromState: "scheduled" as const, toState: "cancelled" as const,
        changedByStaffId: me?.id, notes: "Online booking request declined",
      })));

      if (moved < ids.length) {
        return { declined: declinedIds.length, texted: false, textError: "Someone approved part of this booking at the same time, so no text went. Check the calendar." };
      }

      const body = declineTextToSend(input.text);
      if (!body) return { declined: declinedIds.length, texted: false, textError: null };
      if (!appt.phone) return { declined: declinedIds.length, texted: false, textError: "No mobile number on file, so no text went." };
      // trigger "staff": a person pressed Decline with these words on screen.
      const sent = await sendSms(appt.phone, body, { tenantId, trigger: "staff" });
      // smsLogs is the Messages thread, so the attempt goes in either way.
      await db.insert(smsLogs).values({
        tenantId, clientId: appt.clientId, appointmentId: appt.id, toNumber: appt.phone, body,
        twilioSid: sent.sid, status: sent.success ? "sent" : "failed",
        // "custom", not "cancellation": these are words a person typed,
        // and the automated cancellation's burst breaker counts its type.
        type: "custom", direction: "outbound", errorMessage: sent.error,
      });
      return { declined: declinedIds.length, texted: sent.success === true, textError: sent.success ? null : (sent.error ?? "The text could not be sent.") };
    }),
});
