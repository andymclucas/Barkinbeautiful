/**
 * Heartbeat scheduled handler: payment-retry
 *
 * Fires daily at 9:00 AM AEST (23:00 UTC previous day) on weekdays. Finds
 * every membership whose retry is due and ACTUALLY ATTEMPTS THE PAYMENT.
 *
 * It did not, until 30/09/2026. It read the memberships due for retry and
 * escalated each one straight to another strike - so a client whose card was
 * short on the Tuesday was marked failed again on the Wednesday and
 * suspended on the Thursday, with Stripe never asked a second time. "Retry
 * on the next business day" had been built as a diary entry with no payment
 * behind it.
 *
 * Now: charge the saved card (or pay the open Stripe subscription invoice),
 * and only escalate on a genuine decline. A missing Stripe key or a client
 * with no card on file is NOT a decline and must never cost a strike.
 */
import { Request, Response } from "express";
import { sdk } from "./_core/sdk";
import { getDb } from "./db";
import { memberships, clients, pets, tenants, smsLogs } from "../drizzle/schema";
import { eq, lte, and, gt, ne, sql } from "drizzle-orm";
import { PREPAID_PAYMENT_GATEWAY } from "../shared/prepaidMembership";
import { membershipsDueToResume } from "@shared/membershipPause";
import { groomsToRecover, totalPrice } from "@shared/membershipCoverageDrift";
import { holdPausedMembershipsAfterPassing, resumeMembershipSubscription } from "./stripeCards";
import {
  sendEmail,
  buildAdminFailedPaymentEmail,
} from "./email";
import { notifyOwner } from "./ownerNotification";
import { emailClientAboutFailedPayment } from "./failedPaymentClientEmail";
// Brisbane-correct, and tested in both timezones. The local version used
// getDay(), which on Render (UTC) read the wrong weekday for anything after
// 10:00 Brisbane and pushed retries a day late.
import { nextBrisbaneBusinessDay } from "../shared/businessDays";
import {
  classifyFailure,
  planAfterFailure,
  clientFailureNotice,
  canChargeOffSession,
  isCardExpired,
  describeCard,
  describeStripeKey,
} from "../shared/stripeBilling";
import { chargeSavedCard, payOpenInvoice } from "./stripeCards";
import { membershipPayments, membershipLedgerEntries } from "../drizzle/schema";
import { desc } from "drizzle-orm";
import { sendSms, buildAppointmentReminderSms } from "./sms";
import { appointments, staff } from "../drizzle/schema";
import { gte, inArray, isNotNull, isNull, lt, notInArray } from "drizzle-orm";
import { decideAppointmentReminder, REMINDER_SKIP_LABEL } from "@shared/reminderDecision";
import { groupRemindersByBooking } from "@shared/reminderGrouping";
import { REMINDER_STAGES } from "@shared/reminderStages";
import { bookingKey, confirmedBookingKeys } from "@shared/confirmedBookings";
import { runClientStatusSweepQuietly } from "./clientStatusSweep";
import { EARLIEST_AUTOMATED_TEXT_HOUR } from "@shared/sendingHours";
import { resolveChargePlan } from "@shared/membershipBillingCycle";
import { loadSalonName } from "./salonName";
import { applyDuePlanChanges } from "./membershipPlanChange";




interface ChargeAttempt {
  ok: boolean;
  /** Nothing was tried, so nothing failed - do not count a strike. */
  skipped: boolean;
  reason: string | null;
  declineCode: string | null;
  /** True when Stripe settled a subscription invoice; the webhook books it. */
  viaInvoice: boolean;
  /** The invoice that was tried, when there was one. */
  invoiceId?: string | null;
}

/**
 * Try to take this week's money.
 *
 * Paying the open Stripe invoice is preferred over raising a fresh charge:
 * the subscription then sees its own invoice settled rather than an unrelated
 * payment sitting beside a still-unpaid one. That path deliberately does NOT
 * write a payment row here - Stripe emits `invoice.paid`, and the webhook
 * records it. Writing it in both places would double every retried payment.
 */
