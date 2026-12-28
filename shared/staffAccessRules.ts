/**
 * Who among the salon's own people may do what.
 *
 * The guards in server/staffAccess.ts take a database handle, so they
 * cannot be unit-tested without mocking one — which is why the decisions
 * inside them were "tested" by grepping routers.ts for the literal
 * `portalStaff.role !== "groomer" && portalStaff.role !== "bather"`. That
 * assertion did not even know which file it had found: the test
 * concatenated routers.ts and staffAccess.ts and searched the pair.
 *
 * The decisions are pure. They live here; the guards keep the queries.
 *
 * Two role systems meet here and must not be conflated (CLAUDE.md §5):
 * `users.role` is platform level — user | admin | staff — and
 * `staff.role` is salon level — owner | groomer | bather | receptionist |
 * manager. A `users.role` of "staff" is the RESTRICTED account; six of the
 * eight real users are "admin" and bypass all of this.
 */

/** What a platform-level role means before any lookup. */
export type PlatformAccess =
  /** Unrestricted: no salon profile is consulted. */
  | { kind: "unrestricted" }
  /** Not salon staff at all — a client portal user, say. */
  | { kind: "denied"; reason: string }
  /** A restricted staff account; their salon profile decides the rest. */
  | { kind: "check_profile" };

export function platformAccess(role: string | null | undefined): PlatformAccess {
  if (role === "admin") return { kind: "unrestricted" };
  if (role !== "staff") {
    return { kind: "denied", reason: "Only approved staff can access salon operations" };
  }
  return { kind: "check_profile" };
}

/**
 * A staff profile is usable only once an administrator has approved it.
 *
 * "invited" and "awaiting_approval" are people who exist but have not been
 * let in yet; "revoked" is someone who has been let out again. Treating
 * any of them as approved would hand the salon floor to somebody nobody
 * admitted.
 */
export const APPROVED_PORTAL_STATUS = "approved";

export function isApprovedStaffProfile(portalStatus: string | null | undefined): boolean {
  return portalStatus === APPROVED_PORTAL_STATUS;
}

export const ACCESS_REVOKED_MESSAGE = "Your access to this salon has been revoked. Please contact the salon owner.";

/**
 * May this account use the system AT ALL, given its staff profiles?
 *
 * Checked on every request (sdk.authenticateRequest) and at login, so
 * revoking a person takes effect on their very next click — not when a
 * year-old session cookie happens to run out.
 *
 * Why this has to exist: groomers are given `users.role = "admin"` when
 * they accept an invitation (Lauren asked for groomers to have her level
 * of access). Revoking or removing them only ever changed the STAFF row,
 * and nothing an admin does looks at the staff row, so a dismissed groomer
 * kept full access through their existing session and could sign in again.
 *
 * - Lauren and Andy (canAdministerStaff) are never refused here: locking
 *   the owner out of her own salon is the one mistake with no recovery.
 * - A restricted `staff` account needs an approved profile, as login has
 *   always required. With none it can do nothing, so it is signed out.
 * - An `admin` with staff profiles is refused when NONE is approved and
 *   at least one has been through the invitation process without being
 *   approved — invited, awaiting approval, or revoked. A "not_invited"
 *   row is ignored: that is an owner row from before invitations existed
 *   (Lauren's, checked against production 28/12/2026, when every other
 *   staff login was approved — so this refused nobody on the day it
 *   shipped).
 * - An admin with no staff profile (a platform account) is unaffected.
 */
export function accountAccessFromStaffProfiles(input: {
  role: string | null | undefined;
  isStaffAdministrator: boolean;
  profileStatuses: ReadonlyArray<string | null | undefined>;
}): { allowed: true } | { allowed: false; reason: string } {
  if (input.isStaffAdministrator) return { allowed: true };
  const approved = input.profileStatuses.some(isApprovedStaffProfile);
  if (input.role === "staff") {
    return approved ? { allowed: true } : { allowed: false, reason: "Your account is set up and awaiting administrator approval." };
  }
  if (input.role === "admin" && input.profileStatuses.length > 0 && !approved) {
    if (input.profileStatuses.includes("revoked")) return { allowed: false, reason: ACCESS_REVOKED_MESSAGE };
    if (input.profileStatuses.some((s) => s === "invited" || s === "awaiting_approval")) {
      return { allowed: false, reason: "Your account is set up and awaiting administrator approval." };
    }
  }
  return { allowed: true };
}

/**
 * Who may link dogs into a family group from the Workflow board.
 *
 * Deliberately the people on the floor. A receptionist or manager is not
 * standing over the dogs working out that these two came in together, and
 * a family link changes how a booking is grouped and billed.
 */
export const FAMILY_LINK_SALON_ROLES: readonly string[] = ["groomer", "bather"];

export function canCreateFamilyLinks(salonRole: string | null | undefined): boolean {
  return FAMILY_LINK_SALON_ROLES.includes((salonRole ?? "").trim());
}

/**
 * Whether a restricted staff member may touch a row from this salon.
 *
 * Trivial, and stated anyway: it is the single comparison that keeps one
 * salon's staff out of another's appointments, and it was previously only
 * ever asserted by finding the text `requireApprovedStaffTenant` somewhere
 * in a file — which it appears in 24 times.
 */
export function ownsTenantRow(
  rowTenantId: number | null | undefined,
  staffTenantId: number | null | undefined,
): boolean {
  return (
    typeof rowTenantId === "number" &&
    typeof staffTenantId === "number" &&
    rowTenantId === staffTenantId
  );
}

/**
 * The login role an APPROVED staff profile carries.
 *
 * Lauren asked for every groomer to have her level of access — full
 * navigation and admin actions — while bathers and everyone else keep the
 * restricted staff view. One function so the two places that grant access
 * agree: approving an invitation, and restoring access that was revoked.
 * Restore used to hard-code "staff", so a groomer brought back after a
 * revoke silently lost the access every other groomer has.
 */
export function accountRoleForApprovedProfile(salonRole: string | null | undefined): "admin" | "staff" {
  return salonRole === "groomer" ? "admin" : "staff";
}

/**
 * The role to write when access is granted or given back — or null to
 * leave the account as it is.
 *
 * Only ever PROMOTES. Revoking never changes users.role (the staff
 * profile is what signs a revoked person out), so on restore the account
 * still holds whatever it had before. Writing "staff" over it, as restore
 * used to, demoted anyone the owner had made an admin by hand — two
 * managers are admins in production today (checked 28/12/2026).
 */
export function roleToWriteOnApproval(salonRole: string | null | undefined, currentRole: string | null | undefined): "admin" | "staff" | null {
  const wanted = accountRoleForApprovedProfile(salonRole);
  if (currentRole === "admin") return null;
  if (currentRole === wanted) return null;
  return wanted;
}
