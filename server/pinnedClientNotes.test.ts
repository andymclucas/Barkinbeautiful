import { describe, expect, it } from "vitest";
import { pinnedClientNotes } from "../shared/pinnedClientNotes";

describe("pinnedClientNotes", () => {
  it("keeps only pinned notes, in the order given", () => {
    const notes = [
      { id: 1, body: "Prepaid membership - use store credit", pinned: true },
      { id: 2, body: "Likes a short face", pinned: false },
      { id: 3, body: "Gate code changes monthly", pinned: true },
    ];
    expect(pinnedClientNotes(notes).map(n => n.id)).toEqual([1, 3]);
  });

  it("drops a pinned note with nothing in it", () => {
    expect(pinnedClientNotes([{ id: 1, body: "   ", pinned: true }])).toEqual([]);
  });

  it("is empty when there are no notes yet", () => {
    expect(pinnedClientNotes(undefined)).toEqual([]);
    expect(pinnedClientNotes(null)).toEqual([]);
    expect(pinnedClientNotes([])).toEqual([]);
  });
});