async function attemptMembershipCharge(
  db: any,
  membership: { id: number; clientId: number | null; pricePerCycle: string | null; name: string | null; tenantId: number | null },
  now: Date,
  /**
   * Every membership on a shared payment (shared/familyBilling.ts), or
   * empty when this one is billed alone. A shared payment is only ever
   * retried by paying its WHOLE open invoice. Charging one membership's
   * price would take part of what is owed, mark every dog as paid, and
   * leave the invoice open for Stripe to collect in full later.
   */
  familyMembershipIds: number[] = [],
): Promise<ChargeAttempt> {
  if (!membership.clientId) {
    return { ok: false, skipped: true, reason: "Membership has no client attached", declineCode: null, viaInvoice: false };
  }

  const [client] = await db
    .select({
      stripeCustomerId: clients.stripeCustomerId,
      stripeDefaultPaymentMethodId: clients.stripeDefaultPaymentMethodId,
      stripeCardBrand: clients.stripeCardBrand,
      stripeCardLast4: clients.stripeCardLast4,
      stripeCardExpMonth: clients.stripeCardExpMonth,
      stripeCardExpYear: clients.stripeCardExpYear,
    })
    .from(clients)
    .where(eq(clients.id, membership.clientId))
    .limit(1);

  if (!client || !canChargeOffSession(client)) {
    return { ok: false, skipped: true, reason: "No card on file for this client", declineCode: null, viaInvoice: false };
  }
  if (isCardExpired(client, now)) {
    // A real failure, but not one worth an attempt: Stripe would decline it
    // and the client needs to be asked for a new card either way.
    return { ok: false, skipped: false, reason: `${describeCard(client) ?? "The card"} has expired`, declineCode: "expired_card", viaInvoice: false };
  }

  const isFamilyPayment = familyMembershipIds.length > 1;
  const [lastFailure] = isFamilyPayment
    // The newest failed row on the payment that names its invoice, across
    // every membership on it. A later retry's own failed row may not.
    ? await db
        .select({ stripeInvoiceId: membershipPayments.stripeInvoiceId })
        .from(membershipPayments)
        .where(and(
          inArray(membershipPayments.membershipId, familyMembershipIds),
          eq(membershipPayments.status, "failed"),
          isNotNull(membershipPayments.stripeInvoiceId),
        ))
        .orderBy(desc(membershipPayments.id))
        .limit(1)
    : await db
        .select({ stripeInvoiceId: membershipPayments.stripeInvoiceId })
        .from(membershipPayments)
        .where(and(eq(membershipPayments.membershipId, membership.id), eq(membershipPayments.status, "failed")))
        .orderBy(desc(membershipPayments.id))
        .limit(1);

  if (lastFailure?.stripeInvoiceId) {
    const result = await payOpenInvoice(lastFailure.stripeInvoiceId, membership.tenantId ?? 1, { scheduled: true, paymentMethodId: client?.stripeDefaultPaymentMethodId });
    return { ok: result.ok, skipped: false, reason: result.message, declineCode: result.declineCode, viaInvoice: true, invoiceId: lastFailure.stripeInvoiceId };
  }
  if (isFamilyPayment) {
    // Never fall through to charging one membership's price.
    return { ok: false, skipped: true, reason: "This is a shared family payment and its unpaid invoice could not be found, so nothing was charged. Check the subscription in Stripe", declineCode: null, viaInvoice: false };
  }

  // The amount for ONE cycle, not the weekly rate. A monthly member's
  // price_per_cycle is weekly, so charging it here would retry 23% of
  // what they owe and mark the failure resolved.
  const plan = resolveChargePlan(membership);
  if (!plan.ok) {
    return { ok: false, skipped: true, reason: plan.error, declineCode: null, viaInvoice: false };
  }

  const result = await chargeSavedCard({
    tenantId: membership.tenantId ?? 1,
    customerId: client.stripeCustomerId!,
    paymentMethodId: client.stripeDefaultPaymentMethodId!,
    amountDollars: (plan.amountCents / 100).toFixed(2),
    description: `${membership.name ?? "Membership"} - retry`,
    metadata: {
      groomigo_membership_id: String(membership.id),
      membership_id: String(membership.id),
      groomigo_client_id: String(membership.clientId),
      tenant_id: String(membership.tenantId ?? 1),
      payment_kind: "membership_retry",
    },
  });
  return { ok: result.ok, skipped: false, reason: result.message, declineCode: result.declineCode, viaInvoice: false };
}


/**
 * Put memberships back on billing once their pause has run out.
 *
 * Stripe can restart collection by itself — a pause is set with
 * `resumes_at` where a date is known — but Stripe resuming does not
 * write to this database. Without this sweep a client would be charged
 * again while Groomigo still showed them paused, and the salon would
 * be reading a status that was not true.
 *
 * It also covers the memberships Stripe knows nothing about. Most of
 * the book is still billed by hand while it migrates off MoeGo, and
 * those have no subscription to resume.
 *
 * **Only ever resumes a DELIBERATE pause.** `status = "paused"` is also
 * what the failed-payment escalation sets at strike two, so a sweep
 * keyed on status alone would put a client who had never paid back
 * onto automatic billing. `isDeliberatePause` checks BOTH the
 * `pauseMode` mark and the failure counters; the counters are the half
 * that holds if a stale mark ever survives on a row. See
 * shared/membershipPause.ts.
 */
