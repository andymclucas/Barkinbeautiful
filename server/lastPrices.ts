/**
 * Each dog's last price per service, read from its own visits (Andy,
 * 01/12/2026: a regular non-member is quoted "their last price"). The rule
 * is shared/regularLastPrice.ts; this only fetches the rows it reads.
 */
import { and, desc, eq, inArray, lte } from "drizzle-orm";
import { appointmentAddOns, appointments } from "../drizzle/schema";
import { lastPricesByService } from "@shared/regularLastPrice";
import { addOnsTotal } from "@shared/appointmentAddOns";
import { groomPriceFromHandSetTotal } from "@shared/futurePriceCarry";
import { loadApprovedQuoteExtrasForAppointments, approvedQuoteExtrasTotal } from "./groomQuoteExtras";

export async function loadLastPrices(db: any, tenantId: number, petIds: readonly number[], now: Date = new Date()): Promise<Map<number, Record<string, string>>> {
  const ids = Array.from(new Set(petIds));
  if (ids.length === 0) return new Map();
  const rows = await db.select({
    id: appointments.id,
    billedTotalOverride: appointments.billedTotalOverride,
    membershipId: appointments.membershipId,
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

  /* Fix desk 0181: a price set by hand at checkout is what the dog was
     actually charged, so it is "their last price" — less that visit's
     extras, which are not part of the groom. Without this the next booking
     went on quoting the old $145 after Lauren had charged $110. A member's
     visit is left alone: its groom is $0 and quoteWithLastPrice ignores
     last prices for members anyway. */
  const handSet = rows.filter((r: any) => r.billedTotalOverride !== null && r.membershipId === null);
  if (handSet.length > 0) {
    const handSetIds = handSet.map((r: any) => r.id);
    const addOns = await db.select({
      appointmentId: appointmentAddOns.appointmentId,
      unitPrice: appointmentAddOns.unitPrice,
      quantity: appointmentAddOns.quantity,
      discountPercent: appointmentAddOns.discountPercent,
      discountAmount: appointmentAddOns.discountAmount,
    }).from(appointmentAddOns).where(inArray(appointmentAddOns.appointmentId, handSetIds));
    const extras = await loadApprovedQuoteExtrasForAppointments(db, handSetIds);
    for (const row of handSet as any[]) {
      const groom = groomPriceFromHandSetTotal({
        handSetTotal: Number(row.billedTotalOverride),
        addOnsTotal: Number(addOnsTotal(addOns.filter((a: any) => a.appointmentId === row.id))),
        approvedExtrasTotal: Number(approvedQuoteExtrasTotal(extras.filter((e: any) => e.appointmentId === row.id))),
      });
      if (groom !== null) row.price = groom.toFixed(2);
    }
  }
  return lastPricesByService(rows, now);
}
