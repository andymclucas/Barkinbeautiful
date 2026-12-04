import Stripe from "stripe";
import { getSalonStaffBaseUrl } from "./salonLinks";
import { and, asc, eq, inArray } from "drizzle-orm";
import { clients, invoices, membershipLedgerEntries, membershipPayments, membershipPets, memberships, pets, stripeEvents, tenants } from "../drizzle/schema";
import { getDb } from "./db";
import { requireStripeClient } from "./stripeClient";
import { clientMoneyAccountFor, requireClientStripe, tenantIdOfClient } from "./clientStripe";
import { syncAccountStatus, tenantIdForStripeAccount } from "./stripeConnectAccounts";
import { chargesOnConnectedAccount, platformFeeCents } from "../shared/stripeConnect";
import { attachPaymentMethodToClient } from "./stripeCards";
import { postInvoicePaymentToAppointments } from "./invoicePaymentPosting";
import { handlePortalAppointmentPayment } from "./portalAppointmentPayment";
import { handleStripeRefund } from "./stripeRefunds";
import { notifyOwner } from "./ownerNotification";
import { getAppBaseUrl } from "./appUrl";
import { buildFailedPaymentEmail } from "@shared/failedPaymentEmail";
import { classifyFailure, clientFailureNotice, fromStripeCents, intentFailureIsStrike, isScheduledRetry, isStaffPressedRetry, planAfterFailure, STAFF_RETRY_FAILURE_NOTE } from "@shared/stripeBilling";
import { emailClientAboutFailedPayment } from "./failedPaymentClientEmail";
import { nextBillingDateFromInvoice, type InvoicePeriodSource } from "@shared/stripeInvoicePeriod";
import { isDuplicateEntryError } from "./dbErrors";
import { resolveChargePlan } from "@shared/membershipBillingCycle";
import { paidInvoiceKeyFor, splitInvoiceCents } from "@shared/familyBilling";
import { subscriptionIdOf } from "@shared/stripeInvoiceSubscription";
import { handlePlatformStripeEvent } from "./platformBillingWebhook";

export type StripeCheckoutRequest = {
  invoiceId: number;
  invoiceNumber: string;
  totalCents: number;
  clientId: number;
  clientName: string;
  clientEmail: string | null;
  membershipId: number | null;
  tenantId: number;
  /**
   * Where Stripe sends the payer afterwards.
   *
   * Supplied by the caller rather than derived here, because the two
   * callers send different people. Staff pressing "take payment" belong
   * back on the Memberships screen; a CLIENT following a pay link in
   * their invoice must never be sent to a staff page — they would hit a
   * login wall having just paid.
   *
   * These used to be built from the request's `origin` header, which is
   * set by whoever made the request. CLAUDE.md section 8 requires
   * client-facing links to come from getAppBaseUrl(), and both callers
   * now do.
   */
  successUrl: string;
  cancelUrl: string;
};

// requireStripeClient moved to ./stripeClient so stripeCards can share it.
export { requireStripeClient } from "./stripeClient";

export function buildInvoiceCheckoutMetadata(input: Pick<StripeCheckoutRequest, "invoiceId" | "clientId" | "membershipId" | "tenantId">) {
  return {
    invoice_id: String(input.invoiceId),
    client_id: String(input.clientId),
    membership_id: input.membershipId ? String(input.membershipId) : "",
    tenant_id: String(input.tenantId),
    payment_kind: "invoice_settlement",
  };
}

export async function createInvoiceCheckout(input: StripeCheckoutRequest) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const { stripe, stripeAccount, feeCents, customerId } = await prepareCheckout(db, input);
  const metadata = buildInvoiceCheckoutMetadata(input);
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    customer: customerId,
    client_reference_id: String(input.clientId),
    metadata,
    payment_intent_data: {
      metadata,
      // Groomigo's cut, taken by Stripe at the moment of the charge.
      // Undefined when no fee is set, which is every salon today.
      ...(feeCents !== null && feeCents > 0 ? { application_fee_amount: feeCents } : {}),
    },
    allow_promotion_codes: true,
    line_items: [{
      quantity: 1,
      price_data: {
        currency: "aud",
        unit_amount: input.totalCents,
        product_data: { name: `Groomigo invoice ${input.invoiceNumber}` },
      },
    }],
    success_url: input.successUrl,
    cancel_url: input.cancelUrl,
  }, stripeAccount);
  if (!session.url) throw new Error("Stripe did not return a Checkout URL");
  await db.update(invoices).set({ stripeCheckoutSessionId: session.id, stripeCheckoutUrl: session.url }).where(eq(invoices.id, input.invoiceId));
  return { checkoutUrl: session.url, checkoutSessionId: session.id, customerId };
}

/** The portal's "pay for today's appointment" marker in Checkout metadata. */
export const PORTAL_APPOINTMENT_PAYMENT_KIND = "portal_appointment";

