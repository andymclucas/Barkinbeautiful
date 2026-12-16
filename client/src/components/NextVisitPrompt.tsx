/**
 * "No next booking" in the board's "Mark as Out?" dialog.
 *
 * Lauren, 17/12/2026 (fix desk 0176): "people who aren't on a
 * membership, those who don't have a future booking that we get a prompt
 * at check out to rebook ... Say the customer likes 8 weeks ... The
 * system automatically rebooks the closest available booking 8 weeks
 * time, right price setting for that booking and sends a text."
 *
 * So, for a client with no membership and nothing in the diary: the
 * date the rebook dialog would suggest (the dog's own rhythm, moved off
 * any clash with its groomer) and one "Book it" press. That is the same
 * calendar.rebook every other rebook uses, so the price is worked out
 * the same way and the client gets the usual booking text. "Other
 * times" opens the full rebook dialog, Any groomer included.
 *
 * It shows the date before booking it. The rebook button's own rule: a
 * button that silently picks a date is one staff stop trusting the first
 * time it picks a wrong one.
 */
import { CalendarCheck, CalendarPlus, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { getActiveTimeZone } from "@/lib/timezone";
import { toastBookingConfirmation } from "@/lib/confirmationToast";
import { RebookButton } from "@/components/RebookButton";

function whenLabel(iso: string): string {
  const d = new Date(iso);
  const tz = getActiveTimeZone();
  // "Thu 11 Feb, 9am", as the rebook dialog says it.
  const day = d.toLocaleDateString("en-AU", { timeZone: tz, weekday: "short", day: "numeric", month: "short" }).replace(",", "");
  const time = d.toLocaleTimeString("en-AU", { timeZone: tz, hour: "numeric", minute: "2-digit" })
    .replace(/\s/g, "").replace(":00", "");
  return `${day}, ${time}`;
}

export function NextVisitPrompt({ appointmentId }: { appointmentId: number }) {
  const utils = trpc.useUtils();
  const { data: status } = trpc.calendar.nextVisitStatus.useQuery({ appointmentId });
  const show = Boolean(status?.prompt.show);
  const { data: suggestion, isFetching } = trpc.calendar.rebookSuggestion.useQuery(
    { appointmentId },
    { enabled: show },
  );

  const rebook = trpc.calendar.rebook.useMutation({
    onSuccess: (r) => {
      toast.success(r.dogs > 1 ? `Rebooked ${r.dogs} dogs` : "Rebooked");
      toastBookingConfirmation(r.confirmationSms);
      void utils.calendar.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  if (!status) return null;

  if (!status.isMember && status.nextBookingStart) {
    return (
      <p className="flex items-center gap-1.5 rounded-lg bg-emerald-50 p-2 text-xs text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
        <CalendarCheck className="h-3.5 w-3.5 shrink-0" /> Next visit: {whenLabel(status.nextBookingStart)}
      </p>
    );
  }
  if (!show) return null;

  const start = suggestion?.suggestedStart ?? null;
  return (
    <div className="space-y-2 rounded-lg border border-sky-300 bg-sky-50 p-3 text-sm dark:border-sky-800 dark:bg-sky-950/40" data-testid="next-visit-prompt">
      <p className="flex items-center gap-1.5 font-semibold">
        <CalendarPlus className="h-4 w-4 shrink-0" /> No next booking
      </p>
      {isFetching && !suggestion ? (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Loader2 className="h-3 w-3 animate-spin" /> Finding their next spot…
        </p>
      ) : start ? (
        <p className="text-xs">
          Every {suggestion!.intervalWeeks} weeks: <span className="font-semibold">{whenLabel(start)}</span>, same groomer.
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">No free spot found near {suggestion?.intervalWeeks ?? 6} weeks. Pick a time below.</p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {start && (
          <button
            type="button"
            className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-700 disabled:opacity-60"
            disabled={rebook.isPending}
            onClick={() => rebook.mutate({ appointmentId, start })}
          >
            {rebook.isPending ? "Booking…" : "Book it"}
          </button>
        )}
        <RebookButton appointmentId={appointmentId} label={start ? "Other times" : "Rebook"} />
      </div>
    </div>
  );
}
