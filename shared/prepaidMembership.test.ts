import { describe, expect, it } from "vitest";
import {
  prepaidGroomLine,
  PREPAID_PAYMENT_GATEWAY,
  crossedIntoLow,
  isPrepaidMembership,
  prepaidCreditBanner,
  prepaidCreditPosition,
  prepaidCreditShortLabel,
  prepaidDrawDecision,
  prepaidGroomValueCents,
  prepaidIntervalWeeks,
  prepaidNeedsContact,
} from "./prepaidMembership";

const plan = (over: Record<string, unknown> = {}) => ({
  paymentGateway: "cash",
  status: "active",
  pricePerCycle: "25.00",
  appointmentIntervalWeeks: 6,
  tier: "silver",
  ...over,
});

describe("which memberships are prepaid (Andy, 04/12/2026)", () => {
  it("is the cash gateway and nothing else", () => {
    expect(PREPAID_PAYMENT_GATEWAY).toBe("cash");
    expect(isPrepaidMembership({ paymentGateway: "cash" })).toBe(true);
    for (const g of ["stripe", "square", "other", null, undefined]) {
      expect(isPrepaidMembership({ paymentGateway: g })).toBe(false);
    }
    expect(isPrepaidMembership(null)).toBe(false);
  });
});

describe("what one prepaid groom is worth", () => {
  it("is the weekly rate times the weeks between grooms", () => {
    expect(prepaidGroomValueCents(plan())).toBe(15000);
    expect(prepaidGroomValueCents(plan({ pricePerCycle: "23.78" }))).toBe(14268);
  });

  it("falls back to the tier's cadence, then six weeks — never the billing cycle", () => {
    expect(prepaidIntervalWeeks(plan({ appointmentIntervalWeeks: null, tier: "bronze" }))).toBe(8);
    expect(prepaidIntervalWeeks(plan({ appointmentIntervalWeeks: 0, tier: "gold" }))).toBe(4);
    expect(prepaidIntervalWeeks({ pricePerCycle: "10", appointmentIntervalWeeks: null, tier: null })).toBe(6);
  });

  it("is nothing for a plan with no price", () => {
    expect(prepaidGroomValueCents(plan({ pricePerCycle: null }))).toBe(0);
    expect(prepaidGroomValueCents(plan({ pricePerCycle: "0.00" }))).toBe(0);
  });
});

describe("running low: under one groom cycle", () => {
  it("has nothing to say for a client with no active prepaid plan", () => {
    expect(prepaidCreditPosition({ balance: "10", memberships: [] })).toBeNull();
    expect(prepaidCreditPosition({ balance: "10", memberships: [plan({ paymentGateway: "stripe" })] })).toBeNull();
    expect(prepaidCreditPosition({ balance: "10", memberships: [plan({ status: "pending_payment" })] })).toBeNull();
  });

  it("is fine at exactly one groom and low a cent under it", () => {
    expect(prepaidCreditPosition({ balance: "150.00", memberships: [plan()] })?.state).toBe("ok");
    const low = prepaidCreditPosition({ balance: "149.99", memberships: [plan()] });
    expect(low?.state).toBe("running_low");
    expect(prepaidNeedsContact(low)).toBe(true);
  });

  it("counts a family visit: one groom from each active prepaid plan", () => {
    const family = [plan(), plan({ pricePerCycle: "20.00" })]; // $150 + $120
    expect(prepaidCreditPosition({ balance: "270.00", memberships: family })?.state).toBe("ok");
    const low = prepaidCreditPosition({ balance: "269.99", memberships: family });
    expect(low).toMatchObject({ state: "running_low", thresholdCents: 27000, plans: 2, groomsLeft: 1 });
  });

  it("is used up at zero or below", () => {
    expect(prepaidCreditPosition({ balance: "0", memberships: [plan()] })?.state).toBe("used_up");
    expect(prepaidCreditPosition({ balance: "-12.50", memberships: [plan()] })?.state).toBe("used_up");
    expect(prepaidCreditPosition({ balance: null, memberships: [plan()] })?.state).toBe("used_up");
  });

  it("raises the push only on the groom that crosses the line", () => {
    expect(crossedIntoLow(30000, 15000, 15000)).toBe(false); // still exactly one left
    expect(crossedIntoLow(15000, 0, 15000)).toBe(true);
    expect(crossedIntoLow(16000, 14999, 15000)).toBe(true);
    expect(crossedIntoLow(14999, 0, 15000)).toBe(false); // already low: no second push
  });
});