/**
 * Stripe's checkout for the portal's "pay for today's appointment"
 * (Andy, 11/11/2026). Not an invoice: it pays the client's bookings today,
 * and anything over what they owe becomes store credit when Stripe
 * confirms the payment — see the webhook below and
 * shared/portalAppointmentPay.ts.
 *
 * Promotion codes are OFF here. The invoice checkout allows them, and a
 * code there lets the client pay less while the booking reads as paid;
 * a client paying their own bill must pay the bill.
 */
export async function createPortalAppointmentCheckout(input: {
  tenantId: number;
  clientId: number;
  clientName: string;
  clientEmail: string | null;
  appointmentIds: number[];
  /** What was owing when they pressed Pay — for the record, not for posting. */
  owedCents: number;
  totalCents: number;
  description: string;
  successUrl: string;
  cancelUrl: string;
}) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const { stripe, stripeAccount, feeCents, customerId } = await prepareCheckout(db, input);
  const metadata = {
    payment_kind: PORTAL_APPOINTMENT_PAYMENT_KIND,
    tenant_id: String(input.tenantId),
    client_id: String(input.clientId),
    appointment_ids: input.appointmentIds.join(","),
    owed_cents: String(input.owedCents),
    credit_cents: String(Math.max(0, input.totalCents - input.owedCents)),
  };
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    customer: customerId,
    client_reference_id: String(input.clientId),
    metadata,
    payment_intent_data: {
      metadata,
      ...(feeCents !== null && feeCents > 0 ? { application_fee_amount: feeCents } : {}),
    },
    allow_promotion_codes: false,
    /* Card (which includes Apple Pay and Google Pay) and Link only: both
       settle at once. A delayed method such as direct debit completes the
       session unpaid and confirms later on an event this does not handle,
       so the client would be charged and nothing recorded. */
    payment_method_types: ["card", "link"],
    line_items: [{
      quantity: 1,
      price_data: {
        currency: "aud",
        unit_amount: input.totalCents,
        product_data: { name: input.description },
      },
    }],
    success_url: input.successUrl,
    cancel_url: input.cancelUrl,
  }, stripeAccount);
  if (!session.url) throw new Error("Stripe did not return a Checkout URL");
  return { checkoutUrl: session.url, checkoutSessionId: session.id };
}

/**
 * Which Stripe account the money goes to, the client's customer on it, and
 * Groomigo's fee — the setup every one-off checkout needs. Lifted out of
 * createInvoiceCheckout unchanged when the portal checkout needed it too.
 */
async function prepareCheckout(
  db: any,
  input: { tenantId: number; clientId: number; clientName: string; clientEmail: string | null; totalCents: number },
) {
  const stripe = requireStripeClient();

  // Whose account does this money go to? shared/stripeConnect.ts,
  // clientMoneyAccount: Barkin' Beautiful on the platform account, which is
  // its own Stripe; any other salon on its own connected account or not at
  // all. It used to fall back to the platform account for every salon, which
  // for anyone but Barkin' Beautiful meant their client's money landing in
  // another business's bank.
  const account = await clientMoneyAccountFor(input.tenantId);
  if (account.kind === "refused") throw new Error(account.reason);
  const onConnected = account.kind === "connected";
  // Stripe's own option bag. Empty means "the platform account".
  const stripeAccount = account.kind === "connected" ? { stripeAccount: account.accountId } : undefined;
  const feeCents = onConnected ? platformFeeCents(input.totalCents, account.platformFeeBps) : null;

  const [client] = await db.select({ stripeCustomerId: clients.stripeCustomerId }).from(clients).where(eq(clients.id, input.clientId)).limit(1);
  let customerId = client?.stripeCustomerId ?? null;
  if (!customerId) {
    // A customer belongs to the account it was made on. Creating it on
    // the platform and then charging on the salon's account fails with
    // "No such customer", so both must happen in the same place.
    const customer = await stripe.customers.create({
      name: input.clientName,
      email: input.clientEmail ?? undefined,
      metadata: { groomigo_client_id: String(input.clientId), tenant_id: String(input.tenantId) },
    }, stripeAccount);
    customerId = customer.id;
    await db.update(clients).set({ stripeCustomerId: customerId }).where(eq(clients.id, input.clientId));
  }
  return { stripe, stripeAccount, feeCents, customerId: customerId as string };
}

/**
 * Everything Stripe tells us about money, in one place.
 *
 * Four kinds of event matter:
 *
 *  checkout.session.completed (mode: payment) - a one-off invoice was paid.
 *  checkout.session.completed (mode: setup)   - a client saved a card. This
 *      is the only way card details enter the system, and the payment method
 *      id arrives here rather than from anything the salon typed.
 *  invoice.paid / invoice.payment_failed      - the weekly membership
 *      subscription billed, or did not. A failure sets failedPaymentCount and
 *      lastFailedPaymentAt, which is what lights the Dashboard alert, and
 *      schedules OUR retry for the next business day rather than leaving it
 *      to Stripe's own schedule, which knows nothing about weekends.
 *  customer.subscription.deleted              - the subscription is gone;
 *      stop pointing the membership at it.
 *
 * Every event is recorded in `stripe_events` first and skipped if already
 * seen: Stripe retries deliveries, and a duplicate would double-count a
 * payment or double-count a failure into a suspension.
 */

