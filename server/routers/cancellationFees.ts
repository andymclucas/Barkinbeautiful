/**
 * The late-cancellation fee (ticket 0109, Andy 30/11/2026: "Staff tick,
 * then bill"). The rule is in shared/lateCancellation.ts.
 *
 * A booking cancelled, or marked a no-show, inside 24 hours can be charged
 * its full booked price, as the service agreement says. Staff decide: the
 * cancel dialogs offer it ticked, and a cancelled booking on the calendar
 * offers it as a button (which also covers portal cancellations and
 * no-shows marked on the board).
 *
 * What charging does:
 *   - raises an invoice "LC-<booking>" with one line per dog;
 *   - if the client has a card saved, charges it (one Stripe idempotency
 *     key per booking, so a double press is one charge) and marks the
 *     invoice paid;
 *   - otherwise leaves it open, and the client pays it from their portal,
 *     which lists every invoice and its Pay button.
 * A booking is never charged twice: an LC- invoice already there refuses.
 *
 * protectedProcedure: money is the front desk's and the owners' call, not
 * a groomer's. It sends the client nothing by itself.
 */
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { router, protectedProcedure, tenantOf } from "../_core/trpc";
import { getDb } from "../db";
import { appointmentPayments, appointments, clients, invoiceAppointments, invoiceLineItems, invoices, pets } from "../../drizzle/schema";
import { chargeSavedCard } from "../stripeCards";
import { canChargeOffSession } from "@shared/stripeBilling";
import { lateCancellationFee } from "@shared/lateCancellation";
import { brisbaneDateKey } from "@shared/localDateTime";

const CANCELLED = ["cancelled", "no_show"] as const;

/** The booking: every cancelled or no-show dog of this client at this same time. */
async function loadCancelledBooking(db: any, tenantId: number, appointmentId: number) {
  const [anchor] = await db.select({
    id: appointments.id, clientId: appointments.clientId, scheduledStart: appointments.scheduledStart,
  }).from(appointments).where(and(eq(appointments.id, appointmentId), eq(appointments.tenantId, tenantId))).limit(1);
  if (!anchor) throw new TRPCError({ code: "NOT_FOUND", message: "That booking was not found." });
  const rows = await db.select({
    id: appointments.id, price: appointments.price, status: appointments.status, workflowState: appointments.workflowState,
    petName: pets.name,
  }).from(appointments)
    .leftJoin(pets, eq(pets.id, appointments.petId))
    .where(and(
      eq(appointments.tenantId, tenantId),
      eq(appointments.clientId, anchor.clientId),
      eq(appointments.scheduledStart, anchor.scheduledStart),
    ));
  const cancelled = rows.filter((r: any) => (CANCELLED as readonly string[]).includes(r.status) || (CANCELLED as readonly string[]).includes(r.workflowState));
  const ids = cancelled.map((r: any) => r.id).sort((a: number, b: number) => a - b);
  const key = ids.length ? ids[0] : anchor.id;
  const [existing] = ids.length
    ? await db.select({ id: invoices.id, status: invoices.status, total: invoices.total })
      .from(invoices).where(and(eq(invoices.tenantId, tenantId), eq(invoices.invoiceNumber, `LC-${key}`))).limit(1)
    : [];
  const [client] = await db.select({
    id: clients.id, stripeCustomerId: clients.stripeCustomerId, stripeDefaultPaymentMethodId: clients.stripeDefaultPaymentMethodId,
  }).from(clients).where(and(eq(clients.id, anchor.clientId), eq(clients.tenantId, tenantId))).limit(1);
  return {
    anchor, cancelled, ids, key, existing: existing ?? null, client,
    fee: lateCancellationFee(cancelled.map((r: any) => r.price)),
  };
}

