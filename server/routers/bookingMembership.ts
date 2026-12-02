/**
 * Mark an existing booking as a membership groom (ticket 0124).
 *
 * See shared/bookingMembershipLink.ts for why: MoeGo-imported bookings for
 * members kept MoeGo's price and no link to the plan, and the only fix
 * staff had ("Set price by hand") also wiped the extras off the bill.
 *
 * protectedProcedure for both: what a client is charged is the front
 * desk's and the owner's call, not a restricted groomer's. The plan is
 * always worked out here, from the booking's own dog and service, never
 * taken from the request, so nothing can be pointed at someone else's
 * membership.
 */
import { z } from "zod";
import { and, eq, ne, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { router, protectedProcedure, tenantOf } from "../_core/trpc";
import { getDb } from "../db";
import { appointments, appointmentPayments } from "../../drizzle/schema";
import { getAppointmentMembershipCoverage } from "../appointmentCoverage";
import { refreshPaymentStatus } from "../billableTotals";
import { membershipLinkBlocker, membershipLinkChanges } from "@shared/bookingMembershipLink";

async function loadCover(db: any, tenantId: number, appointmentId: number) {
  const [booking] = await db
    .select({
      id: appointments.id,
      clientId: appointments.clientId,
      petId: appointments.petId,
      serviceType: appointments.serviceType,
      membershipId: appointments.membershipId,
      status: appointments.status,
      workflowState: appointments.workflowState,
      sessionId: appointments.sessionId,
      price: appointments.price,
      notes: appointments.notes,
      billedTotalOverride: appointments.billedTotalOverride,
      billedOverrideReason: appointments.billedOverrideReason,
    })
    .from(appointments)
    .where(and(eq(appointments.id, appointmentId), eq(appointments.tenantId, tenantId)))
    .limit(1);
  if (!booking) throw new TRPCError({ code: "NOT_FOUND", message: "Booking not found" });

  const [others] = booking.sessionId
    ? await db.select({ n: sql<number>`COUNT(*)` }).from(appointments).where(and(
        eq(appointments.tenantId, tenantId),
        eq(appointments.sessionId, booking.sessionId),
        ne(appointments.id, booking.id),
        ne(appointments.status, "cancelled"),
        sql`${appointments.workflowState} NOT IN ('cancelled','no_show')`,
      ))
    : [{ n: 0 }];
  const [paid] = await db.select({ total: sql<string>`COALESCE(SUM(${appointmentPayments.amount}), 0)` })
    .from(appointmentPayments)
    .where(and(eq(appointmentPayments.tenantId, tenantId), eq(appointmentPayments.appointmentId, booking.id)));

  const blocker = membershipLinkBlocker({
    ...booking,
    otherDogsOnBooking: Number(others?.n ?? 0),
    paymentsRecorded: Number(paid?.total ?? 0),
  });
  if (blocker || !booking.petId || !booking.clientId) return { booking, membership: null, blocker };

  const coverage = await getAppointmentMembershipCoverage(
    db, tenantId, booking.clientId, [booking.petId], booking.serviceType,
  );
  const plan = coverage.membershipByPetId[booking.petId] ?? null;
  return {
    booking,
    membership: plan ? { id: plan.id as number, name: plan.name as string | null, tier: plan.tier as string | null } : null,
    blocker: null,
  };
}

export const bookingMembershipRouter = router({
  /** The plan that would cover this booking, if it is not already on one. */
  coverFor: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1), appointmentId: z.number().int().positive() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const { membership, blocker } = await loadCover(db, tenantOf(ctx, input), input.appointmentId);
      return { membership, blocker };
    }),

  /** Groom to $0 on the dog's plan; extras stay on the bill. */
  markAsMembershipGroom: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1), appointmentId: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const tenantId = tenantOf(ctx, input);
      const { booking, membership, blocker } = await loadCover(db, tenantId, input.appointmentId);
      if (blocker) throw new TRPCError({ code: "BAD_REQUEST", message: blocker });
      if (!membership) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "This dog has no active membership covering this service" });
      }

      // What it was, kept on the booking: nothing else records it.
      const was = booking.billedTotalOverride != null
        ? `price set by hand $${Number(booking.billedTotalOverride).toFixed(2)} (${booking.billedOverrideReason ?? "no reason"})`
        : `price $${booking.price ?? "none"}`;
      const note = `Marked as a membership groom ${new Date().toLocaleDateString("en-AU", { timeZone: "Australia/Brisbane" })}; was ${was}.`;
      await db.update(appointments)
        .set({
          ...membershipLinkChanges(membership.id),
          notes: booking.notes ? `${booking.notes}\n${note}` : note,
          updatedAt: new Date(),
        })
        .where(and(eq(appointments.id, booking.id), eq(appointments.tenantId, tenantId)));
      // Paid / unpaid follows the new total.
      await refreshPaymentStatus(db, tenantId, booking.id);

      return { membershipId: membership.id, membershipName: membership.name };
    }),
});
