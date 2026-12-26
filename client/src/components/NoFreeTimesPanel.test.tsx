import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { NoFreeTimesPanel } from "./NoFreeTimesPanel";

describe("NoFreeTimesPanel", () => {
  it("offers the waitlist and both ways to contact the salon", () => {
    render(<NoFreeTimesPanel withGroomer={false} phone="07 3823 4567" email="hello@example.com" waitlistOpen />);
    expect(screen.getByText("No free times in the next 3 months")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Join the waitlist" })).toHaveAttribute("href", "/waitlist");
    expect(screen.getByRole("link", { name: /07 3823 4567/ })).toHaveAttribute("href", "tel:0738234567");
    expect(screen.getByRole("link", { name: /hello@example.com/ })).toHaveAttribute("href", "mailto:hello@example.com");
  });

  it("leaves the waitlist out while it takes no sign-ups", () => {
    render(<NoFreeTimesPanel withGroomer={false} phone="07 3823 4567" email={null} waitlistOpen={false} />);
    expect(screen.queryByRole("link", { name: "Join the waitlist" })).toBeNull();
    expect(screen.getByText(/please contact the salon/)).toBeInTheDocument();
  });

  it("suggests any groomer when the search was for one", () => {
    render(<NoFreeTimesPanel withGroomer phone={null} email={null} waitlistOpen />);
    expect(screen.getByText("No free times with this groomer in the next 3 months")).toBeInTheDocument();
    expect(screen.getByText(/Try No preferred groomer/)).toBeInTheDocument();
  });
});
