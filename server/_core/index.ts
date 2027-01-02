import { processConnectedStripeEvent } from "../connectWebhook";
import { connectWebhookSecret } from "../clientStripe";
import { automatedSmsPermitted } from "@shared/automatedSms";
import { appointmentsAnsweredByReply, decideConfirmAction, decideReplyAction, describeReplyRefusal } from "@shared/inboundReplyAction";
import { clientStatusSweepHandler } from "../clientStatusSweep";
import "dotenv/config";
import { startPresenceSweeper } from "../presenceRegistry";
import express from "express";
import { createServer } from "http";
import net from "net";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerStorageProxy } from "./storageProxy";
import { registerUploadRoutes, imageServeHeaders } from "../uploadRoutes";
import { registerXeroRoutes } from "../xeroRoutes";
import { securityHeaders } from "../securityHeaders";
import { hasCronSecret } from "../cronAuth";
import { getAppBaseUrl, logAppUrlConfiguration } from "../appUrl";
import { startPushFanout } from "../pushFanout";
import { tenantIdForWebhook } from "../tenantByNumber";
import { requireTwilioSignature, isTwilioRecordingUrl } from "../twilioWebhookAuth";
import { accessibleSalons, activeTenantForUser } from "./context";
import { paymentRetryHandler, appointmentReminderHandler } from "../scheduledHandlers";
import { rebookReminderHandler } from "../rebookReminders";
import { appRouter, sendDuePickupTexts } from "../routers";
import { createContext } from "./context";
import { serveStatic, setupVite } from "./vite";
import { readCardLinkToken } from "../cardLinkToken";
import { createCardSetupLink } from "../stripeCards";
import { portalHostRedirect } from "../portalHostRedirect";
import { groomigoHostRedirect } from "../groomigoHostRedirect";
import { registerResendWebhook } from "../emailEvents";
import {
  buildPortalManifest,
  portalAccessTokenIn,
} from "../../shared/portalManifest";
import { getDb } from "../db";
import { liveBoard } from "../liveBoard";
import { requireApprovedStaffTenant } from "../staffAccess";
import { isBoardDate } from "@shared/workflowBoardVersion";
import { loadSalonName } from "../salonName";
import { appointments, clients, clientContacts, smsLogs, pets, staff, missedCalls, missedCallAutoTexts, clientErrorLogs, workflowLogs } from "../../drizzle/schema";
import {
  missedCallAutoText,
  autoTextPhoneKey,
  classifyClaim,
  describeClaim,
  isDuplicateKeyError,
} from "../../shared/missedCallAutoText";
import { and, asc, desc, eq, gt, gte, lte, inArray, isNotNull } from "drizzle-orm";
import { classifyInboundReply, normaliseAustralianMobile, phoneMatchesInboundNumber, isSmsOptOutReply, isSmsOptInReply } from "../inboundSms";
import { sendSms } from "../sms";
import Stripe from "stripe";
import { processStripeEvent } from "../stripePayments";
import { processPlatformStripeEvent } from "../platformBillingWebhook";
import { isPlatformBillingOpen, platformBillingState, platformWebhookSecret, requirePlatformStripeClient } from "../platformStripe";
import { eventTransport, emitNewMessage, emitCallRinging, emitCallEnded, emitMissedCall } from "../eventBus";
import { tenantForUser } from "./context";
import { sdk } from "./sdk";

/**
 * Identifies who is calling from a phone number, so the incoming-call and
 * missed-call popups can show a real name (and their pets) instead of just
 * a bare number. Checks two sources, in order:
 *  1. The client's own primary phone number (clients.phone).
 *  2. Any approved secondary contact's phone (client_contacts.phone) \u2014 e.g.
 *     a spouse or partner calling from their own mobile. In this case the
 *     contact's own name is used ("Christie McLucas"), not the primary
 *     client's, since that's who's actually on the phone \u2014 but it still
 *     resolves to the same client record for pulling their pets.
 * Either way, the matched client's pet names are attached so the popup can
 * read e.g. "Greg Blackaby (Ruby & Charlie)".
 */
async function lookupCallerByPhone(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, inboundNumber: string, tenantId: number) {
  const numberVariants = Array.from(new Set([
    inboundNumber,
    inboundNumber.replace(/^\+61/, "0"),
    inboundNumber.replace(/^\+/, ""),
  ]));

  const primaryCandidates = await db.select({ id: clients.id, phone: clients.phone, firstName: clients.firstName, lastName: clients.lastName })
    .from(clients)
    .where(and(eq(clients.tenantId, tenantId), inArray(clients.phone, numberVariants)));
  const primaryMatch = primaryCandidates.find(c => phoneMatchesInboundNumber(c.phone, inboundNumber));

  let clientId: number | undefined;
  let displayName: string | null = null;
  let isSecondaryContact = false;

  if (primaryMatch) {
    clientId = primaryMatch.id;
    displayName = `${primaryMatch.firstName} ${primaryMatch.lastName}`.trim();
  } else {
    const contactCandidates = await db.select({
      clientId: clientContacts.clientId,
      phone: clientContacts.phone,
      name: clientContacts.name,
    })
      .from(clientContacts)
      .where(and(eq(clientContacts.tenantId, tenantId), inArray(clientContacts.phone, numberVariants)));
    const contactMatch = contactCandidates.find(c => phoneMatchesInboundNumber(c.phone, inboundNumber));
    if (contactMatch) {
      clientId = contactMatch.clientId;
      displayName = contactMatch.name;
      isSecondaryContact = true;
    }
  }

  if (!clientId) return { clientId: undefined, displayName: null as string | null, isSecondaryContact: false, petNames: [] as string[] };

  const clientPets = await db.select({ name: pets.name }).from(pets).where(eq(pets.clientId, clientId));
  return { clientId, displayName, isSecondaryContact, petNames: clientPets.map(p => p.name) };
}

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = net.createServer();
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

