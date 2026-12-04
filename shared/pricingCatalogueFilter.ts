/**
 * Telling classic from styled grooms at a glance on Pricing & Services, and
 * narrowing the list by cut and client tier.
 *
 * Andy, 04/12/2026: "Give the styled vs classic different coloured dots in
 * the services (pricing menu) so they are easy to differentiate. Make
 * classic grooms as green and styled as purple. Also add a filter to be able
 * to sort into classic vs styled and new vs VIP (existing)".
 */
import { tierFromCatalogueName, type PriceTier } from "./groomPricing";

export type GroomCut = "classic" | "styled";

/** Classic or styled, from the stored service type first, then the name. */
export function groomCutOf(row: { name: string; legacyServiceType?: string | null }): GroomCut | null {
  if (row.legacyServiceType === "classic_groom") return "classic";
  if (row.legacyServiceType === "styled_groom") return "styled";
  const name = row.name.toLowerCase();
  if (/\(styled\)|\bstyled groom\b|\bstyle full groom\b/.test(name)) return "styled";
  if (/\(classic\)|\bclassic groom\b/.test(name)) return "classic";
  return null;
}

export type CatalogueFilter = { cut: GroomCut | "all"; tier: PriceTier | "all" };

/** Rows matching the chosen cut and tier. "all" keeps everything on that axis. */
export function filterCatalogue<T extends { name: string; legacyServiceType?: string | null }>(rows: readonly T[], filter: CatalogueFilter): T[] {
  return rows.filter((row) =>
    (filter.cut === "all" || groomCutOf(row) === filter.cut) &&
    (filter.tier === "all" || tierFromCatalogueName(row.name) === filter.tier),
  );
}
