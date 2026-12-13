import { Pin } from "lucide-react";
import { pinnedClientNotes, type PinnableNote } from "@shared/pinnedClientNotes";

/**
 * The client's pinned notes, in bold, directly under their name (ticket
 * 0167). Pin a note from the Client notes list on the client's page.
 * Renders nothing when no note is pinned.
 */
export function PinnedClientNotes({ notes, className = "" }: { notes: readonly PinnableNote[] | null | undefined; className?: string }) {
  const pinned = pinnedClientNotes(notes);
  if (pinned.length === 0) return null;
  return (
    <div
      data-testid="pinned-client-notes"
      className={`space-y-1 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 dark:border-amber-800 dark:bg-amber-950/40 ${className}`}
    >
      {pinned.map(note => (
        <p key={note.id} className="flex items-start gap-1.5 whitespace-pre-wrap text-sm font-bold text-amber-950 dark:text-amber-100">
          <Pin aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 fill-current text-amber-700 dark:text-amber-300" />
          <span>{note.body}</span>
        </p>
      ))}
    </div>
  );
}
