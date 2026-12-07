import DashboardLayout from "@/components/DashboardLayout";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { History, Loader2, MoreHorizontal, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { PLANS, type AdminAction } from "@shared/groomigoAdmin";

/**
 * Every salon on Groomigo, and switching their subscriptions on and off.
 * Andy, 07/12/2026. Rules: shared/groomigoAdmin.ts; the server checks the
 * operator on every call.
 */
const STATE_STYLE: Record<string, string> = {
  home: "bg-primary/10 text-primary",
  suspended: "bg-red-100 text-red-800 dark:bg-red-950/50 dark:text-red-300",
  free: "bg-violet-100 text-violet-800 dark:bg-violet-950/50 dark:text-violet-300",
  trial: "bg-sky-100 text-sky-800 dark:bg-sky-950/50 dark:text-sky-300",
  trial_ended: "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300",
  paying: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300",
  past_due: "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300",
  cancelled: "bg-muted text-muted-foreground",
};
const STATE_LABEL: Record<string, string> = {
  home: "Home salon", suspended: "Switched off", free: "Free", trial: "Trial", trial_ended: "Trial over",
  paying: "Paying", past_due: "Overdue", cancelled: "Cancelled",
};

const dateOnly = (d: string | Date | null) => (d ? new Date(d).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }) : "—");

