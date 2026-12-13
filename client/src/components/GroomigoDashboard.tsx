import { useState } from "react";
import { useLocation } from "wouter";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Loader2 } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { STATE_LABEL, STATE_STYLE, dateOnly } from "@/components/GroomigoConsoleShell";

/**
 * The Groomigo admin home screen's dashboard, under the banner. Andy,
 * 07/12/2026: "shows payments, active salons, new subscriptions,
 * cancelled, paused etc. Make it detailed." Figures: shared/groomigoDashboard.ts.
 */
const card = "rounded-[18px] border border-[var(--gs-line)] bg-[var(--gs-surface)] p-4 sm:p-5";
const money = (n: number) => `$${n.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const num = (n: number) => n.toLocaleString("en-AU");

const ACTION_LABEL: Record<string, string> = {
  suspend: "Switched off", reactivate: "Switched on", extend_trial: "Trial extended", set_trial_end: "Trial end set",
  set_free: "Made free", unset_free: "No longer free", set_plan: "Plan set", pause: "Paused", resume: "Resumed",
  cancel: "Cancelled", edit_details: "Details edited", temp_password: "Temporary password", create_login: "Login set up",
  delete_salon: "Deleted",
};

export function GroomigoDashboard({ signedIn }: { signedIn: boolean }) {
  const [, navigate] = useLocation();
  const q = trpc.groomigoAdmin.dashboard.useQuery(undefined, { enabled: signedIn, retry: false, refetchInterval: 5 * 60 * 1000 });
  if (q.error) return <div className={`${card} text-sm text-destructive`}>{q.error.message}</div>;
  if (!q.data) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading the dashboard…</p>;

  const { summary: s, activity, stripeConfigured, paymentsError } = q.data;
  const stateCount = (state: string) => s.salons.byState.find((x) => x.state === state)?.count ?? 0;
  const open = (id: number) => navigate(`/groomigo-admin/salon/${id}`);
  const attentionCount = s.attention.setupNotFinished.count + s.attention.importRequests.count + s.attention.overdue.count + s.attention.trialOver.count;
  const seeAll = (state?: string) => navigate(state ? `/groomigo-admin/salons?state=${state}` : "/groomigo-admin/salons");

  return (
    <div className="space-y-4">
      {/* Headline figures */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Active salons" value={num(s.salons.active)} sub={`of ${num(s.salons.total)} on Groomigo`} accent />
        <Kpi label="Paying" value={num(stateCount("paying"))} sub={`${num(stateCount("past_due"))} overdue`} />
        <Kpi label="On trial" value={num(stateCount("trial"))} sub={`${num(s.trialsEndingSoonCount)} ending this week`} />
        <Kpi label="New sign-ups, 30 days" value={num(s.signups.last30Days)} sub={`${num(s.signups.last7Days)} this week`} delta={[s.signups.last30Days, s.signups.previous30Days]} />
        <Kpi label="New subscriptions, 30 days" value={num(s.changes.newSubscriptions)} sub="first payment or plan set" />
        <Kpi
          label="Paid, last 30 days"
          value={s.payments ? money(s.payments.paidLast30Days) : "—"}
          sub={s.payments ? `${num(s.payments.payingSalons)} salons paid` : paymentsError ?? "Stripe not connected"}
          delta={s.payments ? [s.payments.paidLast30Days, s.payments.paidPrevious30Days] : undefined}
        />
      </div>

      {/* What changed in the last 30 days */}
      <div className={card}>
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h2 className="text-base">Last 30 days</h2>
          <span className="text-xs text-muted-foreground">changes made from this console, and Stripe</span>
        </div>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          <Mini label="New subscriptions" value={s.changes.newSubscriptions} />
          <Mini label="Cancelled" value={s.changes.cancelled} tone="text-red-300" />
          <Mini label="Paused" value={s.changes.paused} tone="text-orange-300" />
          <Mini label="Resumed" value={s.changes.resumed} />
          <Mini label="Switched off" value={s.changes.switchedOff} tone="text-red-300" />
          <Mini label="Trials extended" value={s.changes.trialsExtended} />
        </div>
      </div>

      {/* Trends */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className={card}>
          <h2 className="text-base">Sign-ups per week</h2>
          <p className="mb-3 text-xs text-muted-foreground">Last 12 weeks, Monday to Sunday</p>
          <BarChart
            bars={s.signups.byWeek.map((w) => ({ key: w.weekStarting, value: w.count, label: shortDate(w.weekStarting), tip: `Week of ${dateOnly(`${w.weekStarting}T00:00:00+10:00`)}: ${w.count} sign-up${w.count === 1 ? "" : "s"}` }))}
            format={(n) => String(n)}
          />
        </section>
        <section className={card}>
          <h2 className="text-base">Payments per month</h2>
          <p className="mb-3 text-xs text-muted-foreground">Paid subscription invoices, last 6 months</p>
          {s.payments ? (
            <>
              <BarChart
                bars={s.payments.byMonth.map((m) => ({ key: m.month, value: m.total, label: monthLabel(m.month), tip: `${monthLabel(m.month, true)}: ${money(m.total)}` }))}
                format={(n) => (n >= 1000 ? `$${Math.round(n / 100) / 10}k` : `$${Math.round(n)}`)}
              />
              {s.payments.failedOrOpen > 0 && (
                <p className="mt-3 flex items-center gap-1.5 text-xs text-amber-300">
                  <AlertTriangle className="h-3.5 w-3.5" /> {s.payments.failedOrOpen} invoice{s.payments.failedOrOpen === 1 ? "" : "s"} unpaid or failed
                </p>
              )}
            </>
          ) : (
            <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-[var(--gs-line)] px-6 text-center text-sm text-muted-foreground">
              {stripeConfigured ? paymentsError : "Payments appear here once Groomigo's Stripe is connected (GROOMIGO_STRIPE_SECRET_KEY on Render)."}
            </div>
          )}
        </section>
      </div>

      {/* Mix, trials, attention */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <section className={card}>
          <h2 className="mb-3 text-base">Subscriptions</h2>
          {s.salons.byState.length === 0 ? <p className="text-sm text-muted-foreground">No salons yet.</p> : (
            <ul className="space-y-2.5">
              {s.salons.byState.map((x) => (
                <li key={x.state}>
                  <button type="button" onClick={() => seeAll(x.state)} className="flex w-full items-center justify-between text-sm" title="See these salons">
                    <Badge variant="secondary" className={STATE_STYLE[x.state]}>{STATE_LABEL[x.state] ?? x.state}</Badge>
                    <span className="tabular-nums">{num(x.count)}</span>
                  </button>
                  <div className="mt-1 h-1.5 rounded-full bg-[var(--gs-surface-2)]">
                    <div className="h-1.5 rounded-full bg-[var(--gs-teal)]" style={{ width: `${Math.max(3, (x.count / s.salons.total) * 100)}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 text-xs text-muted-foreground">★ {num(s.salons.founders)} Founder Salon{s.salons.founders === 1 ? "" : "s"}</p>
        </section>

        <section className={card}>
          <div className="mb-3 flex items-baseline justify-between gap-2">
            <h2 className="text-base">Trials ending this week</h2>
            {s.trialsEndingSoonCount > s.trialsEndingSoon.length && (
              <button type="button" onClick={() => seeAll("trial")} className="text-xs text-[var(--gs-accent-ink)] hover:underline">all {num(s.trialsEndingSoonCount)}</button>
            )}
          </div>
          {s.trialsEndingSoon.length === 0 ? <p className="text-sm text-muted-foreground">None in the next 7 days.</p> : (
            <ul className="divide-y divide-[var(--gs-line)] text-sm">
              {s.trialsEndingSoon.map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => open(t.id)} className="flex w-full items-center justify-between gap-2 py-2 text-left hover:text-foreground">
                    <span className="truncate">{t.name}</span>
                    <span className={`shrink-0 text-xs ${t.daysLeft <= 2 ? "text-amber-300" : "text-muted-foreground"}`}>
                      {t.daysLeft === 0 ? "Ends today" : t.daysLeft === 1 ? "Ends tomorrow" : `${t.daysLeft} days`} · {dateOnly(t.endsAt)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={card}>
          <h2 className="mb-3 text-base">Needs attention {attentionCount > 0 && <span className="ml-1 text-sm text-amber-300">{attentionCount}</span>}</h2>
          {attentionCount === 0 ? <p className="text-sm text-muted-foreground">Nothing waiting on you.</p> : (
            <div className="space-y-3 text-sm">
              <AttentionGroup title="Overdue payments" sample={s.attention.overdue} tone="text-amber-300" onOpen={open} onAll={() => seeAll("past_due")} />
              <AttentionGroup title="Trial over, not subscribed" sample={s.attention.trialOver} tone="text-amber-300" onOpen={open} onAll={() => seeAll("trial_ended")} />
              <AttentionGroup title="Asked us to import their data" sample={s.attention.importRequests} tone="text-violet-300" onOpen={open} onAll={() => seeAll()} />
              <AttentionGroup title="Setup steps not finished" sample={s.attention.setupNotFinished} onOpen={open} onAll={() => seeAll()} />
            </div>
          )}
        </section>
      </div>

      {/* Usage and activity */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <section className={card}>
          <h2 className="text-base">Across all salons</h2>
          <p className="mb-3 text-xs text-muted-foreground">Not counting Barkin' Beautiful</p>
          <div className="grid grid-cols-2 gap-2">
            <Mini label="Clients" value={s.usage.clients} />
            <Mini label="Pets" value={s.usage.pets} />
            <Mini label="Bookings, 30 days" value={s.usage.bookingsLast30Days} />
            <Mini label="Team members" value={s.usage.staff} />
          </div>
          {s.homeSalon && (
            <p className="mt-3 text-xs text-muted-foreground">
              Barkin' Beautiful on its own: {num(s.homeSalon.clients)} clients, {num(s.homeSalon.pets)} pets, {num(s.homeSalon.bookingsLast30Days)} bookings in 30 days.
            </p>
          )}
        </section>

        <section className={card}>
          <h2 className="mb-3 text-base">Recent activity</h2>
          {activity.length === 0 ? <p className="text-sm text-muted-foreground">Nothing changed from the console in the last 60 days.</p> : (
            <ul className="divide-y divide-[var(--gs-line)] text-sm">
              {activity.map((a) => (
                <li key={a.id} className="flex items-start justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <div>
                      <span className="text-[var(--gs-accent-ink)]">{ACTION_LABEL[a.action] ?? a.action}</span>
                      {" · "}
                      {a.salonName ? <button type="button" className="hover:underline" onClick={() => open(a.salonId)}>{a.salonName}</button> : <span className="text-muted-foreground">deleted salon</span>}
                    </div>
                    {a.detail && <div className="truncate text-xs text-muted-foreground">{a.detail}</div>}
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground">{dateOnly(a.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function Kpi({ label, value, sub, accent, delta }: { label: string; value: string; sub?: string; accent?: boolean; delta?: [number, number] }) {
  const [now, before] = delta ?? [0, 0];
  const change = delta && before > 0 ? Math.round(((now - before) / before) * 100) : null;
  return (
    <div className={`rounded-[18px] border p-4 ${accent ? "border-[var(--gs-teal)]/40 bg-[var(--gs-teal)]/[0.06]" : "border-[var(--gs-line)] bg-[var(--gs-surface)]"}`}>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 flex items-baseline gap-2">
        <span className={`text-2xl font-semibold tabular-nums sm:text-3xl ${accent ? "text-[var(--gs-accent-ink)]" : ""}`}>{value}</span>
        {change !== null && change !== 0 && (
          <span className={`flex items-center text-xs ${change > 0 ? "text-emerald-300" : "text-red-300"}`} title="Against the 30 days before">
            {change > 0 ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}{Math.abs(change)}%
          </span>
        )}
      </div>
      {sub && <div className="mt-0.5 truncate text-[11px] text-muted-foreground">{sub}</div>}
    </div>
  );
}

function Mini({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <div className="rounded-xl border border-[var(--gs-line)] bg-[var(--gs-surface-2)] px-3 py-2.5">
      <div className={`text-xl font-semibold tabular-nums ${value > 0 && tone ? tone : ""}`}>{num(value)}</div>
      <div className="text-[11px] leading-tight text-muted-foreground">{label}</div>
    </div>
  );
}

/** A count and the first few salons; the rest are a click away under the Salons tab. */
function AttentionGroup({ title, sample, tone, onOpen, onAll }: {
  title: string; sample: { count: number; salons: { id: number; name: string }[] }; tone?: string; onOpen: (id: number) => void; onAll: () => void;
}) {
  if (sample.count === 0) return null;
  const more = sample.count - sample.salons.length;
  return (
    <div>
      <div className={`text-xs ${tone ?? "text-muted-foreground"}`}>{title} · {num(sample.count)}</div>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {sample.salons.map((i) => (
          <button key={i.id} type="button" onClick={() => onOpen(i.id)} className="rounded-full border border-[var(--gs-line)] px-2 py-0.5 text-xs hover:border-[var(--gs-teal)]/50 hover:text-foreground">{i.name}</button>
        ))}
        {more > 0 && <button type="button" onClick={onAll} className="text-xs text-[var(--gs-accent-ink)] hover:underline">+{num(more)} more</button>}
      </div>
    </div>
  );
}

/**
 * One series of bars, in Groomigo teal: thin, rounded at the top, a 2px
 * gap between, a tooltip on hover or tap over the whole column, and a
 * screen-reader table of the same figures.
 */
function BarChart({ bars, format }: { bars: { key: string; value: number; label: string; tip: string }[]; format: (n: number) => string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...bars.map((b) => b.value));
  const every = bars.length > 8 ? 3 : 1;
  return (
    <div>
      <div className="relative">
        <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-between text-[10px] text-muted-foreground"><span>{format(max)}</span></div>
        <div className="flex h-40 items-end gap-[2px] border-b border-[var(--gs-line)] pt-4" onMouseLeave={() => setHover(null)}>
          {bars.map((b, i) => (
            <button
              key={b.key}
              type="button"
              aria-label={b.tip}
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onClick={() => setHover(i)}
              className="group relative flex h-full flex-1 items-end"
            >
              <div
                className={`w-full rounded-t-[4px] transition-colors ${hover === i ? "bg-[var(--gs-accent-ink)]" : "bg-[var(--gs-teal)]/80"}`}
                style={{ height: b.value > 0 ? `${Math.max(3, (b.value / max) * 100)}%` : "2px", opacity: b.value > 0 ? 1 : 0.25 }}
              />
            </button>
          ))}
        </div>
        {hover !== null && (
          <div
            className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg border border-[var(--gs-line)] bg-[var(--gs-surface)] px-2.5 py-1.5 text-xs shadow-lg"
            style={{ left: `${((hover + 0.5) / bars.length) * 100}%` }}
          >
            {bars[hover].tip}
          </div>
        )}
      </div>
      {/* Each label is centred under its bar and may spill into the unlabelled
          neighbours, so "5 Oct" reads whole on a phone instead of "5 O…"
          (Andy, 13/12/2026). */}
      <div className="mt-1.5 flex h-3.5 gap-[2px] text-[10px] text-muted-foreground">
        {bars.map((b, i) => (
          <span key={b.key} className="relative flex-1">
            {(i % every === every - 1 || every === 1) && <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap">{b.label}</span>}
          </span>
        ))}
      </div>
      <table className="sr-only">
        <tbody>{bars.map((b) => <tr key={b.key}><td>{b.tip}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

function shortDate(iso: string): string {
  return new Date(`${iso}T00:00:00+10:00`).toLocaleDateString("en-AU", { day: "numeric", month: "short", timeZone: "Australia/Brisbane" });
}

function monthLabel(ym: string, long = false): string {
  return new Date(`${ym}-15T00:00:00+10:00`).toLocaleDateString("en-AU", { month: long ? "long" : "short", year: long ? "numeric" : undefined, timeZone: "Australia/Brisbane" });
}
