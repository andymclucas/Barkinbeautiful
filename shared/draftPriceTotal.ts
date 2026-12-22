/**
 * The estimated total while somebody is changing prices in Edit
 * appointment, before Save (Andy, 22/12/2026: "When changing the pricing,
 * update the estimated total live").
 *
 * The footer's total comes from the server and holds the SAVED prices,
 * with extras, shop items and discounts already in it. What has changed on
 * screen is only the groom price of one or more dogs, so the live figure is
 * the saved total moved by the difference between each dog's typed price
 * and its saved one. Everything else in the total stays as the server
 * worked it out.
 */
export type DraftPrice = {
  /** The dog's groom price as saved, as the API returns it. */
  saved: string | number | null | undefined;
  /** What the box holds now; undefined when it has not been touched. */
  draft: string | number | null | undefined;
};

function money(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) return 0;
  if (typeof value === "string" && value.trim() === "") return 0;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * How far the typed prices move the total, in dollars. A cleared box
 * counts as $0. A box holding something that is not a number yet (a lone
 * "." while typing) moves nothing, so the total does not flicker.
 */
export function draftPriceDelta(rows: readonly DraftPrice[]): number {
  let cents = 0;
  for (const row of rows) {
    if (row.draft === undefined) continue;
    const draft = money(row.draft);
    const saved = money(row.saved);
    if (draft === null || saved === null) continue;
    cents += Math.round(draft * 100) - Math.round(saved * 100);
  }
  return cents / 100;
}
