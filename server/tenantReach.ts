/**
 * May this signed-in caller see a row that belongs to `tenantId`?
 *
 * For the plain Express routes (images, exports) that sit outside tRPC and
 * so never get a `ctx.tenantId`. Logging in is not enough on its own:
 * anyone can create a salon at /signup and come away holding an `admin`
 * session for it, so "authenticated" means "any stranger, five minutes
 * from now". Every route that serves a row by a numeric id has to ask
 * this as well.
 *
 * - Restricted staff reach only the salon on their approved staff profile.
 * - Admins reach the salons `accessibleSalons` lists for them, which is
 *   their own plus any explicit salon_access grant. Being an admin of
 *   one salon is not being an admin of every salon.
 * - Anyone else (role "user", an unapproved or revoked profile) reaches
 *   nothing.
 */
import type { User } from "../drizzle/schema";
import { accessibleSalons } from "./_core/context";
import { requireApprovedStaffTenant } from "./staffAccess";

export async function callerCanReachTenant(
  db: unknown,
  user: User,
  tenantId: number | null | undefined,
): Promise<boolean> {
  if (typeof tenantId !== "number") return false;
  let portalStaff: { tenantId: number } | null;
  try {
    portalStaff = await requireApprovedStaffTenant(db, user);
  } catch {
    return false;
  }
  if (portalStaff) return portalStaff.tenantId === tenantId;
  return (await accessibleSalons(user)).includes(tenantId);
}
