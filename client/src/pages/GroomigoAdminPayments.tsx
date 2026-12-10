import { useMemo } from "react";
import { useLocation } from "wouter";
import { ExternalLink, Loader2 } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { GroomigoConsoleShell, dateOnly } from "@/components/GroomigoConsoleShell";

/**
 * Live payments from salons on a subscription, read from Groomigo's own
 * Stripe. Andy, 07/12/2026: "a payments section built so I can see the
 * live payments by each of the salons on a subscription."
 */
export default function GroomigoAdminPayments() {
  return <GroomigoConsoleShell title="Payments">{(signedIn) => <Payments signedIn={signedIn} />}</GroomigoConsoleShell>;
}

const STATUS_STYLE: Record<string, string> = {
  paid: "bg-emerald-500/15 text-emerald-300",
  open: "bg-amber-500/15 text-amber-300",
  uncollectible: "bg-red-500/15 text-red-300",
  void: "bg-white/10 text-[var(--gs-ink-3)]",
  draft: "bg-white/10 text-[var(--gs-ink-3)]",
};

function Payments({ signedIn }: { signedIn: boolean }) {
  const [, navigate] = useLocation();
  const q = trpc.groomigoAdmin.payments.useQuery({}, { enabled: signedIn, retry: false });
  const payments = q.data?.configured ? q.data.payments : [];

  // Paid in the last 30 days, and per salon, for the cards at the top.
  const { last30, bySalon } = useMemo(() => {
    const since = Date.now() - 30 * 24 * 60 * 60 * 1000;
    let last30 = 0;
    const bySalon = new Map<string, { id: number | null; name: string; total: number; count: number }>();
    for (const p of payments) {
      if (p.status !== "paid") continue;
      if (new Date(p.paidAt ?? p.createdAt).getTime() >= since) last30 += p.amount;
      const key = p.salon ? String(p.salon.id) : `customer:${p.customerId}`;
      const row = bySalon.get(key) ?? { id: p.salon?.id ?? null, name: p.salon?.name ?? "Unmatched customer", total: 0, count: 0 };
      row.total += p.amount; row.count += 1;
      bySalon.set(key, row);
    }
    return { last30, bySalon: Array.from(bySalon.values()).sort((a, b) => b.total - a.total) };
  }, [payments]);

  return (
    <>
      <div>
        <h1 className="text-[clamp(28px,4vw,40px)]">Payments</h1>
        <p className="mt-2 text-sm text-muted-foreground">Live from Groomigo's Stripe: what each salon on a subscription has paid.</p>
      </div>

      {q.isLoading && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading payments…</p>}
      {q.error && <p className="text-sm text-destructive">{q.error.message}</p>}

      {q.data && !q.data.configured && (
        <div className="rounded-[18px] border border-[var(--gs-line)] bg-[var(--gs-surface)] p-6 text-sm">
          <p className="font-medium">Groomigo's Stripe isn't connected yet.</p>
          <p className="mt-1 text-muted-foreground">
            Once GROOMIGO_STRIPE_SECRET_KEY is set on Render, every salon's subscription payments show here, live.
            The checklist is docs/groomigo-billing-switch-on.md.
          </p>
        </div>
      )}

      {q.data?.configured && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Stat label="Paid in the last 30 days" value={`$${last30.toFixed(2)}`} />
            <Stat label="Salons that have paid" value={String(bySalon.filter((s) => s.id !== null).length)} />
            <Stat label="Payments shown" value={String(payments.length)} />
          </div>

          {bySalon.length > 0 && (
            <div className="rounded-[18px] border border-[var(--gs-line)] bg-[var(--gs-surface)] p-5">
              <h2 className="mb-3 text-lg">By salon</h2>
              <ul className="divide-y divide-[var(--gs-line)] text-sm">
                {bySalon.map((s) => (
                  <li key={s.name} className={`flex items-center justify-between py-2 ${s.id ? "cursor-pointer hover:text-foreground" : ""}`} onClick={() => s.id && navigate(`/groomigo-admin/salon/${s.id}`)}>
                    <span>{s.name}</span>
                    <span className="text-muted-foreground">{s.count} payment{s.count === 1 ? "" : "s"} · <span className="font-medium text-foreground">${s.total.toFixed(2)}</span></span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="overflow-x-auto rounded-[18px] border border-[var(--gs-line)] bg-[var(--gs-surface)]">
            <table className="w-full text-sm">
              <thead className="bg-[var(--gs-surface-2)] text-left text-xs text-muted-foreground">
                <tr><th className="p-3">Date</th><th className="p-3">Salon</th><th className="p-3">For</th><th className="p-3">Status</th><th className="p-3 text-right">Amount</th><th className="p-3" /></tr>
              </thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id} className="border-t border-[var(--gs-line)]">
                    <td className="p-3 text-muted-foreground">{dateOnly(p.paidAt ?? p.createdAt)}</td>
                    <td className="p-3">{p.salon ? <button type="button" className="hover:underline" onClick={() => navigate(`/groomigo-admin/salon/${p.salon!.id}`)}>{p.salon.name}</button> : <span className="text-muted-foreground">Unmatched</span>}</td>
                    <td className="p-3 text-xs text-muted-foreground">{p.description ?? "—"}</td>
                    <td className="p-3"><Badge variant="secondary" className={`capitalize ${STATUS_STYLE[p.status] ?? STATUS_STYLE.void}`}>{p.status}</Badge></td>
                    <td className="p-3 text-right font-medium">${p.amount.toFixed(2)} <span className="text-xs text-muted-foreground">{p.currency}</span></td>
                    <td className="p-3">{p.invoiceUrl && <a href={p.invoiceUrl} target="_blank" rel="noreferrer" aria-label="Invoice"><ExternalLink className="h-3.5 w-3.5 text-muted-foreground" /></a>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {payments.length === 0 && <p className="p-4 text-sm text-muted-foreground">No payments yet.</p>}
          </div>
        </>
      )}
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[18px] border border-[var(--gs-line)] bg-[var(--gs-surface)] p-4">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-semibold">{value}</div>
    </div>
  );
}
