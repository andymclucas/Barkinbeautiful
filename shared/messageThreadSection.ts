/**
 * Which part of Messages a conversation sits in.
 *
 * Lauren, 09/12/2026: "Is there a way to have a separate inbox for
 * Reminder confirmations so I don't need to sift through all the
 * messages?" Andy asked for it the same day: confirmations and declines
 * of appointments in their own section.
 *
 * Measured over the 30 days before: 458 of 1,088 inbound texts were a
 * bare Y and 18 a bare N — nearly half of what staff scrolled past was a
 * reply the system had already understood (and, for most of them, already
 * acted on; see shared/inboundReplyAction.ts).
 *
 * The rule is the NEWEST message, deliberately:
 *
 * - A conversation whose last word from the client is a recognised Y or N
 *   (classifyInboundReply: exact keywords only, so "yes but can we make
 *   it 10?" is NOT one) goes to Confirmations.
 * - The moment they text anything else, or the salon replies, it is back
 *   in Messages. A client who says "Y" and then asks a question must not
 *   have the question filed away under confirmations.
 *
 * A search ignores sections: somebody looking for a client wants every
 * conversation that matches, wherever it is filed.
 */
export type MessageSection = "messages" | "confirmations";

export type SectionableThread = {
  lastDirection: string;
  lastReplyIntent?: string | null;
};

/** Is this one message a bare Y or N the system recognised? */
export function isConfirmationReply(replyIntent: string | null | undefined): boolean {
  return replyIntent === "confirm" || replyIntent === "cancel";
}

/** The reply intents that count as confirmations, for SQL filters. */
export const CONFIRMATION_REPLY_INTENTS = ["confirm", "cancel"] as const;

export function threadSection(thread: SectionableThread): MessageSection {
  return thread.lastDirection === "inbound" && isConfirmationReply(thread.lastReplyIntent)
    ? "confirmations"
    : "messages";
}

export type SectionCounts = Record<
  MessageSection,
  { total: number; unread: number }
>;

export function countThreadsBySection(
  threads: readonly (SectionableThread & { unreadCount: number })[]
): SectionCounts {
  const counts: SectionCounts = {
    messages: { total: 0, unread: 0 },
    confirmations: { total: 0, unread: 0 },
  };
  for (const t of threads) {
    const c = counts[threadSection(t)];
    c.total += 1;
    if (t.unreadCount > 0) c.unread += 1;
  }
  return counts;
}
