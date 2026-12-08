import { describe, it, expect, beforeAll } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { TailStylePicker } from "./TailStylePicker";

/* Radix Select reaches for these, which jsdom does not have. */
beforeAll(() => {
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
});

function Harness({ initial = "" }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <TailStylePicker value={value} onChange={setValue} />
      <output data-testid="saved">{value}</output>
    </>
  );
}

const choose = (name: string) => {
  fireEvent.keyDown(screen.getByRole("combobox", { name: "Tail Style" }), {
    key: "Enter",
  });
  fireEvent.click(screen.getByRole("option", { name }));
};

/* Fix desk 0153, Lauren, 08/12/2026: "Long, leave tail, trim, shave, lions tail." */
describe("tail style drop-down", () => {
  it("saves the style picked from the list", () => {
    render(<Harness />);
    expect(
      screen.getByRole("combobox", { name: "Tail Style" })
    ).toHaveTextContent("Not set");
    choose("Lion's tail");
    expect(screen.getByTestId("saved")).toHaveTextContent("Lion's tail");
    expect(screen.queryByLabelText("Other tail style")).not.toBeInTheDocument();
  });

  it("lets anything else be typed under Other", () => {
    render(<Harness />);
    choose("Other…");
    fireEvent.change(screen.getByLabelText("Other tail style"), {
      target: { value: "Pom-pom" },
    });
    expect(screen.getByTestId("saved")).toHaveTextContent("Pom-pom");
  });

  it("shows an older free-text style under Other, unchanged", () => {
    render(<Harness initial="Pom-pom" />);
    expect(
      screen.getByRole("combobox", { name: "Tail Style" })
    ).toHaveTextContent("Other…");
    expect(screen.getByLabelText("Other tail style")).toHaveValue("Pom-pom");
  });

  it("clears back to nothing", () => {
    render(<Harness initial="Shave" />);
    choose("Not set");
    expect(screen.getByTestId("saved")).toBeEmptyDOMElement();
  });
});
