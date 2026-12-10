/**
 * Who may touch which appointment.
 *
 * These guards live here rather than inside routers.ts because a second
 * router file (payments) now needs them, and a security check that exists in
 * two copies is a security check that will drift. `operationalProcedure` only
 * establishes that the caller is signed in - restricted `staff` accounts pass
 * it - so anything reached that way has to ask these before touching a row.
 *
 * An admin gets null back: there is no salon staff profile to scope them to.
 * Admins are NOT allowed across tenants. The appointment and pet guards take
 * the request context and compare the row's salon with the salon the caller
 * is acting in, for admins as well as staff. Before 10/12/2026 they returned
 * early for admins, and every self-signed-up salon owner is an admin, so the
 * owner of any trial salon could act on Barkin' Beautiful's appointments by
 * id. Anyone who is neither admin nor approved staff is rejected.
 */
import { eq } from "drizzle-orm";
import { appointments, pets, staff } from "../drizzle/schema";
import { platformAccess, isApprovedStaffProfile, canCreateFamilyLinks } from "@shared/staffAccessRules";

type Caller = { id: number; role: string };
/** The request context, or enough of it: who is calling and which salon they are acting in. */
export type CallerContext = { user: Caller; tenantId?: number | null };

/**
 * The salon an administrator is acting in. An admin with none is refused,
 * not waved through: with no salon there is nothing to scope the row to.
 */
function adminTenant(caller: CallerContext): number {
  if (typeof caller.tenantId !== "number") throw new Error("Your account is not linked to a salon");
  return caller.tenantId;
}

export async function requireApprovedStaffTenant(db: any, user: { id: number; role: string }) {
  const access = platformAccess(user.role);
  if (access.kind === "unrestricted") return null;
  if (access.kind === "denied") throw new Error(access.reason);
  const [portalStaff] = await db.select({ id: staff.id, tenantId: staff.tenantId, role: staff.role, portalStatus: staff.portalStatus })
    .from(staff).where(eq(staff.userId, user.id)).limit(1);
  if (!portalStaff || !isApprovedStaffProfile(portalStaff.portalStatus)) {
    throw new Error("Your staff access is awaiting administrator approval");
  }
  return portalStaff;
}

export async function requireApprovedFamilyLinkStaff(db: any, user: { id: number; role: string }) {
  const portalStaff = await requireApprovedStaffTenant(db, user);
  if (!portalStaff) return null;
  if (!canCreateFamilyLinks(portalStaff.role)) {
    throw new Error("Only approved Groomers and Bathers can create family links from Workflow");
  }
  return portalStaff;
}

export async function requireApprovedStaffAppointmentAccess(db: any, caller: CallerContext, appointmentId: number, expectedPetId?: number) {
  const portalStaff = await requireApprovedStaffTenant(db, caller.user);
  const tenantId = portalStaff ? portalStaff.tenantId : adminTenant(caller);
  const [appointment] = await db.select({ id: appointments.id, tenantId: appointments.tenantId, petId: appointments.petId })
    .from(appointments).where(eq(appointments.id, appointmentId)).limit(1);
  if (!appointment || appointment.tenantId !== tenantId || (expectedPetId !== undefined && appointment.petId !== expectedPetId)) {
    throw new Error(portalStaff ? "This appointment is not available to your salon staff profile" : "This appointment is not in your salon");
  }
  return portalStaff;
}

export async function requireApprovedStaffPetAccess(db: any, caller: CallerContext, petId: number) {
  const portalStaff = await requireApprovedStaffTenant(db, caller.user);
  const tenantId = portalStaff ? portalStaff.tenantId : adminTenant(caller);
  const [pet] = await db.select({ id: pets.id, tenantId: pets.tenantId }).from(pets).where(eq(pets.id, petId)).limit(1);
  if (!pet || pet.tenantId !== tenantId) {
    throw new Error(portalStaff ? "This pet is not available to your salon staff profile" : "This pet is not in your salon");
  }
  return portalStaff;
}

/**
 * Who may block out whose calendar.
 *
 * Staff can now record their own leave from the Staff page, which means
 * this runs on `operationalProcedure` and restricted staff accounts reach
 * it. A groomer marking herself on leave is the point; a groomer marking
 * ANOTHER groomer on leave is not, and would silently take that person's
 * day out of the booking diary now that blockouts actually stop bookings.
 *
 * Owners and admins are unrestricted, which is how it has always worked
 * and is what the Calendar's own blockout dialog relies on.
 */
export async function assertCanManageBlockout(
  db: any,
  user: { id: number; role: string },
  tenantId: number,
  staffId: number,
) {
  const portalStaff = await requireApprovedStaffTenant(db, user);
  if (!portalStaff) return; // admin — may manage anyone's

  if (portalStaff.tenantId !== tenantId) {
    throw new Error("This calendar is not available to your salon staff profile");
  }
  if (portalStaff.id !== staffId) {
    throw new Error("You can only block out your own calendar");
  }
}
