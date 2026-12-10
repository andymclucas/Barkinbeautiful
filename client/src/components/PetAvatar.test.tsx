import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { PetAvatar } from "./PetAvatar";

// Ticket 0160: tell look-alike dogs apart on the Workflow board.
describe("PetAvatar zoom", () => {
  it("does not fetch the full photo until the zoom is opened", () => {
    render(<PetAvatar petId={7} petName="Nala" zoomable />);
    const imgs = Array.from(document.querySelectorAll("img")).map((i) => i.getAttribute("src"));
    expect(imgs).toEqual(["/api/pets/7/photo?v=thumb96"]);
  });

  it("opens the large photo on a tap without opening the row underneath", () => {
    const rowClick = vi.fn();
    render(
      <div onClick={rowClick}>
        <PetAvatar petId={7} petName="Nala" zoomable />
      </div>,
    );
    fireEvent.click(screen.getByRole("button", { name: /larger photo of Nala/ }));
    const large = Array.from(document.querySelectorAll("img")).find((i) => i.getAttribute("src")?.includes("size=full"));
    expect(large).toBeTruthy();
    expect(rowClick).not.toHaveBeenCalled();
  });

  it("closes again on a second tap", () => {
    render(<PetAvatar petId={7} petName="Nala" zoomable />);
    const button = screen.getByRole("button", { name: /larger photo of Nala/ });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(Array.from(document.querySelectorAll("img")).some((i) => i.getAttribute("src")?.includes("size=full"))).toBe(false);
  });

  it("stays a plain picture where zoom is not asked for", () => {
    render(<PetAvatar petId={7} petName="Nala" />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
