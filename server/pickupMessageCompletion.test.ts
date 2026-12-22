import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canSendPickupMessage } from "@shared/pickupMessage";

/**
 * NOTE ON APPROACH — these are source-text assertions, not behavioural tests.
 *
 * vitest.config.ts runs only `server/**` in a node environment, so there is no
 * jsdom and no way to render WorkflowBoard.tsx. Until a client test environment
 * exists, this file guards the pickup-SMS contract by reading source text.
 *
 * That makes it brittle: it asserts structure, not behaviour, and a harmless
 * refactor can break it (it already did once — the prompt moved from `complete`
 * to `ready` and these assertions went stale). Anchors below are therefore
 * chosen to be as stable as possible, and each has an explicit failure message.
 *
 * Do not add more tests of this kind. Extract logic into `shared/` as a pure
 * function and test that instead. See CLAUDE.md §7.
 */

const routerSource = readFileSync(new URL("./routers.ts", import.meta.url), "utf8");
const workflowSource = readFileSync(new URL("../client/src/pages/WorkflowBoard.tsx", import.meta.url), "utf8");
const clientProfileSource = readFileSync(new URL("../client/src/pages/ClientDetail.tsx", import.meta.url), "utf8");

describe("completed Workflow pickup messaging", () => {
  it("uses only appointment-scoped primary or saved additional contacts", () => {
    expect(routerSource).toContain("getPickupRecipients: operationalProcedure");
    expect(routerSource).toContain("sendPickupMessage: operationalProcedure");
    expect(routerSource).toContain('recipientType: z.enum(["primary", "additional"])');
    expect(routerSource).toContain("eq(clientContacts.clientId, appointment.clientId)");
    expect(routerSource).toContain("eq(clientContacts.tenantId, appointment.tenantId)");
    expect(routerSource).toContain("requireApprovedStaffAppointmentAccess(db, ctx, appointment.id)");
  });

  it("allows a pickup message once the dog is ready, and only through the explicit send route", () => {
    const pickupStart = routerSource.indexOf("getPickupRecipients: operationalProcedure");
    const pickupSection = routerSource.slice(pickupStart, routerSource.indexOf("getLogs: protectedProcedure", pickupStart));
    // Both procedures must defer to the shared rule rather than carrying
    // their own copy of it. Two copies of that line are what let the guard
    // drift from the board: the prompt moved to `ready` in 16bf5e3 and
    // these kept demanding `complete`, so the dialog opened and the Send
    // button was dead every single time. This file even asserted BOTH at
    // once — see the `ready` test below — and stayed green for the lot.
    // Three since 22/12/2026: schedulePickupMessage (fix desk 0189) asks
    // the same rule before holding a text.
    expect(pickupSection.split("canSendPickupMessage(appointment.workflowState)").length - 1).toBe(3);
    expect(pickupSection).not.toContain('workflowState !== "complete"');
    // Anchored WITHOUT the closing bracket on purpose. The previous
    // version broke the moment sendSms gained a tenantId argument for SMS
    // metering, while the behaviour it guards — this section texts the
    // chosen recipient — was completely unchanged. That is exactly the
    // brittleness this file's own note warns about.
    // Since 22/12/2026 (fix desk 0189) the send lives in one helper,
    // sendPickupTextNow, shared by Send now and a held text, so the two
    // cannot differ. The section delegates to it; the helper texts the
    // chosen recipient and logs a ready_pickup row.
    expect(pickupSection).toContain("await sendPickupTextNow(db, appointment, recipient)");
    const helperStart = routerSource.indexOf("async function sendPickupTextNow(");
    expect(helperStart, "sendPickupTextNow not found").toBeGreaterThan(-1);
    const helper = routerSource.slice(helperStart, routerSource.indexOf("export async function sendDuePickupTexts", helperStart));
    expect(helper).toContain("await sendSms(recipient.phone, body");
    expect(helper).toContain('type: "ready_pickup"');
  });

  it("opens the reviewable recipient picker when a dog becomes READY, not on completion", () => {
    // The prompt deliberately fires on the `ready` transition rather than on
    // `complete`: by the time a dog is marked complete/OUT the client may
    // already have collected them (commit 16bf5e3). See the comment in the
    // `update` callback in WorkflowBoard.tsx.
    const updateStart = workflowSource.indexOf("const update = useCallback");
    const updateEnd = workflowSource.indexOf("const sendPickupMessage");
    expect(updateStart, "update callback not found").toBeGreaterThan(-1);
    expect(updateEnd).toBeGreaterThan(updateStart);
    const updateHandler = workflowSource.slice(updateStart, updateEnd);

    expect(updateHandler).toContain('fields.workflowState === "ready"');
    expect(updateHandler).toContain("setPickupMessageAppointment");
    // Opening a picker is not sending. Nothing here may transmit.
    expect(updateHandler).not.toContain("sendPickupMessage.mutate");

    // Completion must NOT re-open the picker or send anything.
    const completionStart = workflowSource.indexOf("const completeAppointment");
    const completionEnd = workflowSource.indexOf("const advanceStage");
    expect(completionStart, "completeAppointment not found").toBeGreaterThan(-1);
    expect(completionEnd).toBeGreaterThan(completionStart);
    const completionHandler = workflowSource.slice(completionStart, completionEnd);

    expect(completionHandler).not.toContain("setPickupMessageAppointment");
    expect(completionHandler).not.toContain("sendPickupMessage.mutate");
  });

  it("never sends the pickup SMS automatically — only from an explicit user action", () => {
    // The single call site must be an onClick handler. If a mutation success
    // handler ever calls it, clients get texted without anyone reviewing the
    // recipient or the message body.
    const callSites = workflowSource.split("sendPickupMessage.mutate").length - 1;
    expect(callSites, "expected exactly one sendPickupMessage.mutate call site").toBe(1);

    const callIndex = workflowSource.indexOf("sendPickupMessage.mutate");
    const enclosing = workflowSource.slice(Math.max(0, callIndex - 400), callIndex);
    expect(enclosing, "the only send must be inside an onClick").toContain("onClick");

    // And the review UI the operator confirms through must exist.
    expect(workflowSource).toContain("Send ready-for-pickup message");
    expect(workflowSource).toContain("SMS preview");
    expect(workflowSource).toContain('"Send SMS"');
    expect(workflowSource).toContain("Not now");
  });

  it("keeps DELETING a pickup contact administrator-only", () => {
    // Adding one went operational on 14/10/2026 — whoever is on the desk
    // is who learns that the daughter does the pickup, and routing it via
    // an owner means it goes on the whiteboard instead. Deleting did not:
    // it clears the contact off future bookings and destroys the only
    // record of the name and number.
    //
    // addContact's own level is pinned properly in procedureSurface.test.ts
    // rather than asserted as source text here.
    expect(routerSource).toContain("removeContact: adminProcedure");
    expect(clientProfileSource).toContain("Pickup contacts");
    expect(clientProfileSource).toContain("Additional pickup contact saved");
  });
});

