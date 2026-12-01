/**
 * Each dog's last price per service, read from its own visits (Andy,
 * 01/12/2026: a regular non-member is quoted "their last price"). The rule
 * is shared/regularLastPrice.ts; this only fetches the rows it reads.
 */
import { and, desc, eq, inArray, lte } from "drizzle-orm";
import { appointments } from "../drizzle/schema";
import { lastPricesByService } from "@shared/regularLastPrice";

export async function loadLastPrices(db: any, tenantId: number, petIds: readonly number[], now: Date = new Date()): Promise<Map<number, Record<string, string>>> {
  const ids = Array.from(new Set(petIds));
  if (ids.length === 0) return new Map();
  const rows = await db.select({
    petId: appointments.petId,
    serviceType: appointments.serviceType,
    price: appointments.price,
    scheduledStart: appointments.scheduledStart,
    status: appointments.status,
    workflowState: appointments.workflowState,
  })
    .from(appointments)
    .where(and(
      eq(appointments.tenantId, tenantId),
      inArray(appointments.petId, ids),
      lte(appointments.scheduledStart, now),
    ))
    .orderBy(desc(appointments.scheduledStart))
    .limit(200 * ids.length);
  return lastPricesByService(rows, now);
}
