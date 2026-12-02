import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MembershipGroomLinkBox } from "./MembershipGroomLink";

describe("MembershipGroomLinkBox", () => {
  it("says the dog is on a membership and that extras stay billed", () => {
    render(<MembershipGroomLinkBox petName="Leo" membershipName="Diamond Gold" pending={false} onLink={() => {}} />);
    expect(screen.getByText(/Leo is on a membership/)).toBeInTheDocument();
    expect(screen.getByTestId("membership-groom-link")).toHaveTextContent("Diamond Gold");
    expect(screen.getByTestId("membership-groom-link")).toHaveTextContent("Extras stay on the bill");
  });

  it("links on press", () => {
    const onLink = vi.fn();
    render(<MembershipGroomLinkBox petName="Leo" membershipName={null} pending={false} onLink={onLink} />);
    fireEvent.click(screen.getByRole("button", { name: "Mark as membership groom" }));
    expect(onLink).toHaveBeenCalledTimes(1);
  });

  it("cannot be pressed twice while saving", () => {
    render(<MembershipGroomLinkBox petName="Leo" membershipName={null} pending onLink={() => {}} />);
    expect(screen.getByRole("button")).toBeDisabled();
  });
});
