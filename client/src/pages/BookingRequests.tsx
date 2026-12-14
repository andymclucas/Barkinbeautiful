import { trpc } from "@/lib/trpc";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CalendarDays, Check, Inbox, Loader2, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { DECLINE_TEXT_MAX, defaultDeclineText } from "@shared/bookingDecline";
import { Link } from "wouter";
import { toast } from "sonner";
import { getActiveTimeZone } from "@/lib/timezone";
import DashboardLayout from "@/components/DashboardLayout";
import { onlineBookingServiceLabel } from "@shared/onlineBookingWeightEligibility";
import { approvalToast, countOnlineBookingOutcomes, ONLINE_BOOKING_OUTCOME_LABEL, type OnlineBookingOutcome } from "@shared/bookingRequests";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useState } from "react";

/** Badge colours per outcome, so the history reads at a glance. */
const OUTCOME_STYLE: Record<OnlineBookingOutcome, string> = {
  waiting: "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200",
  approved: "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200",
  completed: "border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200",
  cancelled: "border-slate-300 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-300",
  no_show: "border-red-300 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200",
  not_approved: "border-orange-300 bg-orange-50 text-orange-900 dark:border-orange-800 dark:bg-orange-950/40 dark:text-orange-200",
};

/**
 * Bookings clients made themselves, waiting for the salon to approve.
 *
 * Andy, 27/11/2026: "a section on the platform where staff can see the
 * booking requests and click these to take them to the live calendar date
 * and approve and add in any extra details". Approving here or on the
 * calendar does the same thing (bookingRequests.approve).
 */
