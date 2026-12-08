/**
 * The tail styles offered on a style card.
 *
 * Fix desk 0153, Lauren, 08/12/2026, with Megs agreeing: "Long, leave
 * tail, trim, shave, lions tail." The field was free text, so the same
 * cut was written five ways and none of it could be picked quickly.
 *
 * The chosen label is what gets saved, in the same text column as before,
 * so the history, the printout and "Use last style" need no change. A
 * card written before this (or a style not in the list) is kept as
 * "Other" with its own words.
 */
export const TAIL_STYLES = [
  "Long / leave tail",
  "Trim",
  "Shave",
  "Lion's tail",
] as const;

export const TAIL_STYLE_OTHER = "__other__";

/** Which drop-down entry a saved tail style belongs under: "" for none, a listed style, or Other. */
export function tailStyleChoice(value: string | null | undefined): string {
  const text = (value ?? "").trim();
  if (!text) return "";
  const listed = TAIL_STYLES.find(
    style => style.toLowerCase() === text.toLowerCase()
  );
  return listed ?? TAIL_STYLE_OTHER;
}
