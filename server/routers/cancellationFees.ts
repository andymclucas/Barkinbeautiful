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
 *   - raises ONE invoice for the cancelled dogs of the booking that have
 *     not been charged yet ("LC-<their ids>"), one line per dog, each dog
 *     linked through invoice_appointments;
 *   - if the client has a card saved, charges it and marks the invoice paid;
 *   - otherwise leaves it open, and the client pays it from their portal
 *     (portalInvoiceOwedCents treats an LC- invoice as owing its own total,
 *     since the cancelled booking behind it bills nothing).
 *
 * Never twice per dog. A dog is "charged" once it is linked to an LC-
 * invoice, so cancelling a family's dogs one at a time bills each once. An
 * LC- invoice still open is RETRIED (new card, or a write that failed
 * after the charge) rather than doubled: the Stripe idempotency key is the
 * invoice plus the card, so the same card replays the first outcome and a
 * new card is a fresh attempt.
 *
 * A dog on a membership is never charged here: its groom is covered by the
 * weekly payment, and what a late membership cancel costs is not decided.
 *
 * protectedProcedure: money is the front desk's and the owners' call, not
 * a groomer's. It sends the client nothing by itself.
 */
import { z } from "zod";
import { and, eq, inArray, like } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { router, protectedProcedure, tenantOf } from "../_core/trpc";
import { getDb } from "../db";
import { appointmentPayments, appointments, clients, invoiceAppointments, invoiceLineItems, invoices, pets } from "../../drizzle/schema";
import { chargeSavedCard } from "../stripeCards";
import { canChargeOffSession } from "@shared/stripeBilling";
import { lateCancellationFee } from "@shared/lateCancellation";
import { cancellationNoticeHours, depositHeld, lateCancellationFeeLessDeposit } from "@shared/onlineBookingDeposit";
import { brisbaneDateKey } from "@shared/localDateTime";

const CANCELLED = ["cancelled", "no_show"];

/**
 * One charge at a time per booking. The app runs as one web process, so
 * this stops a double press or two staff from both raising an invoice;
 * the Stripe idempotency key stops a second charge even if it did not.
 */
const busy = new Set<string>();

async function loadCancelledBooking(db: any, tenantId: number, appointmentId: number) {
  const [anchor] = await db.select({
    id: appointments.id, clientId: appointments.clientId, scheduledStart: appointments.scheduledStart,
  }).from(appointments).where(and(eq(appointments.id, appointmentId), eq(appointments.tenantId, tenantId))).limit(1);
  if (!anchor) throw new TRPCError({ code: "NOT_FOUND", message: "That booking was not found." });
  const rows = await db.select({
    id: appointments.id, price: appointments.price, status: appointments.status, workflowState: appointments.workflowState,
    membershipId: appointments.membershipId, petName: pets.name,
    bookedOnline: appointments.bookedOnline, createdAt: appointments.createdAt,
  }).from(appointments)
    .leftJoin(pets, eq(pets.id, appointments.petId))
    .where(and(
      eq(appointments.tenantId, tenantId),
      eq(appointments.clientId, anchor.clientId),
      eq(appointments.scheduledStart, anchor.scheduledStart),
    ));
  const cancelled = rows
    .filter((r: any) => CANCELLED.includes(r.status) || CANCELLED.includes(r.workflowState))
    .sort((a: any, b: any) => a.id - b.id);
  const ids = cancelled.map((r: any) => r.id);
  // Every LC- invoice already linked to one of these dogs.
  const links = ids.length
    ? await db.select({
      appointmentId: invoiceAppointments.appointmentId, invoiceId: invoices.id, invoiceNumber: invoices.invoiceNumber,
      status: invoices.status, total: invoices.total,
    }).from(invoiceAppointments)
      .innerJoin(invoices, eq(invoices.id, invoiceAppointments.invoiceId))
      .where(and(
        eq(invoiceAppointments.tenantId, tenantId),
        inArray(invoiceAppointments.appointmentId, ids),
        like(invoices.invoiceNumber, "LC-%"),
      ))
    : [];
  const chargedIds = new Set<number>(links.map((l: any) => l.appointmentId));
  const invoicesById = new Map<number, { id: number; invoiceNumber: string; status: string; total: string }>();
  for (const l of links) invoicesById.set(l.invoiceId, { id: l.invoiceId, invoiceNumber: l.invoiceNumber, status: l.status, total: l.total });
  const chargeable = cancelled.filter((r: any) => !chargedIds.has(r.id) && !r.membershipId && Number(r.price) > 0);
  const [client] = await db.select({
    id: clients.id, stripeCustomerId: clients.stripeCustomerId, stripeDefaultPaymentMethodId: clients.stripeDefaultPaymentMethodId,
  }).from(clients).where(and(eq(clients.id, anchor.clientId), eq(clients.tenantId, tenantId))).limit(1);
  // Ticket 0201: an online deposit kept on a late cancellation is part of
  // the fee, not on top of it. The fee asks only for the rest.
  const paid = chargeable.length
    ? await db.select({ amount: appointmentPayments.amount, note: appointmentPayments.note, reference: appointmentPayments.reference })
      .from(appointmentPayments).where(and(
        eq(appointmentPayments.tenantId, tenantId),
        inArray(appointmentPayments.appointmentId, chargeable.map((r: any) => r.id)),
      ))
    : [];
  const deposit = depositHeld(paid);
  return {
    anchor, cancelled, chargeable, client, deposit,
    existing: Array.from(invoicesById.values()),
    fee: lateCancellationFeeLessDeposit(lateCancellationFee(chargeable.map((r: any) => r.price)), deposit),
    noticeHours: Math.max(...cancelled.map((r: any) => cancellationNoticeHours(r)), 24),
  };
}

