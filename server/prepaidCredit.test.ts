import { describe, it, expect, vi, beforeEach } from "vitest";
import { getTableName } from "drizzle-orm";
import { PREPAID_GROOM_NOTE } from "../shared/prepaidMembership";

/**
 * The prepaid draw-down against a stand-in database: it takes one groom's
 * worth once per appointment, however many times the dog is marked
 * complete, and pushes only on the groom that crosses the line.
 *
 * The rules themselves are tested in shared/prepaidMembership.test.ts.
 * This proves server/prepaidCredit.ts asks them the right questions and
 * honours the answers — above all, that the idempotency check is made
 * against the ledger it writes to.
 */
const sendPushToUser = vi.fn(
  async (_tenantId: number, _userId: number, _payload: Record<string, unknown>) =>
    ({ sent: 1, pruned: 0, failed: 0 }),
);
vi.mock("./webPush", () => ({
  sendPushToUser: (...a: unknown[]) => sendPushToUser(...(a as Parameters<typeof sendPushToUser>)),
}));
vi.mock("./db", () => ({ getDb: async () => null }));

type LedgerRow = { clientId: number; amount: string; type: string; appointmentId: number | null; note: string | null };

/**
 * Just enough of Drizzle's builder for the queries prepaidCredit.ts makes.
 * WHERE clauses are not evaluated: answers come from the table queried and
 * the appointment last looked up, which is the shape of a draw-down.
 */
function fakeDb(opts: {
  appointments: Record<number, { id: number; tenantId: number; clientId: number; membershipId: number | null; workflowState: string; scheduledStart: Date }>;
  membership: Record<string, unknown>;
  ledger: LedgerRow[];
}) {
  let current: number | null = null;
  const db = {
    select(fields?: Record<string, unknown>) {
      let table = "";
      let joined = false;
      const builder = {
        from(t: Parameters<typeof getTableName>[0]) { table = getTableName(t); return builder; },
        innerJoin() { joined = true; return builder; },
        leftJoin() { return builder; },
        where() { return builder; },
        groupBy() { return builder; },
        limit() { return builder; },
        then(resolve: (rows: unknown[]) => unknown) { return Promise.resolve(answer()).then(resolve); },
      };
      const answer = (): unknown[] => {
        // The appointment being drawn. (The visit check joins appointments
        // FROM the ledger, so it never lands here.)
        if (table === "appointments") return current != null && opts.appointments[current] ? [opts.appointments[current]] : [];
        if (table === "memberships") return [opts.membership];
        if (table === "clients") return [{ firstName: "Test", lastName: "Client" }];
        if (table === "store_credit_transactions") {
          if (fields && "total" in fields) {
            const total = opts.ledger.reduce((sum, r) => sum + Number(r.amount), 0);
            return [{ total: total.toFixed(2) }];
          }
          const prepaidRows = opts.ledger.filter((r) => r.type === "appointment_deduction" && r.note === PREPAID_GROOM_NOTE);
          if (joined) {
            // Same plan, same day, a different dog of the household.
            const visit = opts.appointments[current!];
            return prepaidRows.filter((r) => {
              const other = r.appointmentId != null ? opts.appointments[r.appointmentId] : undefined;
              return other && other.id !== current && other.membershipId === visit.membershipId
                && other.scheduledStart.toDateString() === visit.scheduledStart.toDateString();
            }).map(() => ({ id: 1 }));
          }
          return prepaidRows.filter((r) => r.appointmentId === current).map(() => ({ id: 1 }));
        }
        return [];
      };
      return builder;
    },
    insert() {
      return {
        values: async (row: LedgerRow) => { opts.ledger.push(row); },
      };
    },
  };
  return {
    db: db as unknown as Parameters<typeof import("./prepaidCredit").drawDownPrepaidGrooms>[0],
    drawing: (id: number) => { current = id; },
  };
}

const membership = {
  id: 50, clientId: 7, status: "active", paymentGateway: "cash",
  pricePerCycle: "25.00", appointmentIntervalWeeks: 6, tier: "silver",
};
const day = new Date("2026-12-04T00:00:00Z");
const appt = (id: number, over: Record<string, unknown> = {}) => ({
  id, tenantId: 1, clientId: 7, membershipId: 50, workflowState: "complete", scheduledStart: day, ...over,
});

