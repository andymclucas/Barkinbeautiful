import { useState } from "react";
import { toast } from "sonner";
import { CalendarX2, Plus, X } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/DateField";
import { NEW_CLIENT_CLOSED_MESSAGE } from "@shared/newClientClosedDates";

/**
 * Days closed to new clients in online booking (ticket 0166). Regular
 * clients, anyone with a completed groom here, still book those days.
 */
export function NewClientClosedDatesCard() {
  const utils = trpc.useUtils();
  const list = trpc.onlineBookingClosedDates.list.useQuery();
  const [day, setDay] = useState("");
  const refresh = () => { void utils.onlineBookingClosedDates.list.invalidate(); };
  const add = trpc.onlineBookingClosedDates.add.useMutation({
    onSuccess: () => { setDay(""); refresh(); toast.success("Closed to new clients"); },
    onError: (e) => toast.error(e.message),
  });
  const remove = trpc.onlineBookingClosedDates.remove.useMutation({ onSuccess: refresh, onError: (e) => toast.error(e.message) });
  const label = (d: string) =>
    new Date(`${d}T00:00:00Z`).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const dates = list.data ?? [];

  return (
    <div className="rounded-2xl border bg-card p-4" data-testid="new-client-closed-dates">
      <div className="flex items-start gap-3">
        <div className="rounded-xl bg-violet-600 p-2 text-white"><CalendarX2 className="h-5 w-5" /></div>
        <div>
          <h2 className="font-bold">Days closed to new clients</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            On these days only regular clients (anyone with a groom here already) can book online. New clients see: “{NEW_CLIENT_CLOSED_MESSAGE}”
          </p>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <DateField className="w-auto" aria-label="Day to close to new clients" value={day} onChange={setDay} />
        <Button size="sm" className="gap-1.5" disabled={!day || add.isPending} onClick={() => add.mutate({ dates: [day] })}>
          <Plus className="h-3.5 w-3.5" /> Close to new clients
        </Button>
      </div>
      {dates.length > 0 ? (
        <ul className="mt-3 flex flex-wrap gap-2">
          {dates.map((d) => (
            <li key={d} className="inline-flex items-center gap-1 rounded-full border bg-muted/40 py-1 pl-3 pr-1 text-sm">
              {label(d)}
              <button type="button" className="rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-label={`Open ${label(d)} to new clients`} disabled={remove.isPending}
                onClick={() => remove.mutate({ dates: [d] })}>
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">No days closed to new clients.</p>
      )}
    </div>
  );
}