export default function GroomigoAdmin() {
  const utils = trpc.useUtils();
  const list = trpc.groomigoAdmin.salons.useQuery(undefined, { retry: false });
  const [search, setSearch] = useState("");
  const [historyFor, setHistoryFor] = useState<{ id: number; name: string } | null>(null);
  const history = trpc.groomigoAdmin.events.useQuery({ salonId: historyFor?.id ?? 0 }, { enabled: Boolean(historyFor) });
  const update = trpc.groomigoAdmin.update.useMutation({
    onSuccess: (r) => { toast.success(r.detail); void utils.groomigoAdmin.salons.invalidate(); void utils.groomigoAdmin.events.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  const run = (salonId: number, action: AdminAction, extra: { days?: number; plan?: (typeof PLANS)[number]; reason?: string } = {}) =>
    update.mutate({ salonId, action, ...extra });

  const suspend = (salonId: number, name: string) => {
    const reason = window.prompt(`Why switch ${name} off? Their staff will be told Groomigo is switched off and to get in touch.`);
    if (reason?.trim()) run(salonId, "suspend", { reason: reason.trim() });
  };

  const salons = list.data?.salons ?? [];
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return salons;
    return salons.filter((s: any) => [s.name, s.slug, s.owner?.name, s.owner?.email, s.email, s.abn].some((v) => (v ?? "").toLowerCase().includes(q)));
  }, [salons, search]);
  const tally = useMemo(() => {
    const t: Record<string, number> = {};
    for (const s of salons as any[]) t[s.access.state] = (t[s.access.state] ?? 0) + 1;
    return t;
  }, [salons]);

  return (
    <DashboardLayout>
      <div className="space-y-5 p-4 sm:p-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Groomigo admin</h1>
          <p className="text-sm text-muted-foreground">
            Every salon on Groomigo. Switch them off, extend a trial, make one free or set its plan.
            {list.data && !list.data.billingOpen && " Billing isn't open yet, so an ended trial doesn't lock anyone; switching a salon off does."}
          </p>
        </div>

        {list.error && <Card><CardContent className="p-6 text-sm text-destructive">{list.error.message}</CardContent></Card>}
        {list.isLoading && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading salons…</p>}

        {list.data && (
          <>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-medium">{salons.length} salons:</span>
              {Object.entries(tally).map(([state, n]) => (
                <Badge key={state} variant="secondary" className={STATE_STYLE[state]}>{STATE_LABEL[state]} {n}</Badge>
              ))}
            </div>
            <div className="relative max-w-sm">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input className="pl-8" placeholder="Search name, owner, email, ABN" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>

            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="p-3">Salon</th>
                    <th className="p-3">Owner</th>
                    <th className="p-3">Subscription</th>
                    <th className="p-3">Using it</th>
                    <th className="p-3">Signed up</th>
                    <th className="p-3" />
                  </tr>
                </thead>
                <tbody>
                  {shown.map((s: any) => (
                    <tr key={s.id} className="border-t align-top">
                      <td className="p-3">
                        <div className="font-medium">{s.name}</div>
                        <div className="text-xs text-muted-foreground">{s.slug}{s.abn ? ` · ABN ${s.abn}` : ""}</div>
                        {!s.onboardedAt && s.id !== 1 && <div className="text-xs text-amber-700 dark:text-amber-400">Setup steps not finished</div>}
                        {s.migrationPlan === "done_for_you" && <div className="text-xs text-violet-700 dark:text-violet-400">Asked us to import from {s.migrationSource ?? "another system"}</div>}
                      </td>
                      <td className="p-3 text-xs">
                        <div className="text-sm">{s.owner?.name ?? "—"}</div>
                        <div className="text-muted-foreground">{s.owner?.email ?? s.email ?? ""}</div>
                        {s.ownerMobile && <div className="text-muted-foreground">{s.ownerMobile}</div>}
                      </td>
                      <td className="p-3">
                        <Badge variant="secondary" className={STATE_STYLE[s.access.state]}>{STATE_LABEL[s.access.state]}</Badge>
                        <div className="mt-1 text-xs text-muted-foreground">{s.access.detail}</div>
                        {s.suspendedReason && <div className="mt-1 text-xs text-red-700 dark:text-red-400">“{s.suspendedReason}”</div>}
                      </td>
                      <td className="p-3 text-xs text-muted-foreground">
                        {s.counts.clients} clients · {s.counts.pets} pets<br />
                        {s.counts.bookingsLast30Days} bookings in 30 days · {s.counts.staff} staff
                      </td>
                      <td className="p-3 text-xs text-muted-foreground">{dateOnly(s.createdAt)}</td>
                      <td className="p-3 text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button size="icon" variant="ghost" aria-label={`Actions for ${s.name}`} disabled={update.isPending}>
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-56">
                            <DropdownMenuItem onClick={() => setHistoryFor({ id: s.id, name: s.name })}>
                              <History className="mr-2 h-4 w-4" /> History
                            </DropdownMenuItem>
                            {s.id !== 1 && (
                              <>
                                <DropdownMenuSeparator />
                                {s.suspendedAt
                                  ? <DropdownMenuItem onClick={() => run(s.id, "reactivate")}>Switch back on</DropdownMenuItem>
                                  : <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => suspend(s.id, s.name)}>Switch off…</DropdownMenuItem>}
                                <DropdownMenuSeparator />
                                <DropdownMenuLabel className="text-xs text-muted-foreground">Extend trial</DropdownMenuLabel>
                                {[7, 14, 30].map((d) => (
                                  <DropdownMenuItem key={d} onClick={() => run(s.id, "extend_trial", { days: d })}>+ {d} days</DropdownMenuItem>
                                ))}
                                <DropdownMenuSeparator />
                                {s.billingExempt
                                  ? <DropdownMenuItem onClick={() => run(s.id, "unset_free")}>Stop it being free</DropdownMenuItem>
                                  : <DropdownMenuItem onClick={() => run(s.id, "set_free")}>Make free</DropdownMenuItem>}
                                <DropdownMenuSeparator />
                                <DropdownMenuLabel className="text-xs text-muted-foreground">Set plan (billed outside Stripe)</DropdownMenuLabel>
                                {PLANS.map((p) => (
                                  <DropdownMenuItem key={p} onClick={() => run(s.id, "set_plan", { plan: p })} className="capitalize">{p}</DropdownMenuItem>
                                ))}
                              </>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {shown.length === 0 && <p className="p-4 text-sm text-muted-foreground">No salons match.</p>}
            </div>
          </>
        )}

        <Dialog open={Boolean(historyFor)} onOpenChange={(o) => { if (!o) setHistoryFor(null); }}>
          <DialogContent>
            <DialogHeader><DialogTitle>{historyFor?.name}: changes</DialogTitle></DialogHeader>
            {history.isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : (history.data ?? []).length === 0
              ? <p className="text-sm text-muted-foreground">Nothing changed from this screen yet.</p>
              : (
                <ul className="space-y-2 text-sm">
                  {(history.data ?? []).map((e: any) => (
                    <li key={e.id} className="border-b pb-2 last:border-0">
                      <div>{e.detail}</div>
                      <div className="text-xs text-muted-foreground">{new Date(e.createdAt).toLocaleString("en-AU")}</div>
                    </li>
                  ))}
                </ul>
              )}
          </DialogContent>
        </Dialog>
      </div>
    </DashboardLayout>
  );
}
