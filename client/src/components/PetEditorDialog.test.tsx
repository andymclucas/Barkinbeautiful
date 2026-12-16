import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const updateDetails = vi.fn();
const create = vi.fn();

vi.mock("@/lib/trpc", () => {
  const mutation = (spy: (input: unknown) => void) => () => ({
    isPending: false,
    mutate: (input: unknown) => spy(input),
    mutateAsync: async (input: unknown) => spy(input),
  });
  return {
    trpc: {
      pets: {
        create: { useMutation: mutation((i) => create(i)) },
        updateDetails: { useMutation: mutation((i) => updateDetails(i)) },
        updateSizeBand: { useMutation: mutation(() => {}) },
        remove: { useMutation: mutation(() => {}) },
      },
    },
  };
});
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/components/BreedInput", () => ({
  BreedInput: ({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) => (
    <input id={id} value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));

import { PetEditorDialog } from "./PetEditorDialog";

/** Lauren, 24/11/2026: "it wont let me edit the dogs Gender". */
describe("PetEditorDialog gender", () => {
  beforeEach(() => { updateDetails.mockClear(); create.mockClear(); });

  it("shows the dog's gender and sends it, with desexed, when saved", async () => {
    const user = userEvent.setup({ delay: null });
    render(
      <PetEditorDialog
        open
        clientId={1}
        pet={{ id: 7, name: "Penny", breed: "Shoodle", sizeBand: null, gender: "female", desexed: false }}
        onClose={() => {}}
        onSaved={() => {}}
      />,
    );
    expect(screen.getByRole("combobox", { name: "Gender" })).toHaveTextContent("Female");
    await user.click(screen.getByRole("checkbox", { name: "Desexed" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(updateDetails).toHaveBeenCalledWith(expect.objectContaining({ petId: 7, gender: "female", desexed: true }));
  });

  it("treats a dog with no gender on file as not known", () => {
    render(
      <PetEditorDialog
        open
        clientId={1}
        pet={{ id: 8, name: "Louie", breed: null, sizeBand: null }}
        onClose={() => {}}
        onSaved={() => {}}
      />,
    );
    expect(screen.getByRole("combobox", { name: "Gender" })).toHaveTextContent("Not known");
  });

  it("sends the gender for a new dog too", async () => {
    const user = userEvent.setup({ delay: null });
    render(<PetEditorDialog open clientId={3} pet={null} onClose={() => {}} onSaved={() => {}} />);
    await user.type(screen.getByLabelText("Name *"), "Rex");
    await user.click(screen.getByRole("button", { name: "Add dog" }));
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ clientId: 3, name: "Rex", gender: "unknown", desexed: false }));
  });
});

/*
 * Fix desk 0177, Lauren 17/12/2026: "can we add colour selection box? to
 * tell them apart".
 */
describe("PetEditorDialog colour", () => {
  beforeEach(() => {
    updateDetails.mockClear();
    create.mockClear();
    // Radix Select reaches for these, which jsdom does not have.
    Element.prototype.hasPointerCapture ??= () => false;
    Element.prototype.releasePointerCapture ??= () => {};
    Element.prototype.scrollIntoView ??= () => {};
  });

  it("shows the stored colour as the list spells it", () => {
    render(
      <PetEditorDialog
        open clientId={1}
        pet={{ id: 9, name: "Bo", breed: null, sizeBand: null, colour: "white" }}
        onClose={() => {}} onSaved={() => {}}
      />,
    );
    expect(screen.getByRole("combobox", { name: "Colour" })).toHaveTextContent("White");
  });

  it("leaves the colour alone when only the name changes", async () => {
    const user = userEvent.setup({ delay: null });
    render(
      <PetEditorDialog
        open clientId={1}
        pet={{ id: 9, name: "Bo", breed: null, sizeBand: null, colour: "white" }}
        onClose={() => {}} onSaved={() => {}}
      />,
    );
    await user.type(screen.getByLabelText("Name *"), "b");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(updateDetails).toHaveBeenCalledWith(expect.not.objectContaining({ colour: expect.anything() }));
  });

  it("saves a colour picked from the list", async () => {
    const user = userEvent.setup({ delay: null });
    render(
      <PetEditorDialog
        open clientId={1}
        pet={{ id: 10, name: "Max", breed: "Border Collie", sizeBand: null }}
        onClose={() => {}} onSaved={() => {}}
      />,
    );
    await user.click(screen.getByRole("combobox", { name: "Colour" }));
    await user.click(screen.getByRole("option", { name: "Black and white" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(updateDetails).toHaveBeenCalledWith(expect.objectContaining({ petId: 10, colour: "Black and white" }));
  });
});
