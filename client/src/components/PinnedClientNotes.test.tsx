import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PinnedClientNotes } from "./PinnedClientNotes";

describe("PinnedClientNotes", () => {
  it("shows pinned notes in bold and leaves the rest out", () => {
    render(<PinnedClientNotes notes={[
      { id: 1, body: "Prepaid membership - use store credit", pinned: true },
      { id: 2, body: "Likes a short face", pinned: false },
    ]} />);
    const note = screen.getByText("Prepaid membership - use store credit");
    expect(note.closest("p")).toHaveClass("font-bold");
    expect(screen.queryByText("Likes a short face")).not.toBeInTheDocument();
  });

  it("renders nothing when no note is pinned", () => {
    const { container } = render(<PinnedClientNotes notes={[{ id: 2, body: "Likes a short face", pinned: false }]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