type SubscriptionMembership = {
  id: number;
  tenantId: number | null;
  clientId: number | null;
  name: string | null;
  failedPaymentCount: number | null;
  billingCycle: "weekly" | "monthly" | null;
  billingCycleWeeks: number | null;
  pricePerCycle: string | null;
  bookingSuspended: boolean | null;
};

/**
 * Every membership a subscription pays for.
 *
 * Usually one. A household billed as one payment has several rows on the
 * same subscription (shared/familyBilling.ts), and a payment event is
 * about all of them. Ordered by id so "the first" is stable: it is the
 * one the audit row names and the one that takes any odd cent.
 */
async function membershipsForSubscription(db: any, subscriptionId: string | null): Promise<SubscriptionMembership[]> {
  if (!subscriptionId) return [];
  const rows: Array<SubscriptionMembership & { status: string }> = await db
    .select({
      status: memberships.status,
      id: memberships.id,
      tenantId: memberships.tenantId,
      clientId: memberships.clientId,
      name: memberships.name,
      failedPaymentCount: memberships.failedPaymentCount,
      billingCycle: memberships.billingCycle,
      billingCycleWeeks: memberships.billingCycleWeeks,
      pricePerCycle: memberships.pricePerCycle,
      bookingSuspended: memberships.bookingSuspended,
    })
    .from(memberships)
    .where(eq(memberships.stripeSubscriptionId, subscriptionId))
    .orderBy(asc(memberships.id));
  /*
   * On a shared payment, a membership that has been closed is no longer
   * part of it, even if its row still carries the id: it must not be
   * waved back to "active" by the other dogs' payment or given a share
   * of the money. A membership billed ALONE is returned whatever its
   * status, exactly as before this existed.
   */
  const open = rows.filter((row) => row.status !== "cancelled" && row.status !== "expired");
  return rows.length > 1 && open.length > 0 ? open : rows;
}

/**
 * Who a failed payment belongs to, for the salon's notice: the client's
 * name, and the dogs on each membership (the plan's own dog plus any
 * added to it). Read only, and a failure here must never stop the notice.
 */
async function failedPaymentPeople(db: any, tenantId: number, clientId: number | null, membershipIds: number[]) {
  const dogsByMembership = new Map<number, string[]>();
  let clientName: string | null = null;
  if (clientId != null) {
    const [client] = await db
      .select({ firstName: clients.firstName, lastName: clients.lastName })
      .from(clients)
      .where(and(eq(clients.id, clientId), eq(clients.tenantId, tenantId)))
      .limit(1);
    if (client) clientName = `${client.firstName ?? ""} ${client.lastName ?? ""}`.trim() || null;
  }
  if (membershipIds.length === 0) return { clientName, dogsByMembership };
  const add = (membershipId: number, name: string | null) => {
    if (!name) return;
    const list = dogsByMembership.get(membershipId) ?? [];
    if (!list.includes(name)) list.push(name);
    dogsByMembership.set(membershipId, list);
  };
  const own: Array<{ membershipId: number; name: string | null }> = await db
    .select({ membershipId: memberships.id, name: pets.name })
    .from(memberships)
    .innerJoin(pets, eq(pets.id, memberships.petId))
    .where(and(inArray(memberships.id, membershipIds), eq(memberships.tenantId, tenantId)));
  for (const row of own) add(row.membershipId, row.name);
  const extra: Array<{ membershipId: number; name: string | null }> = await db
    .select({ membershipId: membershipPets.membershipId, name: pets.name })
    .from(membershipPets)
    .innerJoin(pets, eq(pets.id, membershipPets.petId))
    .where(and(inArray(membershipPets.membershipId, membershipIds), eq(membershipPets.tenantId, tenantId)));
  for (const row of extra) add(row.membershipId, row.name);
  return { clientName, dogsByMembership };
}

/** One invoice amount, in cents, split across the memberships it paid for. */
function splitAcross(all: SubscriptionMembership[], totalCents: number) {
  return splitInvoiceCents(totalCents, all.map((row) => {
    const plan = resolveChargePlan(row);
    return { membershipId: row.id, expectedCents: plan.ok ? plan.amountCents : 0 };
  }));
}

// Moved to shared/ so the platform-billing webhook can read an invoice the
// same way without importing this file. Re-exported for existing callers.
export { subscriptionIdOf };

