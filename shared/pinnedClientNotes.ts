/**
 * Pinned client notes, shown in bold under the client's name on the
 * appointment panel and the client's page.
 *
 * Ticket 0167 (Lauren, 14/12/2026): "can we place up the top under the
 * clients name - so I can write in BOLD that they are pre paid membership
 * clients - use store credit". A note pinned on the client's record is the
 * one she wants seen first; unpinned notes stay in the notes list only.
 */
export type PinnableNote = { id: number; body: string; pinned: boolean };

export function pinnedClientNotes<T extends PinnableNote>(notes: readonly T[] | null | undefined): T[] {
  if (!notes) return [];
  return notes.filter(n => n.pinned && n.body.trim().length > 0);
}
