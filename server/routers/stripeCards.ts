/**
 * Cards on file and membership subscriptions, as endpoints.
 *
 * `adminProcedure` throughout: this is the money surface. Sending a card
 * link, starting a weekly subscription and charging a card are owner
 * decisions, not salon-floor ones, and `protectedProcedure` would still be
 * too wide because it admits any non-staff account.
 *
 * Note what is deliberately NOT here: nothing takes a card number. The only
 * way a card enters the system is the client typing it into Stripe's own
 * page, which is what keeps the business out of PCI scope.
 */
import { z } from "zod";
import { groomsFreeDuringPause } from "@shared/membershipCoverageDrift";
import { resolvePauseResumesAt } from "@shared/membershipPause";
import { and, desc, eq, gte, isNull, inArray } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { router, adminProcedure, requireCallerTenant } from "../_core/trpc";
import { requireClientStripe } from "../clientStripe";
import { getDb } from "../db";
import { appointments, clients, memberships, membershipPayments, pets } from "../../drizzle/schema";
import {
  createCardSetupLink,
  clientCardLink,
  createCardSetupIntent,
  saveCardFromSetupIntent,
  emailCardSetupLink,
  detachClientCard,
  startMembershipSubscription,
  startFamilySubscription,
  mergeFamilyPayments,
  cancelMembershipSubscription,
  pauseMembershipSubscription,
  resumeMembershipSubscription,
  chargeSavedCard,
  payOpenInvoice,
} from "../stripeCards";
import {
  canChargeOffSession,
  describeCard,
  isCardExpired,
  describeStripeKey,
  STAFF_RETRY_FAILURE_NOTE,
  NOTHING_OWED_MESSAGE,
  retryAction,
  invoiceToRetry,
} from "@shared/stripeBilling";

const cardColumns = {
  id: clients.id,
  firstName: clients.firstName,
  lastName: clients.lastName,
  email: clients.email,
  stripeCustomerId: clients.stripeCustomerId,
  stripeDefaultPaymentMethodId: clients.stripeDefaultPaymentMethodId,
  stripeCardBrand: clients.stripeCardBrand,
  stripeCardLast4: clients.stripeCardLast4,
  stripeCardExpMonth: clients.stripeCardExpMonth,
  stripeCardExpYear: clients.stripeCardExpYear,
  stripeCardSavedAt: clients.stripeCardSavedAt,
};

/*
 * Which salon's records a caller may act on.
 *
 * Every procedure here takes a client or membership id. Until 23/11/2026
 * the card functions refused anything outside Barkin' Beautiful (tenant 1),
 * which was the only thing stopping one salon's admin acting on another's
 * clients by id. Those blocks are gone now that every salon can take card
 * payments, so the check is made here instead: the record must belong to
 * the salon the caller is signed in to.
 */
type SalonCtx = { tenantId?: number | null };

async function requireOwnClient(ctx: SalonCtx, clientId: number): Promise<number> {
  const tenantId = requireCallerTenant(ctx);
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const [row] = await db.select({ tenantId: clients.tenantId }).from(clients).where(eq(clients.id, clientId)).limit(1);
  if (!row || row.tenantId !== tenantId) throw new TRPCError({ code: "NOT_FOUND", message: "Client not found" });
  return tenantId;
}

async function requireOwnMemberships(ctx: SalonCtx, membershipIds: number[]): Promise<number> {
  const tenantId = requireCallerTenant(ctx);
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const ids = Array.from(new Set(membershipIds));
  const rows = await db.select({ tenantId: memberships.tenantId }).from(memberships).where(inArray(memberships.id, ids));
  // A membership with no salon recorded is a legacy Barkin' Beautiful row.
  if (rows.length !== ids.length || rows.some((r) => (r.tenantId ?? 1) !== tenantId)) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Membership not found" });
  }
  return tenantId;
}