export async function processStripeEvent(event: Stripe.Event) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");

  const [alreadyProcessed] = await db.select({ id: stripeEvents.id }).from(stripeEvents).where(eq(stripeEvents.stripeEventId, event.id)).limit(1);
  if (alreadyProcessed) return { duplicate: true };

  // A salon's Express account changing state — they finished onboarding,
  // Stripe cleared them, or Stripe wants something more. Handled first
  // because it is the one event that arrives ABOUT a connected account
  // rather than about a payment, and it carries no tenant metadata of its
  // own: the account id is the only link back to the salon.
  if (event.type === "account.updated") {
    const account = event.data.object as Stripe.Account;
    const tenantId = await tenantIdForStripeAccount(account.id);
    if (tenantId === null) {
      // An account we do not know about. Recorded and ignored rather than
      // failing the webhook, which would make Stripe retry it forever.
      console.warn(`[stripe] account.updated for an unknown account ${account.id}`);
      return { ignored: true };
    }
    await db.insert(stripeEvents).values({ stripeEventId: event.id, eventType: event.type, tenantId });
    await syncAccountStatus(tenantId, account);
    console.log(`[stripe] tenant ${tenantId} account ${account.id}: charges ${account.charges_enabled}, payouts ${account.payouts_enabled}`);
    return { accountUpdated: true };
  }

  /*
   * ── Groomigo's OWN subscription: a salon paying us ───────────────────
   *
   * Asked BEFORE the client handlers below, and that order is
   * load-bearing.
   *
   * Memberships run Stripe subscriptions too — a client paying the salon
   * weekly — and they raise the same checkout, invoice.* and
   * customer.subscription.* events on this same endpoint. Barkin'
   * Beautiful has no connected account, so those live on the PLATFORM
   * account as well and `event.account` does not separate them.
   *
   * handlePlatformStripeEvent claims an event ONLY when it can prove the
   * event is ours, and returns null for everything else, which then
   * carries on to the client handlers untouched. The strictness matters
   * in both directions: a platform event that reached the handlers below
   * would be filed under tenant 1 by their default, and a membership
   * event claimed up here would never be processed at all.
   * server/platformBillingWebhook.ts.
   */
  const platform = await handlePlatformStripeEvent(event);
  if (platform !== null) return platform;

  /*
   * A refund made in Stripe (Andy, 11/11/2026). Recorded here as negative
   * lines against what the payment paid for — store credit first, then the
   * bookings — so a refunded client no longer reads as paid or keeps the
   * credit. server/stripeRefunds.ts. The event row is written first, like
   * every handler here, so a repeat delivery is a no-op; the handler also
   * works from Stripe's running total, so a second partial refund undoes
   * only the new money.
   */
  if (event.type === "charge.refunded") {
    const charge = event.data.object as Stripe.Charge;
    const paymentIntentId = typeof charge.payment_intent === "string" ? charge.payment_intent : charge.payment_intent?.id ?? null;
    await db.insert(stripeEvents).values({ stripeEventId: event.id, eventType: event.type, tenantId: Number(charge.metadata?.tenant_id || 1) || 1 });
    const result = await handleStripeRefund(db, { paymentIntentId, amountRefundedCents: charge.amount_refunded ?? 0 });
    return { duplicate: false, ...result };
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    const metadata = session.metadata ?? {};
    const tenantId = Number(metadata.tenant_id || 1);
    const invoiceId = Number(metadata.invoice_id || 0) || null;
    const membershipId = Number(metadata.membership_id || 0) || null;
    const clientId = Number(metadata.client_id || metadata.groomigo_client_id || 0) || null;
    await db.insert(stripeEvents).values({ stripeEventId: event.id, eventType: event.type, tenantId, clientId, membershipId, invoiceId });

    if (session.mode === "setup" && clientId) {
      // The client just entered a card on Stripe's hosted page.
      const setupIntentId = typeof session.setup_intent === "string" ? session.setup_intent : session.setup_intent?.id;
      if (setupIntentId) {
        // On the client's own salon's account, which is where the card was saved.
        const stripe = await requireClientStripe(await tenantIdOfClient(clientId));
        const setupIntent = await stripe.setupIntents.retrieve(setupIntentId);
        const paymentMethodId = typeof setupIntent.payment_method === "string"
          ? setupIntent.payment_method
          : setupIntent.payment_method?.id;
        if (paymentMethodId) await attachPaymentMethodToClient(clientId, paymentMethodId);
      }
      return { duplicate: false, handled: "card_on_file" };
    }

    // The portal's "pay for today's appointment" (11/11/2026). Not an
    // invoice: booking first, anything over on account as store credit.
    if (metadata.payment_kind === PORTAL_APPOINTMENT_PAYMENT_KIND && session.payment_status === "paid" && clientId) {
      const result = await handlePortalAppointmentPayment(db, {
        tenantId,
        clientId,
        paidCents: session.amount_total ?? 0,
        appointmentIdsCsv: String(metadata.appointment_ids ?? ""),
        intendedCreditCents: Number(metadata.credit_cents || 0) || 0,
        reference: typeof session.payment_intent === "string" ? session.payment_intent : session.id,
      });
      return { duplicate: false, ...result };
    }

    if (invoiceId && session.payment_status === "paid") {
      const amount = (session.amount_total ?? 0) / 100;
      const [invoiceRow] = await db
        .select({ invoiceNumber: invoices.invoiceNumber })
        .from(invoices)
        .where(and(eq(invoices.id, invoiceId), eq(invoices.tenantId, tenantId)))
        .limit(1);
      const invoiceNumber: string | null = invoiceRow?.invoiceNumber ?? null;
      /* Scoped to the tenant like every other write here. The id comes
         from Stripe metadata, which is ours, but a tenant filter is the
         rule and a metadata mix-up should fail rather than cross. */
      await db.update(invoices).set({ status: "paid", paymentMethod: "stripe", paidAt: new Date() })
        .where(and(eq(invoices.id, invoiceId), eq(invoices.tenantId, tenantId)));

      /* Marking the invoice paid is not enough on its own. The payment
         panel's figures come from appointment_payments, so without this
         the client who just paid still reads as owing the full amount
         and gets chased for it.

         SKIPPED for a membership invoice. Those are arrears and
         subscription bills with no appointment behind them, so there is
         nothing to post — and the membership bookkeeping below is the
         only Checkout path live today. Running a pointless query ahead
         of it could only cost it.

         Wrapped, because the event row was written at the top of this
         handler: a throw here would return a 400, Stripe would retry,
         and the retry would see the event already recorded and get a
         200. The posting would never be repaired AND the membership
         writes below would have been skipped. A failure has to be
         survivable and loud instead. Re-running the script by hand is
         safe: allocation is against what is still outstanding, so it
         posts only what is missing. */
      if (clientId && !membershipId) {
        try {
          const posting = await postInvoicePaymentToAppointments(db, {
            tenantId,
            invoiceId,
            clientId,
            amount,
            invoiceNumber: invoiceNumber ?? null,
            reference: typeof session.payment_intent === "string" ? session.payment_intent : session.id,
          });

          /* Money the dogs could not absorb. Never posted — it means the
             invoice covers something besides these grooms, or was
             settled at the counter after the link went out, and forcing
             it onto an appointment would overstate what that dog was
             paid. But it is the client's money sitting in Stripe with
             nothing in Groomigo to show for it, so somebody is told by
             name rather than it going to a log nobody reads. */
          if (posting.unallocated > 0) {
            const label = invoiceNumber ?? `#${invoiceId}`;
            await notifyOwner({
              title: `Online payment needs a decision — ${label}`,
              content:
                `A client paid $${amount.toFixed(2)} online against invoice ${label}, and ` +
                `$${posting.unallocated.toFixed(2)} of it could not be put against a booking` +
                (posting.noAppointments
                  ? ` because the invoice has no appointment linked.`
                  : ` because the ${posting.posted.length} booking(s) it covers owed less than that.`) +
                `\n\nUsually this means the invoice was already settled at the counter, or a ` +
                `second copy of the link was paid. Stripe is holding the money either way — it ` +
                `needs refunding or putting on the client's account.` +
                `\n\nStripe payment: ${typeof session.payment_intent === "string" ? session.payment_intent : session.id}`,
            }).catch(() => {});
          }
        } catch (error) {
          /* The invoice IS paid; only the posting failed. Said loudly so
             it can be put right, rather than taking the handler down and
             losing the membership writes below with it. */
          console.error(`[stripe] invoice ${invoiceId}: paid, but posting it to its appointments failed`, error);
          await notifyOwner({
            title: `Online payment recorded against the invoice but NOT the booking — ${invoiceNumber ?? `#${invoiceId}`}`,
            content:
              `A client paid $${amount.toFixed(2)} online and Stripe has the money, but Groomigo ` +
              `could not put it against their booking, so the appointment still shows as owing. ` +
              `Do not chase this client.\n\n` +
              `Invoice ${invoiceNumber ?? invoiceId}. Stripe payment: ` +
              `${typeof session.payment_intent === "string" ? session.payment_intent : session.id}\n\n` +
              `${error instanceof Error ? error.message : String(error)}`,
          }).catch(() => {});
        }
      }

      if (membershipId) {
        await db.insert(membershipPayments).values({ membershipId, amount: String(amount), status: "paid", stripePaymentIntentId: typeof session.payment_intent === "string" ? session.payment_intent : null, paidAt: new Date() });
        await db.insert(membershipLedgerEntries).values({ tenantId, membershipId, invoiceId, entryType: "payment", amount: String(amount), source: "stripe", note: "Stripe Checkout payment" });
      }
    }
    return { duplicate: false, handled: "invoice_checkout" };
  }

  if (event.type === "invoice.paid" || event.type === "invoice.payment_succeeded") {
    const invoice = event.data.object as Stripe.Invoice;
    const paidFor = await membershipsForSubscription(db, subscriptionIdOf(invoice));
    const membership = paidFor[0] ?? null;
    await db.insert(stripeEvents).values({
      stripeEventId: event.id, eventType: event.type,
      tenantId: membership?.tenantId ?? 1, clientId: membership?.clientId ?? null,
      membershipId: membership?.id ?? null, invoiceId: null,
    });
    if (!membership) return { duplicate: false, handled: "invoice_paid_unmatched" };
    // Several memberships on one payment: a household billed together.
    const shared = paidFor.length > 1;
    const paidForIds = paidFor.map((row) => row.id);

    // Book the money against the INVOICE, not the event.
    //
    // Stripe sends both `invoice.paid` and `invoice.payment_succeeded` for a
    // single successful subscription charge, and they carry different event
    // ids - so the dedupe above does not catch the pair, and whoever
    // configures the webhook endpoint decides whether every membership
    // payment gets counted once or twice. A payment row already existing for
    // this invoice is the reliable signal, and it holds against Stripe's
    // delivery retries and a manual replay from the dashboard too.
    const bookedRows: Array<{ membershipId: number; paidInvoiceKey: string | null }> = invoice.id
      ? await db
          .select({ membershipId: membershipPayments.membershipId, paidInvoiceKey: membershipPayments.paidInvoiceKey })
          .from(membershipPayments)
          .where(and(
            eq(membershipPayments.stripeInvoiceId, invoice.id),
            eq(membershipPayments.status, "paid"),
          ))
      : [];
    const bookedFor = new Set(bookedRows.map((row) => row.membershipId));
    // Every membership on the payment has its row. On a shared payment a
    // half-finished booking (one row in, then a crash) is finished on the
    // retry rather than left short.
    //
    // An invoice already booked WHOLE under its bare id was paid while the
    // membership was billed alone. If another dog has joined the payment
    // since and the event is delivered again, it is still fully booked:
    // giving the newcomer a share would count that money twice.
    const bookedWhole = bookedRows.some((row) => row.paidInvoiceKey === invoice.id);
    const alreadyBooked = bookedWhole || paidForIds.every((id) => bookedFor.has(id));

    // Keep the Next Billing column honest as each cycle is paid. The
    // subscription period lives on the LINE, not on the invoice's own
    // window — shared/stripeInvoicePeriod.ts says what reading the wrong one
    // did. Null means leave the stored date alone.
    const nextBilling = nextBillingDateFromInvoice(invoice as unknown as InvoicePeriodSource);
    if (nextBilling) {
      await db.update(memberships)
        .set({ nextBillingDate: nextBilling })
        .where(inArray(memberships.id, paidForIds));
    }

    if (!alreadyBooked) {
      // The check above is a fast path, not a guarantee. Stripe sends
      // `invoice.paid` and `invoice.payment_succeeded` for one charge and
      // they can arrive together: on 08/10/2026 both handlers selected,
      // neither saw the other, and both inserted — one $1 booked twice, in
      // the same second. The unique index on the paid invoice is what makes
      // this safe; the loser of the race lands here as a duplicate-key
      // error, which means "already booked" and nothing more.
      /*
       * One row per membership. Billed alone, that is one row for the
       * whole amount, with the bare invoice id as its unique key, exactly
       * as before. On a shared payment the amount is split by each
       * membership's own price (shared/familyBilling.ts) and each row
       * gets its own key, so the unique index still stops a double
       * booking, per membership. The parts always sum to what Stripe took.
       */
      const parts = splitAcross(paidFor, invoice.amount_paid ?? 0);
      for (const part of parts) {
        if (bookedFor.has(part.membershipId)) continue;
        const row = paidFor.find((r) => r.id === part.membershipId)!;
        const amount = fromStripeCents(part.cents);
        try {
          await db.insert(membershipPayments).values({
            membershipId: row.id,
            amount: String(amount),
            status: "paid",
            stripeInvoiceId: invoice.id ?? null,
            // The unique half. Set only here, on the row that books the
            // money, so the second of two simultaneous events collides.
            paidInvoiceKey: invoice.id ? paidInvoiceKeyFor(invoice.id, row.id, shared) : null,
            paidAt: new Date(),
          });
          await db.insert(membershipLedgerEntries).values({
            tenantId: row.tenantId ?? 1, membershipId: row.id, invoiceId: null,
            entryType: "payment", amount: String(amount), source: "stripe",
            note: shared ? "Stripe subscription payment (shared family payment)" : "Stripe subscription payment",
            externalReference: invoice.id ?? null,
          });
        } catch (error) {
          if (!isDuplicateEntryError(error)) throw error;
        }
      }
    }
    // A successful charge clears the whole failure state, including a retry
    // that had been scheduled and any booking suspension it caused.
    await db.update(memberships).set({
      failedPaymentCount: 0,
      lastFailedPaymentAt: null,
      paymentRetryScheduledAt: null,
      bookingSuspended: false,
      status: "active",
      // This is the normal exit for a Stripe pause that ended on its
      // own `resumes_at`: the first invoice after it lands here. Left
      // set, the pause columns would linger on an actively-billing
      // membership and the card would read "paused till 3 Nov".
      pauseMode: null,
      pauseResumesAt: null,
      pausedAt: null,
    }).where(inArray(memberships.id, paidForIds));
    // Clearing the failure state is idempotent, so it runs either way.
    return { duplicate: false, handled: alreadyBooked ? "subscription_paid_already_booked" : "subscription_paid" };
  }

  if (event.type === "invoice.payment_failed") {
    const invoice = event.data.object as Stripe.Invoice;
    const failedFor = await membershipsForSubscription(db, subscriptionIdOf(invoice));
    const membership = failedFor[0] ?? null;
    await db.insert(stripeEvents).values({
      stripeEventId: event.id, eventType: event.type,
      tenantId: membership?.tenantId ?? 1, clientId: membership?.clientId ?? null,
      membershipId: membership?.id ?? null, invoiceId: null,
    });
    if (!membership) return { duplicate: false, handled: "invoice_failed_unmatched" };
    /*
     * A shared payment fails as a whole, so every membership on it takes
     * the same strike, the same retry date and the same hold. The failure
     * count is read from the first; they move together from the day they
     * are joined.
     */
    const failedForIds = failedFor.map((row) => row.id);

    /*
     * A retry that staff pressed is not a strike (Andy, 20/11/2026: "Only
     * automatic attempts count towards suspension"). The button stamps
     * the invoice just before it tries; a failure landing within minutes
     * of that stamp is written down and changes nothing else: no count,
     * no new retry date, no hold on bookings, and no email, because the
     * person who pressed it is looking at the answer.
     */
    if (isStaffPressedRetry((invoice as unknown as { metadata?: Record<string, string> | null }).metadata, event.created)) {
      for (const part of splitAcross(failedFor, invoice.amount_due ?? 0)) {
        await db.insert(membershipPayments).values({
          membershipId: part.membershipId,
          amount: String(fromStripeCents(part.cents)),
          status: "failed",
          stripeInvoiceId: invoice.id ?? null,
          failureReason: STAFF_RETRY_FAILURE_NOTE,
        });
      }
      return { duplicate: false, handled: "subscription_failed_staff_retry" };
    }

    /*
     * The 9 am retry job's own attempt. The job has already written the
     * failed row, the strike, the retry date and the client email for it;
     * counting Stripe's report of the same decline would make it two
     * strikes (shared/stripeBilling.ts, isScheduledRetry).
     */
    if (isScheduledRetry((invoice as unknown as { metadata?: Record<string, string> | null }).metadata, event.created)) {
      return { duplicate: false, handled: "subscription_failed_scheduled_retry" };
    }

    const now = new Date();
    const failedCount = (membership.failedPaymentCount ?? 0) + 1;
    const declineCode = (invoice as unknown as { last_finalization_error?: { decline_code?: string; code?: string } })
      .last_finalization_error?.decline_code ?? null;
    const plan = planAfterFailure(
      failedCount, classifyFailure(declineCode), now, membership.billingCycle ?? "weekly",
    );

    for (const part of splitAcross(failedFor, invoice.amount_due ?? 0)) {
      await db.insert(membershipPayments).values({
        membershipId: part.membershipId,
        amount: String(fromStripeCents(part.cents)),
        status: "failed",
        stripeInvoiceId: invoice.id ?? null,
        failureReason: plan.reason,
      });
    }
    await db.update(memberships).set({
      failedPaymentCount: failedCount,
      lastFailedPaymentAt: now,
      paymentRetryScheduledAt: plan.retryAt,
      bookingSuspended: plan.suspend,
      status: plan.suspend ? "paused" : "pending_payment",
      // A payment failure is not a holiday. Clearing the pause
      // schedule keeps the two meanings of status "paused" from
      // blurring, and stops a stale restart date from ever being
      // read as one.
      pauseMode: null,
      pauseResumesAt: null,
      pausedAt: null,
    }).where(inArray(memberships.id, failedForIds));

    // Lights the Dashboard's failed-payments alert, and emails the owner.
    // One notice for the payment, saying whose it was: the client, the
    // dogs on every membership it covers, the amount and why.
    const who = await failedPaymentPeople(db, membership.tenantId ?? 1, membership.clientId, failedForIds)
      .catch(() => ({ clientName: null as string | null, dogsByMembership: new Map<number, string[]>() }));
    await notifyOwner(buildFailedPaymentEmail({
      clientId: membership.clientId,
      clientName: who.clientName,
      memberships: failedFor.map((row) => ({ name: row.name, dogNames: who.dogsByMembership.get(row.id) ?? [] })),
      amountDueCents: invoice.amount_due ?? null,
      reason: plan.reason,
      suspended: plan.suspend,
      retryAt: plan.retryAt,
      appBaseUrl: await getSalonStaffBaseUrl(membership.tenantId),
    })).catch(() => undefined);

    // The client: nothing sent on the first failure (their portal shows
    // it), an email on the second, the suspension email on the last
    // (Andy, 25/11/2026). This path never told the client anything
    // before, even when it suspended them.
    //
    // A membership already suspended is told once, not again on every
    // later invoice Stripe raises and fails while the subscription runs.
    const alreadySuspended = failedFor.some((row) => Boolean(row.bookingSuspended));
    const dogNames = Array.from(new Set(failedFor.flatMap((row) => who.dogsByMembership.get(row.id) ?? [])));
    if (!alreadySuspended) {
      await emailClientAboutFailedPayment(db, {
        tenantId: membership.tenantId ?? 1,
        clientId: membership.clientId,
        notice: clientFailureNotice(failedCount, plan.suspend),
        petName: dogNames.length > 0 ? dogNames.join(" & ") : "your dog",
        membershipName: failedFor.length > 1 ? "family membership" : (membership.name ?? "Membership"),
        // The weekly rate, as the email's amount line expects: it converts
        // to the monthly figure itself. Stripe's amount_due is already
        // per cycle and would be converted twice.
        pricePerCycle: failedFor.reduce((sum, row) => sum + Number(row.pricePerCycle ?? 0), 0).toFixed(2),
        billingCycle: membership.billingCycle,
        retryAt: plan.retryAt,
      }).catch(() => undefined);
    }
    return { duplicate: false, handled: "subscription_failed" };
  }

  if (event.type === "customer.subscription.deleted") {
    const subscription = event.data.object as Stripe.Subscription;
    const endedFor = await membershipsForSubscription(db, subscription.id);
    let membership: { id: number; tenantId: number | null; clientId: number | null; name: string | null; failedPaymentCount: number | null } | null = endedFor[0] ?? null;

    // When WE cancelled, the subscription id was already cleared, so the
    // lookup above misses and the audit row would say nothing about who it
    // was. startMembershipSubscription stamps the membership id into the
    // subscription metadata precisely so it stays identifiable.
    /*
     * The membership has already moved to ANOTHER payment: a household's
     * separate payments combined into one (mergeFamilyPayments), which
     * repoints the dog first and cancels its old payment second. Clearing
     * it here would take the dog off the payment it has just joined and
     * leave it never charged again.
     */
    let movedElsewhere = false;
    if (!membership) {
      const metaId = Number((subscription.metadata ?? {}).groomigo_membership_id || 0) || null;
      if (metaId) {
        const [row] = await db
          .select({
            id: memberships.id,
            tenantId: memberships.tenantId,
            clientId: memberships.clientId,
            name: memberships.name,
            failedPaymentCount: memberships.failedPaymentCount,
            stripeSubscriptionId: memberships.stripeSubscriptionId,
          })
          .from(memberships)
          .where(eq(memberships.id, metaId))
          .limit(1);
        membership = row ?? null;
        movedElsewhere = Boolean(row?.stripeSubscriptionId && row.stripeSubscriptionId !== subscription.id);
      }
    }

    await db.insert(stripeEvents).values({
      stripeEventId: event.id, eventType: event.type,
      tenantId: membership?.tenantId ?? 1, clientId: membership?.clientId ?? null,
      membershipId: membership?.id ?? null, invoiceId: null,
    });

    if (membership && !movedElsewhere) {
      await db.update(memberships)
        .set({
          stripeSubscriptionId: null,
          gatewaySubscriptionId: null,
          // Stripe can end a subscription on its own, after a card finally
          // gives up. Leaving the gateway as "stripe" with no subscription
          // tells the salon this membership still bills itself, and nothing
          // would ever charge it again.
          paymentGateway: "other",
        })
        // Every membership the ended subscription was paying for.
        .where(endedFor.length > 0 ? inArray(memberships.id, endedFor.map((row) => row.id)) : eq(memberships.id, membership.id));
    }
    return { duplicate: false, handled: "subscription_deleted" };
  }

  if (event.type === "payment_intent.payment_failed") {
    const intent = event.data.object as Stripe.PaymentIntent;
    const metadata = intent.metadata ?? {};
    const membershipId = Number(metadata.membership_id || metadata.groomigo_membership_id || 0) || null;
    await db.insert(stripeEvents).values({
      stripeEventId: event.id, eventType: event.type,
      tenantId: Number(metadata.tenant_id || 1),
      clientId: Number(metadata.client_id || metadata.groomigo_client_id || 0) || null,
      membershipId, invoiceId: Number(metadata.invoice_id || 0) || null,
    });
    // The button's own direct charge is never a strike (ticket 0143); the
    // button has already written its failed row.
    if (membershipId && intentFailureIsStrike(metadata)) {
      const [membership] = await db.select({ failedPaymentCount: memberships.failedPaymentCount }).from(memberships).where(eq(memberships.id, membershipId)).limit(1);
      if (membership) {
        await db.update(memberships).set({
          failedPaymentCount: membership.failedPaymentCount + 1,
          lastFailedPaymentAt: new Date(),
          status: "pending_payment",
        }).where(eq(memberships.id, membershipId));
      }
    }
    return { duplicate: false, handled: "payment_intent_failed" };
  }

  // Anything else is recorded and ignored, so the dedupe table stays a
  // complete log of what Stripe has told us.
  await db.insert(stripeEvents).values({ stripeEventId: event.id, eventType: event.type, tenantId: 1 });
  return { duplicate: false, handled: "ignored" };
}
