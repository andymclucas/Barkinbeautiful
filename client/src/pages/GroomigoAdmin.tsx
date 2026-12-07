import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ChevronRight, Loader2, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { useLocation } from "wouter";
import { FounderBadge, GroomigoConsoleShell, STATE_LABEL, STATE_STYLE, dateOnly } from "@/components/GroomigoConsoleShell";

/**
 * Every salon on Groomigo. Andy, 07/12/2026. Click one to open it and
 * edit its details, plan and trial (GroomigoAdminSalon).
 */
export default function GroomigoAdmin() {
  return <GroomigoConsoleShell title="Salons">{(signedIn) => <SalonList signedIn={signedIn} />}</GroomigoConsoleShell>;
}

function SalonList({ signedIn }: { signedIn: boolean }) {
  const [, navigate] = useLocation();
  const list = trpc.groomigoAdmin.salons.useQuery(undefined, { retry: false, enabled: signedIn });
  const [search, setSearch] = useState("");
  const [foundersOnly, setFoundersOnly] = useState(false);

  const salons = list.data?.salons ?? [];
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return salons.filter((s: any) =>
      (!foundersOnly || s.founder) &&
      (!q || [s.name, s.slug, s.owner?.name, s.owner?.email, s.email, s.abn].some((v) => (v ?? "").toLowerCase().includes(q))));
  }, [salons, search, foundersOnly]);
  const founderCount = salons.filter((s: any) => s.founder).length;
  const tally = useMemo(() => {
    const t: Record<string, number> = {};
    for (const s of salons as any[]) t[s.access.state] = (t[s.access.state] ?? 0) + 1;
    return t;
  }, [salons]);

  return (
    <>
      <div>
        <h1 className="text-[clamp(28px,4vw,40px)]">Every salon on <span className="gs-teal">Groomigo.</span></h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Click a salon to edit its details, plan and trial.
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
            <button
              type="button"
              onClick={() => setFoundersOnly((v) => !v)}
              className={`rounded-full border px-2 py-0.5 font-semibold transition-colors ${foundersOnly ? "border-amber-400 bg-amber-400/20 text-amber-200" : "border-amber-400/40 bg-amber-400/10 text-amber-300"}`}
              title="Show only Founder Salons"
            >
              ★ Founders {founderCount}{foundersOnly ? " · showing only" : ""}
            </button>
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
                  <tr
                    key={s.id}
                    onClick={() => navigate(`/groomigo-admin/salon/${s.id}`)}
                    className="cursor-pointer border-t border-[#1c2529] align-top transition-colors hover:bg-[#10161a]"
                  >
                    <td className="p-3">
                      <div className="flex flex-wrap items-center gap-2 font-medium">{s.name}{s.founder && <FounderBadge />}</div>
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
                    </td>
                    <td className="p-3 text-xs text-muted-foreground">
                      {s.counts.clients} clients · {s.counts.pets} pets<br />
                      {s.counts.bookingsLast30Days} bookings in 30 days · {s.counts.staff} staff
                    </td>
                    <td className="p-3 text-xs text-muted-foreground">{dateOnly(s.createdAt)}</td>
                    <td className="p-3 text-right text-muted-foreground"><ChevronRight className="ml-auto h-4 w-4" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {shown.length === 0 && <p className="p-4 text-sm text-muted-foreground">No salons match.</p>}
          </div>
        </>
      )}
    </>
  );
}