export const stripeCardsRouter = router({
  /** Whether this deployment can charge anything at all, and in which mode. */
  configuration: adminProcedure.query(() => {
    const key = describeStripeKey(process.env.STRIPE_SECRET_KEY);
    return {
      ...key,
      webhookConfigured: Boolean(process.env.STRIPE_WEBHOOK_SECRET && !/placeholder/i.test(process.env.STRIPE_WEBHOOK_SECRET)),
    };
  }),

  cardStatus: adminProcedure
    .input(z.object({ clientId: z.number() }))
    .query(async ({ input, ctx }) => {
      await requireOwnClient(ctx, input.clientId);
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const [client] = await db.select(cardColumns).from(clients).where(eq(clients.id, input.clientId)).limit(1);
      if (!client) throw new Error("Client not found");
      const expired = isCardExpired(client, new Date());
      return {
        clientId: client.id,
        description: describeCard(client),
        chargeable: canChargeOffSession(client) && !expired,
        expired,
        savedAt: client.stripeCardSavedAt,
      };
    }),

  /**
   * A link for the client to save a card. Returned rather than sent: texting
   * or emailing a real client is a separate, deliberate act, and the salon
   * chooses the channel.
   */
  createSetupLink: adminProcedure
    .input(z.object({ clientId: z.number() }))
    /* The short link: this one is handed to a client, by whichever
       channel the salon picks. */
    .mutation(async ({ input, ctx }) => {
      // Refused here, before the link is handed out, when this salon
      // cannot take cards — not when the client opens it.
      await requireClientStripe(await requireOwnClient(ctx, input.clientId));
      return { url: await clientCardLink(input.clientId) };
    }),

  /**
   * The third way to get a card on file: type it in, here, now.
   *
   * Andy, 03/11/2026: "the current two options are fine, but just the
   * option to manually add a card without having to get a text to auth
   * etc." The link and the email both need the client to go and do
   * something; this is for the one standing at the counter.
   *
   * The same two helpers the booking dialog uses, by clientId rather
   * than by appointment. Still nothing here touches a card number —
   * the browser confirms against Stripe's own fields and sends back an
   * intent id, which is checked against this client before it is
   * saved.
   */
  createSetupIntent: adminProcedure
    .input(z.object({ clientId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      await requireOwnClient(ctx, input.clientId);
      const intent = await createCardSetupIntent(input.clientId);
      return { clientSecret: intent.clientSecret, setupIntentId: intent.setupIntentId };
    }),

  saveSetupIntent: adminProcedure
    .input(z.object({ clientId: z.number(), setupIntentId: z.string().trim().min(5).max(255) }))
    .mutation(async ({ input, ctx }) => {
      await requireOwnClient(ctx, input.clientId);
      return saveCardFromSetupIntent(input.clientId, input.setupIntentId);
    }),

  /** Create the link AND email it to the client's address on file. */
  emailSetupLink: adminProcedure
    .input(z.object({ clientId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      await requireOwnClient(ctx, input.clientId);
      return emailCardSetupLink(input.clientId);
    }),

  removeCard: adminProcedure
    .input(z.object({ clientId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      await requireOwnClient(ctx, input.clientId);
      return detachClientCard(input.clientId);
    }),

  startSubscription: adminProcedure
    // The cadence comes from the membership itself, not the caller: a
    // stale tab must not be able to bill at a cadence of its choosing.
    .input(z.object({
      membershipId: z.number(),
      /** yyyy-mm-dd, Brisbane. Omitted charges now. */
      firstChargeOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      await requireOwnMemberships(ctx, [input.membershipId]);
      return startMembershipSubscription(input.membershipId, input.firstChargeOn);
    }),

  /**
   * Bill several of one client's memberships as ONE payment, or add
   * memberships to a payment that is already running.
   *
   * Andy, 13/11/2026. Each dog keeps its own membership; only the charge
   * is shared. The rules are in shared/familyBilling.ts and the server
   * re-checks every one of them, so a stale screen cannot group
   * memberships that should not share a card.
   */
  startFamilyBilling: adminProcedure
    .input(z.object({
      membershipIds: z.array(z.number().int().positive()).min(2).max(10),
      /** yyyy-mm-dd, Brisbane. Omitted charges now. Ignored when joining a running payment. */
      firstChargeOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      await requireOwnMemberships(ctx, input.membershipIds);
      return startFamilySubscription(input.membershipIds, input.firstChargeOn);
    }),

  /**
   * Combine a household's separate payments into one.
   *
   * Andy, 22/11/2026: multi-dog families on membership pay as a single
   * payment. For households set up with a payment per dog before that.
   * The unused days of a payment being retired are credited to the
   * client, so nobody pays twice for the same week. Rules in
   * shared/familyBilling.ts; the server re-checks every one.
   */
  mergeFamilyPayments: adminProcedure
    .input(z.object({ membershipIds: z.array(z.number().int().positive()).min(2).max(10) }))
    .mutation(async ({ input, ctx }) => {
      await requireOwnMemberships(ctx, input.membershipIds);
      return mergeFamilyPayments(input.membershipIds);
    }),

  cancelSubscription: adminProcedure
    .input(z.object({ membershipId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      await requireOwnMemberships(ctx, [input.membershipId]);
      return cancelMembershipSubscription(input.membershipId);
    }),

  /**
   * Stop charging without tearing the subscription down, with the
   * restart decided now rather than left to somebody's memory.
   *
   * The three modes are a discriminated union so an impossible request
   * cannot be expressed: a cycles pause carries no date, a date pause
   * carries no cycle count, and a manual one carries neither.
   */
  pauseSubscription: adminProcedure
    .input(z.object({
      membershipId: z.number(),
      plan: z.discriminatedUnion("mode", [
        z.object({ mode: z.literal("cycles"), cycles: z.number().int().min(1).max(52) }),
        z.object({ mode: z.literal("date"), resumeOn: z.coerce.date() }),
        z.object({ mode: z.literal("manual") }),
      ]).default({ mode: "manual" }),
    }))
    .mutation(async ({ input, ctx }) => {
      await requireOwnMemberships(ctx, [input.membershipId]);
      return pauseMembershipSubscription(input.membershipId, input.plan);
    }),

  /**
   * What pausing would do to grooms already in the diary.
   *
   * Coverage is frozen onto an appointment when it is booked, so a
   * groom booked before a pause and falling inside it is still marked
   * covered — the dog is done for nothing while the fee is skipped.
   * Nothing warned anybody, and one full-price groom outweighs several
   * weeks of the fee being saved.
   *
   * A query, not a mutation: it tells staff what they are about to do
   * so they can move or cancel those grooms first. It changes nothing
   * and reprices nothing, because repricing a booking a client has
   * already been quoted is not a decision software should take alone.
   */
  pauseImpact: adminProcedure
    .input(z.object({
      membershipId: z.number(),
      plan: z.discriminatedUnion("mode", [
        z.object({ mode: z.literal("cycles"), cycles: z.number().int().min(1).max(52) }),
        z.object({ mode: z.literal("date"), resumeOn: z.coerce.date() }),
        z.object({ mode: z.literal("manual") }),
      ]).default({ mode: "manual" }),
    }))
    .query(async ({ input, ctx }) => {
      await requireOwnMemberships(ctx, [input.membershipId]);
      const db = await getDb();
      if (!db) return { freeGrooms: [], until: null, openEnded: false };

      const [membership] = await db
        .select({
          id: memberships.id,
          petId: memberships.petId,
          billingCycle: memberships.billingCycle,
          billingCycleWeeks: memberships.billingCycleWeeks,
          nextBillingDate: memberships.nextBillingDate,
        })
        .from(memberships)
        .where(eq(memberships.id, input.membershipId))
        .limit(1);
      if (!membership) return { freeGrooms: [], until: null, openEnded: false };

      const now = new Date();
      const resumesAt = resolvePauseResumesAt(input.plan, {
        nextBillingDate: membership.nextBillingDate ?? null,
        billingCycle: (membership.billingCycle ?? "weekly") as "weekly" | "monthly",
        billingCycleWeeks: membership.billingCycleWeeks ?? 1,
        now,
      });

      /**
       * A manual pause has no end, so it gets a horizon instead.
       *
       * Eight weeks: long enough to cover the salon's longest grooming
       * interval, short enough that the list stays something a person
       * can read. Returning every booking the client will ever have is
       * not a list anybody acts on.
       */
      const openEnded = resumesAt === null;
      const until = resumesAt ?? new Date(now.getTime() + 8 * 7 * 24 * 60 * 60 * 1000);

      const rows = await db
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
        .where(and(
          eq(appointments.membershipId, membership.id),
          gte(appointments.scheduledStart, now),
        ));

      return {
        freeGrooms: groomsFreeDuringPause(rows, { membershipId: membership.id, from: now, until }),
        until: resumesAt,
        openEnded,
      };
    }),

  /** Start charging a paused membership again. */
  resumeSubscription: adminProcedure
    .input(z.object({ membershipId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      await requireOwnMemberships(ctx, [input.membershipId]);
      return resumeMembershipSubscription(input.membershipId);
    }),

  /**
   * Charge a membership now, from the counter, instead of waiting for the
   * scheduled retry. Same decision path as the nightly job, so a decline
   * here schedules and escalates exactly as one there would.
   */
  chargeNow: adminProcedure
    .input(z.object({ membershipId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const [membership] = await db
        .select({
          id: memberships.id,
          tenantId: memberships.tenantId,
          clientId: memberships.clientId,
          name: memberships.name,
          pricePerCycle: memberships.pricePerCycle,
          billingCycle: memberships.billingCycle,
          failedPaymentCount: memberships.failedPaymentCount,
          stripeSubscriptionId: memberships.stripeSubscriptionId,
        })
        .from(memberships)
        .where(eq(memberships.id, input.membershipId))
        .limit(1);
      if (!membership?.clientId || (membership.tenantId ?? 1) !== requireCallerTenant(ctx)) throw new Error("Membership not found");

      const [client] = await db.select(cardColumns).from(clients).where(eq(clients.id, membership.clientId)).limit(1);
      const now = new Date();
      if (!client || !canChargeOffSession(client)) {
        throw new Error("No card on file for this client. Send them a card link first.");
      }
      if (isCardExpired(client, now)) {
        throw new Error(`${describeCard(client) ?? "The card"} has expired. Ask the client for new details.`);
      }

      // The open invoice to pay, if there is one: the newest failed row
      // that carries an invoice, unless that invoice has since been paid
      // (shared/stripeBilling.ts, invoiceToRetry). Looking only at the
      // newest row let a hand-recorded failure hide an open invoice.
      const failedRows = await db
        .select({ stripeInvoiceId: membershipPayments.stripeInvoiceId })
        .from(membershipPayments)
        .where(and(eq(membershipPayments.membershipId, membership.id), eq(membershipPayments.status, "failed")))
        .orderBy(desc(membershipPayments.id))
        .limit(20);
      const paidRows = await db
        .select({ stripeInvoiceId: membershipPayments.stripeInvoiceId })
        .from(membershipPayments)
        .where(and(eq(membershipPayments.membershipId, membership.id), eq(membershipPayments.status, "paid")))
        .orderBy(desc(membershipPayments.id))
        .limit(50);
      const openInvoiceId = invoiceToRetry(failedRows, paidRows.map((row) => row.stripeInvoiceId));
      const lastFailure = { stripeInvoiceId: openInvoiceId };
      // A subscription with no open invoice owes nothing (ticket 0143).
      if (retryAction({ openInvoiceId, subscriptionId: membership.stripeSubscriptionId }) === "nothing_owed") {
        return { ok: false, message: NOTHING_OWED_MESSAGE, nextAction: "No charge was made." };
      }

      const result = lastFailure?.stripeInvoiceId
        ? await payOpenInvoice(lastFailure.stripeInvoiceId, membership.tenantId, { staffPressed: true, paymentMethodId: client.stripeDefaultPaymentMethodId })
        : await chargeSavedCard({
            tenantId: membership.tenantId,
            customerId: client.stripeCustomerId!,
            paymentMethodId: client.stripeDefaultPaymentMethodId!,
            amountDollars: membership.pricePerCycle ?? "0",
            description: `${membership.name ?? "Membership"} - charged from Groomigo`,
            metadata: {
              groomigo_membership_id: String(membership.id),
              membership_id: String(membership.id),
              groomigo_client_id: String(membership.clientId),
              tenant_id: String(membership.tenantId ?? 1),
              payment_kind: "membership_manual",
            },
          });

      if (result.ok) {
        await db.update(memberships).set({
          failedPaymentCount: 0,
          lastFailedPaymentAt: null,
          paymentRetryScheduledAt: null,
          bookingSuspended: false,
          status: "active",
        }).where(eq(memberships.id, membership.id));
        // The payment row comes from the invoice.paid webhook when Stripe
        // settled an invoice; only a direct charge is booked here.
        if (!lastFailure?.stripeInvoiceId) {
          await db.insert(membershipPayments).values({
            membershipId: membership.id,
            amount: membership.pricePerCycle ?? "0",
            status: "paid",
            stripePaymentIntentId: result.paymentIntentId,
            paidAt: now,
          });
        }
        return { ok: true, message: "Payment taken" };
      }

      /*
       * A retry that staff press is not a strike.
       *
       * Andy, 20/11/2026: "Only automatic attempts count towards
       * suspension." So a decline here changes nothing about the
       * membership: not the failure count, not the next automatic retry,
       * not whether the client can book. It is only written down.
       *
       * When this retried an OPEN INVOICE, Stripe reports the failure
       * itself and the webhook writes the failed row, recognising the
       * attempt as the button's by the stamp payOpenInvoice put on the
       * invoice (shared/stripeBilling.ts, isStaffPressedRetry). A direct
       * charge has no invoice and no such event, so its row is written
       * here.
       */
      const message = result.message ?? "The card was declined.";
      if (!lastFailure?.stripeInvoiceId) {
        await db.insert(membershipPayments).values({
          membershipId: membership.id,
          amount: membership.pricePerCycle ?? "0",
          status: "failed",
          failureReason: `${message} ${STAFF_RETRY_FAILURE_NOTE}`.slice(0, 250),
        });
      }
      return { ok: false, message, nextAction: "Not counted towards suspension. The automatic retry is unchanged." };
    }),
});
