import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PetPhotoHover } from "./PetPhotoHover";

describe("PetPhotoHover", () => {
  it("loads nothing large until the photo is hovered", () => {
    render(
      <PetPhotoHover petId={42} petName="Daisy">
        <span>thumb</span>
      </PetPhotoHover>,
    );
    expect(screen.getByText("thumb")).toBeInTheDocument();
    expect(screen.queryByTestId("pet-photo-hover-image")).toBeNull();
  });

  it("shows the full-size photo on hover", async () => {
    const user = userEvent.setup();
    render(
      <PetPhotoHover petId={42} petName="Daisy">
        <span>thumb</span>
      </PetPhotoHover>,
    );
    await user.hover(screen.getByTestId("pet-photo-hover-trigger"));
    const img = await screen.findByTestId("pet-photo-hover-image", {}, { timeout: 2000 });
    expect(img).toHaveAttribute("src", "/api/pets/42/photo?size=full");
    expect(img).toHaveAttribute("alt", "Daisy");
  });

  it("gives a dog with no id no hover at all", () => {
    render(
      <PetPhotoHover petId={null} petName="Daisy">
        <span>thumb</span>
      </PetPhotoHover>,
    );
    expect(screen.queryByTestId("pet-photo-hover-trigger")).toBeNull();
    expect(screen.getByText("thumb")).toBeInTheDocument();
  });
});