/** Charge an LC- invoice to the saved card, record it, mark it paid. */
async function chargeInvoice(db: any, input: {
  tenantId: number; userId: number;
  client: { id: number; stripeCustomerId: string | null; stripeDefaultPaymentMethodId: string | null };
  invoice: { id: number; invoiceNumber: string; total: string };
}) {
  const { tenantId, client, invoice } = input;
  const result = await chargeSavedCard({
    tenantId,
    customerId: client.stripeCustomerId!,
    paymentMethodId: client.stripeDefaultPaymentMethodId!,
    amountDollars: invoice.total,
    description: `Late cancellation fee ${invoice.invoiceNumber}`,
    metadata: { tenant_id: String(tenantId), client_id: String(client.id), payment_kind: "late_cancellation_fee", invoice_id: String(invoice.id) },
    idempotencyKey: `late-cancel-${tenantId}-${invoice.id}-${client.stripeDefaultPaymentMethodId}`,
  });
  if (!result.ok) {
    return { charged: false as const, invoiceNumber: invoice.invoiceNumber, amount: invoice.total,
      message: `The saved card was declined (${result.message ?? "no reason given"}). Invoice ${invoice.invoiceNumber} is open in the client's portal to pay.` };
  }
  const reference = result.paymentIntentId ?? `late-cancel-${invoice.id}`;
  const lines = await db.select({ appointmentId: invoiceAppointments.appointmentId })
    .from(invoiceAppointments).where(and(eq(invoiceAppointments.invoiceId, invoice.id), eq(invoiceAppointments.tenantId, tenantId)));
  const prices = lines.length
    ? await db.select({ id: appointments.id, price: appointments.price }).from(appointments)
      .where(and(eq(appointments.tenantId, tenantId), inArray(appointments.id, lines.map((l: any) => l.appointmentId))))
    : [];
  for (const p of prices) {
    if (!(Number(p.price) > 0)) continue;
    // A retry after a half-written success must finish it, not double it.
    const [seen] = await db.select({ id: appointmentPayments.id }).from(appointmentPayments)
      .where(and(eq(appointmentPayments.appointmentId, p.id), eq(appointmentPayments.reference, reference))).limit(1);
    if (seen) continue;
    // A deposit already on this dog (ticket 0201) paid that much of its fee.
    const onDog = await db.select({ amount: appointmentPayments.amount, note: appointmentPayments.note, reference: appointmentPayments.reference })
      .from(appointmentPayments).where(and(eq(appointmentPayments.appointmentId, p.id), eq(appointmentPayments.tenantId, tenantId)));
    const due = Math.round((Number(p.price) - depositHeld(onDog)) * 100) / 100;
    if (!(due > 0)) continue;
    await db.insert(appointmentPayments).values({
      tenantId, appointmentId: p.id, clientId: client.id, amount: due.toFixed(2),
      method: "stripe", reference, note: `Late cancellation fee ${invoice.invoiceNumber}`, recordedByUserId: input.userId,
    });
  }
  await db.update(invoices).set({ status: "paid", paidAt: new Date(), paymentMethod: "stripe" })
    .where(and(eq(invoices.id, invoice.id), eq(invoices.tenantId, tenantId)));
  return { charged: true as const, invoiceNumber: invoice.invoiceNumber, amount: invoice.total,
    message: `$${Number(invoice.total).toFixed(2)} charged to the saved card (${invoice.invoiceNumber}).` };
}

