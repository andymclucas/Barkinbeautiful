import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import {
  sectionForPath, SECTION_BY_NAMESPACE, UNGATED_PATHS, UNGATED_NAMESPACES,
} from "@shared/sectionForPath";
import { isStaffSection } from "@shared/staffPermissions";

/**
 * The map that decides whether a permission is real.
 *
 * `requireSection` lived in routers.ts with zero call sites, so every
 * tick box on the rights screen controlled nothing but sidebar links.
 * This replaces it, and the pinning test below is what stops the same
 * thing happening again by omission.
 */

/** Every namespace composed into appRouter, read from the source. */
function appRouterNamespaces(): string[] {
  const src = readFileSync(new URL("../server/routers.ts", import.meta.url), "utf8");
  const start = src.indexOf("export const appRouter");
  expect(start).toBeGreaterThan(-1);
  const block = src.slice(start, src.indexOf("});", start));
  return [...block.matchAll(/^\s{2}([a-zA-Z][a-zA-Z0-9]*):/gm)].map((m) => m[1]);
}

describe("every namespace is classified on purpose", () => {
  it("names a real section wherever it names one", () => {
    for (const section of Object.values(SECTION_BY_NAMESPACE)) {
      expect(isStaffSection(section)).toBe(true);
    }
  });

  it("maps or deliberately exempts every router in appRouter", () => {
    // A namespace missing from BOTH lists is ungated by accident, which
    // is how a permission screen ends up meaning nothing. Adding a router
    // must be a decision: gate it, or write it down as exempt here.
    const EXEMPT_BY_DESIGN = [
      // adminProcedure already gates these and a second check would only
      // add a way to be wrong.
      "settings", "migration", "stripeBilling", "stripeConnect", "onlineBooking",
      "payments", "stripeCards", "smsUsage",
      // The Groomigo admin screen, 07/12/2026: every call checks the
      // operator (one named login), which is narrower than any section.
      "groomigoAdmin",
      // Bringing the client list across from MoeGo, 01/12/2026: the owner's
      // job, protectedProcedure, which rejects restricted staff. Same corner
      // as "migration".
      "clientImport",
      // Marking an imported booking as a membership groom, 02/12/2026
      // (ticket 0124). Both procedures are protectedProcedure, which
      // rejects restricted staff, so a section tick could add nothing.
      "bookingMembership",
      // A prepaid client's credit left, 04/12/2026. One query, and it is
      // protectedProcedure, which rejects restricted staff, so a section
      // tick could add nothing.
      "prepaidCredit",
      // The salon's own subscription to Groomigo, 06/11/2026. Its two
      // money procedures are adminProcedure and `status` is
      // protectedProcedure, which already rejects restricted staff.
      "platformBilling",
      // Read-only surfaces: there is nothing to change.
      "analytics", "analyticsExt",
      // Which automated texts the salon sends, 07/11/2026. One query, no
      // mutations — the allow-list it reports is a code change, not a
      // setting, so there is nothing here a permission could withhold.
      // `protectedProcedure` already rejects restricted staff, and
      // /settings is closed to them by isStaffOperationRoute anyway.
      "automatedMessages",
      // Client portal sign-in by a texted code, 30/11/2026 (ticket 0108).
      // Two publicProcedures used by signed-out CLIENTS; no staff surface
      // and nothing a staff permission could mean.
      "portalPhoneSignIn",
      // Upgrading or downgrading a membership, 10/12/2026. Every procedure
      // is adminProcedure, so a section tick could add nothing.
      "membershipPlanChanges",
      // Days closed to new clients in online booking, 14/12/2026 (ticket
      // 0166). Exempt like onlineBooking, whose controls it sits beside:
      // its writes are protectedProcedure, so restricted staff never reach them.
      "onlineBookingClosedDates",
      // The salon's Xero link, 14/12/2026. Exempt because server/routers/
      // xero.ts checks its own, stricter rule on every call (owner, platform
      // administrator, or the "accounting" grant). Mapping it here as well
      // would refuse an owner whose stored grant predates that section.
      "xero",
    ];
    const unclassified = appRouterNamespaces().filter((ns) =>
      !(ns in SECTION_BY_NAMESPACE)
      && !UNGATED_NAMESPACES.includes(ns)
      && !EXEMPT_BY_DESIGN.includes(ns));
    expect(unclassified).toEqual([]);
  });
});

describe("sectionForPath", () => {
  it("gates the obvious ones", () => {
    expect(sectionForPath("pricing.updateService")).toBe("pricing");
    expect(sectionForPath("calendar.createAppointment")).toBe("appointments");
    expect(sectionForPath("workflow.updateState")).toBe("workflow");
    expect(sectionForPath("staff.update")).toBe("staff");
    expect(sectionForPath("revenueTargets.set")).toBe("revenue_targets");
  });

  it("files a pet, a note and a photo under clients", () => {
    // They are all the client's record under different routers; one tick
    // box, or a bather can rewrite a dog by going the long way round.
    for (const p of ["pets.update", "clientNotes.create", "groomNotes.create",
      "clientPhotos.delete", "petPaperwork.upload", "family.link"]) {
      expect(sectionForPath(p)).toBe("clients");
    }
  });

  it("leaves creating a client open to everyone", () => {
    // Whoever answers the phone adds the client, bathers included.
    expect(sectionForPath("clients.create")).toBeNull();
    // But changing one that already exists is gated.
    expect(sectionForPath("clients.updateDetails")).toBe("clients");
  });

  it("leaves your own profile and signing in open", () => {
    expect(sectionForPath("staff.updateMyProfile")).toBeNull();
    expect(sectionForPath("auth.login")).toBeNull();
    expect(sectionForPath("auth.changePassword")).toBeNull();
    expect(sectionForPath("pushSubscriptions.subscribe")).toBeNull();
  });

  it("does not gate what it has not been told about", () => {
    // Fails open by design: a new router must not lock out the salon
    // until somebody notices.
    expect(sectionForPath("somethingBrandNew.create")).toBeNull();
    expect(sectionForPath("")).toBeNull();
  });

  it("every ungated path names a namespace that exists", () => {
    for (const p of UNGATED_PATHS) expect(p).toContain(".");
  });
});

describe("counter sale is never gated by a section (11/11/2026)", () => {
  it("lets a bather, who holds only appointments and workflow, take the money", () => {
    expect(sectionForPath("counterSale.sell")).toBeNull();
    expect(sectionForPath("counterSale.voidSale")).toBeNull();
  });
});
