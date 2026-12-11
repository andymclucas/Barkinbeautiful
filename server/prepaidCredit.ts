/**
 * Prepaid memberships, against the database: where a client's prepaid
 * credit stands, and taking one groom's worth out of it when a covered
 * groom finishes.
 *
 * Every rule is in shared/prepaidMembership.ts; this only reads, writes
 * and decides nothing on its own.
 */
import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { appointments, clients, memberships, storeCreditTransactions } from "../drizzle/schema";
import { getDb } from "./db";
import {
  PREPAID_GROOM_NOTE,
  PREPAID_PAYMENT_GATEWAY,
  crossedIntoLow,
  prepaidCreditBanner,
  prepaidCreditPosition,
  prepaidDrawDecision,
  prepaidGroomValueCents,
  type PrepaidGroomStatus,
  type PrepaidCreditPosition,
} from "../shared/prepaidMembership";
import { brisbaneDayBounds } from "../shared/localDateTime";
import { prepaidCreditPush } from "../shared/pushNotification";
import { STAFF_ADMINISTRATOR_USER_IDS } from "../shared/staffAdministrators";
import { sendPushToUser } from "./webPush";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/** The client's store credit balance: every movement summed, as storeCredit.getBalance does. */
export async function storeCreditBalance(db: Db, tenantId: number, clientId: number): Promise<string> {
  const [row] = await db.select({ total: sql<string>`COALESCE(SUM(${storeCreditTransactions.amount}), 0)` })
    .from(storeCreditTransactions)
    .where(and(eq(storeCreditTransactions.tenantId, tenantId), eq(storeCreditTransactions.clientId, clientId)));
  return String(row?.total ?? "0");
}

const PLAN_COLUMNS = {
  id: memberships.id,
  clientId: memberships.clientId,
  status: memberships.status,
  paymentGateway: memberships.paymentGateway,
  pricePerCycle: memberships.pricePerCycle,
  appointmentIntervalWeeks: memberships.appointmentIntervalWeeks,
  tier: memberships.tier,
};

/** Where one client's prepaid credit stands, or null when they have no active prepaid plan. */
export async function loadPrepaidCreditPosition(db: Db, tenantId: number, clientId: number): Promise<PrepaidCreditPosition | null> {
  const plans = await db.select(PLAN_COLUMNS).from(memberships).where(and(
    eq(memberships.tenantId, tenantId),
    eq(memberships.clientId, clientId),
    eq(memberships.paymentGateway, PREPAID_PAYMENT_GATEWAY),
    eq(memberships.status, "active"),
  ));
  if (plans.length === 0) return null;
  return prepaidCreditPosition({ balance: await storeCreditBalance(db, tenantId, clientId), memberships: plans });
}

/**
 * Every client in the salon with an active prepaid plan, and where each
 * stands. Two queries whatever the number of clients: the plans, and one
 * grouped balance (grouped by a plain column, CLAUDE.md §6).
 */
export async function loadPrepaidCreditPositions(db: Db, tenantId: number): Promise<Map<number, PrepaidCreditPosition>> {
  const plans = await db.select(PLAN_COLUMNS).from(memberships).where(and(
    eq(memberships.tenantId, tenantId),
    eq(memberships.paymentGateway, PREPAID_PAYMENT_GATEWAY),
    eq(memberships.status, "active"),
  ));
  const out = new Map<number, PrepaidCreditPosition>();
  if (plans.length === 0) return out;
  const clientIds = Array.from(new Set(plans.map((p) => p.clientId)));
  const balances = await db.select({
    clientId: storeCreditTransactions.clientId,
    total: sql<string>`COALESCE(SUM(${storeCreditTransactions.amount}), 0)`.as("total"),
  }).from(storeCreditTransactions)
    .where(and(eq(storeCreditTransactions.tenantId, tenantId), inArray(storeCreditTransactions.clientId, clientIds)))
    .groupBy(storeCreditTransactions.clientId);
  const balanceOf = new Map(balances.map((b) => [b.clientId, b.total]));
  for (const clientId of clientIds) {
    const position = prepaidCreditPosition({
      balance: balanceOf.get(clientId) ?? "0",
      memberships: plans.filter((p) => p.clientId === clientId),
    });
    if (position) out.set(clientId, position);
  }
  return out;
}

/**
 * Where one booking's prepaid groom stands (ticket 0164): its value, what
 * has been taken for it, and the balance. Null when the booking is not on
 * an active prepaid plan. Reads only.
 */
