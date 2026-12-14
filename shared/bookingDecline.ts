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

/**
 * Andy's wording, 14/12/2026 (Lauren asked "What does the customer receive
 * if it's declined"; Andy wrote it at 5:04 pm), after a greeting. The dogs
 * and the day are no longer named: the client knows which booking they
 * made, and staff can still edit the text before it goes.
 */
export const DECLINE_TEXT_BODY =
  "At this time, we are currently not able to confirm your booking. This could be for a number of reasons. Please select another date and time, or call the salon during business hours.";

export function defaultDeclineText(input: DeclineTextInput): string {
  const first = input.clientFirstName?.trim() || "there";
  // "Hi Sam, at this time, ..." reads as one sentence; the body is otherwise Andy's, word for word.
  return `Hi ${first}, ${DECLINE_TEXT_BODY.charAt(0).toLowerCase()}${DECLINE_TEXT_BODY.slice(1)}`;
}

/** What actually goes out: trimmed, and nothing at all when left blank. */
export function declineTextToSend(text: string | null | undefined): string | null {
  const t = (text ?? "").trim();
  return t.length > 0 ? t.slice(0, DECLINE_TEXT_MAX) : null;
}