export default function BookingRequests() {
  const utils = trpc.useUtils();
  const requests = trpc.bookingRequests.list.useQuery(undefined, { refetchInterval: 60000 });
  const sources = trpc.bookingRequests.sourceSummary.useQuery();
  const [tab, setTab] = useState("waiting");
  const [outcomeFilter, setOutcomeFilter] = useState<OnlineBookingOutcome | "all">("all");
  const history = trpc.bookingRequests.history.useQuery(undefined, { enabled: tab === "history" });
  const approve = trpc.bookingRequests.approve.useMutation({
    onSuccess: (r) => {
      const t = approvalToast(r);
      toast.success(t.title, { description: t.description || undefined, duration: r.texted ? undefined : 15000 });
      void utils.bookingRequests.list.invalidate();
      void utils.bookingRequests.history.invalidate();
      void utils.sidebarCounts.get.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  // Ticket 0166: decline a request, with a text the person can rewrite.
  const [declining, setDeclining] = useState<{ id: number; label: string; text: string } | null>(null);
  const decline = trpc.bookingRequests.decline.useMutation({
    onSuccess: (r) => {
      if (r.declined === 0) toast.error("That booking is not waiting for approval any more.");
      else if (r.textError) toast.warning("Declined. The text did not go.", { description: r.textError, duration: 15000 });
      else toast.success(r.texted ? "Declined, and the client has been texted." : "Declined. No text sent.");
      setDeclining(null);
      void utils.bookingRequests.list.invalidate();
      void utils.bookingRequests.history.invalidate();
      void utils.sidebarCounts.get.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const tz = getActiveTimeZone();
  const when = (d: Date | string) =>
    new Date(d).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: tz });
  const rows = requests.data ?? [];

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-3xl space-y-4 p-4 sm:p-6">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold"><Inbox className="h-6 w-6 text-primary" /> Booking requests</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Bookings clients made online or in their portal. Each one is tentative, holding its time, until someone here approves it.
            Open it on the calendar to check the details first.
          </p>
        </div>

        {/* Andy, 30/11/2026: booking source tracking, to see whether the ads turn into bookings. */}
        {(sources.data?.length ?? 0) > 0 && (
          <div className="rounded-lg border bg-card px-3 py-2 text-sm" data-testid="booking-sources">
            <span className="font-medium">Online bookings, last 30 days: </span>
            <span className="text-muted-foreground">{sources.data!.map((s) => `${s.source} ${s.n}`).join(" · ")}</span>
          </div>
        )}

        <Dialog open={declining !== null} onOpenChange={(o) => { if (!o) setDeclining(null); }}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Decline this booking?</DialogTitle>
              <DialogDescription>
                {declining?.label}. It comes off the calendar and frees the time. This text goes to the client; change it, or clear it to send nothing.
              </DialogDescription>
            </DialogHeader>
            <Textarea rows={5} maxLength={DECLINE_TEXT_MAX} aria-label="Text to the client" value={declining?.text ?? ""}
              onChange={(e) => setDeclining((d) => (d ? { ...d, text: e.target.value } : d))} />
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => setDeclining(null)}>Keep it</Button>
              <Button variant="destructive" disabled={decline.isPending}
                onClick={() => declining && decline.mutate({ appointmentId: declining.id, text: declining.text })}>
                {decline.isPending ? "Declining…" : declining?.text.trim() ? "Decline and send text" : "Decline, no text"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="waiting">Waiting{rows.length ? ` (${rows.length})` : ""}</TabsTrigger>
            <TabsTrigger value="history">History</TabsTrigger>
          </TabsList>
          <TabsContent value="waiting" className="mt-3">
        {requests.isLoading ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</p>
        ) : rows.length === 0 ? (
          <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">No booking requests waiting.</CardContent></Card>
        ) : (
          <ul className="space-y-3" data-testid="booking-requests">
            {rows.map((r) => (
              <li key={r.id}>
                <Card>
                  <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 space-y-1">
                      <p className="font-semibold">{when(r.scheduledStart)}</p>
                      <p className="text-sm">
                        <span className="font-medium">{r.petName}</span>
                        {/* Lauren, 27/11/2026: "Can it display the breed". */}
                        {(r.petBreed || r.petWeightKg) && (
                          <span className="text-muted-foreground"> ({[r.petBreed, r.petWeightKg && Number(r.petWeightKg) > 0 ? `${Number(r.petWeightKg)} kg` : null].filter(Boolean).join(", ")})</span>
                        )}
                        <span className="text-muted-foreground"> · {[r.clientFirstName, r.clientLastName].filter(Boolean).join(" ")}</span>
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        <Badge variant="secondary">{onlineBookingServiceLabel(r.serviceType ?? "")}</Badge>
                        {r.bookingSource && <Badge variant="outline" title={r.bookingCampaign ?? undefined}>{r.bookingSource}{r.bookingCampaign ? ` · ${r.bookingCampaign}` : ""}</Badge>}
                        {r.staffName && <span>with {r.staffName}</span>}
                        {r.price && Number(r.price) > 0 && <span>· estimate ${Number(r.price).toFixed(2)}</span>}
                        <span>· requested {when(r.createdAt)}</span>
                      </div>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <Button asChild variant="outline" size="sm" className="gap-1.5">
                        <Link href={r.calendarHref}><CalendarDays className="h-4 w-4" /> Open in calendar</Link>
                      </Button>
                      <Button variant="outline" size="sm" className="gap-1.5 border-red-200 text-red-700 hover:bg-red-50 hover:text-red-800"
                        onClick={() => {
                          const family = rows.filter((o) => o.id === r.id || (r.sessionId && o.sessionId === r.sessionId));
                          const date = new Date(r.scheduledStart).toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long", timeZone: tz });
                          setDeclining({
                            id: r.id,
                            label: `${family.map((f) => f.petName).filter(Boolean).join(" & ") || "This booking"} · ${when(r.scheduledStart)}`,
                            text: defaultDeclineText({ clientFirstName: r.clientFirstName, petNames: family.map((f) => f.petName), date }),
                          });
                        }}>
                        <X className="h-4 w-4" /> Decline
                      </Button>
                      <Button size="sm" className="gap-1.5" disabled={approve.isPending} onClick={() => approve.mutate({ appointmentId: r.id })}>
                        <Check className="h-4 w-4" /> Approve
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        )}
          </TabsContent>

          {/* Andy, 01/12/2026: every online booking, approved or not. */}
          <TabsContent value="history" className="mt-3 space-y-3">
            {history.isLoading ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</p>
            ) : (history.data?.length ?? 0) === 0 ? (
              <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">No online bookings yet.</CardContent></Card>
            ) : (() => {
              const all = history.data!;
              const counts = countOnlineBookingOutcomes(all.map((h) => h.outcome));
              const shown = outcomeFilter === "all" ? all : all.filter((h) => h.outcome === outcomeFilter);
              return (
                <>
                  <div className="flex flex-wrap gap-1.5" data-testid="history-filters">
                    <Button size="sm" variant={outcomeFilter === "all" ? "default" : "outline"} onClick={() => setOutcomeFilter("all")}>All {all.length}</Button>
                    {counts.map((c) => (
                      <Button key={c.outcome} size="sm" variant={outcomeFilter === c.outcome ? "default" : "outline"} onClick={() => setOutcomeFilter(c.outcome)}>
                        {c.label} {c.n}
                      </Button>
                    ))}
                  </div>
                  <ul className="divide-y rounded-lg border bg-card" data-testid="booking-history">
                    {shown.map((h) => (
                      <li key={h.id} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-sm">
                            <span className="font-medium">{h.petName}</span>
                            {h.petBreed && <span className="text-muted-foreground"> ({h.petBreed})</span>}
                            <span className="text-muted-foreground"> · {[h.clientFirstName, h.clientLastName].filter(Boolean).join(" ")}</span>
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                            <span>{onlineBookingServiceLabel(h.serviceType ?? "")} · {when(h.scheduledStart)}</span>
                            {h.staffName && <span>· {h.staffName}</span>}
                            {h.bookingSource && <span>· {h.bookingSource}{h.bookingCampaign ? ` (${h.bookingCampaign})` : ""}</span>}
                            <span>· requested {when(h.createdAt)}</span>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <Badge variant="outline" className={OUTCOME_STYLE[h.outcome]}>{ONLINE_BOOKING_OUTCOME_LABEL[h.outcome]}</Badge>
                          <Button asChild variant="ghost" size="sm" className="h-7 px-2 text-xs">
                            <Link href={h.calendarHref}>Calendar</Link>
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                  <p className="text-xs text-muted-foreground">Cancelled and never-approved bookings stay here. A booking that is deleted is removed for good.</p>
                </>
              );
            })()}
          </TabsContent>
        </Tabs>
      </div>
    </DashboardLayout>
  );
}