async function resumePausedMembershipsDue(
  db: NonNullable<Awaited<ReturnType<typeof getDb>>>,
  now: Date,
): Promise<number> {
  const paused = await db
    .select({
      id: memberships.id,
      clientId: memberships.clientId,
      tenantId: memberships.tenantId,
      name: memberships.name,
      pausedAt: memberships.pausedAt,
      status: memberships.status,
      pauseMode: memberships.pauseMode,
      pauseResumesAt: memberships.pauseResumesAt,
      failedPaymentCount: memberships.failedPaymentCount,
      bookingSuspended: memberships.bookingSuspended,
      stripeSubscriptionId: memberships.stripeSubscriptionId,
    })
    .from(memberships)
    /**
     * No tenant filter, deliberately: a scheduled job runs for the
     * whole platform, not one salon.
     *
     * It is not yet TRUE multi-tenant, though, and that is worth
     * naming rather than discovering. `resumeMembershipSubscription`
     * refuses any membership whose tenantId is not 1, so a second
     * salon's rows would be selected here and then throw, once each
     * run, into the log. The guard is right — it is there so a bug
     * cannot bill another salon's client — and the fix belongs with it
     * rather than here. When billing goes multi-tenant, these two
     * change together.
     */
    .where(eq(memberships.status, "paused"));

  const due = membershipsDueToResume(paused, now);
  let restarted = 0;

  for (const membership of due) {
    try {
      /**
       * Never restart billing for a client who has lost a dog since
       * the pause began.
       *
       * Pause is for a dog that is away or recovering, so the dog
       * dying mid-pause is a real path, and `markDeparted` only
       * reviews memberships with status "active" — a paused one is
       * invisible to it. Left alone, the sweep re-enables Stripe
       * collection and a bereaved client is billed by a machine.
       *
       * Checked across the CLIENT's pets, not `memberships.petId`:
       * the MoeGo import hung plans off the wrong dog, so the direct
       * link is not reliable enough to decide this on.
       *
       * It proposes rather than decides, which is the rule
       * shared/petPassingReview.ts already sets for this situation.
       */
      const bereaved = await db
        .select({ id: pets.id, name: pets.name })
        .from(pets)
        .where(and(
          eq(pets.clientId, membership.clientId),
          gt(sql`${pets.departedAt}`, membership.pausedAt ?? new Date(0)),
        ))
        .limit(1);

      if (bereaved.length > 0) {
        /*
         * Declining to mark it active is not enough: Stripe restarts a
         * dated pause by itself, on its own clock, and would charge the
         * client while this row still read "paused". Take the restart
         * off at Stripe and make the pause open-ended, for every
         * membership in the household that had one. That also stops
         * this notice repeating every morning, because a manual pause
         * is never "due". Recording a passing does the same thing at
         * the time (pets.markDeparted); this is the backstop for a
         * passing recorded before that existed.
         */
        let heldNote = "The restart has been taken off, so nothing will be charged until someone resumes it by hand.";
        try {
          const { held } = await holdPausedMembershipsAfterPassing(membership.clientId!, membership.tenantId ?? 1);
          if (held.length > 1) heldNote = `The restart has been taken off all ${held.length} of this client's paused memberships, so nothing will be charged until someone resumes them by hand.`;
        } catch (holdError) {
          heldNote = "The restart could NOT be taken off at Stripe, so Stripe may start charging again on its own. Check the subscription in Stripe now.";
          console.error(`[scheduled] could not hold membership ${membership.id} after a passing:`, holdError instanceof Error ? holdError.message : holdError);
        }
        await notifyOwner({
          title: "⏸️ Paused membership not restarted — a dog has passed",
          content:
            `${membership.name ?? "A membership"} was due to restart billing today, but ` +
            `${bereaved[0].name ?? "a dog"} was marked as departed during the pause. ` +
            `${heldNote} Cancel the membership, or resume it if it is for another dog.`,
        });
        continue;
      }

      if (membership.stripeSubscriptionId) {
        // Lifting it here as well as relying on Stripe's own
        // `resumes_at` is deliberate: the two can disagree if a pause
        // was edited, and clearing an already-cleared pause is a no-op.
        await resumeMembershipSubscription(membership.id);
      } else {
        // Re-asserts the conditions the row was selected under. A
        // cancellation or a strike-two suspension landing between that
        // select and this write would otherwise be overwritten with
        // "active", putting a cancelled client back on billing.
        const [updated] = await db
          .update(memberships)
          .set({ status: "active", pauseMode: null, pauseResumesAt: null, pausedAt: null })
          .where(and(
            eq(memberships.id, membership.id),
            eq(memberships.status, "paused"),
            eq(memberships.failedPaymentCount, 0),
            eq(memberships.bookingSuspended, false),
          ));
        if ((updated as unknown as { affectedRows?: number }).affectedRows === 0) {
          console.warn(`[scheduled] membership ${membership.id} changed during the sweep; left alone`);
          continue;
        }
      }
      /**
       * Flag grooms booked at the Casual rate that this membership
       * would have covered.
       *
       * A client who books their return groom while paused is priced
       * as a non-member, because they were not one when they booked.
       * Restarting the fee before that appointment makes them pay
       * twice for one groom. Before the sweep existed a human
       * restarted the membership and could notice; nothing notices
       * now, so this says so.
       *
       * It proposes. Repricing somebody's booking without asking is
       * the thing this feature deliberately does not do.
       */
      await flagGroomsToRecover(db, membership, now);

      restarted++;
    } catch (error) {
      // One membership failing to resume must not stop the rest, and
      // must not stop the payment retries that run after this.
      console.error(
        `[scheduled] could not resume membership ${membership.id}:`,
        error instanceof Error ? error.message : error,
      );
    }
  }
  return restarted;
}

/**
 * Tell the owner about grooms a restarted membership should now cover.
 *
 * Keyed on the membership's own pet rather than the household: a second
 * dog with no membership is correctly being charged, and flagging it
 * would train staff to ignore the notice.
 */
async function flagGroomsToRecover(
  db: NonNullable<Awaited<ReturnType<typeof getDb>>>,
  membership: { id: number; name: string | null; clientId: number },
  now: Date,
): Promise<void> {
  const [row] = await db
    .select({ petId: memberships.petId })
    .from(memberships)
    .where(eq(memberships.id, membership.id))
    .limit(1);
  if (!row?.petId) return;

  const upcoming = await db
    .select({
      id: appointments.id,
      petId: appointments.petId,
      petName: pets.name,
      scheduledStart: appointments.scheduledStart,
      price: appointments.price,
      membershipId: appointments.membershipId,
      workflowState: appointments.workflowState,
      status: appointments.status,
    })
    .from(appointments)
    .leftJoin(pets, eq(appointments.petId, pets.id))
    .where(and(eq(appointments.petId, row.petId), gte(appointments.scheduledStart, now)));

  const toRecover = groomsToRecover(upcoming, { petIds: [row.petId], from: now });
  if (toRecover.length === 0) return;

  const dates = toRecover
    .map((g) => g.scheduledStart.toLocaleDateString("en-AU", {
      day: "numeric", month: "long", timeZone: "Australia/Brisbane",
    }))
    .join(", ");

  await notifyOwner({
    title: "▶️ Membership restarted — check these grooms are not charged twice",
    content:
      `${membership.name ?? "A membership"} has come off pause. ` +
      `${toRecover.length} groom${toRecover.length === 1 ? "" : "s"} booked while it was paused ` +
      `${toRecover.length === 1 ? "is" : "are"} still priced at the casual rate ` +
      `(${dates}, $${totalPrice(toRecover)} in total). ` +
      `The client will now pay the membership fee as well unless somebody adjusts them.`,
  });
}