export const cancellationFeesRouter = router({
  /** What charging this cancelled booking would do, for the calendar's button. */
  status: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1), appointmentId: z.number().int().positive() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return null;
      const b = await loadCancelledBooking(db, tenantOf(ctx, input), input.appointmentId);
      if (b.ids.length === 0) return null;
      return {
        fee: b.fee,
        dogs: b.ids.length,
        charged: b.existing ? { invoiceNumber: `LC-${b.key}`, status: b.existing.status, total: b.existing.total } : null,
        hasCard: !!b.client && canChargeOffSession(b.client),
      };
    }),

  charge: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1), appointmentId: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const tenantId = tenantOf(ctx, input);
      const b = await loadCancelledBooking(db, tenantId, input.appointmentId);
      if (b.ids.length === 0) throw new TRPCError({ code: "BAD_REQUEST", message: "Only a cancelled or no-show booking can be charged a late-cancellation fee." });
      if (b.existing) throw new TRPCError({ code: "CONFLICT", message: `This booking already has a late-cancellation fee (LC-${b.key}).` });
      if (!b.fee) throw new TRPCError({ code: "BAD_REQUEST", message: "This booking has no price to charge (a covered membership groom, or no price set)." });
      if (!b.client) throw new TRPCError({ code: "NOT_FOUND", message: "Client not found." });

      const day = brisbaneDateKey(new Date(b.anchor.scheduledStart)).split("-").reverse().join("/");
      const [created] = await db.insert(invoices).values({
        tenantId, clientId: b.client.id, appointmentId: b.key,
        invoiceNumber: `LC-${b.key}`,
        subtotal: b.fee, total: b.fee, status: "sent",
        dueAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        notes: `Late cancellation fee: cancelled with less than 24 hours' notice, per the service agreement. Booking ${day}.`,
      });
      const invoiceId = Number((created as any)?.insertId);
      if (!invoiceId) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The fee could not be recorded." });
      const charged = b.cancelled.filter((r: any) => Number(r.price) > 0);
      for (const r of charged) {
        await db.insert(invoiceLineItems).values({
          invoiceId, description: `Late cancellation fee: ${r.petName ?? "dog"}, ${day}`.slice(0, 255),
          quantity: "1", unitPrice: Number(r.price).toFixed(2), lineTotal: Number(r.price).toFixed(2),
        });
      }
      for (const id of b.ids) await db.insert(invoiceAppointments).values({ tenantId, invoiceId, appointmentId: id });

      if (!canChargeOffSession(b.client)) {
        return { charged: false as const, invoiceNumber: `LC-${b.key}`, amount: b.fee, message: `Invoice LC-${b.key} raised for $${b.fee}. It is in the client's portal to pay.` };
      }
      const result = await chargeSavedCard({
        tenantId,
        customerId: b.client.stripeCustomerId!,
        paymentMethodId: b.client.stripeDefaultPaymentMethodId!,
        amountDollars: b.fee,
        description: `Late cancellation fee LC-${b.key}`,
        metadata: { tenant_id: String(tenantId), client_id: String(b.client.id), appointment_ids: b.ids.join(","), payment_kind: "late_cancellation_fee", invoice_id: String(invoiceId) },
        idempotencyKey: `late-cancel-${tenantId}-${b.key}`,
      });
      if (!result.ok) {
        return { charged: false as const, invoiceNumber: `LC-${b.key}`, amount: b.fee, message: `The saved card was declined (${result.message ?? "no reason given"}). Invoice LC-${b.key} is open in the client's portal to pay.` };
      }
      const reference = result.paymentIntentId ?? `late-cancel-${b.key}`;
      for (const r of charged) {
        await db.insert(appointmentPayments).values({
          tenantId, appointmentId: r.id, clientId: b.client.id, amount: Number(r.price).toFixed(2),
          method: "stripe", reference, note: `Late cancellation fee LC-${b.key}`, recordedByUserId: ctx.user.id,
        });
      }
      await db.update(invoices).set({ status: "paid", paidAt: new Date(), paymentMethod: "stripe" })
        .where(and(eq(invoices.id, invoiceId), eq(invoices.tenantId, tenantId)));
      return { charged: true as const, invoiceNumber: `LC-${b.key}`, amount: b.fee, message: `$${b.fee} charged to the saved card (LC-${b.key}).` };
    }),
});
