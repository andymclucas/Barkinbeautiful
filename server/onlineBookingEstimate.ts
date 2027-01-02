import { and, eq } from "drizzle-orm";
import { pricingServices } from "../drizzle/schema";
import { getDb } from "./db";
import { estimateOnlineBookingPrice } from "@shared/onlineBookingPrice";
import type { DogSizeBand } from "@shared/dogSizeBand";

/**
 * The estimate for an online booking, from the salon's OWN catalogue.
 *
 * Andy's standing rule: "Only use pricing from Pricing & Services
 * section in Groomigo." So this reads `pricing_services` and nothing
 * else — no hardcoded ladder, no MoeGo lookup, no arithmetic on a band.
 *
 * Returns null whenever the catalogue has no row for that service and
 * size. A null is stored as a null price and the client is shown no
 * figure, which is the honest outcome: an invented number becomes a
 * figure somebody was quoted.
 *
 * Moved out of server/routers.ts for ticket 0201, so the deposit can be
 * decided on approval (server/onlineBookingDeposit.ts) from the same
 * estimate the booking page showed.
 */
export async function estimateOnlineBookingPriceFor(input: { tenantId: number; serviceType: string; weightKg?: number; sizeBand?: DogSizeBand | null; membershipTier?: string | null }) {
  const db = await getDb();
  if (!db) return null;
  try {
    const catalogue = await db.select({
      id: pricingServices.id,
      name: pricingServices.name,
      legacyServiceType: pricingServices.legacyServiceType,
      weightBand: pricingServices.weightBand,
      priceMode: pricingServices.priceMode,
      priceAud: pricingServices.priceAud,
      sortOrder: pricingServices.sortOrder,
    }).from(pricingServices).where(and(
      eq(pricingServices.tenantId, input.tenantId),
      eq(pricingServices.catalogueType, "service"),
      eq(pricingServices.isActive, true),
    ));
    return estimateOnlineBookingPrice({
      serviceType: input.serviceType,
      weightKg: input.weightKg,
      sizeBand: input.sizeBand,
      catalogue,
      membershipTier: input.membershipTier,
    });
  } catch (err) {
    // A pricing failure must not lose the booking. No price is recoverable
    // by a staff member in ten seconds; a refused booking is not.
    console.error("[online-booking] could not price the booking", err);
    return null;
  }
}

/** The top of the range when the estimate has no single figure, else null. */
export function rangeHighOf(estimate: Awaited<ReturnType<typeof estimateOnlineBookingPriceFor>>): string | null {
  return estimate && !estimate.known && estimate.range ? estimate.range.high : null;
}
