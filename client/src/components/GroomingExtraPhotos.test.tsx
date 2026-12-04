import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { GroomingExtraPhotoGallery, GroomingExtraPhotosEditor } from "./GroomingExtraPhotos";

const photo = (n: number, caption = "") => ({ src: `/photo/${n}`, caption });

describe("GroomingExtraPhotoGallery", () => {
  it("renders nothing when there are no extra photos", () => {
    const { container } = render(<GroomingExtraPhotoGallery photos={[]} petName="Rex" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows each photo whole, with its caption", () => {
    render(<GroomingExtraPhotoGallery photos={[photo(1, "Teeth"), photo(2)]} petName="Rex" />);
    const teeth = screen.getByAltText("Rex: Teeth");
    expect(teeth).toHaveAttribute("src", "/photo/1");
    expect(teeth.className).toContain("object-contain");
    expect(screen.getByText("Teeth")).toBeInTheDocument();
    expect(screen.getByAltText("Rex, photo 2")).toBeInTheDocument();
  });
});

describe("GroomingExtraPhotosEditor", () => {
  const handlers = () => ({ onAdd: vi.fn(), onCaptionChange: vi.fn(), onRemove: vi.fn() });

  it("passes a chosen file to onAdd", () => {
    const h = handlers();
    render(<GroomingExtraPhotosEditor photos={[]} uploading={false} {...h} />);
    const file = new File(["x"], "teeth.jpg", { type: "image/jpeg" });
    fireEvent.change(screen.getByLabelText("Add an extra photo"), { target: { files: [file] } });
    expect(h.onAdd).toHaveBeenCalledWith(file);
  });

  it("edits a caption and removes a photo by position", () => {
    const h = handlers();
    render(<GroomingExtraPhotosEditor photos={[photo(1), photo(2, "Ear")]} uploading={false} {...h} />);
    fireEvent.change(screen.getByLabelText("Caption for extra photo 1"), { target: { value: "Teeth" } });
    expect(h.onCaptionChange).toHaveBeenCalledWith(0, "Teeth");
    fireEvent.click(screen.getByLabelText("Remove extra photo 2"));
    expect(h.onRemove).toHaveBeenCalledWith(1);
  });

  it("caps captions at 80 characters", () => {
    render(<GroomingExtraPhotosEditor photos={[photo(1)]} uploading={false} {...handlers()} />);
    expect(screen.getByLabelText("Caption for extra photo 1")).toHaveAttribute("maxLength", "80");
  });

  it("stops offering to add once six photos are on the card", () => {
    const six = [1, 2, 3, 4, 5, 6].map(n => photo(n));
    render(<GroomingExtraPhotosEditor photos={six} uploading={false} {...handlers()} />);
    expect(screen.queryByLabelText("Add an extra photo")).not.toBeInTheDocument();
    expect(screen.getByText("(6/6)")).toBeInTheDocument();
  });

  it("shows progress and blocks a second pick while uploading", () => {
    render(<GroomingExtraPhotosEditor photos={[]} uploading {...handlers()} />);
    expect(screen.getByText("Uploading...")).toBeInTheDocument();
    expect(screen.getByLabelText("Add an extra photo")).toBeDisabled();
  });
});
