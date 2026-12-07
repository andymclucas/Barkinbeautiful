import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Loader2, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { FounderBadge, GroomigoConsoleShell, SetupProgress, STATE_LABEL, STATE_STYLE, dateOnly } from "@/components/GroomigoConsoleShell";
import { SALON_PAGE_SIZES, SALON_SORTS, type SalonSort } from "@shared/groomigoAdmin";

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
 * Every salon on Groomigo, under the Salons tab. Andy, 07/12/2026. Click
 * one to open it and edit its details, plan and trial (GroomigoAdminSalon).
 *
 * Searched, filtered, sorted and paged on the server ("there could be
 * 1000+ salons here eventually"): the browser holds one page at a time.
 */
export default function GroomigoAdminSalons() {
  return <GroomigoConsoleShell title="Salons">{(signedIn) => <SalonList signedIn={signedIn} />}</GroomigoConsoleShell>;
}

const PAGE_SIZE_KEY = "groomigo-admin-page-size";
function loadPageSize(): number {
  try {
    const n = Number(localStorage.getItem(PAGE_SIZE_KEY));
    if ((SALON_PAGE_SIZES as readonly number[]).includes(n)) return n;
  } catch { /* default */ }
  return 50;
}

/** The text typed, settled for a moment, so a search isn't sent on every keystroke. */
function useSettled(value: string, ms = 250): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => { const t = setTimeout(() => setSettled(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return settled;
}

function SalonList({ signedIn }: { signedIn: boolean }) {
  const [, navigate] = useLocation();
  // ?state=trial (from the dashboard's links) opens the list filtered.
  const [stateFilter, setStateFilter] = useState<string | undefined>(() => {
    try { return new URLSearchParams(window.location.search).get("state") ?? undefined; } catch { return undefined; }
  });
  const [search, setSearch] = useState("");
  const settledSearch = useSettled(search);
  const [foundersOnly, setFoundersOnly] = useState(false);
  const [sort, setSort] = useState<SortState>(loadSort);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(loadPageSize);
  // Any change to what is being looked for starts again at page 1.
  useEffect(() => { setPage(1); }, [settledSearch, foundersOnly, stateFilter, sort, pageSize]);

  const list = trpc.groomigoAdmin.salons.useQuery(
    { search: settledSearch || undefined, foundersOnly: foundersOnly || undefined, state: stateFilter, sort: sort.by, dir: sort.dir, page, pageSize },
    { retry: false, enabled: signedIn, placeholderData: (prev) => prev },
  );
  const setSortTo = (next: SortState) => {
    setSort(next);
    try { localStorage.setItem(SORT_KEY, JSON.stringify(next)); } catch { /* per-device nicety only */ }
  };
  // Clicking the sorted column reverses it; another column starts A–Z (or newest first for dates and counts).
  const sortBy = (by: SalonSort) =>
    setSortTo(sort.by === by ? { by, dir: sort.dir === "asc" ? "desc" : "asc" } : { by, dir: by === "signedUp" || by === "usage" ? "desc" : "asc" });

  const shown = list.data?.salons ?? [];
  const filtering = Boolean(settledSearch || foundersOnly || stateFilter);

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
            <span className="font-medium">{list.data.total.toLocaleString("en-AU")} salons:</span>
            {Object.entries(list.data.tally).sort((a, b) => b[1] - a[1]).map(([state, n]) => (
              <button
                key={state}
                type="button"
                onClick={() => setStateFilter((cur) => (cur === state ? undefined : state))}
                title={stateFilter === state ? "Show every state" : `Show only ${STATE_LABEL[state] ?? state}`}
                className={`rounded-full transition-shadow ${stateFilter === state ? "ring-2 ring-[var(--gs-teal)]/60" : ""}`}
              >
                <Badge variant="secondary" className={STATE_STYLE[state]}>{STATE_LABEL[state] ?? state} {n.toLocaleString("en-AU")}</Badge>
              </button>
            ))}
            <button
              type="button"
              onClick={() => setFoundersOnly((v) => !v)}
              className={`rounded-full border px-2 py-0.5 font-semibold transition-colors ${foundersOnly ? "border-amber-400 bg-amber-400/20 text-amber-200" : "border-amber-400/40 bg-amber-400/10 text-amber-300"}`}
              title="Show only Founder Salons"
            >
              ★ Founders {list.data.founders.toLocaleString("en-AU")}{foundersOnly ? " · showing only" : ""}
            </button>
            {filtering && (
              <button type="button" className="text-muted-foreground underline-offset-2 hover:underline" onClick={() => { setStateFilter(undefined); setFoundersOnly(false); setSearch(""); }}>
                Clear filters
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-full max-w-sm">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input className="pl-8 text-base sm:text-sm" placeholder="Search name, owner, email, ABN" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <span className="text-xs text-muted-foreground">
              {filtering ? `${list.data.matching.toLocaleString("en-AU")} match` : `${list.data.total.toLocaleString("en-AU")} in all`}
              {list.isFetching && <Loader2 className="ml-2 inline h-3 w-3 animate-spin" />}
            </span>
          </div>

          {/* Phones: one card per salon, sorted from a menu since there are no column headings. */}
          <div className="space-y-3 md:hidden">
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              Sort by
              <select
                value={`${sort.by}:${sort.dir}`}
                onChange={(e) => {
                  const [by, dir] = e.target.value.split(":") as [SalonSort, "asc" | "desc"];
                  setSortTo({ by, dir });
                }}
                className="rounded-lg border border-[var(--gs-line)] bg-[var(--gs-surface)] px-2 py-1.5 text-sm text-foreground"
              >
                {MOBILE_SORTS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </label>
            {shown.map((s: any) => (
              <button
                key={s.id}
                type="button"
                onClick={() => navigate(`/groomigo-admin/salon/${s.id}`)}
                className="block w-full rounded-[18px] border border-[var(--gs-line)] bg-[var(--gs-surface)] p-4 text-left transition-colors active:bg-[var(--gs-surface-2)]"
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
                {s.id !== 1 && <SetupProgress setup={s.setup} />}
                {s.migrationPlan === "done_for_you" && <div className="mt-1 text-xs text-violet-300">Asked us to import from {s.migrationSource ?? "another system"}</div>}
              </button>
            ))}
            {shown.length === 0 && <p className="text-sm text-muted-foreground">No salons match.</p>}
          </div>

          <div className="hidden overflow-x-auto rounded-[18px] border border-[var(--gs-line)] bg-[var(--gs-surface)] md:block">
            <table className="w-full text-sm">
              <thead className="bg-[var(--gs-surface-2)] text-left text-xs text-muted-foreground">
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
                    className="cursor-pointer border-t border-[var(--gs-line)] align-top transition-colors hover:bg-[var(--gs-surface-2)]"
                  >
                    <td className="p-3">
                      <div className="flex flex-wrap items-center gap-2 font-medium">{s.name}{s.founder && <FounderBadge />}</div>
                      <div className="text-xs text-muted-foreground">{s.slug}{s.abn ? ` · ABN ${s.abn}` : ""}</div>
                      {s.id !== 1 && <SetupProgress setup={s.setup} />}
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

          <Pager
            page={list.data.page} pages={list.data.pages} pageSize={pageSize} matching={list.data.matching}
            onPage={setPage}
            onPageSize={(n) => { setPageSize(n); try { localStorage.setItem(PAGE_SIZE_KEY, String(n)); } catch { /* per-device */ } }}
          />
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
        className={`flex w-full items-center gap-1 p-3 text-left transition-colors hover:text-foreground ${active ? "text-[var(--gs-accent-ink)]" : ""}`}
      >
        {label} <Icon className={`h-3 w-3 ${active ? "" : "opacity-40"}`} />
      </button>
    </th>
  );
}

/** Page through the list: previous, next, where you are, and how many to a page. */
function Pager({ page, pages, pageSize, matching, onPage, onPageSize }: {
  page: number; pages: number; pageSize: number; matching: number; onPage: (p: number) => void; onPageSize: (n: number) => void;
}) {
  const first = matching === 0 ? 0 : (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, matching);
  const btn = "rounded-lg border border-[var(--gs-line)] px-3 py-1.5 text-sm transition-colors enabled:hover:border-[var(--gs-teal)]/50 enabled:hover:text-foreground disabled:opacity-40";
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
      <span>{first.toLocaleString("en-AU")}–{last.toLocaleString("en-AU")} of {matching.toLocaleString("en-AU")}</span>
      <div className="flex items-center gap-2">
        <button type="button" className={btn} disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft className="h-4 w-4" /></button>
        <span className="tabular-nums">Page {page} of {pages}</span>
        <button type="button" className={btn} disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page"><ChevronRight className="h-4 w-4" /></button>
      </div>
      <label className="flex items-center gap-2">
        Show
        <select value={pageSize} onChange={(e) => onPageSize(Number(e.target.value))} className="rounded-lg border border-[var(--gs-line)] bg-[var(--gs-surface)] px-2 py-1 text-sm text-foreground">
          {SALON_PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
        a page
      </label>
    </div>
  );
}