export async function loadPrepaidGroomStatus(db: Db, tenantId: number, appointmentId: number): Promise<PrepaidGroomStatus | null> {
  const [appt] = await db.select({
    id: appointments.id, clientId: appointments.clientId,
    membershipId: appointments.membershipId, scheduledStart: appointments.scheduledStart,
  }).from(appointments).where(and(eq(appointments.id, appointmentId), eq(appointments.tenantId, tenantId))).limit(1);
  if (!appt?.membershipId) return null;
  const [membership] = await db.select(PLAN_COLUMNS).from(memberships)
    .where(and(eq(memberships.id, appt.membershipId), eq(memberships.tenantId, tenantId))).limit(1);
  if (!membership || membership.paymentGateway !== PREPAID_PAYMENT_GATEWAY || membership.status !== "active") return null;

  const [drawn] = await db.select({ total: sql<string>`COALESCE(SUM(${storeCreditTransactions.amount}), 0)` })
    .from(storeCreditTransactions)
    .where(and(
      eq(storeCreditTransactions.tenantId, tenantId),
      eq(storeCreditTransactions.appointmentId, appt.id),
      eq(storeCreditTransactions.type, "appointment_deduction"),
      eq(storeCreditTransactions.note, PREPAID_GROOM_NOTE),
    ));
  const drawnCents = Math.round(-Number(drawn?.total ?? 0) * 100);

  let coveredByVisit = false;
  if (drawnCents <= 0) {
    const day = brisbaneDayBounds(new Date(appt.scheduledStart));
    const [other] = await db.select({ id: storeCreditTransactions.id })
      .from(storeCreditTransactions)
      .innerJoin(appointments, eq(storeCreditTransactions.appointmentId, appointments.id))
      .where(and(
        eq(storeCreditTransactions.tenantId, tenantId),
        eq(storeCreditTransactions.type, "appointment_deduction"),
        eq(storeCreditTransactions.note, PREPAID_GROOM_NOTE),
        eq(appointments.membershipId, membership.id),
        gte(appointments.scheduledStart, day.start),
        lt(appointments.scheduledStart, day.end),
      )).limit(1);
    coveredByVisit = Boolean(other);
  }

  const balance = await storeCreditBalance(db, tenantId, appt.clientId);
  return {
    groomCents: prepaidGroomValueCents(membership),
    drawnCents: Math.max(0, drawnCents),
    coveredByVisit,
    balanceCents: Math.round(Number(balance) * 100),
  };
}

export type PrepaidDrawResult = { appointmentId: number; drawnCents: number; crossed: boolean };

/**
 * Take one groom's worth of prepaid credit for each of these appointments
 * that has just been completed on a prepaid plan.
 *
 * Called from both places a dog is marked complete — calendar.updateWorkflowState
 * and workflow.updateStage, including the party it completes with it —
 * after the state has been written. Safe to call more than once for the
 * same appointment, and for appointments that are not prepaid at all:
 *
 * - IDEMPOTENT per appointment. Before inserting, it looks for a
 *   `store_credit_transactions` row of type `appointment_deduction` with
 *   this appointmentId and the note PREPAID_GROOM_NOTE, and takes nothing
 *   if one exists. complete -> ready -> complete draws once. (Matching
 *   on the note too, because the payment panel writes its own
 *   appointment_deduction rows against an appointment when extras are paid
 *   from credit, and those must not be read as the groom being drawn.)
 * - ONE PER VISIT on a multi-dog plan: two dogs on one plan groomed the
 *   same Brisbane day draw one groom's worth.
 *
 * Not in a transaction (nothing here is), so two people completing the
 * same dog in the same instant could in principle both pass the check.
 * The board's own stale-press guard makes that unlikely; a duplicate
 * would show as two "Prepaid groom" rows on the client's credit history
 * and be put right with an adjustment.
 *
 * Never throws. The dog has gone home whatever happens here; a failure is
 * logged and the stage change stands.
 */
export async function drawDownPrepaidGrooms(db: Db, appointmentIds: readonly number[]): Promise<PrepaidDrawResult[]> {
  const results: PrepaidDrawResult[] = [];
  for (const appointmentId of Array.from(new Set(appointmentIds))) {
    try {
      const result = await drawDownOne(db, appointmentId);
      if (result) results.push(result);
    } catch (error) {
      console.error(`[prepaid] draw-down failed for appointment ${appointmentId}:`, error instanceof Error ? error.message : error);
    }
  }
  return results;
}

