import { describe, expect, it } from "vitest";
import { countThreadsBySection, threadSection } from "./messageThreadSection";

describe("threadSection", () => {
  it("files a conversation ending in the client's Y under confirmations", () => {
    expect(
      threadSection({ lastDirection: "inbound", lastReplyIntent: "confirm" })
    ).toBe("confirmations");
  });

  it("files a conversation ending in the client's N under confirmations", () => {
    expect(
      threadSection({ lastDirection: "inbound", lastReplyIntent: "cancel" })
    ).toBe("confirmations");
  });

  it("keeps anything the client wrote that was not a bare Y or N in messages", () => {
    expect(
      threadSection({ lastDirection: "inbound", lastReplyIntent: "unknown" })
    ).toBe("messages");
    expect(
      threadSection({ lastDirection: "inbound", lastReplyIntent: null })
    ).toBe("messages");
  });

  it("keeps a conversation the salon spoke last in messages", () => {
    // e.g. a staff reply after the Y, or an unanswered reminder.
    expect(
      threadSection({ lastDirection: "outbound", lastReplyIntent: null })
    ).toBe("messages");
    expect(threadSection({ lastDirection: "outbound" })).toBe("messages");
  });
});

describe("countThreadsBySection", () => {
  it("counts totals and unread conversations per section", () => {
    const counts = countThreadsBySection([
      { lastDirection: "inbound", lastReplyIntent: "confirm", unreadCount: 1 },
      { lastDirection: "inbound", lastReplyIntent: "cancel", unreadCount: 0 },
      { lastDirection: "inbound", lastReplyIntent: "unknown", unreadCount: 3 },
      { lastDirection: "outbound", lastReplyIntent: null, unreadCount: 0 },
    ]);
    expect(counts).toEqual({
      confirmations: { total: 2, unread: 1 },
      messages: { total: 2, unread: 1 },
    });
  });
});