describe("drawing down a groom", () => {
  const base = { workflowState: "complete", membership: plan(), alreadyDrawnForAppointment: false, alreadyDrawnForVisit: false };

  it("takes one groom's worth when a covered prepaid groom completes", () => {
    expect(prepaidDrawDecision(base)).toEqual({ draw: true, amountCents: 15000 });
  });

  it("never takes it twice for one appointment, or twice for one visit on one plan", () => {
    expect(prepaidDrawDecision({ ...base, alreadyDrawnForAppointment: true })).toEqual({ draw: false, reason: "already_drawn" });
    expect(prepaidDrawDecision({ ...base, alreadyDrawnForVisit: true })).toEqual({ draw: false, reason: "same_visit" });
  });

  it("leaves everything else alone", () => {
    expect(prepaidDrawDecision({ ...base, workflowState: "ready" })).toMatchObject({ draw: false, reason: "not_complete" });
    expect(prepaidDrawDecision({ ...base, membership: null })).toMatchObject({ draw: false, reason: "not_covered" });
    expect(prepaidDrawDecision({ ...base, membership: plan({ paymentGateway: "stripe" }) })).toMatchObject({ draw: false, reason: "not_prepaid" });
    expect(prepaidDrawDecision({ ...base, membership: plan({ status: "cancelled" }) })).toMatchObject({ draw: false, reason: "not_active" });
    expect(prepaidDrawDecision({ ...base, membership: plan({ pricePerCycle: "0" }) })).toMatchObject({ draw: false, reason: "no_value" });
  });
});

describe("what staff read", () => {
  it("says nothing while there is enough", () => {
    const ok = prepaidCreditPosition({ balance: "600", memberships: [plan()] });
    expect(prepaidCreditBanner(ok)).toBeNull();
    expect(prepaidCreditShortLabel(ok)).toBeNull();
    expect(prepaidCreditBanner(null)).toBeNull();
  });

  it("says how much is left and roughly how many grooms it pays for", () => {
    const family = [plan(), plan()];
    expect(prepaidCreditBanner(prepaidCreditPosition({ balance: "200", memberships: family })))
      .toBe("Prepaid credit running low: $200.00 left — enough for about 1 groom");
    expect(prepaidCreditBanner(prepaidCreditPosition({ balance: "40", memberships: [plan()] })))
      .toBe("Prepaid credit running low: $40.00 left — not enough for another full groom");
    expect(prepaidCreditShortLabel(prepaidCreditPosition({ balance: "40", memberships: [plan()] })))
      .toBe("Prepaid low: $40.00 left");
  });

  it("says used up, and what is owing when it went under", () => {
    expect(prepaidCreditBanner(prepaidCreditPosition({ balance: "0", memberships: [plan()] }))).toBe("Prepaid credit used up");
    expect(prepaidCreditBanner(prepaidCreditPosition({ balance: "-30", memberships: [plan()] })))
      .toBe("Prepaid credit used up: $30.00 over");
    expect(prepaidCreditShortLabel(prepaidCreditPosition({ balance: "0", memberships: [plan()] }))).toBe("Prepaid used up");
  });
});

describe("prepaidGroomLine (ticket 0164)", () => {
  it("says the groom was taken from credit once it has been drawn", () => {
    expect(prepaidGroomLine({ groomCents: 12000, drawnCents: 12000, coveredByVisit: false, balanceCents: 104000 }))
      .toBe("Prepaid groom: $120.00 taken from credit · $1040.00 left");
  });
  it("says it will come out of credit before the dog is complete", () => {
    expect(prepaidGroomLine({ groomCents: 12000, drawnCents: 0, coveredByVisit: false, balanceCents: 104000 }))
      .toBe("Prepaid groom: $120.00 comes out of credit when the dog is marked complete · $1040.00 in credit now");
  });
  it("says a second dog on the same plan and day is covered by the visit", () => {
    expect(prepaidGroomLine({ groomCents: 12000, drawnCents: 0, coveredByVisit: true, balanceCents: 92000 }))
      .toBe("Prepaid groom: covered by today's visit on the same plan · $920.00 left");
  });
  it("says nothing without a prepaid groom", () => {
    expect(prepaidGroomLine(null)).toBeNull();
    expect(prepaidGroomLine({ groomCents: 0, drawnCents: 0, coveredByVisit: false, balanceCents: 5000 })).toBeNull();
  });
});