async function drawDownOne(db: Db, appointmentId: number): Promise<PrepaidDrawResult | null> {
  const [appt] = await db.select({
    id: appointments.id,
    tenantId: appointments.tenantId,
    clientId: appointments.clientId,
    membershipId: appointments.membershipId,
    workflowState: appointments.workflowState,
    scheduledStart: appointments.scheduledStart,
  }).from(appointments).where(eq(appointments.id, appointmentId)).limit(1);
  if (!appt || !appt.membershipId || appt.workflowState !== "complete") return null;

  const [membership] = await db.select(PLAN_COLUMNS).from(memberships).where(and(
    eq(memberships.id, appt.membershipId),
    eq(memberships.tenantId, appt.tenantId),
  )).limit(1);
  // Cheap exit for the ordinary case: almost every completed groom is not prepaid.
  if (!membership || membership.paymentGateway !== PREPAID_PAYMENT_GATEWAY) return null;

  const [drawnForAppointment] = await db.select({ id: storeCreditTransactions.id })
    .from(storeCreditTransactions)
    .where(and(
      eq(storeCreditTransactions.tenantId, appt.tenantId),
      eq(storeCreditTransactions.appointmentId, appt.id),
      eq(storeCreditTransactions.type, "appointment_deduction"),
      eq(storeCreditTransactions.note, PREPAID_GROOM_NOTE),
    )).limit(1);

  const day = brisbaneDayBounds(new Date(appt.scheduledStart));
  const [drawnForVisit] = drawnForAppointment ? [undefined] : await db.select({ id: storeCreditTransactions.id })
    .from(storeCreditTransactions)
    .innerJoin(appointments, eq(storeCreditTransactions.appointmentId, appointments.id))
    .where(and(
      eq(storeCreditTransactions.tenantId, appt.tenantId),
      eq(storeCreditTransactions.type, "appointment_deduction"),
      eq(storeCreditTransactions.note, PREPAID_GROOM_NOTE),
      eq(appointments.membershipId, membership.id),
      gte(appointments.scheduledStart, day.start),
      lt(appointments.scheduledStart, day.end),
    )).limit(1);

  const decision = prepaidDrawDecision({
    workflowState: appt.workflowState,
    membership,
    alreadyDrawnForAppointment: Boolean(drawnForAppointment),
    alreadyDrawnForVisit: Boolean(drawnForVisit),
  });
  if (!decision.draw) return null;

  const before = await loadPrepaidCreditPosition(db, appt.tenantId, appt.clientId);
  await db.insert(storeCreditTransactions).values({
    tenantId: appt.tenantId,
    clientId: appt.clientId,
    amount: (-decision.amountCents / 100).toFixed(2),
    type: "appointment_deduction",
    appointmentId: appt.id,
    note: PREPAID_GROOM_NOTE,
  });
  const after = await loadPrepaidCreditPosition(db, appt.tenantId, appt.clientId);

  const crossed = Boolean(before && after && crossedIntoLow(before.balanceCents, after.balanceCents, after.thresholdCents));
  if (crossed && after) await pushRunningLow(db, appt.tenantId, appt.clientId, after);
  return { appointmentId: appt.id, drawnCents: decision.amountCents, crossed };
}

/**
 * Tell the people who ring clients about money. The staff administrators
 * (Lauren and Andy), the same audience as the online-booking push, rather
 * than every phone in the salon: the push carries a client's balance.
 * Not awaited — a slow push service must not hold up the board.
 */
async function pushRunningLow(db: Db, tenantId: number, clientId: number, position: PrepaidCreditPosition) {
  const summary = prepaidCreditBanner(position);
  if (!summary) return;
  const [client] = await db.select({ firstName: clients.firstName, lastName: clients.lastName })
    .from(clients).where(and(eq(clients.id, clientId), eq(clients.tenantId, tenantId))).limit(1);
  const clientName = [client?.firstName, client?.lastName].filter(Boolean).join(" ") || null;
  const payload = prepaidCreditPush({ clientId, clientName, summary });
  for (const userId of STAFF_ADMINISTRATOR_USER_IDS) {
    void sendPushToUser(tenantId, userId, payload).catch((error) => {
      console.error("[prepaid] running-low push failed:", error instanceof Error ? error.message : error);
    });
  }
}