export async function paymentRetryHandler(req: Request, res: Response) {
  try {
    // Authorised either by the CRON_SECRET bearer token (how an external
    // scheduler such as a Render Cron Job calls this) or, historically, by a
    // Manus cron session.
    //
    // The Manus path cannot succeed on this deployment: verifying a cron
    // session calls getUserInfoWithJwt, which POSTs to the Manus OAuth server,
    // and OAUTH_SERVER_URL is not configured here. Before this check existed,
    // that meant payment retries could never run at all — failed membership
    // payments were never retried. appointmentReminderHandler below already had
    // the CRON_SECRET path; this brings the two into line.
    const authHeader = req.headers.authorization;
    const hasValidCronSecret =
      !!process.env.CRON_SECRET && authHeader === `Bearer ${process.env.CRON_SECRET}`;
    if (!hasValidCronSecret) {
      const user = await sdk.authenticateRequest(req);
      if (!user.isCron) {
        return res.status(403).json({ error: "cron-only" });
      }
    }

    const db = await getDb();
    if (!db) return res.json({ ok: true, skipped: "no-db" });

    const now = new Date();

    /**
     * Restart anything whose pause has run out, before retrying
     * anything. A membership coming off pause is not a failure case and
     * must not be mixed into the retry loop below.
     *
     * Wrapped, because this runs FIRST in the money path. The select
     * inside can throw for reasons that have nothing to do with the
     * retries — a column the deployed code expects and the database has
     * not got yet is the `b848737` failure exactly — and an unhandled
     * throw here returns 500 before a single failed payment is retried.
     * Resuming a pause late is a cosmetic problem; not retrying the
     * salon's declined payments is not.
     */
    let resumed = 0;
    try {
      resumed = await resumePausedMembershipsDue(db, now);
    } catch (error) {
      console.error(
        "[scheduled] pause sweep failed; continuing to payment retries:",
        error instanceof Error ? error.message : error,
      );
    }

    /**
     * Membership plan changes whose chosen day has come
     * (shared/membershipPlanChange.ts). Wrapped for the same reason as the
     * pause sweep: a new table this deploy expects and the database has
     * not got yet must not stop the payment retries below.
     */
    try {
      await applyDuePlanChanges(db, now);
    } catch (error) {
      console.error(
        "[scheduled] plan change sweep failed; continuing to payment retries:",
        error instanceof Error ? error.message : error,
      );
    }

    // Find all memberships due for retry (retry date is in the past, still has failures)
    const dueRetries = await db
      .select({
        id: memberships.id,
        tenantId: memberships.tenantId,
        failedCount: memberships.failedPaymentCount,
        pricePerCycle: memberships.pricePerCycle,
        billingCycle: memberships.billingCycle,
        billingCycleWeeks: memberships.billingCycleWeeks,
        membershipName: memberships.name,
        clientId: memberships.clientId,
        petId: memberships.petId,
        name: memberships.name,
        stripeSubscriptionId: memberships.stripeSubscriptionId,
      })
      .from(memberships)
      .where(
        and(
          lte(memberships.paymentRetryScheduledAt, now),
          gt(sql`${memberships.failedPaymentCount}`, 0),
          // A prepaid plan is never charged, so never retried, whatever a
          // stray failure count says (shared/prepaidMembership.ts).
          ne(memberships.paymentGateway, PREPAID_PAYMENT_GATEWAY),
        )
      );

    // A deployment with no Stripe key cannot charge anything. Stop before the
    // loop rather than per membership: every one of them would "fail", and a
    // configuration problem must not cost a single client a strike or send
    // the owner one email per membership.
    const stripeKey = describeStripeKey(process.env.STRIPE_SECRET_KEY);
    if (!stripeKey.configured && dueRetries.length > 0) {
      await notifyOwner({
        title: "⚠️ Membership payment retries did not run",
        content: `${dueRetries.length} membership payment(s) were due for retry, but Stripe is not configured on this deployment. Nothing was charged and no client was suspended. The retries stay scheduled and will run once STRIPE_SECRET_KEY is set.`,
      }).catch(() => undefined);
      return res.json({ ok: true, processed: 0, resumed, skipped: "stripe-not-configured", due: dueRetries.length });
    }

    let processed = 0;
    /*
     * A household billed as one payment (shared/familyBilling.ts) has
     * several memberships due for the SAME failed invoice. It is retried
     * once, the outcome is written to every membership on the payment,
     * and the client and the owner hear about it once. Without this the
     * second membership would retry an invoice the first had just paid,
     * and a declined card would send two emails and cost two strikes.
     */
    const familyPaymentsHandled = new Set<string>();

    for (const m of dueRetries) {
      if (m.stripeSubscriptionId && familyPaymentsHandled.has(m.stripeSubscriptionId)) {
        processed++;
        continue;
      }
      const family = m.stripeSubscriptionId
        ? await db
            .select({ id: memberships.id, name: memberships.name, pricePerCycle: memberships.pricePerCycle, petId: memberships.petId })
            .from(memberships)
            .where(eq(memberships.stripeSubscriptionId, m.stripeSubscriptionId))
        : [];
      const isFamilyPayment = family.length > 1;
      if (isFamilyPayment) familyPaymentsHandled.add(m.stripeSubscriptionId!);
      /** This membership, or every membership on its shared payment. */
      const onThisPayment = isFamilyPayment
        ? inArray(memberships.id, family.map((row) => row.id))
        : eq(memberships.id, m.id);

      // Get client and pet info
      const [clientRow] = await db
        .select({
          firstName: clients.firstName,
          lastName: clients.lastName,
          email: clients.email,
        })
        .from(clients)
        .where(eq(clients.id, m.clientId!))
        .limit(1);

      const [petRow] = m.petId
        ? await db
            .select({ name: pets.name })
            .from(pets)
            .where(eq(pets.id, m.petId))
            .limit(1)
        : [{ name: null }];

      const [tenantRow] = await db
        .select({
          name: tenants.name,
          phone: tenants.phone,
          email: tenants.email,
        })
        .from(tenants)
        .where(eq(tenants.id, m.tenantId ?? 1))
        .limit(1);

      const clientName = `${clientRow?.firstName ?? ""} ${clientRow?.lastName ?? ""}`.trim();
      const familyPetRows = isFamilyPayment
        ? await db.select({ name: pets.name }).from(pets)
            .where(inArray(pets.id, family.map((row) => row.petId).filter((id): id is number => typeof id === "number")))
        : [];
      // What the client and the owner are told is about the PAYMENT, so on
      // a shared one it names every dog and the whole amount.
      const petName = isFamilyPayment && familyPetRows.length > 0
        ? familyPetRows.map((row) => row.name).filter(Boolean).join(" & ")
        : petRow?.name ?? "your pet";
      const membershipName = isFamilyPayment
        ? "family membership"
        : m.membershipName ?? "Membership";
      // This membership's own price, for rows written against it alone.
      const ownPriceStr = m.pricePerCycle ? String(m.pricePerCycle) : "0.00";
      const priceStr = isFamilyPayment
        ? family.reduce((sum, row) => sum + Number(row.pricePerCycle ?? 0), 0).toFixed(2)
        : m.pricePerCycle ? String(m.pricePerCycle) : "0.00";
      // ── Attempt the payment ────────────────────────────────────────────
      const attempt = await attemptMembershipCharge(db, m as any, now, isFamilyPayment ? family.map((row) => row.id) : []);

      if (attempt.skipped) {
        // Nothing was charged and nothing declined. Clear the due date so the
        // job does not re-run this every morning, and tell the owner what is
        // actually blocking it - a strike here would suspend a client over a
        // configuration problem.
        await db
          .update(memberships)
          .set({ paymentRetryScheduledAt: null })
          .where(onThisPayment);
        await notifyOwner({
          title: "⚠️ Membership payment could not be attempted",
          content: `${clientName} (${petName}) — ${membershipName}. ${attempt.reason ?? "Unknown reason"}.`,
        }).catch(() => undefined);
        processed++;
        continue;
      }

      if (attempt.ok) {
        // Clear the failure state either way; the payment row itself is
        // written by the invoice.paid webhook when Stripe settled an invoice,
        // and here when we raised the charge ourselves.
        await db
          .update(memberships)
          .set({
            failedPaymentCount: 0,
            lastFailedPaymentAt: null,
            paymentRetryScheduledAt: null,
            bookingSuspended: false,
            status: "active",
          })
          .where(onThisPayment);

        if (!attempt.viaInvoice) {
          await db.insert(membershipPayments).values({
            membershipId: m.id,
            amount: ownPriceStr,
            status: "paid",
            paidAt: now,
          });
          await db.insert(membershipLedgerEntries).values({
            tenantId: m.tenantId ?? 1,
            membershipId: m.id,
            entryType: "payment",
            amount: ownPriceStr,
            source: "stripe",
            note: "Retry payment on saved card",
          });
        }

        await notifyOwner({
          title: "✅ Membership payment recovered",
          content: `${clientName} (${petName}) — ${membershipName} paid $${priceStr} on retry.`,
        }).catch(() => undefined);
        processed++;
        continue;
      }

      // ── It genuinely declined ──────────────────────────────────────────
      const action = classifyFailure(attempt.declineCode);
      const newFailCount = (m.failedCount ?? 0) + 1;
      // Monthly gets more attempts, spaced further apart — the next
      // natural charge is a month away, so these retries are the only
      // recovery path. See RETRY_POLICY.
      const plan = planAfterFailure(newFailCount, action, now, m.billingCycle ?? "weekly");
      const retryDate = plan.retryAt
        ? plan.retryAt.toLocaleDateString("en-AU", { timeZone: "Australia/Brisbane" })
        : "no further automatic attempt";

      await db.insert(membershipPayments).values({
        membershipId: m.id,
        amount: ownPriceStr,
        status: "failed",
        // Named on every payment, not only a shared one: the next retry
        // finds the open invoice from this row. Without it a weekly
        // membership's third attempt charged the card directly and left the
        // invoice open for Stripe to collect again.
        ...(attempt.invoiceId ? { stripeInvoiceId: attempt.invoiceId } : {}),
        failureReason: attempt.reason ?? plan.reason,
      });

      if (plan.suspend) {
        // Final strike (the third, for weekly) or a card no retry can fix:
        // suspend and email the client.
        await db
          .update(memberships)
          .set({
            failedPaymentCount: newFailCount,
            lastFailedPaymentAt: now,
            bookingSuspended: true,
            paymentRetryScheduledAt: null,
            status: "paused",
            // A payment failure is not a holiday. Clearing the pause
            // schedule keeps the two meanings of status "paused" from
            // blurring, and stops a stale restart date ever being read
            // as one by the sweep.
            pauseMode: null,
            pauseResumesAt: null,
            pausedAt: null,
          })
          .where(onThisPayment);

        // Email client, through the same helper as the other two paths.
        // A failed send must not stop the rest of the morning's retries.
        await emailClientAboutFailedPayment(db, {
          tenantId: m.tenantId ?? 1,
          clientId: m.clientId ?? null,
          notice: "suspended_email",
          petName,
          membershipName,
          pricePerCycle: priceStr,
          billingCycle: m.billingCycle,
          retryAt: null,
        }).catch(() => undefined);

        // Notify admin
        await notifyOwner({
          title: "⛔ Membership suspended",
          content: `${clientName} (${petName}) — ${membershipName}. ${plan.reason}`,
        });
      } else {
        // Declined, but worth another go: schedule it for the next business
        // day in Brisbane.
        await db
          .update(memberships)
          .set({
            failedPaymentCount: newFailCount,
            lastFailedPaymentAt: now,
            paymentRetryScheduledAt: plan.retryAt,
            status: "pending_payment",
          })
          .where(onThisPayment);

        // The client hears from the second failure on (Andy, 25/11/2026);
        // the first is a notice in their portal and needs nothing sent.
        await emailClientAboutFailedPayment(db, {
          tenantId: m.tenantId ?? 1,
          clientId: m.clientId ?? null,
          notice: clientFailureNotice(newFailCount, false),
          petName,
          membershipName,
          pricePerCycle: priceStr,
          billingCycle: m.billingCycle,
          retryAt: plan.retryAt,
        }).catch(() => undefined);

        // Notify admin
        await notifyOwner({
          title: "⚠️ Payment retry failed",
          content: `${clientName} (${petName}) — ${membershipName}. ${attempt.reason ?? plan.reason} Next retry: ${retryDate}.`,
        });

        // Email admin
        const adminEmail = process.env.OWNER_EMAIL ?? tenantRow?.email;
        if (adminEmail) {
          await sendEmail({
            to: adminEmail,
            subject: `Payment retry failed — ${clientName} (${membershipName})`,
            html: buildAdminFailedPaymentEmail({
              clientName,
              petName,
              membershipName,
              pricePerCycle: priceStr,
              billingCycle: m.billingCycle,
              failedPaymentCount: newFailCount,
              retryDate,
            }),
          });
        }
      }

      processed++;
    }

    return res.json({ ok: true, processed, resumed });
  } catch (err) {
    console.error("[paymentRetryHandler] Error:", err);
    return res.status(500).json({
      error: String(err),
      timestamp: new Date().toISOString(),
    });
  }
}

