import { describe, expect, it } from "vitest";
import { DOG_COLOURS, dogColourChoices, dogColourLabel } from "../shared/dogColour";

describe("dog colour (fix desk 0177)", () => {
  it("says nothing for a dog with no colour", () => {
    expect(dogColourLabel(null)).toBeNull();
    expect(dogColourLabel("  ")).toBeNull();
  });

  it("reads a stored colour as the list spells it", () => {
    // The one colour on file when this was built was stored lower case.
    expect(dogColourLabel("white")).toBe("White");
    expect(dogColourLabel("BLACK AND TAN")).toBe("Black and tan");
  });

  it("keeps a colour that is not on the list, as it was written", () => {
    expect(dogColourLabel("Liver roan")).toBe("Liver roan");
    expect(dogColourChoices("Liver roan")[0]).toBe("Liver roan");
    expect(dogColourChoices("Liver roan")).toHaveLength(DOG_COLOURS.length + 1);
  });

  it("offers the plain list for a listed colour or none", () => {
    expect(dogColourChoices("white")).toEqual([...DOG_COLOURS]);
    expect(dogColourChoices(null)).toEqual([...DOG_COLOURS]);
  });
});
