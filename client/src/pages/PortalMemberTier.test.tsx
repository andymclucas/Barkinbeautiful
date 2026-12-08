import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/lib/trpc", () => ({ trpc: {} }));
const { PortalMemberTier } = await import("./ClientPortal");

describe("PortalMemberTier (01/12/2026)", () => {
  it("shows a member their tier banner, groom count and ladder", () => {
    render(<PortalMemberTier memberships={[{ tier: "silver", status: "active" }, { tier: "gold", status: "active" }]} completedGrooms={37} />);
    expect(screen.getByTestId("member-tier-banner")).toHaveTextContent("Gold member · 37 grooms with us");
    expect(screen.getByTestId("member-tier-ladder")).toBeInTheDocument();
    expect(screen.getByText("37 grooms with us")).toBeInTheDocument();
  });

  it("shows nothing to a client with no active membership", () => {
    const { container } = render(<PortalMemberTier memberships={[{ tier: "gold", status: "cancelled" }]} completedGrooms={12} />);
    expect(container).toBeEmptyDOMElement();
  });
});