/**
 * Heartbeat scheduled handler: appointment-reminders
 *
 * Fires daily at 8:00 AM AEST (22:00 UTC previous day).
 * Finds all appointments scheduled for tomorrow (AEST) and sends an SMS reminder
 * to each client who has a phone number on file.
 */
export async function appointmentReminderHandler(req: Request, res: Response) {
  try {
    // Support two ways of authenticating a cron-triggered call: Manus's own
    // scheduled-task auth (if it's ever restored), or a simple shared secret
    // for an external trigger like a Render Cron Job — set CRON_SECRET in
    // the environment and have the cron job call this endpoint with
    // Authorization: Bearer <CRON_SECRET>.
    const authHeader = req.headers.authorization;
    const hasValidCronSecret =
      !!process.env.CRON_SECRET && authHeader === `Bearer ${process.env.CRON_SECRET}`;
    if (!hasValidCronSecret) {
      const user = await sdk.authenticateRequest(req);
      if (!user.isCron) {
        return res.status(403).json({ error: "cron-only" });
      }
    }

    const db = await getDb();
    if (!db) return res.json({ ok: true, skipped: "no-db" });

    /*
     * The daily client-status sweep rides this job.
     *
     * It is a surprise to find it here, so: Andy asked on 09/11/2026 for
     * "the rule should be in place" — clients.status kept true nightly
     * rather than by a script somebody remembers to run. The obvious
     * home is its own Render cron job, and /api/scheduled/client-status
     * exists for exactly that and still works.
     *
     * What stopped it is mundane. A second Render job needs CRON_SECRET
     * set on it — environments are per service, which is what made this
     * very job 403 silently when it was built — and editing THIS job's
     * command to add a second curl could not be saved: the browser
     * blocks any request to api.render.com carrying an
     * "Authorization: Bearer" payload, for Andy as well as for Claude.
     * Proven by experiment: the same page saves a plain echo first time.
     *
     * So the sweep uses the one daily trigger that is proven. Move it
     * back out the moment a cron can be pointed at the endpoint; the
     * endpoint is still there and this call is the only thing to delete.
     *
     * ## Why here, and not after the texts
     *
     * Because the SMS gate returns below, and the sweep has nothing to
     * do with SMS — put it after and it would never run on a machine
     * with automation off, which is every environment except
     * production. It costs a couple of seconds on a job that already
     * takes thirty.
     *
     * It cannot hurt the texts: runClientStatusSweepQuietly catches
     * everything and returns a reason rather than throwing. The salon
     * notices a missing reminder within the hour and would not notice a
     * missing sweep for weeks, so the sweep is the one that yields.
     */
    const clientStatus = await runClientStatusSweepQuietly(db);

    if (process.env.SMS_AUTOMATION_ENABLED !== "true") {
      return res.json({ ok: true, skipped: "automation-disabled", clientStatus });
    }

    /*
     * Never before nine, whatever the cron says.
     *
     * Andy, 09/11/2026: "9am texts only. No earlier than that."
     *
     * This handler had no hour check of its own — the 06:30 Render
     * schedule WAS the protection, which put the rule in a dashboard
     * field instead of in the code. A mis-typed cron expression, a
     * manual Trigger Run, or somebody pointing a second schedule at
     * this endpoint would all have texted the salon's book at whatever
     * hour it happened to be, with nothing here to refuse.
     *
     * The schedule moves to 09:00 as well. Both, because the schedule
     * decides WHEN it runs and this decides whether it may send — and
     * the one that must not be wrong is the second.
     *
     * The client-status sweep above runs regardless: it is maintenance,
     * not a message, and the hour is irrelevant to it.
     */
    const brisbaneHour = Number(new Date().toLocaleString("en-AU", {
      timeZone: "Australia/Brisbane", hour: "2-digit", hour12: false,
    }));
    if (!Number.isFinite(brisbaneHour) || brisbaneHour < EARLIEST_AUTOMATED_TEXT_HOUR) {
      console.warn(`[reminders] refusing to send at ${brisbaneHour}:00 Brisbane —`
        + ` nothing automated goes out before ${EARLIEST_AUTOMATED_TEXT_HOUR}:00.`
        + ` Check the cron schedule.`);
      return res.json({
        ok: true, skipped: "too-early",
        brisbaneHour, earliest: EARLIEST_AUTOMATED_TEXT_HOUR, clientStatus,
      });
    }

    // Brisbane is UTC+10 with no DST, so "midnight AEST" is always 14:00 UTC
    // the previous day.
    // Figure out which AEST calendar day "now" actually falls on, so day
    // offsets are computed from the correct starting point (not always
    // assuming "now" is before this UTC instant's midnight boundary).
    const nowAestDayStart = (() => {
      const now = new Date();
      const brisbaneNow = new Date(now.getTime() + 10 * 60 * 60 * 1000);
      const d = new Date(Date.UTC(brisbaneNow.getUTCFullYear(), brisbaneNow.getUTCMonth(), brisbaneNow.getUTCDate()));
      d.setUTCHours(d.getUTCHours() - 10); // back to the UTC instant of that AEST midnight
      return d;
    })();
    const windowFor = (daysFromToday: number) => {
      const start = new Date(nowAestDayStart);
      start.setUTCDate(start.getUTCDate() + daysFromToday);
      const end = new Date(start);
      end.setUTCDate(end.getUTCDate() + 1);
      return { start, end };
    };

    /*
     * Nothing goes out on the day. The last reminder is always the day
     * before, at nine.
     *
     * Andy, 09/11/2026: "last reminder text for all appts (regardless
     * of time) is sent at 9am the day before. Nothing gets sent on the
     * day of."
     *
     * This replaced a morning-of stage that ran at 06:30 and stopped
     * making sense the moment every automated text moved to nine — a
     * dog booked at 7:30 is on the table by then. The first attempt
     * split the last stage in two by booking time; one flat rule is
     * better, and it also settles the 588 bookings that start at
     * exactly 9:00, the salon's biggest slot, which a same-day text
     * would have reached with no notice at all.
     *
     * `reminder_morning_sent_at` keeps its name. Renaming a column is a
     * migration for no gain, and this comment is cheaper than the
     * deploy.
     */
    /*
     * Which stages run is a salon rule, so it lives in shared/ with a
     * test on it rather than inline here. The 2-day stage was retired
     * on 10/11/2026 — Lauren, with a client's thread open showing three
     * texts about one booking and two of them asking her to confirm:
     * "just want to confirm to 1 message and not receive the one 2 days
     * before."
     */
    const stages = REMINDER_STAGES;

    let sent = 0;
    let skipped = 0;
    const breakdown: Record<string, number> = {};

    for (const stage of stages) {
      const { start, end } = windowFor(stage.daysOut);

      const rows = await db
        .select({
          apptId: appointments.id,
          // Selected so the reminder counts against the right salon's
          // allowance. This job runs for every tenant on the system.
          tenantId: appointments.tenantId,
          clientId: appointments.clientId,
          scheduledStart: appointments.scheduledStart,
          clientFirstName: clients.firstName,
          clientPhone: clients.phone,
          /* Checked in SQL below AND per row, because an automated text
             to somebody who opted out is the one that is never
             excusable. See shared/reminderDecision.ts. */
          smsOptedOutAt: clients.smsOptedOutAt,
          /* Re-checked per row as well as in SQL — see the second line
             of defence note on decideAppointmentReminder. */
          status: appointments.status,
          workflowState: appointments.workflowState,
          petName: pets.name,
          staffName: staff.name,
        })
        .from(appointments)
        .leftJoin(clients, eq(appointments.clientId, clients.id))
        .leftJoin(pets, eq(appointments.petId, pets.id))
        .leftJoin(staff, eq(appointments.staffId, staff.id))
        .where(
          and(
            gte(appointments.scheduledStart, start),
            lt(appointments.scheduledStart, end),
            isNotNull(clients.phone),
            /* Chris Roulstone, 03/11/2026, asked not to get reminder
               texts on his recurring booking. Without this the job never
               looked, and switching reminders on would have texted him
               three times per booking. */
            isNull(clients.smsOptedOutAt),
            /*
             * NOT status = "confirmed". That excluded 1,081 of 1,125
             * live upcoming bookings, because every MoeGo import lands
             * as "pending" and every Groomigo-made booking is born
             * "confirmed" — the field records where a booking came
             * from, not whether anyone agreed to it. Dogs standing in
             * the salon marked ready for collection were "pending".
             *
             * A reminder is also FOR the people who have not confirmed,
             * so requiring confirmation inverted the purpose.
             */
            notInArray(appointments.status, ["cancelled", "no_show"]),
            /* A dog that has already arrived needs no reminder: the
               morning stage runs at 8am and dogs arrive from 7:30. */
            eq(appointments.workflowState, "scheduled"),
            sql`appointments.${sql.raw(stage.sqlColumn)} IS NULL`
          )
        );

      /*
       * Who has already answered Y about a booking in this window.
       *
       * Andy, 09/11/2026: "once the client responds with Y, then just a
       * reminder only goes out. Does not need another confirmation."
       *
       * Read from the replies rather than from a column on the
       * appointment — see shared/confirmedBookings.ts for why, and for
       * why a Y that predates a day change does not count.
       *
       * Scoped to the SAME window as the rows above, so this is a
       * handful of rows, not the whole year of inbound traffic. A plain
       * join with no GROUP BY: CLAUDE.md §6 is clear that the hermetic
       * suite cannot catch a bad GROUP BY, and this runs unattended at
       * 6:30am with nobody watching it fail.
       */
      const confirmReplies = await db
        .select({
          clientId: appointments.clientId,
          scheduledStart: appointments.scheduledStart,
          repliedAt: smsLogs.sentAt,
          rescheduleSmsSentAt: appointments.rescheduleSmsSentAt,
        })
        .from(smsLogs)
        .innerJoin(appointments, eq(appointments.id, smsLogs.appointmentId))
        .where(
          and(
            eq(smsLogs.direction, "inbound"),
            eq(smsLogs.replyIntent, "confirm"),
            gte(appointments.scheduledStart, start),
            lt(appointments.scheduledStart, end),
          )
        );
      const confirmedBookings = confirmedBookingKeys(confirmReplies);

      let stageSent = 0;
      // One lookup per salon per run: the reminder names the dog's own salon.
      const salonNames = new Map<number, string | null>();
      /*
       * Grouped before sending: Groomigo stores one appointment row per
       * dog, so looping over rows texted a three-dog family three
       * times, each naming one dog. Andy's rule for the pickup message
       * is the same rule — "Do not ever send 2 or 3" — and the pickup
       * text and the booking confirmation both already obeyed it.
       *
       * Measured before reminders were switched on: 34 texts to 26
       * clients on the first run, 294 duplicates over the next thirty
       * days across the three stages.
       */
      for (const group of groupRemindersByBooking(
        rows.map((r) => ({ ...r, appointmentId: r.apptId })),
      )) {
        const row = group.lead;
        // Bound once so the narrowing survives the guard below.
        const phone = row.clientPhone;
        if (!row.scheduledStart || !phone) { skipped++; continue; }
        /* Second line of defence. The SQL above already excludes these,
           but that filter sits among four others and can be edited by
           somebody adding an unrelated one; this rule has its own tests
           and cannot be removed by accident. */
        const decision = decideAppointmentReminder({
          clientPhone: row.clientPhone,
          smsOptedOutAt: row.smsOptedOutAt,
          status: row.status,
          workflowState: row.workflowState,
        });
        if (!decision.send) {
          if (decision.reason === "opted_out") {
            console.warn(`[reminders] skipped appointment ${row.apptId}: ${REMINDER_SKIP_LABEL.opted_out}`);
          }
          skipped++;
          continue;
        }

        const apptDate = row.scheduledStart.toLocaleDateString("en-AU", {
          weekday: "long", day: "numeric", month: "long", timeZone: "Australia/Brisbane",
        });
        const apptTime = row.scheduledStart.toLocaleTimeString("en-AU", {
          hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Australia/Brisbane",
        });

        const body = buildAppointmentReminderSms({
          clientFirstName: row.clientFirstName ?? "there",
          petNames: group.petNames.length > 0 ? group.petNames : ["your dog"],
          date: apptDate,
          time: apptTime,
          stage: stage.key,
          salonName: salonNames.has(row.tenantId)
            ? (salonNames.get(row.tenantId) ?? null)
            : await loadSalonName(db, row.tenantId).then((name) => {
                salonNames.set(row.tenantId, name);
                return name;
              }),
          /* Asked on the whole booking, not just the lead row: the Y
             was logged against whichever dog the outbound text named,
             and it spoke for the family either way. */
          alreadyConfirmed: group.appointments.some(
            (a) => a.clientId !== null && a.scheduledStart !== null
              && confirmedBookings.has(bookingKey(a.clientId, a.scheduledStart)),
          ),
        });

        const result = await sendSms(phone, body, { tenantId: row.tenantId, trigger: "automated", type: "reminder" });

        if (result.success) {
          /*
           * EVERY row of the booking is claimed, not just the one the
           * message was built from. Claiming only the lead would leave
           * the siblings unclaimed, and the next run of this stage
           * would text the client again about the same booking — the
           * duplicate this grouping exists to remove, arriving a day
           * later instead of a second later.
           */
          const claimedIds = group.appointments.map((a) => a.apptId);
          await db
            .update(appointments)
            .set({ [stage.column]: new Date() } as any)
            .where(inArray(appointments.id, claimedIds));
          await db.insert(smsLogs).values({
            // The appointment's salon. This was 1, which filed every
            // salon's reminder into Barkin' Beautiful's Messages thread.
            tenantId: row.tenantId,
            clientId: row.clientId,
            appointmentId: row.apptId,
            toNumber: phone,
            body,
            twilioSid: result.sid,
            status: "sent",
            type: "reminder",
            direction: "outbound",
          });
          sent++;
          stageSent++;
        } else {
          skipped++;
        }
      }
      breakdown[stage.key] = stageSent;
    }

    return res.json({ ok: true, sent, skipped, breakdown, clientStatus });
  } catch (err) {
    console.error("[appointmentReminderHandler] Error:", err);
    return res.status(500).json({ error: String(err), timestamp: new Date().toISOString() });
  }
}
