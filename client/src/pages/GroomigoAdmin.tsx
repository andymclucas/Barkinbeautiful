import { useEffect } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { GroomigoLogo } from "@/components/GroomigoLogo";
import { usePoppins } from "@/components/GroomigoAuthShell";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { History, Loader2, LogOut, MoreHorizontal, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { PLANS, type AdminAction } from "@shared/groomigoAdmin";
import { GROOMIGO_PLATFORM_DOMAIN, platformStaffBase } from "@shared/salonHosts";

/**
 * Every salon on Groomigo, and switching their subscriptions on and off.
 * Andy, 07/12/2026. Rules: shared/groomigoAdmin.ts; the server checks the
 * operator on every call.
 *
 * Its own console, not a salon page (Andy, 07/12/2026): "It shouldn't
 * have any Barkin' Beautiful data on the side bar ... It all needs to be
 * branded like Groomigo." So no DashboardLayout, no salon sidebar, and
 * Groomigo's own black-and-teal look; it lives on app.groomigo.com.au.
 */
// Tints for a black background: Groomigo's console is always dark.
const STATE_STYLE: Record<string, string> = {
  home: "bg-[#1fe3df]/15 text-[#5cedea]",
  suspended: "bg-red-500/15 text-red-300",
  free: "bg-violet-500/15 text-violet-300",
  trial: "bg-sky-500/15 text-sky-300",
  trial_ended: "bg-amber-500/15 text-amber-300",
  paying: "bg-emerald-500/15 text-emerald-300",
  past_due: "bg-amber-500/15 text-amber-300",
  cancelled: "bg-white/10 text-[#9aa7ac]",
};
const STATE_LABEL: Record<string, string> = {
  home: "Home salon", suspended: "Switched off", free: "Free", trial: "Trial", trial_ended: "Trial over",
  paying: "Paying", past_due: "Overdue", cancelled: "Cancelled",
};

const dateOnly = (d: string | Date | null) => (d ? new Date(d).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }) : "—");

export default function GroomigoAdmin() {
  usePoppins();
  const { user, loading, logout } = useAuth();
  useEffect(() => { document.title = "Groomigo admin"; }, []);
  // Purely Groomigo's (Andy, 07/12/2026: "it shouldn't be housed on the
  // Barkin' Beautiful domain"). The server already redirects a direct load;
  // this catches anything that reaches the page another way.
  const onSalonHost = typeof window !== "undefined" && window.location.hostname.endsWith("barkinbeautiful.com.au");
  useEffect(() => {
    if (onSalonHost) window.location.replace(`${platformStaffBase(GROOMIGO_PLATFORM_DOMAIN)}/groomigo-admin`);
  }, [onSalonHost]);
  useEffect(() => {
    if (!loading && !user && !onSalonHost) window.location.href = "/login";
  }, [loading, user, onSalonHost]);
  const utils = trpc.useUtils();
  const list = trpc.groomigoAdmin.salons.useQuery(undefined, { retry: false, enabled: Boolean(user) && !onSalonHost });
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
    <div className="groomigo-site min-h-dvh">
      <header className="sticky top-0 z-20 border-b border-[#1c2529] bg-black/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <GroomigoLogo tone="on-dark" height={44} />
            <span className="rounded-full border border-[#1fe3df]/40 bg-[#1fe3df]/10 px-2.5 py-0.5 text-xs font-semibold text-[#5cedea]">Admin</span>
          </div>
          <div className="flex items-center gap-3 text-sm text-[#b9c4c8]">
            <span className="hidden sm:inline">{user?.email}</span>
            <Button variant="outline" size="sm" onClick={() => logout()}><LogOut className="mr-1.5 h-4 w-4" /> Sign out</Button>
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-7xl space-y-5 px-4 py-8 sm:px-6">
        <div>
          <h1 className="text-[clamp(28px,4vw,40px)]">Every salon on <span className="gs-teal">Groomigo.</span></h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Switch a salon off, extend a trial, make one free or set its plan.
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

            <div className="overflow-x-auto rounded-[18px] border border-[#1c2529] bg-[#0b0f11]">
              <table className="w-full text-sm">
                <thead className="bg-[#10161a] text-left text-xs text-muted-foreground">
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
                        {!s.onboardedAt && s.id !== 1 && <div className="text-xs text-amber-300">Setup steps not finished</div>}
                        {s.migrationPlan === "done_for_you" && <div className="text-xs text-violet-300">Asked us to import from {s.migrationSource ?? "another system"}</div>}
                      </td>
                      <td className="p-3 text-xs">
                        <div className="text-sm">{s.owner?.name ?? "—"}</div>
                        <div className="text-muted-foreground">{s.owner?.email ?? s.email ?? ""}</div>
                        {s.ownerMobile && <div className="text-muted-foreground">{s.ownerMobile}</div>}
                      </td>
                      <td className="p-3">
                        <Badge variant="secondary" className={STATE_STYLE[s.access.state]}>{STATE_LABEL[s.access.state]}</Badge>
                        <div className="mt-1 text-xs text-muted-foreground">{s.access.detail}</div>
                        {s.suspendedReason && <div className="mt-1 text-xs text-red-300">“{s.suspendedReason}”</div>}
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
                          <DropdownMenuContent align="end" className="groomigo-site w-56">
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
          <DialogContent className="groomigo-site">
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
    </div>
  );
}
