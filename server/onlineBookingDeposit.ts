/**
 * The online-booking deposit (ticket 0201). The rules are in
 * shared/onlineBookingDeposit.ts; this file does the three things that
 * touch Stripe:
 *
 *   1. At booking: when the booking needs a deposit and the client has no
 *      card on file, a Stripe Checkout link (setup mode) to save one.
 *      Nothing is charged. A client who already has a card is never sent
 *      one: the booking page is public and the client was matched by phone
 *      or email, so a link there would let anyone replace a stranger's
 *      saved card.
 *   2. On approval: $50 charged to the saved card, written as one payment
 *      row against the first dog of the booking, so the bill at pickup
 *      shows it paid.
 *   3. On cancellation 72 hours or more ahead: the deposit refunded in
 *      Stripe. The `charge.refunded` webhook then writes the negative row
 *      (server/stripeRefunds.ts), exactly as for a refund made in the Stripe
 *      dashboard, so there is one path that records refunds.
 *
 * None of these ever throws into the booking, approval or cancellation
 * around it: a deposit that could not be taken is reported back to the
 * person approving, who decides what to do. Losing the booking over $50
 * would be worse than the $50.
 */
import { and, eq, inArray } from "drizzle-orm";
import { appointmentPayments, appointments, clients, pets } from "../drizzle/schema";
import { chargeSavedCard, createCardSetupLink } from "./stripeCards";
import { requireClientStripe } from "./clientStripe";
import { refreshPaymentStatus } from "./billableTotals";
import { estimateOnlineBookingPriceFor, rangeHighOf } from "./onlineBookingEstimate";
import { describeStripeKey } from "@shared/stripeBilling";
import {
  depositHeld, depositRefundable, depositRequired, hasOnlineTerms, isDepositPayment,
  ONLINE_DEPOSIT_DOLLARS, ONLINE_DEPOSIT_NOTE,
} from "@shared/onlineBookingDeposit";

function stripeConfigured() {
  return describeStripeKey(process.env.STRIPE_SECRET_KEY).configured;
}

/**
 * At booking. Returns where to send the client to save a card, or why not.
 * `cardOnFile` true means nothing to do: the deposit goes on that card.
 */
export async function depositCardStep(db: any, input: {
  tenantId: number; clientId: number; required: boolean;
  /** Where Stripe sends the client back; null for the portal's own card pages. */
  returnPath: string | null;
}): Promise<{ required: boolean; cardOnFile: boolean; cardSetupUrl: string | null }> {
  if (!input.required) return { required: false, cardOnFile: false, cardSetupUrl: null };
  const [client] = await db.select({ pm: clients.stripeDefaultPaymentMethodId })
    .from(clients).where(and(eq(clients.id, input.clientId), eq(clients.tenantId, input.tenantId))).limit(1);
  if (client?.pm) return { required: true, cardOnFile: true, cardSetupUrl: null };
  if (!stripeConfigured()) return { required: true, cardOnFile: false, cardSetupUrl: null };
  try {
    const path = input.returnPath;
    const sep = path?.includes("?") ? "&" : "?";
    const link = await createCardSetupLink(input.clientId, path ? {
      success: `${path}${sep}deposit=saved`,
      cancel: `${path}${sep}deposit=skipped`,
    } : undefined);
    return { required: true, cardOnFile: false, cardSetupUrl: link.url };
  } catch (err) {
    console.error("[online-deposit] could not make a card link", err);
    return { required: true, cardOnFile: false, cardSetupUrl: null };
  }
}

export type DepositOutcome =
  | { state: "not_needed" }
  | { state: "already_paid" }
  | { state: "charged"; amount: number }
  | { state: "not_charged"; reason: string };

/**
 * On approval of an online booking (all the dogs of one request). Charges
 * the $50 once: the Stripe idempotency key is the booking's first dog, and
 * a deposit row already present means it is never charged again.
 */