export const cancellationFeesRouter = router({
  /** What charging this cancelled booking would do, for the calendar's button. */
  status: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1), appointmentId: z.number().int().positive() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return null;
      const b = await loadCancelledBooking(db, tenantOf(ctx, input), input.appointmentId);
      if (b.cancelled.length === 0) return null;
      const hasCard = !!b.client && canChargeOffSession(b.client);
      const open = b.existing.find((e) => e.status !== "paid" && e.status !== "cancelled") ?? null;
      return {
        fee: b.fee,
        dogs: b.chargeable.length,
        existing: b.existing.map((e) => ({ invoiceNumber: e.invoiceNumber, status: e.status, total: e.total })),
        retryable: !!open && hasCard,
        hasCard,
      };
    }),

  charge: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1), appointmentId: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const tenantId = tenantOf(ctx, input);
      const first = await loadCancelledBooking(db, tenantId, input.appointmentId);
      const lockKey = `${tenantId}:${first.anchor.clientId}:${new Date(first.anchor.scheduledStart).getTime()}`;
      if (busy.has(lockKey)) throw new TRPCError({ code: "CONFLICT", message: "That fee is already being charged." });
      busy.add(lockKey);
      try {
        const b = await loadCancelledBooking(db, tenantId, input.appointmentId);
        if (b.cancelled.length === 0) throw new TRPCError({ code: "BAD_REQUEST", message: "Only a cancelled or no-show booking can be charged a late-cancellation fee." });
        if (!b.client) throw new TRPCError({ code: "NOT_FOUND", message: "Client not found." });
        const hasCard = canChargeOffSession(b.client);

        // An open LC- invoice: retry it on the saved card rather than raise another.
        const open = b.existing.find((e) => e.status !== "paid" && e.status !== "cancelled");
        if (open) {
          if (!hasCard) throw new TRPCError({ code: "CONFLICT", message: `Invoice ${open.invoiceNumber} is already waiting for the client to pay in their portal.` });
          return chargeInvoice(db, { tenantId, userId: ctx.user.id, client: b.client, invoice: open });
        }
        if (b.chargeable.length === 0 || !b.fee) {
          throw new TRPCError({ code: "CONFLICT", message: b.existing.length
            ? "Every dog on this booking has already been charged the late-cancellation fee."
            : "This booking has nothing to charge (a membership groom, or no price set)." });
        }

        const day = brisbaneDateKey(new Date(b.anchor.scheduledStart)).split("-").reverse().join("/");
        const invoiceNumber = `LC-${b.chargeable.map((r: any) => r.id).join("-")}`.slice(0, 50);
        const fee = b.fee;
        const invoiceId: number = await db.transaction(async (tx: any) => {
          const [created] = await tx.insert(invoices).values({
            tenantId, clientId: b.client!.id, appointmentId: b.chargeable[0].id, invoiceNumber,
            subtotal: fee, total: fee, status: "sent",
            dueAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
            notes: `Late cancellation fee: cancelled with less than ${b.noticeHours} hours' notice, per the service agreement. Booking ${day}.`,
          });
          const id = Number((created as any)?.insertId);
          if (!id) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The fee could not be recorded." });
          for (const r of b.chargeable) {
            await tx.insert(invoiceLineItems).values({
              invoiceId: id, description: `Late cancellation fee: ${r.petName ?? "dog"}, ${day}`.slice(0, 255),
              quantity: "1", unitPrice: Number(r.price).toFixed(2), lineTotal: Number(r.price).toFixed(2),
            });
            await tx.insert(invoiceAppointments).values({ tenantId, invoiceId: id, appointmentId: r.id });
          }
          if (b.deposit > 0) {
            await tx.insert(invoiceLineItems).values({
              invoiceId: id, description: "Less online booking deposit already paid",
              quantity: "1", unitPrice: (-b.deposit).toFixed(2), lineTotal: (-b.deposit).toFixed(2),
            });
          }
          return id;
        });

        if (!hasCard) {
          return { charged: false as const, invoiceNumber, amount: fee, message: `Invoice ${invoiceNumber} raised for $${fee}. It is in the client's portal to pay.` };
        }
        return chargeInvoice(db, { tenantId, userId: ctx.user.id, client: b.client, invoice: { id: invoiceId, invoiceNumber, total: fee } });
      } finally {
        busy.delete(lockKey);
      }
    }),
});
