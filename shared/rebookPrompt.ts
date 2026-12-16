/**
 * Should the "Mark as Out?" dialog ask staff to book the next visit?
 *
 * Lauren, 17/12/2026 (fix desk 0176): "people who aren't on a membership,
 * those who don't have a future booking that we get a prompt at check out
 * to rebook ... That way it will increase constant bookings and also we
 * won't have people fall off the radar."
 *
 * Members are left out: their plan books them. Anyone already in the
 * diary is left out: the prompt's premise is that we have nothing for
 * them. Everyone else gets it, every time, because a dog leaving with no
 * next booking is exactly the client this exists to catch.
 */
export type RebookPromptInput = {
  /** Any membership of theirs active right now. */
  isMember: boolean;
  /** Their earliest live booking after this visit, or null for none. */
  nextBookingStart: Date | string | null;
};

export type RebookPrompt =
  | { show: true }
  | { show: false; why: "member" | "already_booked" };

export function rebookPromptAtCheckout(input: RebookPromptInput): RebookPrompt {
  if (input.isMember) return { show: false, why: "member" };
  if (input.nextBookingStart) return { show: false, why: "already_booked" };
  return { show: true };
}

/**
 * Not a booking for "do they have one already". A dog that was cancelled
 * or did not show has no next visit, and one already complete is past.
 */
export const NOT_A_NEXT_BOOKING = ["cancelled", "no_show", "complete"] as const;
