import { describe, expect, it } from "vitest";
import { correctedCreditAmount, planCreditCorrection } from "./storeCreditCorrection";

const credit = { id: 5, type: "credit_added", amount: "2970.00", note: "full year pre pay" };

describe("planCreditCorrection", () => {
  it("adds the difference as an adjustment tagged to the entry", () => {
    const plan = planCreditCorrection({ credit, ledger: [credit], newAmount: "2972" });
    expect(plan).toEqual({ ok: true, amount: "2.00", note: "Correction to credit #5: was $2970.00, now $2972.00", from: 2970, to: 2972 });
  });

  it("takes money off when the amount was too high", () => {
    const plan = planCreditCorrection({ credit, ledger: [credit], newAmount: "$2,900.50", reason: "typo" });
    expect(plan).toMatchObject({ ok: true, amount: "-69.50" });
    expect(plan.ok && plan.note).toBe("Correction to credit #5: was $2970.00, now $2900.50 (typo)");
  });

  it("works a second edit out from the corrected amount", () => {
    const first = { id: 9, type: "adjustment", amount: "2.00", note: "Correction to credit #5: was $2970.00, now $2972.00" };
    expect(correctedCreditAmount(credit, [credit, first])).toBe(2972);
    expect(planCreditCorrection({ credit, ledger: [credit, first], newAmount: "2980" })).toMatchObject({ ok: true, amount: "8.00", from: 2972 });
  });

  it("ignores other adjustments", () => {
    const other = { id: 10, type: "adjustment", amount: "-50.00", note: "Goodwill" };
    expect(correctedCreditAmount(credit, [credit, other])).toBe(2970);
  });

  it("refuses the same amount, nothing, or a non-credit row", () => {
    expect(planCreditCorrection({ credit, ledger: [credit], newAmount: "2970.00" })).toEqual({ ok: false, message: "That is already the amount." });
    expect(planCreditCorrection({ credit, ledger: [credit], newAmount: "" }).ok).toBe(false);
    expect(planCreditCorrection({ credit, ledger: [credit], newAmount: "-10" }).ok).toBe(false);
    expect(planCreditCorrection({ credit, ledger: [credit], newAmount: "abc" }).ok).toBe(false);
    expect(planCreditCorrection({ credit: { ...credit, type: "appointment_deduction" }, ledger: [], newAmount: "10" }).ok).toBe(false);
  });

  it("corrects an entry to $0, cancelling it in the history", () => {
    const entry = { id: 7, type: "credit_added", amount: "550.00", note: null };
    const plan = planCreditCorrection({ credit: entry, ledger: [entry], newAmount: "0.00", reason: "Refund as double payment" });
    expect(plan).toEqual({ ok: true, amount: "-550.00", note: "Correction to credit #7: was $550.00, now $0.00 (Refund as double payment)", from: 550, to: 0 });
    const done = { id: 8, type: "adjustment", amount: "-550.00", note: plan.ok ? plan.note : "" };
    expect(correctedCreditAmount(entry, [entry, done])).toBe(0);
    expect(planCreditCorrection({ credit: entry, ledger: [entry, done], newAmount: "0" })).toEqual({ ok: false, message: "That is already the amount." });
  });
});
