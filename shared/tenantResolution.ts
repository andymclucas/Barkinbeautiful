/**
 * Which salon is this request about?
 *
 * Today the answer is always 1, because the client sends `tenantId: 1`
 * in all 167 places it asks for anything and 122 server procedures
 * default to it. That works precisely as long as there is one salon.
 *
 * The moment there are two, a parameter the CALLER chooses decides whose
 * clients, pets and invoices come back — and the guard meant to catch it
 * (`requireApprovedStaffTenant`) returns null for admins, which every
 * real user currently is. So the tenant has to come from who is asking,
 * not from what they ask for.
 *
 * Pure so the precedence can be tested without a database, because
 * getting it wrong is either locking the salon out of its own data or
 * showing it somebody else's.
 */

export type TenantSources = {
  /** users.tenant_id — the authoritative link once it is populated. */
  userTenantId?: number | null;
  /**
   * staff.tenant_id for this user. Lauren, the owner, has no
   * users.tenant_id at all and only her staff record says which salon
   * she belongs to; resolving strictly from the user row would lock her
   * out of her own business.
   */
  staffTenantId?: number | null;
};

/**
 * Null means "this request has no salon of its own" — an unauthenticated
 * caller, or an account with no link to one. Callers must treat that as
 * "do not assume", never as "default to 1": defaulting is exactly the
 * behaviour being removed.
 */
export function resolveTenantId(sources: TenantSources): number | null {
  const fromUser = normalise(sources.userTenantId);
  if (fromUser !== null) return fromUser;
  const fromStaff = normalise(sources.staffTenantId);
  if (fromStaff !== null) return fromStaff;
  return null;
}

function normalise(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) return null;
  return value;
}

/**
 * Is this caller allowed to ask about this salon?
 *
 * The whole point of the change. A request that names a tenant must name
 * the caller's own, or it is refused.
 *
 * An unresolved caller (`callerTenantId` null) is NOT refused here: the
 * public surface — online booking, the client portal — legitimately has
 * no signed-in user and is scoped by its own tokens instead. Refusing
 * those would take the booking page down. They get host-based resolution
 * separately; this function governs the authenticated surface.
 */
export function mayAccessTenant(callerTenantId: number | null, requestedTenantId: number | null | undefined): boolean {
  if (callerTenantId === null) return true;        // unauthenticated / public
  if (requestedTenantId === null || requestedTenantId === undefined) return true; // nothing named
  return callerTenantId === requestedTenantId;
}

/** What to say when it is refused. Names no salon the caller cannot see. */
export const CROSS_TENANT_MESSAGE = "That salon is not available to your account";

/**
 * The input a signed-in caller's procedure should actually see.
 *
 * 122 procedures declare `tenantId: z.number().default(1)`. enforceTenant
 * refuses a tenantId that names somebody else's salon — but a request that
 * simply LEAVES IT OUT got the zod default, 1, and a procedure that then
 * used `input.tenantId` directly acted on Barkin' Beautiful. That is how a
 * salon made five minutes earlier at /signup could switch off Barkin'
 * Beautiful's online booking or add staff to its roster.
 *
 * So for a caller with a salon, an object input with no tenantId gets the
 * caller's own filled in before validation. Everything else is passed
 * through untouched: public callers (no salon — online booking and the
 * portal name theirs explicitly), non-object inputs, and an explicit
 * tenantId, which enforceTenant has already checked.
 *
 * Top level only. A schema that does not declare tenantId strips the key
 * in the ordinary way; the one `.strict()` schema in the routers is
 * nested, not top level.
 */
export function inputWithCallerTenant(raw: unknown, callerTenantId: number | null | undefined): unknown {
  if (typeof callerTenantId !== "number") return raw;
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return raw;
  if (Object.getPrototypeOf(raw) !== Object.prototype) return raw;
  const current = (raw as { tenantId?: unknown }).tenantId;
  if (current !== undefined) return raw;
  return { ...(raw as Record<string, unknown>), tenantId: callerTenantId };
}