describe("prepaid draw-down on completion (Andy, 04/12/2026)", () => {
  beforeEach(() => { sendPushToUser.mockClear(); });

  it("takes one groom's worth, once, however many times the dog is completed", async () => {
    const { drawDownPrepaidGrooms } = await import("./prepaidCredit");
    const ledger: LedgerRow[] = [{ clientId: 7, amount: "600.00", type: "credit_added", appointmentId: null, note: null }];
    const { db, drawing } = fakeDb({ appointments: { 1: appt(1) }, membership, ledger });

    drawing(1);
    const first = await drawDownPrepaidGrooms(db, [1]);
    drawing(1);
    const second = await drawDownPrepaidGrooms(db, [1]);

    expect(first).toEqual([{ appointmentId: 1, drawnCents: 15000, crossed: false }]);
    expect(second).toEqual([]);
    const draws = ledger.filter((r) => r.note === PREPAID_GROOM_NOTE);
    expect(draws).toHaveLength(1);
    expect(draws[0]).toMatchObject({ amount: "-150.00", type: "appointment_deduction", appointmentId: 1 });
  });

  it("is not fooled by an extras payment taken from credit on the same booking", async () => {
    const { drawDownPrepaidGrooms } = await import("./prepaidCredit");
    const ledger: LedgerRow[] = [
      { clientId: 7, amount: "600.00", type: "credit_added", appointmentId: null, note: null },
      { clientId: 7, amount: "-20.00", type: "appointment_deduction", appointmentId: 1, note: "Paid from store credit" },
    ];
    const { db, drawing } = fakeDb({ appointments: { 1: appt(1) }, membership, ledger });
    drawing(1);
    expect(await drawDownPrepaidGrooms(db, [1])).toHaveLength(1);
  });

  it("draws one groom for two dogs on one plan groomed the same day", async () => {
    const { drawDownPrepaidGrooms } = await import("./prepaidCredit");
    const ledger: LedgerRow[] = [{ clientId: 7, amount: "600.00", type: "credit_added", appointmentId: null, note: null }];
    const { db, drawing } = fakeDb({ appointments: { 1: appt(1), 2: appt(2) }, membership, ledger });
    drawing(1);
    await drawDownPrepaidGrooms(db, [1]);
    drawing(2);
    expect(await drawDownPrepaidGrooms(db, [2])).toEqual([]);
    expect(ledger.filter((r) => r.note === PREPAID_GROOM_NOTE)).toHaveLength(1);
  });

  it("leaves a groom on an ordinary membership alone", async () => {
    const { drawDownPrepaidGrooms } = await import("./prepaidCredit");
    const ledger: LedgerRow[] = [{ clientId: 7, amount: "600.00", type: "credit_added", appointmentId: null, note: null }];
    const { db, drawing } = fakeDb({ appointments: { 1: appt(1) }, membership: { ...membership, paymentGateway: "stripe" }, ledger });
    drawing(1);
    expect(await drawDownPrepaidGrooms(db, [1])).toEqual([]);
    expect(ledger).toHaveLength(1);
  });

  it("pushes the owners once, on the groom that takes it under one groom cycle", async () => {
    const { drawDownPrepaidGrooms } = await import("./prepaidCredit");
    const ledger: LedgerRow[] = [{ clientId: 7, amount: "200.00", type: "credit_added", appointmentId: null, note: null }];
    const { db, drawing } = fakeDb({
      appointments: { 1: appt(1), 2: appt(2, { scheduledStart: new Date("2027-01-15T00:00:00Z") }) },
      membership,
      ledger,
    });
    drawing(1);
    const crossing = await drawDownPrepaidGrooms(db, [1]); // $200 -> $50
    expect(crossing[0]).toMatchObject({ crossed: true });
    expect(sendPushToUser).toHaveBeenCalled();
    const payload = sendPushToUser.mock.calls[0][2];
    expect(payload).toMatchObject({ kind: "prepaid-credit", url: "/clients/7" });
    expect(String(payload.body)).toContain("$50.00 left");

    sendPushToUser.mockClear();
    drawing(2);
    const after = await drawDownPrepaidGrooms(db, [2]); // $50 -> -$100: already low, no second push
    expect(after[0]).toMatchObject({ crossed: false });
    expect(sendPushToUser).not.toHaveBeenCalled();
  });
});