/**
 * The rule itself, tested as behaviour rather than as source text — which
 * is what the note at the top of this file asks for, and what would have
 * caught the bug Lauren reported on 13/10/2026.
 */
describe("canSendPickupMessage", () => {
  it("allows the text once the dog is ready", () => {
    // `ready` is the state the message is ABOUT: done, waiting to be
    // collected. It is also when the board opens the dialog.
    expect(canSendPickupMessage("ready")).toBe(true);
  });

  it("still allows it after the dog is marked out", () => {
    // So a text can go late if nobody got to it at the time.
    expect(canSendPickupMessage("complete")).toBe(true);
  });

  it("refuses every stage before the dog is finished", () => {
    for (const state of [
      "scheduled", "checked_in", "waiting_for_bath", "bathing",
      "waiting_for_dry", "drying", "waiting_for_groom", "grooming",
    ]) {
      expect(canSendPickupMessage(state), `${state} must not allow a pickup text`).toBe(false);
    }
  });

  it("refuses a dog that never arrived", () => {
    expect(canSendPickupMessage("cancelled")).toBe(false);
    expect(canSendPickupMessage("no_show")).toBe(false);
  });

  it("refuses nothing at all rather than throwing", () => {
    expect(canSendPickupMessage(null)).toBe(false);
    expect(canSendPickupMessage(undefined)).toBe(false);
    expect(canSendPickupMessage("")).toBe(false);
  });
});
