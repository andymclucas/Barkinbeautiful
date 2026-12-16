/**
 * The database half of shared/memberLineDiscount: is the client on this
 * booking a member right now? Every path that adds a retail or daycare
 * line asks this once and spreads the answer into its insert.
 */
import { and, eq } from "drizzle-orm";
import { appointments, memberships } from "../drizzle/schema";
import { isActiveMembership } from "../shared/clientListFacts";
import { memberLineDiscount, type MemberLineDiscountColumns } from "../shared/memberLineDiscount";

export async function clientIsMemberForAppointment(db: any, tenantId: number, appointmentId: number): Promise<boolean> {
  const [appt] = await db.select({ clientId: appointments.clientId })
    .from(appointments)
    .where(and(eq(appointments.id, appointmentId), eq(appointments.tenantId, tenantId)))
    .limit(1);
  if (!appt?.clientId) return false;
  const rows = await db.select({ status: memberships.status })
    .from(memberships)
    .where(and(eq(memberships.tenantId, tenantId), eq(memberships.clientId, appt.clientId)));
  return rows.some((row: { status: string | null }) => isActiveMembership(row.status));
}

/** Discount columns for a new line on this booking, or {} for none. */
export async function memberDiscountForNewLine(
  db: any,
  tenantId: number,
  appointmentId: number,
  line: { retailProductId?: number | null; name?: string | null; unitPrice?: string | number | null },
): Promise<MemberLineDiscountColumns | Record<string, never>> {
  const clientIsMember = await clientIsMemberForAppointment(db, tenantId, appointmentId);
  return memberLineDiscount({ clientIsMember, line }) ?? {};
}
