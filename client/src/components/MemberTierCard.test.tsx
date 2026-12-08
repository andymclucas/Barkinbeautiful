import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemberTierBanner, MemberTierLadder, MemberTierPill } from "./MemberTierCard";

describe("MemberTierBanner", () => {
  it("names the tier and the groom count", () => {
    render(<MemberTierBanner tier="gold" grooms={21} />);
    const banner = screen.getByTestId("member-tier-banner");
    expect(banner).toHaveAttribute("data-tier", "gold");
    expect(banner).toHaveTextContent("Gold member · 21 grooms with us");
  });

  it("says 1 groom, not 1 grooms", () => {
    render(<MemberTierBanner tier="bronze" grooms={1} />);
    expect(screen.getByTestId("member-tier-banner")).toHaveTextContent("Bronze member · 1 groom with us");
  });
});

describe("MemberTierLadder", () => {
  it("shows all five tiers and marks only the client's own as current", () => {
    render(<MemberTierLadder tier="platinum" />);
    const steps = screen.getAllByRole("listitem");
    expect(steps.map((s) => s.textContent)).toEqual(["Bronze", "Silver", "Gold", "Platinum", "Diamond"]);
    expect(steps.map((s) => s.getAttribute("data-state"))).toEqual(["below", "below", "below", "current", "above"]);
    expect(steps.filter((s) => s.getAttribute("aria-current") === "true")).toHaveLength(1);
  });

  it("offers nothing to unlock", () => {
    render(<MemberTierLadder tier="silver" />);
    expect(screen.getByTestId("member-tier-ladder")).not.toHaveTextContent(/more for|unlock/i);
  });
});

describe("MemberTierPill", () => {
  it("shows the tier name", () => {
    render(<MemberTierPill tier="diamond" />);
    expect(screen.getByText("Diamond")).toBeInTheDocument();
  });
});