export async function chargeOnlineDeposit(db: any, tenantId: number, appointmentIds: number[]): Promise<DepositOutcome> {
  if (!appointmentIds.length) return { state: "not_needed" };
  const rows = await db.select({
    id: appointments.id, clientId: appointments.clientId, price: appointments.price,
    serviceType: appointments.serviceType, bookedOnline: appointments.bookedOnline,
    createdAt: appointments.createdAt, weightKg: pets.weightKg,
  }).from(appointments)
    .leftJoin(pets, eq(pets.id, appointments.petId))
    .where(and(inArray(appointments.id, appointmentIds), eq(appointments.tenantId, tenantId)));
  if (!rows.length || !rows.every((r: any) => hasOnlineTerms(r))) return { state: "not_needed" };

  const dogs = await Promise.all(rows.map(async (r: any) => {
    if (r.price !== null && r.price !== undefined) return { price: r.price };
    const estimate = await estimateOnlineBookingPriceFor({
      tenantId, serviceType: r.serviceType, weightKg: r.weightKg ? Number(r.weightKg) : undefined,
    });
    return { price: null, rangeHigh: rangeHighOf(estimate) };
  }));
  if (!depositRequired(dogs)) return { state: "not_needed" };

  const ids = rows.map((r: any) => r.id).sort((a: number, b: number) => a - b);
  const paid = await db.select({ amount: appointmentPayments.amount, note: appointmentPayments.note })
    .from(appointmentPayments).where(inArray(appointmentPayments.appointmentId, ids));
  if (paid.some(isDepositPayment)) return { state: "already_paid" };

  const clientId = rows[0].clientId;
  const [client] = await db.select({
    customerId: clients.stripeCustomerId, pm: clients.stripeDefaultPaymentMethodId,
  }).from(clients).where(and(eq(clients.id, clientId), eq(clients.tenantId, tenantId))).limit(1);
  if (!client?.customerId || !client?.pm) {
    return { state: "not_charged", reason: "The client has no card saved, so the $50 deposit was not taken." };
  }
  if (!stripeConfigured()) return { state: "not_charged", reason: "Stripe is not set up, so the $50 deposit was not taken." };

  try {
    const result = await chargeSavedCard({
      tenantId,
      customerId: client.customerId,
      paymentMethodId: client.pm,
      amountDollars: ONLINE_DEPOSIT_DOLLARS.toFixed(2),
      description: `Online booking deposit, booking ${ids.join(", ")}`,
      metadata: { tenant_id: String(tenantId), client_id: String(clientId), appointment_ids: ids.join(","), payment_kind: "online_booking_deposit" },
      idempotencyKey: `online-deposit-${tenantId}-${ids[0]}-${client.pm}`,
    });
    if (!result.ok) {
      return { state: "not_charged", reason: `The card was declined, so the $50 deposit was not taken${result.message ? ` (${result.message})` : ""}.` };
    }
    await db.insert(appointmentPayments).values({
      tenantId, appointmentId: ids[0], clientId, amount: ONLINE_DEPOSIT_DOLLARS.toFixed(2),
      method: "stripe", reference: result.paymentIntentId, note: ONLINE_DEPOSIT_NOTE,
    });
    await refreshPaymentStatus(db, tenantId, ids[0]);
    return { state: "charged", amount: ONLINE_DEPOSIT_DOLLARS };
  } catch (err) {
    console.error("[online-deposit] charge failed", err);
    return { state: "not_charged", reason: "Stripe could not be reached, so the $50 deposit was not taken." };
  }
}

/**
 * After a dog is cancelled: if every dog of its booking is now cancelled,
 * refund the deposit (when 72 hours or more ahead). One dog of two
 * cancelled leaves the deposit on the booking that is still coming.
 */
export async function refundDepositIfBookingCancelled(db: any, tenantId: number, appointmentId: number): Promise<RefundOutcome> {
  try {
    const [appt] = await db.select({
      id: appointments.id, sessionId: appointments.sessionId, scheduledStart: appointments.scheduledStart,
    }).from(appointments).where(and(eq(appointments.id, appointmentId), eq(appointments.tenantId, tenantId))).limit(1);
    if (!appt) return { state: "none_held" };
    const booking = appt.sessionId
      ? await db.select({ id: appointments.id, workflowState: appointments.workflowState }).from(appointments)
        .where(and(eq(appointments.sessionId, appt.sessionId), eq(appointments.tenantId, tenantId)))
      : [{ id: appt.id, workflowState: "cancelled" }];
    if (booking.some((b: any) => b.workflowState !== "cancelled" && b.workflowState !== "no_show")) return { state: "none_held" };
    return await refundOnlineDeposit(db, tenantId, booking.map((b: any) => b.id), appt.scheduledStart);
  } catch (err) {
    console.error("[online-deposit] refund check failed", err);
    return { state: "not_refunded", reason: "The deposit refund could not be checked. Look at the booking's payments." };
  }
}

export type RefundOutcome =
  | { state: "none_held" }
  | { state: "kept" }
  | { state: "refunded"; amount: number }
  | { state: "not_refunded"; reason: string };

/**
 * On cancellation. Refunds the deposit held on these dogs when the
 * booking was cancelled 72 hours or more ahead; inside that it is kept.
 */
export async function refundOnlineDeposit(db: any, tenantId: number, appointmentIds: number[], scheduledStart: Date | string): Promise<RefundOutcome> {
  if (!appointmentIds.length) return { state: "none_held" };
  const rows = await db.select({
    amount: appointmentPayments.amount, note: appointmentPayments.note, reference: appointmentPayments.reference,
  }).from(appointmentPayments).where(and(
    inArray(appointmentPayments.appointmentId, appointmentIds), eq(appointmentPayments.tenantId, tenantId),
  ));
  const held = depositHeld(rows);
  if (held <= 0) return { state: "none_held" };
  if (!depositRefundable({ scheduledStart })) return { state: "kept" };
  const intent = rows.find((r: any) => isDepositPayment(r) && Number(r.amount) > 0 && r.reference?.startsWith("pi_"))?.reference;
  if (!intent) return { state: "not_refunded", reason: "The deposit has no Stripe payment to refund. Refund it by hand." };
  try {
    const stripe = await requireClientStripe(tenantId);
    await stripe.refunds.create(
      { payment_intent: intent, amount: Math.round(held * 100), metadata: { tenant_id: String(tenantId), payment_kind: "online_booking_deposit_refund" } },
      { idempotencyKey: `online-deposit-refund-${intent}` },
    );
    return { state: "refunded", amount: held };
  } catch (err) {
    console.error("[online-deposit] refund failed", err);
    return { state: "not_refunded", reason: "Stripe could not refund the $50 deposit. Refund it in Stripe." };
  }
}
