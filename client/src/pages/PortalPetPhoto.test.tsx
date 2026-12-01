import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/trpc", () => ({ trpc: {} }));
const { PortalPetPhoto } = await import("./ClientPortal");

describe("PortalPetPhoto (ticket 0120)", () => {
  it("asks the portal photo route for a signed-in client", () => {
    render(<PortalPetPhoto petId={42} petName="Reggie" />);
    expect(screen.getByRole("img", { name: "Reggie" })).toHaveAttribute("src", "/api/portal/pets/42/photo");
  });
  it("carries a portal link's token", () => {
    render(<PortalPetPhoto petId={42} petName="Reggie" token="a b" />);
    expect(screen.getByRole("img", { name: "Reggie" })).toHaveAttribute("src", "/api/portal/pets/42/photo?token=a%20b");
  });
  it("uses the staff route on a staff preview", () => {
    render(<PortalPetPhoto petId={42} petName="Reggie" preview />);
    expect(screen.getByRole("img", { name: "Reggie" })).toHaveAttribute("src", "/api/pets/42/photo?v=thumb96");
  });
  it("shows the dog's initial when there is no photo", () => {
    render(<PortalPetPhoto petId={42} petName="Reggie" />);
    fireEvent.error(screen.getByRole("img", { name: "Reggie" }));
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByText("R")).toBeInTheDocument();
  });
});
