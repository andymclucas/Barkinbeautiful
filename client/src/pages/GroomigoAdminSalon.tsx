import { useEffect, useState } from "react";
import { useLocation, useParams } from "wouter";
import { toast } from "sonner";
import { ArrowLeft, Loader2 } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/DateField";
import { FounderBadge, GroomigoConsoleShell, STATE_LABEL, STATE_STYLE, dateOnly } from "@/components/GroomigoConsoleShell";
import { PLANS, salonDetailsProblem, type AdminAction, type SalonDetails } from "@shared/groomigoAdmin";

/**
 * One salon in Groomigo's admin console. Andy, 07/12/2026: "edit all
 * details of each salon by clicking on them ... company name, ABN, owner
 * details ... a section for their current plan, but also if they're on a
 * trial and a way to extend trial, pause, cancel etc."
 */
export default function GroomigoAdminSalon() {
  const params = useParams<{ id: string }>();
  const salonId = Number(params.id);
  return (
    <GroomigoConsoleShell title="Salon">
      {(signedIn) => <SalonPage salonId={salonId} signedIn={signedIn} />}
    </GroomigoConsoleShell>
  );
}

const card = "rounded-[18px] border border-[#1c2529] bg-[#0b0f11] p-5 sm:p-6";

function SalonPage({ salonId, signedIn }: { salonId: number; signedIn: boolean }) {
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  const q = trpc.groomigoAdmin.salon.useQuery({ salonId }, { enabled: signedIn && salonId > 0, retry: false });
  const payments = trpc.groomigoAdmin.payments.useQuery({ salonId }, { enabled: signedIn && salonId > 0, retry: false });
  const refresh = () => { void utils.groomigoAdmin.salon.invalidate({ salonId }); void utils.groomigoAdmin.salons.invalidate(); };

  const update = trpc.groomigoAdmin.update.useMutation({
    onSuccess: (r) => { toast.success(r.detail); refresh(); },
    onError: (e) => toast.error(e.message),
  });
  const run = (action: AdminAction, extra: { days?: number; plan?: (typeof PLANS)[number]; reason?: string; date?: string } = {}) =>
    update.mutate({ salonId, action, ...extra });

  if (q.error) return <p className="text-sm text-destructive">{q.error.message}</p>;
  if (!q.data) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</p>;

  const { salon, access, owner, team, counts, events, billingOpen, founder } = q.data;
  const home = salon.id === 1;
  const confirmThen = (message: string, then: () => void) => { if (window.confirm(message)) then(); };

  return (
    <>
      <button type="button" onClick={() => navigate("/groomigo-admin")} className="flex items-center gap-1 text-sm text-[#b9c4c8] hover:text-white">
        <ArrowLeft className="h-4 w-4" /> All salons
      </button>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[clamp(26px,3.6vw,36px)]">{salon.name}</h1>
          {founder && <div className="mt-2"><FounderBadge /></div>}
          <p className="mt-1 text-sm text-muted-foreground">
            {salon.slug} · signed up {dateOnly(salon.createdAt)} · {counts.clients} clients · {counts.pets} pets · {counts.bookingsLast30Days} bookings in 30 days
          </p>
        </div>
        <div className="text-right">
          <Badge variant="secondary" className={STATE_STYLE[access.state]}>{STATE_LABEL[access.state]}</Badge>
          <div className="mt-1 text-xs text-muted-foreground">{access.detail}</div>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <DetailsForm salonId={salonId} salon={salon} owner={owner} onSaved={refresh} />

        <div className="space-y-5">
          <section className={card}>
            <h2 className="mb-3 text-lg">Plan</h2>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-muted-foreground">Plan</dt><dd className="capitalize">{salon.subscriptionPlan}</dd>
              <dt className="text-muted-foreground">Status</dt><dd className="capitalize">{salon.subscriptionStatus.replace("_", " ")}</dd>
              <dt className="text-muted-foreground">Trial ends</dt><dd>{salon.trialEndsAt ? dateOnly(salon.trialEndsAt) : "Not on a trial"}</dd>
              <dt className="text-muted-foreground">Free</dt><dd>{salon.billingExempt ? "Yes, never billed" : "No"}</dd>
              <dt className="text-muted-foreground">Stripe</dt><dd>{salon.stripeSubscriptionId ? `Subscribed${salon.currentPeriodEnd ? `, paid to ${dateOnly(salon.currentPeriodEnd)}` : ""}` : "No Stripe subscription"}</dd>
              {salon.suspendedReason && <><dt className="text-muted-foreground">Off because</dt><dd className="text-red-300">{salon.suspendedReason}</dd></>}
            </dl>
            {!billingOpen && <p className="mt-3 text-xs text-muted-foreground">Groomigo isn't taking payments yet, so an ended trial doesn't lock anyone.</p>}

            {home ? (
              <p className="mt-4 text-sm text-muted-foreground">Barkin' Beautiful is Groomigo's own salon; its plan isn't changed from here.</p>
            ) : (
              <div className="mt-5 space-y-4">
                <TrialControls disabled={update.isPending} onExtend={(days) => run("extend_trial", { days })} onSetEnd={(date) => run("set_trial_end", { date })} />
                <div>
                  <Label className="text-xs text-muted-foreground">Subscription</Label>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {salon.suspendedAt ? (
                      <Button size="sm" disabled={update.isPending} onClick={() => run("resume")}>Resume</Button>
                    ) : (
                      <>
                        <Button size="sm" variant="outline" disabled={update.isPending}
                          onClick={() => confirmThen(`Pause ${salon.name}? They can sign in and export, but not use Groomigo until you resume.`, () => run("pause"))}>Pause</Button>
                        <Button size="sm" variant="outline" className="border-red-500/40 text-red-300 hover:bg-red-500/10" disabled={update.isPending}
                          onClick={() => confirmThen(`Cancel ${salon.name}'s subscription? ${salon.stripeSubscriptionId ? "Stripe stops billing at the end of the paid period. " : ""}They're switched off but can still export their records.`, () => run("cancel"))}>Cancel subscription</Button>
                        <Button size="sm" variant="ghost" disabled={update.isPending}
                          onClick={() => { const reason = window.prompt(`Why switch ${salon.name} off?`); if (reason?.trim()) run("suspend", { reason: reason.trim() }); }}>Switch off…</Button>
                      </>
                    )}
                  </div>
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">Set plan (billed outside Stripe)</Label>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {PLANS.map((p) => (
                      <Button key={p} size="sm" variant={salon.subscriptionPlan === p && salon.subscriptionStatus === "active" ? "default" : "outline"} className="capitalize" disabled={update.isPending} onClick={() => run("set_plan", { plan: p })}>{p}</Button>
                    ))}
                    {salon.billingExempt
                      ? <Button size="sm" variant="ghost" disabled={update.isPending} onClick={() => run("unset_free")}>Stop it being free</Button>
                      : <Button size="sm" variant="ghost" disabled={update.isPending} onClick={() => run("set_free")}>Make free</Button>}
                  </div>
                </div>
              </div>
            )}
          </section>

          <section className={card}>
            <h2 className="mb-3 text-lg">Payments</h2>
            {payments.isLoading ? <Loader2 className="h-4 w-4 animate-spin" />
              : !payments.data?.configured ? <p className="text-sm text-muted-foreground">Groomigo's Stripe isn't connected yet, so there are no payments to show.</p>
              : payments.data.payments.length === 0 ? <p className="text-sm text-muted-foreground">No payments from this salon yet.</p>
              : (
                <ul className="divide-y divide-[#1c2529] text-sm">
                  {payments.data.payments.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-3 py-2">
                      <span>{dateOnly(p.paidAt ?? p.createdAt)}</span>
                      <span className="capitalize text-muted-foreground">{p.status}</span>
                      <span className="font-medium">${p.amount.toFixed(2)}</span>
                    </li>
                  ))}
                </ul>
              )}
          </section>

          <section className={card}>
            <h2 className="mb-3 text-lg">Team</h2>
            <ul className="space-y-1 text-sm">
              {team.map((m) => <li key={m.id}>{m.name} <span className="capitalize text-muted-foreground">· {m.role}</span></li>)}
            </ul>
          </section>

          <section className={card}>
            <h2 className="mb-3 text-lg">History</h2>
            {events.length === 0 ? <p className="text-sm text-muted-foreground">Nothing changed from the console yet.</p> : (
              <ul className="space-y-2 text-sm">
                {events.map((e: any) => (
                  <li key={e.id} className="border-b border-[#1c2529] pb-2 last:border-0">
                    <div>{e.detail}</div>
                    <div className="text-xs text-muted-foreground">{new Date(e.createdAt).toLocaleString("en-AU")}</div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

function TrialControls({ disabled, onExtend, onSetEnd }: { disabled: boolean; onExtend: (days: number) => void; onSetEnd: (date: string) => void }) {
  const [date, setDate] = useState("");
  return (
    <div>
      <Label className="text-xs text-muted-foreground">Trial</Label>
      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        {[7, 14, 30].map((d) => <Button key={d} size="sm" variant="outline" disabled={disabled} onClick={() => onExtend(d)}>+ {d} days</Button>)}
        <DateField value={date} onChange={setDate} className="h-8 w-36" aria-label="Trial end date" />
        <Button size="sm" variant="outline" disabled={disabled || !date} onClick={() => onSetEnd(date)}>Set end date</Button>
      </div>
    </div>
  );
}

function DetailsForm({ salonId, salon, owner, onSaved }: {
  salonId: number;
  salon: { name: string; legalName: string | null; abn: string | null; gstRegistered: boolean; address: string | null; phone: string | null; email: string | null };
  owner: { name: string; mobile: string; contactEmail: string | null; loginEmail: string | null } | null;
  onSaved: () => void;
}) {
  const initial = (): SalonDetails => ({
    tradingName: salon.name ?? "", legalName: salon.legalName ?? "", abn: salon.abn ?? "", gstRegistered: salon.gstRegistered,
    address: salon.address ?? "", phone: salon.phone ?? "", email: salon.email ?? "",
    ownerName: owner?.name ?? "", ownerMobile: owner?.mobile ?? "", ownerEmail: owner?.loginEmail ?? owner?.contactEmail ?? "",
  });
  const [d, setD] = useState<SalonDetails>(initial);
  useEffect(() => { setD(initial()); }, [salon, owner]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = trpc.groomigoAdmin.updateDetails.useMutation({
    onSuccess: () => { toast.success("Saved"); onSaved(); },
    onError: (e) => toast.error(e.message),
  });
  const problem = salonDetailsProblem(d, { hasOwner: Boolean(owner) });
  const field = (key: keyof SalonDetails, label: string, extra: { type?: string; hint?: string } = {}) => (
    <div className="space-y-1">
      <Label htmlFor={key} className="text-xs text-muted-foreground">{label}</Label>
      <Input id={key} type={extra.type} value={String(d[key])} onChange={(e) => setD({ ...d, [key]: e.target.value })} />
      {extra.hint && <p className="text-[11px] text-muted-foreground">{extra.hint}</p>}
    </div>
  );
  return (
    <form className={`${card} space-y-6`} onSubmit={(e) => { e.preventDefault(); if (!problem) save.mutate({ salonId, ...d }); }}>
      <div>
        <h2 className="mb-3 text-lg">Business</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {field("tradingName", "Trading name")}
          {field("legalName", "Legal entity name")}
          {field("abn", "ABN")}
          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <Checkbox checked={d.gstRegistered} onCheckedChange={(c) => setD({ ...d, gstRegistered: c === true })} /> Registered for GST
          </label>
          <div className="sm:col-span-2">{field("address", "Address")}</div>
          {field("phone", "Salon phone", { type: "tel" })}
          {field("email", "Salon email", { type: "email" })}
        </div>
      </div>
      <div>
        <h2 className="mb-3 text-lg">Owner</h2>
        {owner ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {field("ownerName", "Name")}
            {field("ownerMobile", "Mobile", { type: "tel" })}
            <div className="sm:col-span-2">{field("ownerEmail", "Sign-in email", { type: "email", hint: "What they sign in with. Changing it changes their login." })}</div>
          </div>
        ) : <p className="text-sm text-muted-foreground">No owner on this salon's team.</p>}
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={Boolean(problem) || save.isPending}>
          {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Save changes
        </Button>
        {problem && <span className="text-xs text-amber-300">{problem}</span>}
      </div>
    </form>
  );
}
