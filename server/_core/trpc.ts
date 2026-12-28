import { NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from '@shared/const';
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import type { TrpcContext } from "./context";
import { readableValidationMessage } from "@shared/clientFacingError";
import { mayAccessTenant, CROSS_TENANT_MESSAGE, inputWithCallerTenant } from "@shared/tenantResolution";
import { getTrialState } from "../trialState";
import { allowedWhileExpired, SALON_SUSPENDED_MESSAGE, TRIAL_ENDED_MESSAGE } from "@shared/planEntitlements";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
  /**
   * Make a validation failure readable before it ever leaves the server.
   *
   * tRPC puts a ZodError's issues into `error.message` as JSON, so a staff
   * member editing a profile with a bad email was shown a toast containing
   * the entire regex for a valid address, with the one useful sentence —
   * "Invalid email address" — at the very end of it.
   *
   * Fixed here rather than at the 117 call sites that do
   * `onError: e => toast.error(e.message)`. Those are all correct; they were
   * handed machine output and had no way to know. Our own TRPCError messages
   * are written for people and pass through untouched.
   */
  errorFormatter({ shape, error }) {
    const readable = readableValidationMessage(error.message);
    if (!readable) return shape;
    return { ...shape, message: readable };
  },
});


/**
 * Which salon this call is about.
 *
 * Prefers the tenant resolved from the authenticated caller. `tenantId`
 * on the input is now only a fallback, kept so the existing clients keep
 * working while they are migrated off it — and because the PUBLIC
 * surface (online booking, the client portal) genuinely has no signed-in
 * user to resolve from and must still name its salon.
 *
 * The two can no longer disagree: enforceTenant refuses a request naming
 * a tenant other than the caller's own before this is ever reached. So on
 * the authenticated surface this returns the caller's salon, and the
 * number the client sent is ignored rather than trusted.
 *
 * The final `?? 1` is the last remnant of the single-salon assumption. It
 * is reached only when a caller has no resolvable tenant AND sent none,
 * which today means nothing real; it stays until the public surface
 * resolves its salon from the hostname, and then it goes.
 */
export function tenantOf(
  ctx: { tenantId?: number | null },
  input?: { tenantId?: number | null } | null,
): number {
  return ctx.tenantId ?? input?.tenantId ?? 1;
}

/**
 * The salon a signed-in caller is acting in, with NO fallback.
 *
 * tenantOf() falls back to 1 — Barkin' Beautiful — when the caller has no
 * salon, which is how a handful of procedures came to read and write
 * tenant 1's rows for everybody. Those used a literal `1` instead; once a
 * second salon signed itself up, its owner (an admin of their own salon)
 * could read a Barkin' Beautiful client's details through the portal
 * preview. Use this where the answer must be the caller's own salon or
 * nothing.
 */
export function requireCallerTenant(ctx: { tenantId?: number | null }): number {
  if (typeof ctx.tenantId !== "number") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Your account is not linked to a salon" });
  }
  return ctx.tenantId;
}

export const router = t.router;
export const publicProcedure = t.procedure;


/**
 * Refuse a request that names a salon other than the caller's own.
 *
 * This is the whole cross-tenant fix, in one place rather than in the 122
 * procedures that take a `tenantId` input. Every one of them currently
 * trusts that number, and the guard that was supposed to catch it —
 * requireApprovedStaffTenant — returns null for admins, which all eight
 * real users are. With one salon that is harmless; with two it is a data
 * breach performed by editing a number in a request.
 *
 * Deliberately a BLOCK, not a silent override. Quietly rewriting the
 * tenant would hide a client bug that is still worth finding, and would
 * make a genuinely cross-tenant feature (a future group-owner view)
 * impossible to add honestly later.
 *
 * Unauthenticated callers pass through: online booking and the client
 * portal have no signed-in user and are scoped by their own tokens.
 * Refusing those would take the public booking page down.
 */
const enforceTenant = t.middleware(async opts => {
  const { ctx, next, getRawInput } = opts;
  const raw = await getRawInput();
  const requested = (raw && typeof raw === "object" && "tenantId" in raw)
    ? (raw as { tenantId?: unknown }).tenantId
    : undefined;

  if (typeof requested === "number" && !mayAccessTenant(ctx.tenantId, requested)) {
    throw new TRPCError({ code: "FORBIDDEN", message: CROSS_TENANT_MESSAGE });
  }
  // A tenantId left OUT used to become the zod default, 1 — see
  // inputWithCallerTenant. Fill in the caller's own instead.
  const filled = inputWithCallerTenant(raw, ctx.tenantId);
  if (filled !== raw) return next({ getRawInput: async () => filled });
  return next();
});

/**
 * Stop a salon whose trial has run out.
 *
 * In one place rather than on each procedure, because an expired trial
 * loses EVERYTHING — there is no feature left to check individually.
 *
 * The allowlist is what keeps this decent: they can still sign in, read
 * why, set up paying, and take their records with them. Holding a salon's
 * client list hostage over an unpaid invoice is not a thing we do; the
 * product stops, the data does not.
 *
 * Fails OPEN on any error. A lookup that throws must never be the reason a
 * salon cannot open its diary.
 */
const enforceTrial = t.middleware(async opts => {
  const { ctx, next, path } = opts;
  if (ctx.tenantId === null || allowedWhileExpired(path)) return next();
  try {
    const trial = await getTrialState(ctx.tenantId);
    if (trial.ended) throw new TRPCError({ code: "FORBIDDEN", message: trial.suspended ? SALON_SUSPENDED_MESSAGE : TRIAL_ENDED_MESSAGE });
  } catch (error) {
    if (error instanceof TRPCError) throw error;
    console.error("[trial] check failed, allowing through:", error);
  }
  return next();
});

