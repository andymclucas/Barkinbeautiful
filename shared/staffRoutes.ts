/**
 * Which pages a restricted `staff` account may open.
 *
 * `users.role === "staff"` is the confined account: a groomer or bather who
 * works the floor and has no business in billing, analytics or settings.
 * Anything outside this list bounces them back to the diary.
 *
 * It lives here because DashboardLayout carried the list TWICE — once in
 * the redirect effect and once in the render guard — and the contract test
 * pinned only one of the two copies. A list in two places with one guard on
 * it is a list that will eventually disagree with itself.
 *
 * `/clients` joined on 13/10/2026. Andy asked for staff to be able to add a
 * client and a dog, and clients.create, clients.list and pets.create were
 * opened to operationalProcedure for it — but the page itself was still
 * bouncing them to /calendar, so the permission change did nothing on its
 * own. The procedures and the route have to move together.
 */
export const STAFF_OPERATION_ROUTES: readonly string[] = [
  "/calendar",
  "/workflow",
  "/memberships",
  "/clients",
  // The counter till (11/11/2026): whoever is at the counter can ring up
  // a walk-in. The page is the till only, no product editing.
  "/counter",
  // The New Client Form (25/11/2026): filling it in with someone at the
  // counter is floor work. It only adds a client and dogs, like
  // clients.create, which staff already have.
  "/new-client-form",
];

/**
 * Pages a restricted staff account may open only when granted their
 * section. /accounting is the accountant's page (ticket: Xero, 14/12/2026);
 * a confined login with no grant is still bounced back to the diary.
 */
export const STAFF_GRANTED_ROUTES: Readonly<Record<string, string>> = {
  "/accounting": "accounting",
};

/**
 * May a restricted staff account open this path, given the sections they
 * may view? The operational pages always; a granted page only with its grant.
 */
export function staffMayOpen(
  pathname: string | null | undefined,
  viewableSections: readonly string[] | null | undefined,
): boolean {
  if (isStaffOperationRoute(pathname)) return true;
  const path = (pathname ?? "").split("?")[0].split("#")[0].replace(/\/+$/, "");
  const section = STAFF_GRANTED_ROUTES[path];
  return Boolean(section && viewableSections?.includes(section));
}

/**
 * Is this path open to a restricted staff account?
 *
 * Compares the path only — a query string or a trailing slash is still the
 * same page, and bouncing someone off "/clients?page=2" would be a bug
 * nobody would think to look for.
 */
export function isStaffOperationRoute(pathname: string | null | undefined): boolean {
  const path = (pathname ?? "").split("?")[0].split("#")[0].replace(/\/+$/, "");
  return STAFF_OPERATION_ROUTES.includes(path === "" ? "/" : path);
}
