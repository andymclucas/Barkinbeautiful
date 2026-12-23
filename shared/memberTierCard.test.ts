import { describe, expect, it } from "vitest";
import { clientMemberTier, groomCountLabel, memberTierLadder, MEMBER_TIERS } from "./memberTierCard";

describe("clientMemberTier", () => {
  it("is the highest ACTIVE tier across the family's dogs", () => {
    expect(clientMemberTier([
      { tier: "bronze", status: "active" },
      { tier: "gold", status: "active" },
      { tier: "silver", status: "active" },
    ])).toBe("gold");
  });

  it("ignores paused, cancelled and pending memberships", () => {
    expect(clientMemberTier([
      { tier: "diamond", status: "cancelled" },
      { tier: "platinum", status: "paused" },
      { tier: "gold", status: "pending_payment" },
      { tier: "bronze", status: "active" },
    ])).toBe("bronze");
  });

  it("is null with no active membership, or an unknown tier", () => {
    expect(clientMemberTier([])).toBeNull();
    expect(clientMemberTier([{ tier: "gold", status: "cancelled" }])).toBeNull();
    expect(clientMemberTier([{ tier: "emerald", status: "active" }])).toBeNull();
  });

  it("ranks platinum between gold and diamond", () => {
    expect(clientMemberTier([{ tier: "platinum", status: "active" }, { tier: "gold", status: "active" }])).toBe("platinum");
    expect(clientMemberTier([{ tier: "platinum", status: "active" }, { tier: "diamond", status: "active" }])).toBe("diamond");
  });
});

describe("memberTierLadder", () => {
  it("draws all five tiers, Bronze to Diamond, marked against the current one", () => {
    const ladder = memberTierLadder("gold");
    expect(ladder.map((s) => s.tier)).toEqual([...MEMBER_TIERS]);
    expect(ladder.map((s) => s.state)).toEqual(["below", "below", "current", "above", "above"]);
    expect(ladder[0].label).toBe("Bronze");
  });

  it("has nothing above Diamond and nothing below Bronze", () => {
    expect(memberTierLadder("diamond").filter((s) => s.state === "above")).toHaveLength(0);
    expect(memberTierLadder("bronze").filter((s) => s.state === "below")).toHaveLength(0);
  });
});

describe("groomCountLabel", () => {
  it("pluralises", () => {
    expect(groomCountLabel(1)).toBe("1 groom");
    expect(groomCountLabel(21)).toBe("21 grooms");
    expect(groomCountLabel(0)).toBe("0 grooms");
  });
});

describe("clientMemberTier with a wider count (ticket 0194)", () => {
  it("keeps the tier of a membership whose card declined when asked to", async () => {
    const { clientMemberTier } = await import("./memberTierCard");
    const { showsMemberTag } = await import("./memberTag");
    const rows = [{ tier: "silver", status: "pending_payment" }];
    expect(clientMemberTier(rows)).toBeNull();
    expect(clientMemberTier(rows, showsMemberTag)).toBe("silver");
  });
});
