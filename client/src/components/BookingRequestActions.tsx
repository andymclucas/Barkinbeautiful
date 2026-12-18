import { useState } from "react";
import { Check, X } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { DECLINE_TEXT_MAX, defaultDeclineText } from "@shared/bookingDecline";
import { approvalToast } from "@shared/bookingRequests";
import { getActiveTimeZone } from "@/lib/timezone";

/**
 * Approve or decline a client's online booking request from wherever it is
 * shown, not only the Booking requests page (fix desk 0186, Andy
 * 19/12/2026: "when clicking on the client card, give the option to
 * approve or decline the requested appointment there as well").
 *
 * The same two procedures the Booking requests page calls, so a family
 * booking is approved or declined as one, and the client is told once.
 */
export function BookingRequestActions({
  appointmentId,
  scheduledStart,
  clientFirstName,
  petNames,
}: {
  appointmentId: number;
  scheduledStart: Date | string;
  clientFirstName: string | null;
  /** Every dog in this request, so the decline text names them all. */
  petNames: string[];
}) {
  const utils = trpc.useUtils();
  const refresh = () => {
    void utils.clients.getProfile.invalidate();
    void utils.bookingRequests.list.invalidate();
    void utils.bookingRequests.history.invalidate();
    void utils.calendar.getAppointments.invalidate();
    void utils.sidebarCounts.get.invalidate();
  };
  const approve = trpc.bookingRequests.approve.useMutation({
    onSuccess: (r) => {
      const t = approvalToast(r);
      toast.success(t.title, { description: t.description || undefined, duration: r.texted ? undefined : 15000 });
      refresh();
    },
    onError: (e) => toast.error(e.message),
  });
  const [declineText, setDeclineText] = useState<string | null>(null);
  const decline = trpc.bookingRequests.decline.useMutation({
    onSuccess: (r) => {
      if (r.declined === 0) toast.error("That booking is not waiting for approval any more.");
      else if (r.textError) toast.warning("Declined. The text did not go.", { description: r.textError, duration: 15000 });
      else toast.success(r.texted ? "Declined, and the client has been texted." : "Declined. No text sent.");
      setDeclineText(null);
      refresh();
    },
    onError: (e) => toast.error(e.message),
  });

  const tz = getActiveTimeZone();
  const names = petNames.filter(Boolean);
  const label = `${names.join(" & ") || "This booking"} · ${new Date(scheduledStart).toLocaleString("en-AU", {
    weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: tz,
  })}`;
  const busy = approve.isPending || decline.isPending;

  return (
    <span className="ml-2 inline-flex flex-wrap items-center gap-1 align-middle" data-testid="booking-request-actions">
      <span className="rounded border border-violet-300 bg-violet-50 px-1.5 py-0.5 text-[11px] font-medium text-violet-900 dark:border-violet-800 dark:bg-violet-950/50 dark:text-violet-100">
        Request
      </span>
      <Button type="button" size="sm" className="h-6 gap-1 px-2 text-[11px]" disabled={busy}
        aria-label={`Approve ${names.join(" & ") || "this"} booking request`}
        onClick={() => approve.mutate({ appointmentId })}>
        <Check className="h-3 w-3" /> Approve
      </Button>
      <Button type="button" size="sm" variant="outline" disabled={busy}
        className="h-6 gap-1 border-red-200 px-2 text-[11px] text-red-700 hover:bg-red-50 hover:text-red-800"
        aria-label={`Decline ${names.join(" & ") || "this"} booking request`}
        onClick={() => setDeclineText(defaultDeclineText({
          clientFirstName,
          petNames: names,
          date: new Date(scheduledStart).toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long", timeZone: tz }),
        }))}>
        <X className="h-3 w-3" /> Decline
      </Button>
      <Dialog open={declineText !== null} onOpenChange={(o) => { if (!o) setDeclineText(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Decline this booking?</DialogTitle>
            <DialogDescription>
              {label}. It comes off the calendar and frees the time. This text goes to the client; change it, or clear it to send nothing.
            </DialogDescription>
          </DialogHeader>
          <Textarea rows={5} maxLength={DECLINE_TEXT_MAX} aria-label="Text to the client" value={declineText ?? ""}
            onChange={(e) => setDeclineText(e.target.value)} />
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDeclineText(null)}>Keep it</Button>
            <Button variant="destructive" disabled={decline.isPending}
              onClick={() => decline.mutate({ appointmentId, text: declineText ?? "" })}>
              {decline.isPending ? "Declining…" : declineText?.trim() ? "Decline and send text" : "Decline, no text"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </span>
  );
}
