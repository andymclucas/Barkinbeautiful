import { describe, expect, it } from "vitest";
import { canStaffUpdateAppointment } from "./staffPortalAccess";
import { canApprovedStaffAccessPortal, isLinkedStaffUser } from "../shared/staffInvitation";
import { readFileSync } from "node:fs";

describe("canStaffUpdateAppointment", () => {
  const appointment = { staffId: 4, bathStaffId: 7, dryStaffId: 8 };

  it("allows the assigned groomer, bather, and dryer", () => {
    expect(canStaffUpdateAppointment(4, appointment)).toBe(true);
    expect(canStaffUpdateAppointment(7, appointment)).toBe(true);
    expect(canStaffUpdateAppointment(8, appointment)).toBe(true);
  });

  it("denies an unrelated staff member", () => {
    expect(canStaffUpdateAppointment(99, appointment)).toBe(false);
  });

  it("requires the restricted staff role and administrator approval before portal operations", () => {
    expect(canApprovedStaffAccessPortal("staff", "approved")).toBe(true);
    expect(canApprovedStaffAccessPortal("staff", "invited")).toBe(false);
    expect(canApprovedStaffAccessPortal("staff", "awaiting_approval")).toBe(false);
    expect(canApprovedStaffAccessPortal("user", "approved")).toBe(false);
  });

  it("only permits an existing account to be reused when it is linked to the same staff profile", () => {
    expect(isLinkedStaffUser(42, 42)).toBe(true);
    expect(isLinkedStaffUser(42, 99)).toBe(false);
    expect(isLinkedStaffUser(null, 42)).toBe(false);
  });

  it("keeps revoked existing-account reinvitation approval-gated", () => {
    const routerSource = readFileSync(new URL("./routers.ts", import.meta.url), "utf8");
    expect(routerSource).toContain('member.portalStatus === "revoked" && isLinkedStaffUser(member.userId, existing?.id)');
    expect(routerSource).toContain('member.portalStatus === "invited" && isLinkedStaffUser(member.userId, existing?.id)');
    expect(routerSource).toContain('portalStatus: "awaiting_approval"');
  });

  it("permits approved staff across their salon operations and controlled membership setup while preserving administrator-only financial and email controls", () => {
    // The guards themselves live in staffAccess.ts now, so both files are the
    // router surface as far as these assertions are concerned. Their actual
    // behaviour is exercised in staffAccess.test.ts.
    const routerSource = readFileSync(new URL("./routers.ts", import.meta.url), "utf8")
      + readFileSync(new URL("./staffAccess.ts", import.meta.url), "utf8");
    const dashboardSource = readFileSync(new URL("../client/src/components/DashboardLayout.tsx", import.meta.url), "utf8");
    expect(routerSource).toContain("requireApprovedStaffAppointmentAccess");
    // Reachability is pinned exhaustively by procedureSurface.test.ts, which
    // compares ALL 295 procedures by router and name. These were twelve
    // one-way substring checks that said nothing about the other 283.
    expect(routerSource).toContain("This appointment is not available to your salon staff profile");
    expect(routerSource).toContain('Only administrators can email grooming cards to clients');
    expect(dashboardSource).toContain("staffOperationMenuItems");
    // The sidebar is filtered by the same rule as the route guard, in
    // shared/staffRoutes.ts, and tested as behaviour in staffRoutes.test.ts.
    // This used to assert the route list as a literal — one of THREE copies
    // in this file, and the only one anybody had pinned.
    expect(dashboardSource).toContain("menuItems.filter((item) => isStaffOperationRoute(item.path))");
  });

  it("treats Bathers as first-class approved operations users without opening administrator areas", () => {
    const routerSource = readFileSync(new URL("./routers.ts", import.meta.url), "utf8");
    const staffSource = readFileSync(new URL("../client/src/pages/Staff.tsx", import.meta.url), "utf8");
    const schemaSource = readFileSync(new URL("../drizzle/schema.ts", import.meta.url), "utf8");
    expect(schemaSource).toContain('"owner", "groomer", "bather", "receptionist", "manager"');
    // Reachability is pinned exhaustively by procedureSurface.test.ts, which
    // compares ALL 295 procedures by router and name. These were twelve
    // one-way substring checks that said nothing about the other 283.
    // The salon-role rules moved to shared/staffAccessRules.ts and are
    // tested as behaviour in staffAccessRules.test.ts. They used to be
    // asserted against routers.ts and staffAccess.ts CONCATENATED, so a
    // passing assertion could not say which file held the rule.
    expect(staffSource).toContain("Bathers and groomers have the same approved operational access to appointment details and Workflow.");
  });

  it("allows approved Groomers and Bathers to create tenant-scoped family links from Workflow", () => {
    const routerSource = readFileSync(new URL("./routers.ts", import.meta.url), "utf8")
      + readFileSync(new URL("./staffAccess.ts", import.meta.url), "utf8");
    // Reachability is pinned exhaustively by procedureSurface.test.ts, which
    // compares ALL 295 procedures by router and name. These were twelve
    // one-way substring checks that said nothing about the other 283.
    expect(routerSource).toContain("requireApprovedFamilyLinkStaff(db, ctx.user)");

    expect(routerSource).toContain("Family links are limited to dogs in your salon");
    expect(routerSource).toContain("eq(pets.tenantId, portalStaff.tenantId)");
    expect(routerSource).toContain("tenantId, name: input.groupName ?? null");
  });

  it("allows approved staff to search only their salon clients while creating an appointment", () => {
    const routerSource = readFileSync(new URL("./routers.ts", import.meta.url), "utf8");
    // Reachability is pinned exhaustively by procedureSurface.test.ts, which
    // compares ALL 295 procedures by router and name. These were twelve
    // one-way substring checks that said nothing about the other 283.
    expect(routerSource).toContain("requireApprovedStaffTenant(db, ctx.user)");
    expect(routerSource).toContain("Client search is limited to your salon");
    // The point is that a restricted staff member's OWN salon wins over
    // anything the request names. What supplies the fallback changed when
    // the tenant moved to the authenticated caller; that it is overridden
    // did not.
    expect(routerSource).toContain("const tenantId = portalStaff?.tenantId ??");
  });

  it("allows approved staff to create tenant-scoped bookings and grooming notes without opening client messaging", () => {
    const routerSource = readFileSync(new URL("./routers.ts", import.meta.url), "utf8");
    // Reachability is pinned exhaustively by procedureSurface.test.ts, which
    // compares ALL 295 procedures by router and name. These were twelve
    // one-way substring checks that said nothing about the other 283.
    expect(routerSource).toContain("The selected client and pets are not available to this salon");
    expect(routerSource).toContain("This client is not available to your salon staff profile");
    expect(routerSource).toContain("const groomStyleNotesRouter = router({\n  listByPet: operationalProcedure");
    expect(routerSource).toContain("staffId: portalStaff?.id ?? input.staffId ?? null");
    expect(routerSource).toContain("Only administrators can email grooming cards to clients");
  });

  it("renders approved staff operations routes and redirects unauthenticated sessions instead of holding the layout skeleton", () => {
    const dashboardSource = readFileSync(new URL("../client/src/components/DashboardLayout.tsx", import.meta.url), "utf8");
    expect(dashboardSource).toContain('if (!user) {\n      if (window.location.pathname !== "/login") window.location.href = "/login";');
    // The route list moved to shared/staffRoutes.ts and is tested as
    // behaviour in staffRoutes.test.ts. It lived here as a literal while
    // DashboardLayout held TWO copies of it and this pinned only one.
    // Since 14/12/2026 the guard is staffMayOpen, which adds pages a staff
    // login has been granted (the accountant's /accounting).
    expect(dashboardSource).toContain('user.role === "staff" && !staffMayOpen(window.location.pathname, staffEditable)');
  });

  it("keeps the TV workflow display on a separate route and opens it independently of the controller board", () => {
    const appSource = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
    const boardSource = readFileSync(new URL("../client/src/pages/WorkflowBoard.tsx", import.meta.url), "utf8")
      + readFileSync(new URL("../client/src/components/WorkflowBoardTable.tsx", import.meta.url), "utf8");
    const displaySource = readFileSync(new URL("../client/src/pages/WorkflowDisplay.tsx", import.meta.url), "utf8");
    expect(appSource).toContain('<Route path="/workflow/display" component={WorkflowDisplay} />');
    expect(boardSource).toContain('href="/workflow/display" target="_blank"');
    expect(displaySource).toContain("Independent read-only display");
    expect(displaySource).toContain("controller changes do not navigate or replace this display");
  });

  it("keeps long TV appointment lists hands-free and readable from a distance", () => {
    const displaySource = readFileSync(new URL("../client/src/pages/WorkflowDisplay.tsx", import.meta.url), "utf8");
    expect(displaySource).toContain('aria-label="Auto-scrolling live appointment list"');
    expect(displaySource).toContain("beginScrollCycle");
    expect(displaySource).toContain("Salon time");
    expect(displaySource).toContain("Clock3");
    // Stage colour and the running-late signal now come from the shared table:
    // a coloured stage chip, plus amber/red row tinting past the thresholds.
    const sharedTable = readFileSync(new URL("../client/src/components/WorkflowBoardTable.tsx", import.meta.url), "utf8");
    expect(sharedTable).toContain("style={{ background: stage.colour }}");
    // The dark counterpart was appended when dark mode landed, so match the
    // alert tint rather than the exact class string.
    expect(sharedTable).toMatch(/timerAlert \? "bg-red-50\/40( dark:bg-red-950\/40)?"/);
    expect(sharedTable).toMatch(/timerWarn \? "bg-amber-50\/30( dark:bg-amber-950\/30)?"/);
    // Alternating row striping is what keeps a long list readable across a room.
    // It now comes from the shared table, so the wall display stripes exactly as
    // the staff board does.
    expect(readFileSync(new URL("../client/src/components/WorkflowBoardTable.tsx", import.meta.url), "utf8"))
      // Zebra striping, asserted as the property rather than the colour:
      // these moved to theme tokens when dark mode landed, and the point of
      // the test is that alternate rows differ, not which grey they are.
      .toMatch(/idx % 2 === 0 \? "bg-\w[\w-]*" : "bg-[\w/-]+"/);
    expect(displaySource).toContain("useDisplayTheme");
  });

  it("renders all three board surfaces from one shared table", () => {
    const tableSource = readFileSync(new URL("../client/src/components/WorkflowBoardTable.tsx", import.meta.url), "utf8");
    const boardSource = readFileSync(new URL("../client/src/pages/WorkflowBoard.tsx", import.meta.url), "utf8");
    const displaySource = readFileSync(new URL("../client/src/pages/WorkflowDisplay.tsx", import.meta.url), "utf8");

    // The point of this test. There were three board tables — the staff board,
    // the TV overlay and the wall display — written separately and drifting.
    // The wall display ended up with seven columns against the board's fifteen,
    // missing the dog photos, family links, cage and tag, bath priority and
    // membership. One component now renders all three.
    expect(tableSource).toContain("export function WorkflowBoardTable(");
    for (const source of [boardSource, displaySource]) {
      expect(source).toContain('from "@/components/WorkflowBoardTable"');
      expect(source).toContain("<WorkflowBoardTable");
    }
    // Two read-only surfaces (TV overlay, wall display) and one interactive.
    expect(boardSource.match(/<WorkflowBoardTable/g)).toHaveLength(2);
    expect(displaySource.match(/<WorkflowBoardTable/g)).toHaveLength(1);
    // The interactive one gets the board's actions (shared with Simple mode).
    expect(boardSource).toContain("actions={boardActions}");
    expect(displaySource).toContain("readOnly");
    // A second table would mean a copy is back.
    expect(tableSource.match(/min-w-\[980px\]/g)).toHaveLength(1);
    expect(boardSource).not.toContain("min-w-[980px]");
    expect(displaySource).not.toContain("min-w-[980px]");

    // Read-only keeps every cell's appearance and drops only the ability to
    // change anything — a wall display has nobody to click it.
    expect(tableSource).toContain("draggable={!readOnly}");
    expect(tableSource).toContain("{!readOnly && (<>");
    // The READY pill, asserted by its parts. Pinning the whole class string
    // meant every dark: variant added beside those colours broke it.
    expect(tableSource).toMatch(/text-emerald-700[^"]*bg-emerald-100[^"]*border-emerald-300[^"]*">READY<\/span>/);
    for (const prop of ['tone="cage"', 'tone="tag"', 'placeholder="Bath"', 'placeholder="Dry"', 'placeholder="Groomer"']) {
      expect(tableSource).toContain(`${prop}\n                        readOnly={readOnly}`);
    }

    // What staff actually asked for, on every surface: the photos and the
    // family linkage the wall display never had.
    expect(tableSource).toContain("<PetAvatar petId={appt.petId} petName={appt.petName}");
    expect(tableSource).toContain("<StaffAvatar photoUrl={selected.photoUrl}");
    expect(tableSource).toContain("petFamilyGroupId");
    // The display needs its own staff query to resolve those staff photos.
    expect(displaySource).toContain("trpc.workflow.getStaff.useQuery");

    // The wall display keeps what makes it a wall display.
    expect(displaySource).toContain('aria-label="Auto-scrolling live appointment list"');
    expect(displaySource).toContain("focusRegisterZoom");
  });

  it("summarises salon workload, flags past scheduled appointments and exposes controlled TV scrolling", () => {
    const displaySource = readFileSync(new URL("../client/src/pages/WorkflowDisplay.tsx", import.meta.url), "utf8");
    expect(displaySource).toContain("const waitingRows");
    expect(displaySource).toContain("const inProgressCount");
    expect(displaySource).toContain("const completedRows");
    expect(displaySource).toContain("dailyCompletionPercent");
    expect(displaySource).toContain("Auto-scroll:");
    expect(displaySource).toContain('{ label: "Off", tickMs: null }');
    expect(displaySource).toContain('if (scrollIntervalMs === null) return;');
    expect(displaySource).toContain("TOP_PAUSE_MS");
    expect(displaySource).toContain("BOTTOM_PAUSE_MS");
  });

  it("keeps completed dogs out of the active TV register and enlarges the remaining small workload", () => {
    const displaySource = readFileSync(new URL("../client/src/pages/WorkflowDisplay.tsx", import.meta.url), "utf8");
    expect(displaySource).toContain("!isTerminalWorkflowState(row.workflowState)");
    // Few dogs left: the display scales the whole board up rather than
    // restyling each cell, so it cannot drift from the table it is scaling.
    expect(displaySource).toContain("const isFocusRegister = activeRows.length > 0 && activeRows.length <= 4");
    expect(displaySource).toContain("const focusRegisterZoom = isFocusRegister ? 1.35 : 1;");
    expect(displaySource).toContain("style={{ zoom: focusRegisterZoom }}");
    expect(displaySource).toContain("All dogs are complete");
  });

  it("provides a graceful completed-dog exit, review toggle and celebratory all-complete screen", () => {
    const displaySource = readFileSync(new URL("../client/src/pages/WorkflowDisplay.tsx", import.meta.url), "utf8");
    // Completed dogs are dimmed by the shared table rather than faded out by a
    // bespoke animation the display used to own.
    expect(readFileSync(new URL("../client/src/components/WorkflowBoardTable.tsx", import.meta.url), "utf8"))
      // A finished dog is faded back. opacity-60 is the part that matters;
      // the surface colour follows the theme.
      .toMatch(/isComplete \? "bg-[\w/-]+ opacity-60"/);
    expect(displaySource).toContain("Review completed dogs");
    expect(displaySource).toContain("Hide completed dogs");
    expect(displaySource).toContain("All dogs are complete");
    // The salon's own name, not Barkin' Beautiful's (shared/salonBrand.ts).
    expect(displaySource).toContain("A great day’s work from the {salonName(salonBrand, \"whole\")} team.");
    expect(displaySource).not.toContain("Barkin Beautiful team");
  });

  it("adds daily progress, an explicit completed-dog restore and a next-day TV reset", () => {
    const displaySource = readFileSync(new URL("../client/src/pages/WorkflowDisplay.tsx", import.meta.url), "utf8");
    const routerSource = readFileSync(new URL("./routers.ts", import.meta.url), "utf8");
    expect(displaySource).toContain("dailyCompletionPercent");
    expect(displaySource).toContain('aria-label="Daily completion progress"');
    expect(displaySource).toContain("Reset for tomorrow");
    expect(displaySource).toContain("setBoardDate");
    expect(displaySource).toContain('newState: "ready"');
    // Undoing a mis-tapped OUT is the display's one permitted mutation, so it
    // survives the move into the shared table.
    expect(displaySource).toContain("onRestoreCompleted={restoreCompletedDog}");
    expect(readFileSync(new URL("../client/src/components/WorkflowBoardTable.tsx", import.meta.url), "utf8"))
      .toContain('{restorePending ? "…" : "Undo"}');
    // The actual-start/finish rule moved to shared/appointmentActualTimes.ts
    // and is tested as behaviour in appointmentActualTimes.test.ts — including
    // that coming back OUT of complete clears the finish time, which the
    // timing analytics depend on and a source grep could never show.
    expect(routerSource).toContain("actualEndFor({");
  });

  it("renders a scannable TV display QR shortcut without bypassing sign-in", () => {
    const displaySource = readFileSync(new URL("../client/src/pages/WorkflowDisplay.tsx", import.meta.url), "utf8");
    expect(displaySource).toContain('import { QRCodeSVG } from "qrcode.react"');
    expect(displaySource).toContain('`${window.location.origin}/workflow/display`');
    expect(displaySource).toContain('aria-label="TV display QR access"');
    expect(displaySource).toContain("Scan to open TV display");
    expect(displaySource).toContain("Sign-in is still required.");
  });

  it("exposes clear staff invitation actions, role configuration and invitation-status badges", () => {
    const staffSource = readFileSync(new URL("../client/src/pages/Staff.tsx", import.meta.url), "utf8");
    expect(staffSource).toContain("PORTAL_STATUS_META");
    expect(staffSource).toContain('label: "Uninvited"');
    expect(staffSource).toContain('label: "Awaiting approval"');
    expect(staffSource).toContain('"Send invite"');
    expect(staffSource).toContain('"Add email"');
    expect(staffSource).toContain("Salon role");
    expect(staffSource).toContain("Approved mobile users retain Operations access");
  });
});
