/**
 * A dog's coat colour, picked from a list.
 *
 * Lauren, 17/12/2026 (fix desk 0177): "can we add colour selection box? to
 * tell them apart", over a screenshot of one household's three dogs of the
 * same breed, two in the same size band, whose cards were identical.
 *
 * Stored in pets.colour, which has been in the schema since the start and
 * held a value on one dog in 12,619 when this was written: nothing ever
 * showed or edited it. A short list rather than free text, so the same
 * colour reads the same on every dog; a colour already stored that is not
 * on the list is kept and shown as it is.
 */
export const DOG_COLOURS = [
  "Black",
  "White",
  "Cream",
  "Apricot",
  "Red",
  "Gold",
  "Fawn",
  "Tan",
  "Brown",
  "Chocolate",
  "Grey",
  "Silver",
  "Blue",
  "Black and white",
  "Black and tan",
  "Brown and white",
  "Tricolour",
  "Brindle",
  "Merle",
  "Sable",
  "Parti",
] as const;

/** The colour as the card should say it, or null when none is set. */
export function dogColourLabel(stored: string | null | undefined): string | null {
  const value = (stored ?? "").trim();
  if (!value) return null;
  const known = DOG_COLOURS.find((c) => c.toLowerCase() === value.toLowerCase());
  return known ?? value;
}

/**
 * The choices to offer for a dog: the list, plus the dog's own stored
 * colour when it is not on the list, so editing never silently drops it.
 */
export function dogColourChoices(stored: string | null | undefined): string[] {
  const label = dogColourLabel(stored);
  const list: string[] = [...DOG_COLOURS];
  return label && !list.includes(label) ? [label, ...list] : list;
}
