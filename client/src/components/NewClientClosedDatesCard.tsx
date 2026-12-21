import { useState } from "react";
import { toast } from "sonner";
import { CalendarX2, Plus, X } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/DateField";
import { NEW_CLIENT_CLOSED_MESSAGE, ONLINE_CLOSED_MESSAGE, type ClosedTo } from "@shared/newClientClosedDates";

const CHOICES: ReadonlyArray<{ value: ClosedTo; label: string }> = [
  { value: "everyone", label: "Everyone" },
  { value: "new_clients", label: "New clients only" },
];

/**
 * Days closed in online booking. Closed to everyone (22/12/2026): no
 * online times that day at all. Closed to new clients (ticket 0166):
 * regular clients, anyone with a completed groom here, still book.
 * Staff can still book any of these days from the calendar.
 */
export function NewClientClosedDatesCard() {
  const utils = trpc.useUtils();
  const list = trpc.onlineBookingClosedDates.list.useQuery();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [closedTo, setClosedTo] = useState<ClosedTo>("everyone");
  const refresh = () => { void utils.onlineBookingClosedDates.list.invalidate(); };
  const add = trpc.onlineBookingClosedDates.add.useMutation({
    onSuccess: () => { setFrom(""); setTo(""); refresh(); toast.success(closedTo === "everyone" ? "Closed to online bookings" : "Closed to new clients"); },
    onError: (e) => toast.error(e.message),
  });
  const remove = trpc.onlineBookingClosedDates.remove.useMutation({ onSuccess: refresh, onError: (e) => toast.error(e.message) });
  const label = (d: string) =>
    new Date(`${d}T00:00:00Z`).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const days = list.data ?? [];
  const range = daysBetween(from, to || from);
  const tooLong = range.length > 60;

  return (
    <div className="rounded-2xl border bg-card p-4" data-testid="new-client-closed-dates">
      <div className="flex items-start gap-3">
        <div className="rounded-xl bg-violet-600 p-2 text-white"><CalendarX2 className="h-5 w-5" /></div>
        <div>
          <h2 className="font-bold">Days closed to online booking</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Close a day, or a run of days, to everyone or to new clients only. Staff can still book these days from the calendar.
          </p>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-end gap-2">
        <div>
          <p className="mb-1 text-xs font-medium text-muted-foreground">From</p>
          <DateField className="w-auto" aria-label="First day to close" value={from} onChange={setFrom} />
        </div>
        <div>
          <p className="mb-1 text-xs font-medium text-muted-foreground">To (optional)</p>
          <DateField className="w-auto" aria-label="Last day to close" value={to} min={from || undefined} onChange={setTo} />
        </div>
        <div role="radiogroup" aria-label="Closed to" className="inline-flex rounded-lg border p-0.5">
          {CHOICES.map((c) => (
            <button key={c.value} type="button" role="radio" aria-checked={closedTo === c.value}
              className={`rounded-md px-3 py-1.5 text-sm ${closedTo === c.value ? "bg-violet-600 text-white" : "text-muted-foreground hover:bg-muted"}`}
              onClick={() => setClosedTo(c.value)}>
              {c.label}
            </button>
          ))}
        </div>
        <Button size="sm" className="gap-1.5" disabled={range.length === 0 || tooLong || add.isPending}
          onClick={() => add.mutate({ dates: range, closedTo })}>
          <Plus className="h-3.5 w-3.5" /> {range.length > 1 ? `Close ${range.length} days` : "Close day"}
        </Button>
      </div>
      {tooLong && <p className="mt-2 text-sm text-amber-700 dark:text-amber-300">Close up to 60 days at a time.</p>}
      <p className="mt-2 text-xs text-muted-foreground">
        Clients see: “{closedTo === "everyone" ? ONLINE_CLOSED_MESSAGE : NEW_CLIENT_CLOSED_MESSAGE}”
      </p>
      {days.length > 0 ? (
        <ul className="mt-3 flex flex-wrap gap-2">
          {days.map((d) => (
            <li key={d.date} data-testid="closed-day" className={`inline-flex items-center gap-1.5 rounded-full border py-1 pl-3 pr-1 text-sm ${d.closedTo === "everyone" ? "border-rose-300 bg-rose-50 dark:border-rose-800 dark:bg-rose-950/40" : "bg-muted/40"}`}>
              {label(d.date)}
              <span className="text-xs text-muted-foreground">{d.closedTo === "everyone" ? "everyone" : "new clients"}</span>
              <button type="button" className="rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-label={`Reopen ${label(d.date)}`} disabled={remove.isPending}
                onClick={() => remove.mutate({ dates: [d.date] })}>
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">No days closed.</p>
      )}
    </div>
  );
}

/** Every date key from `from` to `to`, inclusive. Empty when either is missing or reversed. */
export function daysBetween(from: string, to: string): string[] {
  if (!from || !to || to < from) return [];
  const out: string[] = [];
  const d = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || Number.isNaN(end.getTime())) return [];
  while (d <= end && out.length <= 61) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}
