/**
 * Declining an online booking request, with a text to the client.
 *
 * Ticket 0166 (Lauren, 14/12/2026): "how do I decline this and send a
 * text." There was only Approve; a request nobody wanted sat holding its
 * time until it went stale a day later, and the client heard nothing.
 *
 * The text is a suggestion the person declining can rewrite or leave
 * blank. It is only ever sent because somebody pressed Decline, so it is
 * a staff send ({trigger:"staff"}), not an automated one.
 */
export const DECLINE_TEXT_MAX = 480;

export type DeclineTextInput = {
  clientFirstName: string | null | undefined;
  petNames: readonly (string | null | undefined)[];
  /** Already formatted for the salon's time zone, e.g. "Tuesday 22 December". */
  date: string;
};

function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} & ${names[names.length - 1]}`;
}

export function defaultDeclineText(input: DeclineTextInput): string {
  const first = input.clientFirstName?.trim() || "there";
  const pets = joinNames(input.petNames.map(n => n?.trim() ?? "").filter(Boolean));
  const who = pets || "your dog";
  return `Hi ${first}, thanks for booking ${who} in for ${input.date}. Unfortunately we can't fit that booking in. Reply here or give us a call and we'll find another time.`;
}

/** What actually goes out: trimmed, and nothing at all when left blank. */
export function declineTextToSend(text: string | null | undefined): string | null {
  const t = (text ?? "").trim();
  return t.length > 0 ? t.slice(0, DECLINE_TEXT_MAX) : null;
}