/**
 * Enforce the staff permission tick boxes.
 *
 * Until now they enforced almost nothing. `requireSection` existed in
 * routers.ts with ZERO call sites, and the only genuinely gated section
 * was mass_text — so un-ticking "Pricing & Services" for somebody hid
 * the sidebar link and left the endpoints wide open. Pricing is eight
 * adminProcedures and eight of the nine real users hold
 * `users.role = "admin"`.
 *
 * Four rules keep this from taking the salon floor down, which is the
 * only way a change like this does real damage:
 *
 * 1. MUTATIONS ONLY. Reading stays governed by the procedure types.
 * 2. The salon's administrators always pass.
 * 3. NO GRANT MEANS NO RESTRICTION. Somebody with isAdmin false is
 *    untouched, exactly as before. Giving a person a grant is the act
 *    that starts restricting them, and clearing it undoes that. Nobody
 *    loses access the moment this deploys.
 * 4. It FAILS OPEN. A database hiccup must never be the reason a dog
 *    cannot be moved off the bath — same reasoning as enforceTrial.
 */
const enforceSection = t.middleware(async opts => {
  const { ctx, next, path, type } = opts;
  if (type !== "mutation" || !ctx.user) return next();

  try {
    const { sectionForPath } = await import("@shared/sectionForPath");
    const section = sectionForPath(path);
    if (!section) return next();

    const { canAdministerStaff } = await import("@shared/staffAdministrators");
    if (canAdministerStaff(ctx.user)) return next();

    const { canEditSection, sectionLabel } = await import("@shared/staffPermissions");
    const { getDb } = await import("../db");
    const { staff } = await import("../../drizzle/schema");
    const { eq } = await import("drizzle-orm");
    const db = await getDb();
    if (!db) return next();

    const [member] = await db
      .select({ isAdmin: staff.isAdmin, adminSections: staff.adminSections })
      .from(staff).where(eq(staff.userId, ctx.user.id)).limit(1);

    // Rule 3: no staff row, or no grant, means nothing has been decided
    // about this person yet and they carry on as they did yesterday.
    if (!member?.isAdmin) return next();

    if (!canEditSection(member, section)) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: `You do not have permission to change ${sectionLabel(section)}.`,
      });
    }
  } catch (error) {
    if (error instanceof TRPCError) throw error;
    console.error("[permissions] check failed, allowing through:", path, error);
  }
  return next();
});

const requireUser = t.middleware(async opts => {
  const { ctx, next } = opts;

  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }

  return next({
    ctx: {
      ...ctx,
      user: ctx.user,
    },
  });
});

const requireNonStaffUser = t.middleware(async opts => {
  const { ctx, next } = opts;
  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }
  if (ctx.user.role === "staff") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Staff accounts can access only their appointments and workflow." });
  }
  return next({ ctx: { ...ctx, user: ctx.user } });
});

/**
 * Tell every other tab in the salon that something changed.
 *
 * One middleware rather than a call in each of the ~33 routers: a broadcast
 * that has to be remembered is a broadcast that gets forgotten, and the screen
 * that silently stops updating is the one nobody notices until a dog is
 * double-booked.
 *
 * Only after a mutation SUCCEEDS. A failed write changed nothing, and telling
 * everyone to refetch for it would be noise at best and a stampede at worst.
 *
 * It never fails the request. The mutation has already committed by the time
 * this runs, so throwing here would report a failure that did not happen and
 * invite someone to do it twice.
 */
const broadcastChange = t.middleware(async opts => {
  const result = await opts.next();
  if (opts.type !== "mutation" || !result.ok) return result;
  // Every successful write drops the salon's cached workflow board and tells
  // its open board screens to reload, whatever the write was: a style note
  // or an add-on changes the board without touching the appointment row the
  // per-salon watcher fingerprints (server/boardWatch.ts).
  try {
    const tenantId = opts.ctx.tenantId;
    if (typeof tenantId === "number") {
      const { liveBoard } = await import("../liveBoard");
      liveBoard.nudgeBoards(tenantId);
    }
  } catch (err) {
    console.error("[boardWatch] could not nudge boards for", opts.path, err);
  }
  try {
    const { shouldBroadcast, staleTopicsFor, topicForPath } = await import("@shared/realtimeTopics");
    if (!shouldBroadcast(opts.path)) return result;
    const tenantId = opts.ctx.tenantId;
    if (typeof tenantId !== "number") return result;
    const { emitDataChanged } = await import("../eventBus");
    emitDataChanged(tenantId, staleTopicsFor(topicForPath(opts.path)), opts.path);
  } catch (err) {
    console.error("[realtime] could not broadcast change for", opts.path, err);
  }
  return result;
});

// Restricted staff accounts are deliberately excluded from the general application
// surface. Only narrowly scoped operational procedures opt into `operationalProcedure`.
export const protectedProcedure = t.procedure.use(requireNonStaffUser).use(enforceTenant).use(enforceTrial).use(enforceSection).use(broadcastChange);
export const operationalProcedure = t.procedure.use(requireUser).use(enforceTenant).use(enforceTrial).use(enforceSection).use(broadcastChange);

export const adminProcedure = t.procedure.use(
  t.middleware(async opts => {
    const { ctx, next } = opts;

    if (!ctx.user || ctx.user.role !== 'admin') {
      throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }

    return next({
      ctx: {
        ...ctx,
        user: ctx.user,
      },
    });
  }),
).use(enforceTenant).use(enforceTrial).use(enforceSection).use(broadcastChange);
