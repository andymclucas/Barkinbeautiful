import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight, Loader2, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { useLocation } from "wouter";
import { FounderBadge, GroomigoConsoleShell, STATE_LABEL, STATE_STYLE, dateOnly } from "@/components/GroomigoConsoleShell";
import { GroomigoDashboard } from "@/components/GroomigoDashboard";
import { SALON_SORTS, sortSalons, type SalonSort } from "@shared/groomigoAdmin";

// v2: the default became A–Z (Andy, 07/12/2026), so an older saved order is let go once.
const SORT_KEY = "groomigo-admin-sort-v2";
const MOBILE_SORTS: { value: string; label: string }[] = [
  { value: "signedUp:desc", label: "Newest first" },
  { value: "signedUp:asc", label: "Oldest first" },
  { value: "salon:asc", label: "Salon A–Z" },
  { value: "salon:desc", label: "Salon Z–A" },
  { value: "owner:asc", label: "Owner A–Z" },
  { value: "subscription:asc", label: "Subscription" },
  { value: "usage:desc", label: "Most used" },
];
type SortState = { by: SalonSort; dir: "asc" | "desc" };
/** Remembered per device only; a missing or blocked store just means the default. */
function loadSort(): SortState {
  try {
    const saved = JSON.parse(localStorage.getItem(SORT_KEY) ?? "null");
    if (saved && SALON_SORTS.includes(saved.by) && (saved.dir === "asc" || saved.dir === "desc")) return saved;
  } catch { /* fall through */ }
  return { by: "salon", dir: "asc" };
}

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
  const [sort, setSort] = useState<SortState>(loadSort);
  // Clicking the sorted column reverses it; another column starts A–Z (or newest first for dates and counts).
  const sortBy = (by: SalonSort) => setSort((cur) => {
    const next: SortState = cur.by === by ? { by, dir: cur.dir === "asc" ? "desc" : "asc" } : { by, dir: by === "signedUp" || by === "usage" ? "desc" : "asc" };
    try { localStorage.setItem(SORT_KEY, JSON.stringify(next)); } catch { /* per-device nicety only */ }
    return next;
  });

  const salons = list.data?.salons ?? [];
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matching = salons.filter((s: any) =>
      (!foundersOnly || s.founder) &&
      (!q || [s.name, s.slug, s.owner?.name, s.owner?.email, s.email, s.abn].some((v) => (v ?? "").toLowerCase().includes(q))));
    return sortSalons(matching as any[], sort.by, sort.dir);
  }, [salons, search, foundersOnly, sort]);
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

      <GroomigoDashboard signedIn={signedIn} />

      {list.data && <h2 className="pt-2 text-xl">All salons</h2>}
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
            <Input className="pl-8 text-base sm:text-sm" placeholder="Search name, owner, email, ABN" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>

          {/* Phones: one card per salon, sorted from a menu since there are no column headings. */}
          <div className="space-y-3 md:hidden">
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              Sort by
              <select
                value={`${sort.by}:${sort.dir}`}
                onChange={(e) => {
                  const [by, dir] = e.target.value.split(":") as [SalonSort, "asc" | "desc"];
                  const next = { by, dir };
                  setSort(next);
                  try { localStorage.setItem(SORT_KEY, JSON.stringify(next)); } catch { /* per-device nicety only */ }
                }}
                className="rounded-lg border border-[#1c2529] bg-[#0b0f11] px-2 py-1.5 text-sm text-foreground"
              >
                {MOBILE_SORTS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </label>
            {shown.map((s: any) => (
              <button
                key={s.id}
                type="button"
                onClick={() => navigate(`/groomigo-admin/salon/${s.id}`)}
                className="block w-full rounded-[18px] border border-[#1c2529] bg-[#0b0f11] p-4 text-left transition-colors active:bg-[#10161a]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-medium">{s.name}</div>
                    <div className="truncate text-xs text-muted-foreground">{s.slug}{s.abn ? ` · ABN ${s.abn}` : ""}</div>
                  </div>
                  <Badge variant="secondary" className={`shrink-0 ${STATE_STYLE[s.access.state]}`}>{STATE_LABEL[s.access.state]}</Badge>
                </div>
                {s.founder && <div className="mt-2"><FounderBadge /></div>}
                <div className="mt-3 text-sm">{s.owner?.name ?? "No owner"}</div>
                <div className="truncate text-xs text-muted-foreground">{s.owner?.email ?? s.email ?? ""}</div>
                <div className="mt-2 text-xs text-muted-foreground">{s.access.detail}</div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {s.counts.clients} clients · {s.counts.pets} pets · {s.counts.bookingsLast30Days} bookings in 30 days · joined {dateOnly(s.createdAt)}
                </div>
                {!s.onboardedAt && s.id !== 1 && <div className="mt-1 text-xs text-amber-300">Setup steps not finished</div>}
                {s.migrationPlan === "done_for_you" && <div className="mt-1 text-xs text-violet-300">Asked us to import from {s.migrationSource ?? "another system"}</div>}
              </button>
            ))}
            {shown.length === 0 && <p className="text-sm text-muted-foreground">No salons match.</p>}
          </div>

          <div className="hidden overflow-x-auto rounded-[18px] border border-[#1c2529] bg-[#0b0f11] md:block">
            <table className="w-full text-sm">
              <thead className="bg-[#10161a] text-left text-xs text-muted-foreground">
                <tr>
                  <SortHeader label="Salon" by="salon" sort={sort} onSort={sortBy} />
                  <SortHeader label="Owner" by="owner" sort={sort} onSort={sortBy} />
                  <SortHeader label="Subscription" by="subscription" sort={sort} onSort={sortBy} />
                  <SortHeader label="Using it" by="usage" sort={sort} onSort={sortBy} />
                  <SortHeader label="Signed up" by="signedUp" sort={sort} onSort={sortBy} />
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

function SortHeader({ label, by, sort, onSort }: { label: string; by: SalonSort; sort: SortState; onSort: (by: SalonSort) => void }) {
  const active = sort.by === by;
  const Icon = !active ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <th className="p-0" aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
      <button
        type="button"
        onClick={() => onSort(by)}
        className={`flex w-full items-center gap-1 p-3 text-left transition-colors hover:text-white ${active ? "text-[#5cedea]" : ""}`}
      >
        {label} <Icon className={`h-3 w-3 ${active ? "" : "opacity-40"}`} />
      </button>
    </th>
  );
}
