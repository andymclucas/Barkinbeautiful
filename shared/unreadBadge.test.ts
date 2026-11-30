import { describe, expect, it } from "vitest";
import { unreadBadgeLabel } from "./unreadBadge";

describe("unread badge on Messages (30/11/2026)", () => {
  it("says when the only unread is a missed call", () => {
    expect(unreadBadgeLabel(0, 1)).toBe("1 missed call unread");
    expect(unreadBadgeLabel(0, 2)).toBe("2 missed calls unread");
  });

  it("keeps the plain count for texts, and names both together", () => {
    expect(unreadBadgeLabel(3, 0)).toBe("3 unread");
    expect(unreadBadgeLabel(2, 1)).toBe("2 unread · 1 missed call");
  });

  it("shows nothing when all is read", () => {
    expect(unreadBadgeLabel(0, 0)).toBeNull();
  });
});
