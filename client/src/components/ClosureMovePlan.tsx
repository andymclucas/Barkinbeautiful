import { Button } from "@/components/ui/button";

/**
 * The dogs booked on days about to be closed, and the day they would move
 * to, shown before anything changes (fix desk 0171, shared/closureMoves.ts).
 *
 * Shared by the Staff page's "Close the salon" panel and the calendar's
 * Block Out dialog (Andy, 21/12/2026), so both show the same list and
 * apply the same rules before closing over booked dogs.
 */
export type ClosurePending = {
  startDate: string;
  endDate: string;
  reason: string;
  bookings: Array<{ id: number; petName: string | null; clientName: string; startLocal: string; staffName: string | null; workflowState: string }>;
  target: string | null;
  alreadyOnTarget: number;
};

/** "Fri 26 Mar 2027" from a YYYY-MM-DD key, read as a calendar date. */
export function formatDayKey(key: string): string {
  return new Date(`${key}T00:00:00Z`).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export function ClosureMovePlan({ pending, busy, onConfirm, onCancel }: {
  pending: ClosurePending;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="mt-3 rounded-md border border-amber-300 bg-background p-3" data-testid="closure-move-plan">
      <p className="text-sm font-semibold">
        {pending.bookings.length} dog{pending.bookings.length === 1 ? " is" : "s are"} booked on {pending.startDate === pending.endDate ? formatDayKey(pending.startDate) : `${formatDayKey(pending.startDate)} to ${formatDayKey(pending.endDate)}`}
      </p>
      <ul className="mt-2 max-h-56 divide-y overflow-auto rounded border text-sm">
        {pending.bookings.map(b => (
          <li key={b.id} className="flex flex-wrap justify-between gap-2 px-2 py-1.5">
            <span><span className="font-medium">{b.petName ?? "Dog"}</span><span className="text-muted-foreground"> · {b.clientName}</span></span>
            <span className="text-muted-foreground">{formatDayKey(b.startLocal.slice(0, 10))} {b.startLocal.slice(11, 16)}{b.staffName ? ` · ${b.staffName}` : ""}</span>
          </li>
        ))}
      </ul>
      {pending.bookings.some(b => b.workflowState !== "scheduled") ? (
        <p className="mt-2 text-xs text-destructive">A dog is already at the salon on one of these days, so they can&rsquo;t be closed.</p>
      ) : pending.target ? (
        <>
          <p className="mt-2 text-xs text-muted-foreground">
            They&rsquo;ll move to <span className="font-medium text-foreground">{formatDayKey(pending.target)}</span>, the next open day, at the same time with the same groomer
            {pending.alreadyOnTarget > 0 ? `. ${pending.alreadyOnTarget} dog${pending.alreadyOnTarget === 1 ? " is" : "s are"} already booked that day` : ""}.
            Clients are not texted, so let them know.
          </p>
          <div className="mt-2 flex gap-2">
            <Button size="sm" disabled={busy} onClick={onConfirm}>
              {busy ? "Moving…" : `Move ${pending.bookings.length === 1 ? "it" : "them"} and close`}
            </Button>
            <Button size="sm" variant="ghost" onClick={onCancel}>Cancel</Button>
          </div>
        </>
      ) : (
        <p className="mt-2 text-xs text-destructive">No open day found in the two months after, so move these by hand.</p>
      )}
    </div>
  );
}
