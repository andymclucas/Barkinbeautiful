/**
 * Which price-list rate a dog that is NOT on a membership pays, from how
 * often it comes.
 *
 * Andy, 04/12/2026: "Pull all pricing from the pricing and services section
 * for all appts", choosing "by how often they come" — Lauren's own rule the
 * same morning: "6 weekly price, 8 weekly and over / casual booking", and
 * MoeGo's service names ("Diamond - Gold (up to 6wks)", "Bronze (8wks)",
 * "Casual / NEW customer").
 *
 *   every 6 weeks or less  -> "vip"
 *   every 7 to 8 weeks     -> "regular"
 *   longer, or no other visit to measure against -> "new"
 *
 * Members are not decided here: their membership tier sets their rate
 * (groomPricing.clientPriceTier) and a covered groom is $0.
 */
import { groomPriceOptions, pickDefaultPriceOption, type PriceCatalogueItem, type PriceTier } from "./groomPricing";
import type { DogSizeBand } from "./dogSizeBand";

const DAY_MS = 86_400_000;

/**
 * Weeks between this visit and the dog's nearest other visit: the one before
 * if there is one, otherwise the one after. Null when the dog has no other
 * visit at all. Rounded to whole weeks, as bookings are made in weeks.
 */
export function cadenceWeeks(thisStart: Date | string, otherStarts: ReadonlyArray<Date | string>): number | null {
  const at = new Date(thisStart).getTime();
  let before: number | null = null;
  let after: number | null = null;
  for (const o of otherStarts) {
    const t = new Date(o).getTime();
    if (!Number.isFinite(t)) continue;
    const days = Math.round((t - at) / DAY_MS);
    if (days === 0) continue; // the same visit, or a sibling booked that day
    if (days < 0 && (before === null || days > before)) before = days;
    if (days > 0 && (after === null || days < after)) after = days;
  }
  const gap = before !== null ? -before : after;
  return gap === null ? null : Math.round(gap / 7);
}

export function tierFromCadence(weeks: number | null): PriceTier {
  if (weeks === null) return "new";
  if (weeks <= 6) return "vip";
  if (weeks <= 8) return "regular";
  return "new";
}

/**
 * Visits of the same kind, for measuring how often a dog comes: a
 * fortnightly bath between six-weekly grooms must not make the groom read
 * as fortnightly. Classic and styled grooms count together (a dog that
 * alternates cuts still comes every N weeks); tidies, baths and de-sheds
 * each count on their own.
 */
export function cadenceKind(serviceType: string): string {
  return serviceType === "classic_groom" || serviceType === "styled_groom" ? "groom" : serviceType;
}

/**
 * Every price the list offers for this dog, service and rate. More than one
 * is real (a small tidy is $100 long hair or $88 short), so a booking
 * already on any of them is already right and is left alone.
 */
export function cataloguePricesFor(input: { serviceType: string; sizeBand: DogSizeBand | null; tier: PriceTier; catalogue: readonly PriceCatalogueItem[] }): number[] {
  if (!input.sizeBand) return [];
  return groomPriceOptions({ serviceType: input.serviceType, sizeBand: input.sizeBand, catalogue: input.catalogue })
    .filter((o) => !o.requiresManualPrice && o.priceAud !== null && (o.tier === input.tier || o.tier === null))
    .map((o) => Number(o.priceAud));
}

export type CataloguePrice =
  | { ok: true; priceAud: string; optionId: number; optionName: string }
  | { ok: false; reason: string };

/** The price-list figure for this dog, service and rate, or why there is none. */
export function cataloguePriceFor(input: {
  serviceType: string;
  sizeBand: DogSizeBand | null;
  tier: PriceTier;
  catalogue: readonly PriceCatalogueItem[];
}): CataloguePrice {
  if (!input.sizeBand) return { ok: false, reason: "no size on file" };
  const options = groomPriceOptions({ serviceType: input.serviceType, sizeBand: input.sizeBand, catalogue: input.catalogue });
  if (options.length === 0) return { ok: false, reason: "no price-list row for this service and size" };
  const pick = pickDefaultPriceOption(options, input.tier);
  if (!pick) return { ok: false, reason: `no ${input.tier} price for this service and size` };
  if (pick.requiresManualPrice || pick.priceAud === null) return { ok: false, reason: "price list says quote on the day" };
  return { ok: true, priceAud: Number(pick.priceAud).toFixed(2), optionId: pick.id, optionName: pick.name };
}
