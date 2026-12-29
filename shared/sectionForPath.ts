/**
 * Which permission a tRPC call needs, worked out from its path.
 *
 * One map, checked in one middleware, rather than a guard remembered in
 * each of ~330 procedures. A guard that has to be remembered is a guard
 * that gets forgotten, and the one that gets forgotten is the one that
 * matters — `requireSection` already existed in this codebase and had
 * ZERO call sites, so every tick box on the staff rights screen
 * controlled nothing but which sidebar links appeared.
 *
 * ## Only mutations
 *
 * Reading is governed by the procedure types in server/_core/trpc.ts.
 * This answers "may they CHANGE this", which is what the tick boxes say.
 *
 * ## Default is ungated
 *
 * A namespace missing from this map is not gated. That is deliberate:
 * the alternative is that adding a router silently locks out the salon
 * until someone notices. The pinning test lists every namespace so a new
 * one has to be classified on purpose rather than by omission.
 */

import type { StaffSection } from "./staffPermissions";

/** Namespace → the section that may change it. */
export const SECTION_BY_NAMESPACE: Readonly<Record<string, StaffSection>> = {
  calendar: "appointments",
  // Approving clients' online booking requests (27/11/2026).
  bookingRequests: "appointments",
  appointmentAddOns: "appointments",
  // The late-cancellation fee (ticket 0109): charged from a cancelled booking.
  cancellationFees: "appointments",
  bookingPricing: "appointments",
  waitlist: "appointments",

  workflow: "workflow",
  workflowReview: "workflow",
  tracker: "workflow",
  // Quoting extra work is done at the board with a dog on the table, so
  // it belongs to whoever is granted the floor. Gating it behind
  // "pricing" instead would read tidier — it does set a charge — and
  // would lock out every groomer, which is the only person who can raise
  // one. The money guard is elsewhere: nothing bills until the OWNER
  // approves.
  groomQuotes: "workflow",

  clients: "clients",
  pets: "clients",
  agreements: "clients",
  clientReviews: "clients",
  petPaperwork: "clients",
  clientNotes: "clients",
  groomNotes: "clients",
  groomingReports: "clients",
  clientPhotos: "clients",
  family: "clients",
  // The New Client Form (25/11/2026). Its one procedure is public, so this
  // only says which section it belongs to; it never gates the form.
  newClientForm: "clients",

  memberships: "memberships",
  packages: "memberships",
  membershipSignup: "memberships",

  pricing: "pricing",
  // The pet-code vocabulary is managed from the Pricing & Services
  // page, so it is gated by the same permission.
  petCodes: "pricing",
  groomStylePresets: "pricing",
  retail: "pricing",
  // counterSale is NOT here: it is in UNGATED_NAMESPACES below (Andy,
  // 11/11/2026). The comment that stood here said exactly this — "if the
  // floor should always be able to sell, this is the line to move".
  storeCredit: "pricing",

  staff: "staff",
  revenueTargets: "revenue_targets",
  // The salon-wide weekly target (fix desk 0200). Setting it is also
  // owner-only in the procedure itself.
  expectedRevenue: "revenue_targets",

  sms: "messages",
  portalChat: "messages",
  clientPortal: "messages",
  campaigns: "email_campaigns",
};

/**
 * Calls that stay open to everyone with an account, whatever their grant.
 *
 * Each one is here for a reason, not for convenience:
 *
 * `clients.create` — whoever answers the phone adds the client, bathers
 * included. Gating it would mean either giving bathers the right to
 * rewrite every client record or telling a customer to call back.
 *
 * `staff.updateMyProfile` — editing your OWN details is not an
 * administrative act and never was; the staff section is about changing
 * somebody else's.
 *
 * `auth.*` and `pushSubscriptions.*` — signing in and registering a
 * device cannot depend on a permission, or a locked-out person could not
 * sign in to find out they are locked out.
 */
export const UNGATED_PATHS: readonly string[] = [
  "clients.create",
  "staff.updateMyProfile",
  "staff.acceptInvite",
  "staff.requestAccess",
];

export const UNGATED_NAMESPACES: readonly string[] = [
  "auth",
  /*
   * The counter till, open to every staff login (Andy, 11/11/2026: "yes,
   * do it", on letting whoever is at the counter ring a sale up). It was
   * gated by Pricing & Services, which bathers do not hold, so the person
   * nearest the door often could not take the money. Same reasoning as
   * clients.create being ungated: a walk-in is served by whoever is there.
   * What it can do is narrow — sell from the product list at its listed
   * price, and void only TODAY's sales (see server/routers/counterSale.ts).
   */
  "counterSale",
  /**
   * `issueReports.*` — "Report a problem" (11/11/2026). Every staff login
   * may send one from any screen, so the namespace cannot hang off a
   * section. The owner-only half (list, openCount, setStatus) is guarded
   * by canAdministerStaff inside the router, not by a section.
   */
  "issueReports",
  /*
   * `supportChat.*` — the support bubble (13/11/2026). Every staff login
   * may ask for help from any screen. Each staff-side procedure touches
   * only the caller's own conversation, and the support inbox half is
   * guarded by canAnswerSupport inside the router.
   */
  "supportChat",
  /*
   * Which salon you are in cannot depend on a permission, for the same
   * reason signing in cannot: the header asks salons.mine on every page
   * load, and a groomer who could not read their own salon list would
   * get a page that will not render rather than one with a section
   * missing.
   *
   * It exposes nothing: `mine` returns only salons the caller already has
   * access to, and grant/revoke are adminProcedure, which is checked
   * independently of any section.
   */
  "salons",
  "pushSubscriptions",
  "trial",
  "salonSignup",
  // The /welcome steps: the owner setting up their own salon, before any
  // staff exist to hold a permission (01/12/2026).
  "salonOnboarding",
  "sidebarCounts",
  "system",
  /**
   * `search.*` — the header search box, added 03/11/2026.
   *
   * Ungated rather than tied to a section, for the same reason as
   * `presence` below: the people who most need to find a dog quickly
   * are the bathers and groomers whose rights are narrowest, and
   * gating it on `clients` would leave them with a search box that
   * found nothing.
   *
   * It exposes nothing new. Every row it returns already comes back
   * from clients.list, pets.listByClient or calendar.searchAppointments,
   * all three of which are operationalProcedure today — this is the
   * same data through one box instead of three screens. It is read
   * only, and it is tenant-scoped like everything else.
   */
  "search",
  /**
   * `presence.*` — saying "I have this open" is not an edit, and the
   * people who most need to see that somebody else is already in a dog's
   * appointment are the bathers and groomers whose rights are narrowest.
   * Gating it on `appointments` would mean a bather with workflow access
   * only could not announce themselves and would be invisible to Lauren
   * — the exact collision this exists to prevent.
   *
   * It writes nothing a permission protects: a name and two initials, on
   * a record key the caller already named, inside their own salon.
   */
  "presence",
];

/**
 * The section a mutation needs, or null when it is not section-gated.
 *
 * Null covers three cases that all mean "do not check here": an ungated
 * path, a namespace nobody has classified, and the admin-only corners
 * (settings, migration, billing) where `adminProcedure` is already the
 * gate and a second one would only add a way to be wrong.
 */
export function sectionForPath(path: string): StaffSection | null {
  if (UNGATED_PATHS.includes(path)) return null;
  const namespace = path.split(".")[0] ?? "";
  if (UNGATED_NAMESPACES.includes(namespace)) return null;
  return SECTION_BY_NAMESPACE[namespace] ?? null;
}
