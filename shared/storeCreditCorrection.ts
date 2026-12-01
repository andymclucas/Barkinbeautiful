/**
 * Correcting a store credit entry somebody typed wrong.
 *
 * Andy, 01/12/2026: "Add in an edit button for store credit. Lauren entered
 * the incorrect amount." Store credit is a ledger: the balance is the sum
 * of its rows, and a row is a record of what happened, so an edit does not
 * rewrite the original. It adds an adjustment for the difference, tagged
 * with the entry it corrects, and the history shows both. A second edit is
 * worked out from the corrected figure, not the first one.
 */

export type CreditRow = { id: number; type: string; amount: string | number; note?: string | null };

/** The tag on every correction, so the entry it belongs to can be found again. */
export function correctionTag(creditId: number): string {
  return `Correction to credit #${creditId}:`;
}

const cents = (v: string | number) => Math.round(Number(v) * 100);
const money = (c: number) => `$${(c / 100).toFixed(2)}`;

/** What a credit entry stands at now: its own amount plus its corrections. */
export function correctedCreditAmount(credit: CreditRow, ledger: readonly CreditRow[]): number {
  const tag = correctionTag(credit.id);
  const corrections = ledger.filter((r) => r.type === "adjustment" && String(r.note ?? "").startsWith(tag));
  return (cents(credit.amount) + corrections.reduce((sum, r) => sum + cents(r.amount), 0)) / 100;
}

export type CorrectionPlan =
  | { ok: true; amount: string; note: string; from: number; to: number }
  | { ok: false; message: string };

/**
 * The adjustment that brings a credit entry to the right amount, or why it
 * cannot. Only "credit added" entries can be edited: a deduction against an
 * appointment is the system's own arithmetic, and a refund is money out.
 */
export function planCreditCorrection(input: {
  credit: CreditRow;
  ledger: readonly CreditRow[];
  newAmount: string;
  reason?: string | null;
}): CorrectionPlan {
  if (input.credit.type !== "credit_added") return { ok: false, message: "Only credit that was added can be corrected." };
  const target = Number(String(input.newAmount).replace(/[$,\s]/g, ""));
  if (!Number.isFinite(target) || target <= 0) return { ok: false, message: "Enter the right amount, more than $0." };
  const fromC = cents(correctedCreditAmount(input.credit, input.ledger));
  const toC = Math.round(target * 100);
  if (toC === fromC) return { ok: false, message: "That is already the amount." };
  const reason = String(input.reason ?? "").trim();
  return {
    ok: true,
    amount: ((toC - fromC) / 100).toFixed(2),
    note: `${correctionTag(input.credit.id)} was ${money(fromC)}, now ${money(toC)}${reason ? ` (${reason})` : ""}`,
    from: fromC / 100,
    to: toC / 100,
  };
}