async function startServer() {
  const app = express();
  const server = createServer(app);
  // First, so every response carries them — webhooks and errors included.
  app.disable("x-powered-by");
  app.use(securityHeaders);
  // Resend's opened/clicked/bounced events for campaign emails. Signed over
  // the raw body, so it too comes before the global JSON parser.
  registerResendWebhook(app);
  // Stripe requires the exact raw body for signature verification. This must be
  // registered before the global JSON parser.
  app.post("/api/stripe/webhook", express.raw({ type: "application/json" }), async (req, res) => {
    const secret = process.env.STRIPE_WEBHOOK_SECRET ?? "";
    const key = process.env.STRIPE_SECRET_KEY ?? "";
    if (!secret || !key) return res.status(503).json({ error: "Stripe webhook is not configured" });
    try {
      const stripe = new Stripe(key, { typescript: true });
      const signature = req.headers["stripe-signature"];
      if (typeof signature !== "string") return res.status(400).send("Missing Stripe signature");
      const event = stripe.webhooks.constructEvent(req.body, signature, secret);
      if (event.id.startsWith("evt_test_")) return res.json({ verified: true });
      // An event FROM a salon's connected account, should this endpoint
      // ever be set to receive them, gets the same salon checks as the
      // Connect endpoint rather than going straight to the handlers.
      if (event.account) await processConnectedStripeEvent(event);
      else await processStripeEvent(event);
      return res.json({ received: true });
    } catch (error) {
      console.error("[Stripe] Webhook verification failed", error);
      return res.status(400).send("Webhook verification failed");
    }
  });
  /*
   * Events from salons' own connected Stripe accounts (server/connectWebhook.ts).
   *
   * A Connect webhook in Barkin' Beautiful's Stripe ("events on connected
   * accounts") with its own signing secret, STRIPE_CONNECT_WEBHOOK_SECRET.
   * 503 until that secret is set — and until it is, no salon but Barkin'
   * Beautiful can take a card payment at all (shared/stripeConnect.ts,
   * clientMoneyAccount), so nothing is lost meanwhile.
   */
  app.post("/api/stripe/connect-webhook", express.raw({ type: "application/json" }), async (req, res) => {
    const secret = connectWebhookSecret();
    const key = process.env.STRIPE_SECRET_KEY ?? "";
    if (!secret || !key) return res.status(503).json({ error: "Stripe Connect webhook is not configured" });
    const signature = req.headers["stripe-signature"];
    if (typeof signature !== "string") return res.status(400).send("Missing Stripe signature");
    let event: Stripe.Event;
    try {
      event = new Stripe(key, { typescript: true }).webhooks.constructEvent(req.body, signature, secret);
    } catch (error) {
      console.error("[Stripe] Connect webhook verification failed", error);
      return res.status(400).send("Webhook verification failed");
    }
    try {
      return res.json(await processConnectedStripeEvent(event));
    } catch (error) {
      console.error(`[Stripe] Connect webhook ${event.type} ${event.id} failed`, error);
      return res.status(500).send("Webhook handler failed");
    }
  });
  /*
   * Groomigo's OWN Stripe account: salons paying their subscription.
   *
   * A second endpoint with its own signing secret, because it is a second
   * Stripe account (server/platformStripe.ts). 503 until that account is
   * configured, which is the state it ships in. Unlike the endpoint
   * above, a handler failure is a 500 rather than a 400 so it is not
   * mistaken for a bad signature — Stripe retries either way.
   */
  app.post("/api/stripe/platform-webhook", express.raw({ type: "application/json" }), async (req, res) => {
    const secret = platformWebhookSecret();
    if (!secret || !isPlatformBillingOpen()) {
      return res.status(503).json({ error: "Groomigo billing webhook is not configured" });
    }
    let event: Stripe.Event;
    try {
      const signature = req.headers["stripe-signature"];
      if (typeof signature !== "string") return res.status(400).send("Missing Stripe signature");
      event = requirePlatformStripeClient().webhooks.constructEvent(req.body, signature, secret);
    } catch (error) {
      console.error("[Stripe] Platform webhook verification failed", error);
      return res.status(400).send("Webhook verification failed");
    }
    try {
      if (event.id.startsWith("evt_test_")) return res.json({ verified: true });
      await processPlatformStripeEvent(event);
      return res.json({ received: true });
    } catch (error) {
      console.error(`[Stripe] Platform webhook ${event.type} ${event.id} failed`, error);
      return res.status(500).send("Webhook handler failed");
    }
  });
  // Opening the webhook URL in a browser sends a GET, which otherwise falls
  // through to the SPA and renders the app's 404 — which reads as "the
  // webhook is broken" when it is fine. Stripe only ever POSTs here.
  app.get("/api/stripe/webhook", (_req, res) => {
    res
      .status(405)
      .type("text/plain")
      .send(
        "This is the Barkin' Beautiful Stripe webhook endpoint and it is live.\n" +
          "It accepts POST from Stripe only, with a signed stripe-signature header.\n" +
          "Seeing this page in a browser is expected and does not mean anything is wrong.",
      );
  });

  // Was 50 MB on every route, the public ones included: a handful of
  // concurrent 50 MB posts to any unauthenticated procedure is enough to
  // exhaust one instance's memory. Images never come through here — they
  // use the raw /api/upload routes below with their own caps — and the
  // biggest JSON body anything sends (a client import batch) is well
  // under 10 MB.
  app.use(express.json({ limit: "10mb" }));
  app.use(express.urlencoded({ limit: "10mb", extended: true }));
  // Before any route that serves an image: nosniff and a sandboxing CSP.
  app.use(imageServeHeaders);
  registerStorageProxy(app);
  // Raw body parser for image uploads (must come before tRPC)
  app.use("/api/upload", express.raw({ type: "image/*", limit: "20mb" }));
  registerUploadRoutes(app as any);
  // Xero sends the person back here after they approve the link (server/xeroRoutes.ts).
  registerXeroRoutes(app as any);
  // Scheduled / Heartbeat handlers
  app.post("/api/scheduled/payment-retry", paymentRetryHandler);
  app.post("/api/scheduled/appointment-reminders", appointmentReminderHandler);
  /* The rebook nudge. Daily is enough — the window it sends in is seven
     days wide so a missed run catches up, and running it hourly would
     only mean more chances to text somebody at the wrong hour.
     CRON_SECRET must be set on the cron service as well as the web one,
     or every run 403s silently. */
  app.post("/api/scheduled/rebook-reminders", rebookReminderHandler);
  /* Keeping clients.status true, nightly. Andy, 09/11/2026: "The rule
     should be in place that if zero appts in the last 12 months (or any
     upcoming), the client goes into Inactive status."

     A job rather than a one-off script, because a one-off is correct for
     about a day: the next client who books goes on being inactive, out
     of every mass text, with their dog on the board. It moves clients
     BOTH ways — see shared/clientActivity.ts for why the two directions
     are deliberately not mirror images. CRON_SECRET must be set on the
     cron service as well as the web one, or every run 403s silently. */
  app.post("/api/scheduled/client-status", clientStatusSweepHandler);

  // One-off admin utility: given a MoeGo pet ID and its photo URL (from the
  // old platform we're migrating away from), download the image server-side
  // and store it against the matching pet. Protected by the same shared
  // secret as the cron endpoints — this isn't meant to be a public API, just
  // a way to feed it a list of URLs from a trusted script.
  app.post("/api/admin/import-pet-photo", express.json(), async (req, res) => {
    const authHeader = req.headers.authorization;
    const hasValidSecret = hasCronSecret(authHeader);
    if (!hasValidSecret) return res.status(403).json({ error: "forbidden" });

    const { moegoPetId, photoUrl } = req.body ?? {};
    if (!moegoPetId || !photoUrl) return res.status(400).json({ error: "moegoPetId and photoUrl required" });

    try {
      const db = await getDb();
      if (!db) return res.status(503).json({ error: "no-db" });

      const imgResp = await fetch(photoUrl);
      if (!imgResp.ok) return res.status(502).json({ error: `fetch-failed-${imgResp.status}` });
      const contentType = imgResp.headers.get("content-type") || "image/jpeg";
      const buf = Buffer.from(await imgResp.arrayBuffer());
      const base64 = buf.toString("base64");

      const result = await db.update(pets)
        .set({ photoData: base64, photoContentType: contentType })
        .where(eq(pets.moegoClientId, String(moegoPetId)));

      return res.json({ ok: true, moegoPetId, bytes: buf.length, contentType });
    } catch (err) {
      return res.status(500).json({ error: String(err) });
    }
  });

  // Twilio webhook for SMS status callbacks
  app.post("/api/twilio/status", express.urlencoded({ extended: false }), requireTwilioSignature, async (req, res) => {
    const { MessageSid, MessageStatus, To } = req.body;
    console.log(`[Twilio] SMS ${MessageSid} to ${To}: ${MessageStatus}`);
    const mappedStatus = MessageStatus === "delivered" ? "delivered" :
      ["failed", "undelivered"].includes(MessageStatus) ? "failed" : "sent";
    const db = await getDb();
    if (db && MessageSid) {
      await db.update(smsLogs).set({ status: mappedStatus }).where(eq(smsLogs.twilioSid, MessageSid));
    }
    res.sendStatus(200);
  });

  // Twilio webhook for inbound SMS (reply handling)
  // Public and deliberately minimal: this has to work even when the main
  // app bundle has failed entirely (that's the whole point \u2014 the blank-page
  // failure mode is otherwise invisible). No auth, no dependency on the rest
  // of the app's request pipeline succeeding.
  app.post("/api/client-error", express.json(), async (req, res) => {
    try {
      const db = await getDb();
      if (db) {
        const { kind, message, stack, url, userAgent, connectionType, msSincePageLoad } = req.body ?? {};
        // A kind not on this list is DROPPED, silently. That is why
        // failed tRPC requests never reached the log: they had nowhere to
        // go, so a query that 500'd showed the component's empty state and
        // left no trace anywhere. Keep this in step with the enum.
        const validKinds = ["stuck_loading", "window_error", "unhandled_rejection", "react_error_boundary", "trpc_query_error", "trpc_mutation_error"] as const;
        if (typeof kind === "string" && (validKinds as readonly string[]).includes(kind)) {
          await db.insert(clientErrorLogs).values({
            kind: kind as typeof validKinds[number],
            message: typeof message === "string" ? message.slice(0, 2000) : null,
            stack: typeof stack === "string" ? stack.slice(0, 4000) : null,
            url: typeof url === "string" ? url.slice(0, 512) : null,
            userAgent: typeof userAgent === "string" ? userAgent.slice(0, 512) : null,
            connectionType: typeof connectionType === "string" ? connectionType.slice(0, 30) : null,
            msSincePageLoad: typeof msSincePageLoad === "number" ? Math.round(msSincePageLoad) : null,
          });
        }
      }
    } catch (err) {
      console.error("[client-error] Failed to log report:", err);
    }
    res.sendStatus(204);
  });

  app.post("/api/twilio/inbound", express.urlencoded({ extended: false }), requireTwilioSignature, async (req, res) => {
    const { From, To, Body, MessageSid } = req.body;
    // `To` is the salon's own number — the only thing on a webhook that
    // says which business this message belongs to.
    const tenantId = await tenantIdForWebhook(To);
    console.log(`[Twilio] Inbound SMS from ${From} to ${To} (tenant ${tenantId}): ${Body}`);
    const db = await getDb();
    const intent = classifyInboundReply(String(Body ?? ""));
    let clientId: number | undefined;
    let appointmentId: number | undefined;
    /** Set when the client's N cancelled the booking without a staff tap. */
    let autoCancelled: number[] = [];
    /** Set when the client's Y marked the booking confirmed by itself. */
    let autoConfirmed: number[] = [];

    if (db && From) {
      const inboundNumber = normaliseAustralianMobile(From);
      const caller = await lookupCallerByPhone(db, inboundNumber, tenantId);
      clientId = caller.clientId;

      /*
       * Tie the reply to the text it is answering.
       *
       * Confirmations as well as reminders since 06/11/2026: both now
       * carry "Reply Y to confirm or N to cancel", so both are things a
       * client answers, and matching only reminders would ignore a reply
       * to the booking confirmation they were just sent.
       */
      if (clientId) {
        // The newest few texts, not just the newest: two dogs at different
        // times each get their own reminder in the same run (ticket 0203).
        const recentTexts = await db.select({
          appointmentId: smsLogs.appointmentId,
          sentAt: smsLogs.sentAt,
        })
          .from(smsLogs)
          .where(and(
            eq(smsLogs.clientId, clientId),
            inArray(smsLogs.type, ["reminder", "confirmation"]),
            eq(smsLogs.direction, "outbound"),
            isNotNull(smsLogs.appointmentId)
          ))
          .orderBy(desc(smsLogs.sentAt))
          .limit(12);
        const matched = recentTexts[0];
        if (matched?.appointmentId) {
          const textedIds = Array.from(new Set(recentTexts.map((t) => t.appointmentId as number)));
          const upcoming = await db.select({
            id: appointments.id,
            scheduledStart: appointments.scheduledStart,
          })
            .from(appointments)
            .where(and(
              inArray(appointments.id, textedIds),
              eq(appointments.tenantId, tenantId),
              eq(appointments.clientId, clientId),
              gt(appointments.scheduledStart, new Date())
            ));
          const appointment = upcoming.find((a) => a.id === matched.appointmentId);
          if (appointment) {
            const answered = appointmentsAnsweredByReply({
              texts: recentTexts,
              starts: new Map(upcoming.map((a) => [a.id, a.scheduledStart])),
            });
            const answeredStarts = upcoming.filter((a) => answered.includes(a.id)).map((a) => a.scheduledStart);
            appointmentId = appointment.id;

            /*
             * Andy, 06/11/2026: "only changes if N response is received."
             *
             * A Y still waits for the one-tap staff review it has always
             * had — confirming changes nothing operationally. An N frees
             * a slot and stops a groomer waiting for a dog that is not
             * coming, which is worth minutes rather than hours.
             *
             * It cancels the whole BOOKING. One reminder covers every dog
             * at that time (groupRemindersByBooking), but smsLogs stores
             * only the lead appointment's id — so acting on that id alone
             * would take one dog off the board and leave its sibling on
             * it, for a client who said neither was coming.
             *
             * Every refusal still reaches Messages as a staff review, so
             * nothing is lost by being cautious here.
             */
            const booking = await db.select({
              id: appointments.id,
              workflowState: appointments.workflowState,
              status: appointments.status,
              scheduledStart: appointments.scheduledStart,
            })
              .from(appointments)
              .where(and(
                eq(appointments.tenantId, tenantId),
                eq(appointments.clientId, clientId),
                // Every dog at each answered time, so a shared reminder still
                // covers its siblings.
                inArray(appointments.scheduledStart, answeredStarts.length ? answeredStarts : [appointment.scheduledStart])
              ));

            const decision = decideReplyAction({
              intent,
              matchedMessageSentAt: matched.sentAt ?? null,
              bookingAppointments: booking,
              receivedAt: new Date(),
            });

            if (decision.act) {
              await db.update(appointments)
                .set({ status: "cancelled", workflowState: "cancelled", updatedAt: new Date() })
                .where(and(
                  inArray(appointments.id, decision.appointmentIds),
                  // Re-stated in the WHERE so a dog checked in between the
                  // read and the write is not cancelled from under the
                  // groomer holding it.
                  eq(appointments.workflowState, "scheduled")
                ));
              /* The audit row the Pet Tracker and the timing analytics
                 read. changedByStaffId is null because no staff member
                 did this — the client did, by text. */
              await db.insert(workflowLogs).values(
                booking
                  .filter((a) => decision.appointmentIds.includes(a.id))
                  .map((a) => ({
                    appointmentId: a.id,
                    fromState: a.workflowState,
                    toState: "cancelled" as const,
                    changedByStaffId: null,
                    notes: "Client replied N to the appointment text",
                  })),
              );
              autoCancelled = decision.appointmentIds;
              console.log(
                `[SMS] ${inboundNumber} replied N - cancelled ${decision.appointmentIds.length}`
                + ` appointment(s): ${decision.appointmentIds.join(", ")}`,
              );
            } else if (intent === "cancel") {
              console.log(
                `[SMS] ${inboundNumber} replied N but it was left for staff:`
                + ` ${describeReplyRefusal(decision.reason)}`,
              );
            }

            /*
             * And a Y marks the booking confirmed.
             *
             * This is the ongoing half of what Andy asked for on the
             * morning of 09/11/2026 — "do a current scan of all the
             * texts that have come back for ones that have been
             * accepted and mark them as so". The scan cleared the
             * backlog; without this, every Y from tomorrow would need
             * a staff tap to reach the board, which is the job the
             * badge exists to save.
             *
             * decideConfirmAction has been written and unit-tested
             * since that scan and had NO caller in the app — the dead
             * router shape CLAUDE.md flags, where the logic exists and
             * nothing reaches it.
             *
             * `status` only, never workflow_state: the dog has not
             * arrived, and the 12-state machine is about where it is on
             * the floor. Confirming adds information and takes nobody
             * off the board, which is why it can act where the cancel
             * path has to be careful.
             */
            const confirmDecision = decideConfirmAction({
              intent,
              matchedMessageSentAt: matched.sentAt ?? null,
              bookingAppointments: booking,
              receivedAt: new Date(),
            });

            if (confirmDecision.act) {
              await db.update(appointments)
                .set({ status: "confirmed", updatedAt: new Date() })
                .where(and(
                  inArray(appointments.id, confirmDecision.appointmentIds),
                  // Still re-stated: a booking cancelled between the
                  // read and the write must not be revived by a Y.
                  eq(appointments.workflowState, "scheduled")
                ));
              autoConfirmed = confirmDecision.appointmentIds;
              console.log(
                `[SMS] ${inboundNumber} replied Y - confirmed ${confirmDecision.appointmentIds.length}`
                + ` appointment(s): ${confirmDecision.appointmentIds.join(", ")}`,
              );
            } else if (intent === "confirm") {
              console.log(
                `[SMS] ${inboundNumber} replied Y but it was left for staff:`
                + ` ${describeReplyRefusal(confirmDecision.reason)}`,
              );
            }
          }
        }
      }

      // A client telling us to stop must actually stop us. Twilio blocks
      // STOP at carrier level, but the app never learned of it, so they
      // stayed in every future mass-text audience and the sends came back
      // as unexplained failures.
      if (clientId) {
        const body = String(Body ?? "");
        if (isSmsOptOutReply(body)) {
          await db.update(clients).set({ smsOptedOutAt: new Date() }).where(eq(clients.id, clientId));
          console.log(`[SMS] ${inboundNumber} opted out of texts`);
        } else if (isSmsOptInReply(body)) {
          await db.update(clients).set({ smsOptedOutAt: null }).where(eq(clients.id, clientId));
          console.log(`[SMS] ${inboundNumber} opted back in`);
        }
      }

      const [insertedMessage] = await db.insert(smsLogs).values({
        tenantId,
        clientId,
        appointmentId,
        toNumber: inboundNumber,
        body: String(Body ?? ""),
        twilioSid: MessageSid,
        status: "received",
        type: "inbound",
        direction: "inbound",
        replyIntent: intent,
        /* Already dealt with, so Messages does not offer a staff tap for
           something that has happened. processedByUserId stays null,
           which is how the thread tells an automatic cancellation from
           one a person actioned. */
        ...(autoCancelled.length > 0
          ? { processedAt: new Date(), reviewAction: "cancel" as const }
          : autoConfirmed.length > 0
            ? { processedAt: new Date(), reviewAction: "confirm" as const }
            : {}),
      }).$returningId();
      emitNewMessage(tenantId, {
        id: insertedMessage.id,
        fromNumber: inboundNumber,
        clientName: caller.displayName,
        petNames: caller.petNames,
        body: String(Body ?? ""),
        replyIntent: intent,
      });
    }
    res.set("Content-Type", "text/xml");
    res.send(`<?xml version="1.0" encoding="UTF-8"?><Response></Response>`);
  });

  // Twilio voice webhook: handles an incoming call to the salon's Twilio
  // number (this is what the Telstra DOT landline's "Forward/Divert"
  // setting points to once that's switched over). Tries the existing
  // office phone first; Twilio calls /api/twilio/voice-no-answer once that
  // dial finishes, whether answered or not.
  app.post("/api/twilio/voice-incoming", express.urlencoded({ extended: false }), requireTwilioSignature, async (req, res) => {
    const { CallSid, From, To } = req.body;
    // Which salon was called. Without this a second salon's ringing phone
    // would light up Barkin' Beautiful's screens.
    const tenantId = await tenantIdForWebhook(To);
    console.log(`[Twilio] Incoming call ${CallSid} from ${From} to ${To} (tenant ${tenantId})`);
    if (From) {
      const inboundNumber = normaliseAustralianMobile(String(From));
      const db = await getDb();
      if (db) {
        const caller = await lookupCallerByPhone(db, inboundNumber, tenantId);
        emitCallRinging(tenantId, String(CallSid), inboundNumber, caller.displayName, caller.petNames);
      } else {
        emitCallRinging(tenantId, String(CallSid), inboundNumber, null);
      }
    }
    res.set("Content-Type", "text/xml");
    res.send(`<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Dial timeout="12" action="/api/twilio/voice-no-answer">
    <Number>+61738232090</Number>
  </Dial>
</Response>`);
  });

  // Fires once the <Dial> above finishes. If the office phone actually
  // answered, DialCallStatus is "completed" and there's nothing more to
  // do. Otherwise (no-answer, busy, failed) this is a missed call: text
  // the caller straight away, then record + transcribe a voicemail (the
  // transcript arrives separately via /api/twilio/voicemail-transcription
  // once Twilio finishes transcribing, which can take a few seconds).
  const processedNoAnswerCallSids = new Set<string>();

  // missedCallAutoText now lives in shared/missedCallAutoText.ts alongside
  // the once-only decision logic, which is unit-tested.

  app.post("/api/twilio/voice-no-answer", express.urlencoded({ extended: false }), requireTwilioSignature, async (req, res) => {
    const { DialCallStatus, From, To, CallSid } = req.body;
    const tenantId = await tenantIdForWebhook(To);
    console.log(`[Twilio] Dial result for call from ${From} to ${To} (tenant ${tenantId}): ${DialCallStatus}`);
    // The call is no longer ringing either way (answered or not) — tell the
    // client to drop the "call-ringing" toast now rather than waiting out
    // its own timer.
    if (CallSid) emitCallEnded(tenantId, String(CallSid));
    res.set("Content-Type", "text/xml");
    if (DialCallStatus === "completed") {
      res.send(`<?xml version="1.0" encoding="UTF-8"?><Response></Response>`);
      return;
    }
    // Twilio can retry a webhook that doesn't respond fast enough, which
    // would otherwise text the caller twice for one missed call. CallSid is
    // unique per call, so track which ones we've already actioned.
    const alreadyProcessed = CallSid && processedNoAnswerCallSids.has(String(CallSid));
    if (CallSid && !alreadyProcessed) {
      processedNoAnswerCallSids.add(String(CallSid));
      if (processedNoAnswerCallSids.size > 500) {
        const oldest = processedNoAnswerCallSids.values().next().value;
        if (oldest) processedNoAnswerCallSids.delete(oldest);
      }
    }
    // ── The auto-text reaches any number AT MOST ONCE, EVER ────────────────
    // Claim first, send second. The UNIQUE key on missed_call_auto_texts is
    // what enforces that, so a webhook retry, two calls arriving together, a
    // redeploy or a restart all collapse to a single send. Every uncertain
    // outcome WITHHOLDS the text rather than risk a repeat - the caller still
    // reaches voicemail and staff still see the missed call either way.
    //
    // The previous version read sms_logs to decide, then sent, then recorded
    // the send asynchronously and swallowed any failure. That could not hold
    // the line: it failed open when the read came back empty, and a send
    // whose record never landed was a guaranteed repeat on the next call.
    if (From && !alreadyProcessed) {
      const phoneKey = autoTextPhoneKey(String(From));
      let insert: "won" | "duplicate" | "error" | "not-attempted" = "not-attempted";
      let db: Awaited<ReturnType<typeof getDb>> = null;

      try {
        // Asked BEFORE the claim row is written. See classifyClaim: that
        // row is a once-ever claim keyed UNIQUE on the number, so
        // claiming it for a blocked text would permanently disqualify a
        // caller who was never actually texted.
        const policyAllows = automatedSmsPermitted("missed_call", process.env);
        if (phoneKey) {
          db = await getDb();
          if (db && policyAllows) {
            try {
              await db.insert(missedCallAutoTexts).values({
                tenantId,
                phoneE164: phoneKey,
                firstCallSid: CallSid ? String(CallSid) : null,
              });
              insert = "won";
            } catch (error) {
              insert = isDuplicateKeyError(error) ? "duplicate" : "error";
              if (insert === "error") {
                console.error("[Twilio] Missed-call auto-text claim insert failed:", error);
              }
            }
          }
        }

        const claim = classifyClaim({ policyAllows, phoneKey, databaseAvailable: Boolean(db), insert });
        console.log(describeClaim(claim, phoneKey, String(From)));

        if (claim.send && phoneKey && db) {
          const claimedDb = db;
          // Names the salon whose number was rung, not Barkin' Beautiful.
          // A failed lookup says "the salon": the claim is already spent, so it must not stop the text.
          const autoText = missedCallAutoText(await loadSalonName(claimedDb, tenantId).catch(() => null));
          // We hold the only claim for this number, so this send cannot repeat.
          sendSms(String(From), autoText, { tenantId, trigger: "automated", type: "missed_call" })
            .then(async result => {
              await claimedDb
                .update(missedCallAutoTexts)
                .set({
                  sendStatus: result.success ? "sent" : "failed",
                  twilioSid: result.sid,
                  errorMessage: result.error,
                })
                .where(
                  and(
                    eq(missedCallAutoTexts.tenantId, tenantId),
                    eq(missedCallAutoTexts.phoneE164, phoneKey),
                  ),
                );
              // Mirrored into sms_logs so it still shows in Messages history.
              //
              // Resolve the caller first. Without this the row carries no
              // clientId, and because the Messages thread takes its name
              // from the rows in it, a known client's whole conversation
              // displayed as a bare +61 number — 61 of 79 outbound rows,
              // 28 of them existing clients.
              if (!result.blocked) {
                const autoTextCaller = await lookupCallerByPhone(claimedDb, phoneKey, tenantId);
                await claimedDb.insert(smsLogs).values({
                  tenantId,
                  clientId: autoTextCaller.clientId ?? null,
                  toNumber: phoneKey,
                  body: autoText,
                  twilioSid: result.sid,
                  status: result.success ? "sent" : "failed",
                  type: "custom",
                  direction: "outbound",
                  errorMessage: result.error,
                });
              }
            })
            .catch(err =>
              console.error("[Twilio] Missed-call auto-text send/record failed:", err),
            );
        }
      } catch (error) {
        // Nothing here may stop the caller reaching voicemail below.
        console.error("[Twilio] Missed-call auto-text handling errored:", error);
      }
    }
    // The salon's own recorded greeting, not Twilio's text-to-speech. Served
    // from client/public, which is public and unauthenticated — Twilio fetches
    // it as an anonymous client and cannot send a session cookie.
    //
    // If the fetch fails Twilio logs the error and moves to the next verb, so
    // the caller would get the beep with no greeting. That is why the file is
    // committed with the app rather than kept in the database or a bucket:
    // it deploys atomically with this code and cannot go missing on its own.
    const greetingUrl = `${getAppBaseUrl()}/voicemail-greeting.wav`;
    res.send(`<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Play>${greetingUrl}</Play>
  <Record maxLength="120" playBeep="true" transcribe="true" transcribeCallback="/api/twilio/voicemail-transcription" />
</Response>`);
  });

  // Twilio webhook fired once a missed-call voicemail has been recorded and
  // transcribed (see the <Record transcribe="true" transcribeCallback="..."/>
  // verb in the call-handling TwiML). Stores it and pushes a live
  // notification to the notification bell, the same way a new inbound SMS
  // does.
  app.post("/api/twilio/voicemail-transcription", express.urlencoded({ extended: false }), requireTwilioSignature, async (req, res) => {
    const { From, To, CallSid, RecordingUrl, TranscriptionText, TranscriptionStatus } = req.body;
    const tenantId = await tenantIdForWebhook(To);
    console.log(`[Twilio] Voicemail transcription for call ${CallSid} from ${From} to ${To} (tenant ${tenantId}): ${TranscriptionStatus}`);
    const db = await getDb();
    if (db && From) {
      const inboundNumber = normaliseAustralianMobile(String(From));
      const caller = await lookupCallerByPhone(db, inboundNumber, tenantId);

      const [inserted] = await db.insert(missedCalls).values({
        tenantId,
        clientId: caller.clientId,
        callerName: caller.isSecondaryContact ? caller.displayName : null,
        fromNumber: inboundNumber,
        // Only a Twilio recording of this account is ever stored: the audio
        // player fetches it with the account login attached.
        recordingUrl: typeof RecordingUrl === "string" && isTwilioRecordingUrl(RecordingUrl) ? RecordingUrl : null,
        transcriptText: TranscriptionText || null,
        transcriptionStatus: TranscriptionStatus === "completed" ? "completed" : "failed",
        twilioCallSid: CallSid,
      }).$returningId();
      emitMissedCall(tenantId, {
        id: inserted.id,
        fromNumber: inboundNumber,
        clientName: caller.displayName,
        petNames: caller.petNames,
        transcriptText: TranscriptionText || null,
      });
    }
    res.sendStatus(200);
  });

  // Streams a missed-call voicemail recording to the browser. Twilio's
  // RecordingUrl requires HTTP Basic Auth with the account SID/token, so it
  // can't be dropped straight into an <audio src> — this proxies the request
  // server-side (keeping the Twilio credentials off the client) and pipes
  // the audio back with the right content type.
  app.get("/api/twilio/voicemail-audio/:id", async (req, res) => {
    let user;
    try {
      user = await sdk.authenticateRequest(req);
    } catch {
      res.sendStatus(401);
      return;
    }
    const db = await getDb();
    if (!db) {
      res.sendStatus(503);
      return;
    }
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).send("Invalid id");
      return;
    }
    const [call] = await db.select({ recordingUrl: missedCalls.recordingUrl, tenantId: missedCalls.tenantId })
      .from(missedCalls)
      .where(eq(missedCalls.id, id))
      .limit(1);
    // Only a salon the caller works in: ids count up, and any signed-in
    // user could otherwise play every salon's voicemails.
    const salons = await accessibleSalons(user);
    if (!call?.recordingUrl || call.tenantId == null || !salons.includes(call.tenantId)) {
      res.sendStatus(404);
      return;
    }
    const sid = process.env.TWILIO_ACCOUNT_SID;
    const token = process.env.TWILIO_AUTH_TOKEN;
    if (!sid || !token) {
      res.sendStatus(503);
      return;
    }
    if (!isTwilioRecordingUrl(call.recordingUrl)) {
      console.error(`[Twilio] Refused to fetch voicemail ${id}: recording link is not a Twilio recording`);
      res.sendStatus(404);
      return;
    }
    try {
      const twilioRes = await fetch(`${call.recordingUrl}.mp3`, {
        headers: { Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}` },
      });
      if (!twilioRes.ok || !twilioRes.body) {
        res.sendStatus(502);
        return;
      }
      res.setHeader("Content-Type", "audio/mpeg");
      res.setHeader("Cache-Control", "private, max-age=3600");
      const reader = twilioRes.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        res.write(value);
      }
      res.end();
    } catch (err) {
      console.error("[Twilio] Voicemail audio proxy failed:", err);
      res.sendStatus(502);
    }
  });

  // Server-Sent Events: pushes real-time notifications (e.g. a new inbound
  // SMS just arrived) to connected browser tabs, so the notification bell
  // updates instantly instead of waiting for the next poll.
  app.get("/api/events", async (req, res) => {
    let viewer;
    try {
      viewer = await sdk.authenticateRequest(req);
    } catch {
      res.sendStatus(401);
      return;
    }
    // Resolved the same way the tRPC context does it, not read off the user
    // row: Lauren's users.tenant_id is NULL and her salon is named only on
    // her staff record, so the simple read would scope her to nothing.
    const viewerTenantId = await tenantForUser(viewer as any).catch(() => null);

    res.set({
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    });
    res.flushHeaders?.();

    const send = (event: unknown) => {
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    };
    send({ type: "connected" });

    // Only this caller's salon. Every event carries a tenantId and the stream
    // used to forward all of them to every authenticated tab — invisible with
    // one salon on the instance, a cross-tenant leak with two. An event with
    // no tenantId (the "connected" handshake) is this connection's own.
    const unsubscribe = eventTransport.subscribe((event) => {
      const eventTenantId = (event as { tenantId?: number }).tenantId;
      if (typeof eventTenantId === "number" && viewerTenantId !== null && eventTenantId !== viewerTenantId) return;
      send(event);
    });

    // Keep the connection alive through proxies/load balancers that would
    // otherwise time out an idle HTTP connection.
    const heartbeat = setInterval(() => res.write(`: heartbeat\n\n`), 25000);

    req.on("close", () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });

  // The workflow board's live connection. One per open board screen; the
  // server watches each salon's day ONCE however many screens hold one, and
  // sends "board-changed" when it moves, so screens stop polling the database
  // themselves (server/boardWatch.ts). A screen that cannot hold this open
  // (EventSource cannot send the Bearer fallback; some proxies drop it) falls
  // back to polling workflow.getBoardVersion on its own.
  app.get("/api/board-events", async (req, res) => {
    let viewer;
    try {
      viewer = await sdk.authenticateRequest(req);
    } catch {
      res.sendStatus(401);
      return;
    }
    const date = String(req.query.date ?? "");
    if (!isBoardDate(date)) {
      res.status(400).send("date must be YYYY-MM-DD");
      return;
    }
    // The same rule as workflow.getBoard: a restricted staff login needs an
    // approved staff profile and sees only that profile's salon.
    let tenantId: number | null;
    try {
      const db = await getDb();
      const portalStaff = db ? await requireApprovedStaffTenant(db, viewer as any) : null;
      tenantId = portalStaff ? portalStaff.tenantId : await tenantForUser(viewer as any);
    } catch {
      res.sendStatus(403);
      return;
    }
    if (typeof tenantId !== "number") {
      res.sendStatus(403);
      return;
    }

    res.set({
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    });
    res.flushHeaders?.();
    const send = (event: unknown) => res.write(`data: ${JSON.stringify(event)}\n\n`);
    send({ type: "connected" });

    const unwatch = liveBoard.watchBoard(tenantId, date, () => send({ type: "board-changed" }));
    const heartbeat = setInterval(() => res.write(`: heartbeat\n\n`), 25000);
    req.on("close", () => {
      clearInterval(heartbeat);
      unwatch();
    });
  });

  // Full report export (CSV): financial summary, workflow timing summary,
  // and a per-appointment detail table for the selected date range.
  app.get("/api/reports/export", async (req, res) => {
    let user;
    try {
      user = await sdk.authenticateRequest(req);
    } catch {
      res.sendStatus(401);
      return;
    }
    // Owner data — client names, prices, revenue. Restricted staff are
    // refused here exactly as protectedProcedure refuses them.
    if (user.role === "staff") {
      res.sendStatus(403);
      return;
    }

    const db = await getDb();
    if (!db) {
      res.sendStatus(503);
      return;
    }

    // The salon comes from the session, never from the query string. It
    // used to be `Number(req.query.tenantId ?? 1)`, so anyone signed in
    // to any salon — and /signup hands out a salon to anyone — could
    // download Barkin' Beautiful's whole client list. A ?tenantId= the
    // (or the x-groomigo-salon header the client sends) the
    // caller may genuinely act in is still honoured, so an owner of two
    // salons can export either; one they may not reach is ignored.
    const rawSalon = req.headers["x-groomigo-salon"] ?? req.query.tenantId;
    const requested = Number(Array.isArray(rawSalon) ? rawSalon[0] : rawSalon);
    const tenantId = await activeTenantForUser(user, Number.isInteger(requested) && requested > 0 ? requested : null);
    if (typeof tenantId !== "number") {
      res.sendStatus(403);
      return;
    }
    const dateFrom = new Date(String(req.query.dateFrom ?? ""));
    const dateTo = new Date(String(req.query.dateTo ?? ""));
    if (Number.isNaN(dateFrom.getTime()) || Number.isNaN(dateTo.getTime())) {
      res.status(400).send("Invalid dateFrom/dateTo");
      return;
    }

    const csvEscape = (value: unknown) => {
      const s = value === null || value === undefined ? "" : String(value);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const toRow = (cells: unknown[]) => cells.map(csvEscape).join(",");
    const minutesBetween = (from: number | null, to: number | null) =>
      from && to && to > from ? Math.round(((to - from) / 60000) * 10) / 10 : "";

    const rows = await db.select({
      id: appointments.id,
      scheduledStart: appointments.scheduledStart,
      serviceType: appointments.serviceType,
      price: appointments.price,
      membershipId: appointments.membershipId,
      clientFirstName: clients.firstName,
      clientLastName: clients.lastName,
      petName: pets.name,
      staffName: staff.name,
      checkedInAt: appointments.checkedInAt,
      bathingStartedAt: appointments.bathingStartedAt,
      bathingCompletedAt: appointments.bathingCompletedAt,
      dryingStartedAt: appointments.dryingStartedAt,
      dryingCompletedAt: appointments.dryingCompletedAt,
      groomingStartedAt: appointments.groomingStartedAt,
      groomingCompletedAt: appointments.groomingCompletedAt,
      readyAt: appointments.readyAt,
      pickedUpAt: appointments.pickedUpAt,
      completedAt: appointments.completedAt,
    }).from(appointments)
      .leftJoin(clients, eq(appointments.clientId, clients.id))
      .leftJoin(pets, eq(appointments.petId, pets.id))
      .leftJoin(staff, eq(appointments.staffId, staff.id))
      .where(and(
        eq(appointments.tenantId, tenantId),
        eq(appointments.workflowState, "complete"),
        gte(appointments.scheduledStart, dateFrom),
        lte(appointments.scheduledStart, dateTo),
      ))
      .orderBy(appointments.scheduledStart);

    // ── Financial summary ──
    const revenueByService = new Map<string, { count: number; revenue: number }>();
    let totalRevenue = 0;
    let membershipRevenue = 0;
    for (const r of rows) {
      const price = parseFloat(r.price ?? "0");
      totalRevenue += price;
      if (r.membershipId) membershipRevenue += price;
      const key = r.serviceType ?? "other";
      const existing = revenueByService.get(key) ?? { count: 0, revenue: 0 };
      existing.count += 1;
      existing.revenue += price;
      revenueByService.set(key, existing);
    }

    // ── Workflow timing summary ──
    const stageDefs: { label: string; from: keyof typeof rows[0]; to: keyof typeof rows[0] }[] = [
      { label: "Check-in to bathing start", from: "checkedInAt", to: "bathingStartedAt" },
      { label: "Bathing", from: "bathingStartedAt", to: "bathingCompletedAt" },
      { label: "Drying", from: "dryingStartedAt", to: "dryingCompletedAt" },
      { label: "Grooming", from: "groomingStartedAt", to: "groomingCompletedAt" },
      { label: "Ready to picked up", from: "readyAt", to: "pickedUpAt" },
      { label: "Total (check-in to complete)", from: "checkedInAt", to: "completedAt" },
    ];
    const stageAverages = stageDefs.map(def => {
      const durations: number[] = [];
      for (const r of rows) {
        const from = r[def.from] as number | null;
        const to = r[def.to] as number | null;
        if (from && to && to > from) durations.push((to - from) / 60000);
      }
      const avg = durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : null;
      return { label: def.label, avgMinutes: avg === null ? "" : Math.round(avg * 10) / 10, sampleSize: durations.length };
    });

    const lines: string[] = [];
    lines.push(toRow(["Barkin' Beautiful \u2014 Full Report"]));
    lines.push(toRow([`Period: ${req.query.dateFrom} to ${req.query.dateTo}`]));
    lines.push("");
    lines.push(toRow(["FINANCIAL SUMMARY"]));
    lines.push(toRow(["Total revenue", totalRevenue.toFixed(2)]));
    lines.push(toRow(["Membership revenue", membershipRevenue.toFixed(2)]));
    lines.push(toRow(["One-off revenue", (totalRevenue - membershipRevenue).toFixed(2)]));
    lines.push(toRow(["Completed appointments", rows.length]));
    lines.push("");
    lines.push(toRow(["Service Type", "Count", "Revenue"]));
    for (const [type, v] of Array.from(revenueByService.entries()).sort((a, b) => b[1].revenue - a[1].revenue)) {
      lines.push(toRow([type, v.count, v.revenue.toFixed(2)]));
    }
    lines.push("");
    lines.push(toRow(["WORKFLOW TIMING SUMMARY (average minutes)"]));
    lines.push(toRow(["Stage", "Avg Minutes", "Sample Size"]));
    for (const s of stageAverages) lines.push(toRow([s.label, s.avgMinutes, s.sampleSize]));
    lines.push("");
    lines.push(toRow(["APPOINTMENT DETAIL"]));
    lines.push(toRow([
      "Date", "Client", "Pet", "Staff", "Service Type", "Price", "Membership Appointment",
      "Wait (Check-in\u2192Bath) min", "Bathing min", "Drying min", "Grooming min", "Ready\u2192Pickup min", "Total min",
    ]));
    for (const r of rows) {
      lines.push(toRow([
        new Date(r.scheduledStart).toISOString(),
        [r.clientFirstName, r.clientLastName].filter(Boolean).join(" "),
        r.petName ?? "",
        r.staffName ?? "",
        r.serviceType ?? "",
        parseFloat(r.price ?? "0").toFixed(2),
        r.membershipId ? "Yes" : "No",
        minutesBetween(r.checkedInAt, r.bathingStartedAt),
        minutesBetween(r.bathingStartedAt, r.bathingCompletedAt),
        minutesBetween(r.dryingStartedAt, r.dryingCompletedAt),
        minutesBetween(r.groomingStartedAt, r.groomingCompletedAt),
        minutesBetween(r.readyAt, r.pickedUpAt),
        minutesBetween(r.checkedInAt, r.completedAt),
      ]));
    }

    const csv = lines.join("\n");
    res.set({
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="barkin-beautiful-report-${req.query.dateFrom}-to-${req.query.dateTo}.csv"`,
    });
    res.send(csv);
  });

  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  // Push notifications to devices with Groomigo closed. Attached here
  // rather than at import so it starts once, after dotenv has run and the
  // VAPID keys are actually readable.
  startPushFanout();

  /*
   * Page requests go to the host they belong to — the client portal on
   * its own address, staff screens on theirs. Mounted HERE, after every
   * /api route above, so nothing an API serves can be redirected; it
   * also declines /api and anything with a file extension of its own.
   *
   * A no-op until VITE_PORTAL_URL names a different host, so this is
   * safe to deploy before the domain exists.
   */
  /*
   * The short card link, swapped for a fresh Stripe session on the way
   * through.
   *
   * Lauren, 10/11/2026, texting one to a client: "that looks hectic."
   * The client asked how many credits it cost. A Stripe Checkout URL
   * carries its whole state in the fragment — the one in that thread was
   * 299 characters before it ran off the screen — and took the message
   * to four segments.
   *
   * It also expires. A Stripe Checkout session is good for 24 hours, so
   * a link texted on Friday is dead by Saturday and the client sees
   * Stripe's error page with the salon's name on it. Minting the session
   * HERE, when they click, means the text can sit in a phone for a
   * month and still work.
   *
   * Before the SPA is served, or the client gets the staff app's index
   * page instead of their card form. After every /api route, which is
   * the same reasoning as the host redirect below it.
   */
  app.get("/card/:token", async (req, res) => {
    const result = readCardLinkToken(String(req.params.token ?? ""));
    if (!result.ok) {
      /* The reason goes to the log, never to the client. "Bad
         signature" to somebody who followed a link from their own
         groomer reads as an accusation. */
      console.warn(`[card-link] refused a link: ${result.reason}`);
      // Relative, so the client stays on whichever salon's address the
      // link was sent on; the host redirect still moves Barkin'
      // Beautiful's to its client host.
      return res.redirect(302, "/portal/card-link-expired");
    }
    try {
      const link = await createCardSetupLink(result.clientId);
      return res.redirect(302, link.url);
    } catch (error) {
      console.error(`[card-link] could not make a Stripe session for client ${result.clientId}:`, error);
      return res.redirect(302, "/portal/card-link-expired");
    }
  });

  /**
   * The manifest a client's phone reads when they save their portal.
   *
   * Served per token so `start_url` is the client's own portal page
   * rather than the account sign-in form the static manifest names —
   * see `shared/portalManifest.ts` for what that cost Renee Gannon.
   *
   * Nothing here needs the token to be VALID. It is already in the URL
   * of the page asking, the document is the same for every client bar
   * one string, and refusing an expired one would only mean a client
   * whose link lapsed could not re-save their icon. The pattern match
   * is the guard that matters: anything that is not 64 hex characters
   * never reaches the JSON.
   *
   * Before the SPA, for the same reason as /card/:token above, and
   * before the host redirect, which ignores it anyway because it ends
   * in an extension.
   */
  app.get("/portal/:token/app.webmanifest", (req, res) => {
    const token = portalAccessTokenIn(`/portal/${req.params.token ?? ""}`);
    const manifest = buildPortalManifest(
      token ? `/portal/${token}` : "/portal/login"
    );
    res.type("application/manifest+json");
    // A client's icon must not be built from a stale copy, and the
    // document is tiny.
    res.set("Cache-Control", "no-store");
    res.json(manifest);
  });

  // Groomigo's own pages first: /signup and /welcome belong on its door.
  app.use(groomigoHostRedirect);
  app.use(portalHostRedirect);

  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const preferredPort = parseInt(process.env.PORT || "3000");
  const port = await findAvailablePort(preferredPort);

  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  server.listen(port, () => {
    console.log(`Server running on http://localhost:${port}/`);
    // Surface the base URL used for every client-facing link (password resets,
    // Pet Tracker SMS, staff invites, unsubscribe). Logs an error if
    // VITE_APP_URL is unset, so a misconfiguration is visible in the deploy log
    // instead of being discovered via a customer's dead link.
    logAppUrlConfiguration();
    // Every staff session is an HS256 signature with this key; a short one
    // can be brute-forced offline from any captured cookie, after which
    // sessions can be forged for any account. Unset already fails closed
    // (jose refuses a zero-length key, so nobody can sign in). Warn rather
    // than refuse to boot, as getAppBaseUrl does: a crash would take the
    // salon offline, which is worse.
    const sessionSecretBytes = Buffer.byteLength(process.env.JWT_SECRET ?? "", "utf8");
    if (sessionSecretBytes < 32) {
      console.error(`[Auth] JWT_SECRET is ${sessionSecretBytes} bytes; use at least 32 random bytes (e.g. openssl rand -base64 48).`);
    }
  // One line at boot, so "why can no salon buy a plan" is answered by the
  // Render log rather than by reading code. Closed is the expected state
  // until Groomigo's own Stripe account exists.
  {
    const billing = platformBillingState();
    console.log(billing.open
      ? `[billing] Groomigo salon billing is OPEN: ${billing.purchasablePlans.join(", ")}`
      : `[billing] Groomigo salon billing is closed (no trial locks anyone out). Still to set: ${billing.missing.join("; ")}`);
  }
    // Clears presence entries whose browser never said goodbye — a tab
    // that was killed, a laptop that slept, a network that dropped. The
    // timer is unref'd, so it never holds up a shutdown.
    startPresenceSweeper();
    // Held ready-for-pickup texts (fix desk 0189), checked once a minute.
    // Production only: a dev server pointed at the live database must
    // never send a client a text. Unref'd, like the sweeper.
    if (process.env.NODE_ENV === "production") {
      const heldTexts = setInterval(() => {
        sendDuePickupTexts().then((t) => {
          if (t.sent || t.failed || t.skipped) console.log(`[pickup-texts] sent ${t.sent}, skipped ${t.skipped}, failed ${t.failed}`);
        }).catch((error) => console.error("[pickup-texts] run failed", error));
      }, 60_000);
      heldTexts.unref();
    }
  });
}

startServer().catch(console.error);
