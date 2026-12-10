import { useEffect, useState } from "react";
import { useLocation, useParams } from "wouter";
import { toast } from "sonner";
import { ArrowLeft, Copy, KeyRound, Loader2, Trash2, UserPlus } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/DateField";
import { useGroomigoTheme } from "@/components/groomigoTheme";
import { FounderBadge, GroomigoConsoleShell, SetupProgress, STATE_LABEL, STATE_STYLE, dateOnly } from "@/components/GroomigoConsoleShell";
import { planLabel } from "@shared/planEntitlements";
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

const card = "rounded-[18px] border border-[var(--gs-line)] bg-[var(--gs-surface)] p-5 sm:p-6";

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

  const { salon, access, owner, team, counts, events, billingOpen, founder, setup } = q.data;
  const home = salon.id === 1;
  // On the live salon, anything that locks it asks a second time, naming what it does.
  const LIVE_WARNING = "This is Barkin' Beautiful, the live salon. Lauren and every groomer and bather are locked out the moment you confirm, until you resume it. Go ahead?";
  const confirmThen = (message: string, then: () => void) => {
    if (!window.confirm(message)) return;
    if (home && !window.confirm(LIVE_WARNING)) return;
    then();
  };

  return (
    <>
      <button type="button" onClick={() => navigate("/groomigo-admin/salons")} className="flex items-center gap-1 text-sm text-[var(--gs-ink-2)] hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> All salons
      </button>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[clamp(26px,3.6vw,36px)]">{salon.name}</h1>
          {founder && <div className="mt-2"><FounderBadge /></div>}
        </div>
        <div className="sm:text-right">
          <Badge variant="secondary" className={STATE_STYLE[access.state]}>{STATE_LABEL[access.state]}</Badge>
          <div className="mt-1 text-xs text-muted-foreground">{access.detail}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-5">
          <DetailsForm salonId={salonId} salon={salon} owner={owner} onSaved={refresh} />
          <OwnerAccess salonId={salonId} team={team} onChanged={refresh} />
          {!home && <DeleteSalon salonId={salonId} name={salon.name} hasStripe={Boolean(salon.stripeSubscriptionId) && salon.subscriptionStatus !== "cancelled"} />}
        </div>

        <div className="min-w-0 space-y-5">
          <section className={card}>
            <h2 className="mb-3 text-lg">At a glance</h2>
            <div className="grid grid-cols-2 gap-3">
              <Stat label="Clients" value={counts.clients.toLocaleString("en-AU")} />
              <Stat label="Pets" value={counts.pets.toLocaleString("en-AU")} />
              <Stat label="Bookings, last 30 days" value={counts.bookingsLast30Days.toLocaleString("en-AU")} />
              <Stat label="Team" value={String(team.length)} />
            </div>
            <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-muted-foreground">Signed up</dt><dd>{dateOnly(salon.createdAt)}</dd>
              <dt className="text-muted-foreground">Link name</dt><dd className="font-mono text-xs leading-5">{salon.slug}</dd>
              <dt className="text-muted-foreground">Setup steps</dt>
              <dd>{home || setup.finished ? "Finished" : <span className="text-amber-300">{setup.done} of {setup.total} done</span>}</dd>
            </dl>
            {!home && !setup.finished && (
              <div className="mt-4 rounded-xl border border-amber-400/25 bg-amber-400/[0.04] p-3">
                <div className="mb-2 text-xs font-medium text-amber-200">Where they stopped setting up</div>
                <SetupProgress setup={setup} full />
              </div>
            )}
          </section>

          <section className={card}>
            <h2 className="mb-3 text-lg">Plan</h2>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-muted-foreground">Plan</dt><dd>{planLabel(salon.subscriptionPlan)}</dd>
              <dt className="text-muted-foreground">Status</dt><dd className="capitalize">{salon.subscriptionStatus.replace("_", " ")}</dd>
              <dt className="text-muted-foreground">Trial ends</dt><dd>{salon.trialEndsAt ? dateOnly(salon.trialEndsAt) : "Not on a trial"}</dd>
              <dt className="text-muted-foreground">Free</dt><dd>{salon.billingExempt ? "Yes, never billed" : "No"}</dd>
              <dt className="text-muted-foreground">Stripe</dt><dd>{salon.stripeSubscriptionId ? `Subscribed${salon.currentPeriodEnd ? `, paid to ${dateOnly(salon.currentPeriodEnd)}` : ""}` : "No Stripe subscription"}</dd>
              {salon.suspendedReason && <><dt className="text-muted-foreground">Off because</dt><dd className="text-red-300">{salon.suspendedReason}</dd></>}
            </dl>
            {!billingOpen && <p className="mt-3 text-xs text-muted-foreground">Groomigo isn't taking payments yet, so an ended trial doesn't lock anyone.</p>}

            {home && (
              <p className="mt-4 rounded-lg border border-amber-400/30 bg-amber-400/5 p-2.5 text-xs text-amber-200">
                This is the live salon. Pause, cancel and switch off really do lock Lauren and the team out until you resume it.
              </p>
            )}
            {(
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
                          onClick={() => { const reason = window.prompt(`Why switch ${salon.name} off?`); if (reason?.trim() && (!home || window.confirm(LIVE_WARNING))) run("suspend", { reason: reason.trim() }); }}>Switch off…</Button>
                      </>
                    )}
                  </div>
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">Set plan (billed outside Stripe)</Label>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {PLANS.map((p) => (
                      <Button key={p} size="sm" variant={salon.subscriptionPlan === p && salon.subscriptionStatus === "active" ? "default" : "outline"} disabled={update.isPending} onClick={() => run("set_plan", { plan: p })}>{planLabel(p)}</Button>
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
                <ul className="divide-y divide-[var(--gs-line)] text-sm">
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
            <h2 className="mb-3 text-lg">History</h2>
            {events.length === 0 ? <p className="text-sm text-muted-foreground">Nothing changed from the console yet.</p> : (
              <ul className="space-y-2 text-sm">
                {events.map((e: any) => (
                  <li key={e.id} className="border-b border-[var(--gs-line)] pb-2 last:border-0">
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
        <div className="w-40"><DateField value={date} onChange={setDate} className="h-8" aria-label="Trial end date" /></div>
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
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-[var(--gs-line)] bg-[var(--gs-surface-2)] px-3 py-2.5">
      <div className="text-xl font-semibold">{value}</div>
      <div className="text-[11px] text-muted-foreground">{label}</div>
    </div>
  );
}

type TeamMember = {
  id: number; name: string; role: string; email: string | null; active: boolean;
  login: { email: string | null; role: string; lastSignedIn: string | Date | null; hasPassword: boolean } | null;
};

/**
 * The owner's login, and the two things an operator does for it. Andy,
 * 07/12/2026: "being able to set up their access & change their password
 * for a temp one if they get locked out or forget it", then "Just need the
 * owner to begin with": the owner sets up their own team inside the salon.
 */
function OwnerAccess({ salonId, team, onChanged }: { salonId: number; team: TeamMember[]; onChanged: () => void }) {
  // Dialogs render outside the console frame, so they carry the theme themselves.
  const [gsTheme] = useGroomigoTheme();
  const [shown, setShown] = useState<{ name: string; email: string; password: string; created: boolean } | null>(null);
  const [settingUp, setSettingUp] = useState<TeamMember | null>(null);
  const [email, setEmail] = useState("");
  const temp = trpc.groomigoAdmin.setTempPassword.useMutation({ onError: (e) => toast.error(e.message) });
  const create = trpc.groomigoAdmin.createLogin.useMutation({ onError: (e) => toast.error(e.message) });
  const owners = team.filter((m) => m.role === "owner");

  return (
    <section className={card}>
      <h2 className="text-lg">Owner access</h2>
      <p className="mb-4 mt-1 text-xs text-muted-foreground">
        Set up the owner's login, or give them a temporary password if they're locked out. It shows once; read it to them, and they change it in Settings.
        Their team ({team.length - owners.length} {team.length - owners.length === 1 ? "person" : "people"}) is set up by the owner inside their salon.
      </p>
      {owners.length === 0 && <p className="text-sm text-amber-300">This salon has no owner on its team.</p>}
      <ul className="divide-y divide-[var(--gs-line)]">
        {owners.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <div className="text-sm font-medium">
                {m.name} <span className="font-normal capitalize text-muted-foreground">· {m.role}</span>
                {!m.active && <span className="ml-2 text-xs text-muted-foreground">(inactive)</span>}
              </div>
              <div className="truncate text-xs text-muted-foreground">
                {m.login
                  ? <>{m.login.email} · {m.login.role === "staff" ? "staff view" : "full app"} · last in {m.login.lastSignedIn ? dateOnly(m.login.lastSignedIn) : "never"}</>
                  : <span className="text-amber-300">No login</span>}
              </div>
            </div>
            {m.login ? (
              <Button size="sm" variant="outline" disabled={temp.isPending}
                onClick={() => {
                  if (!window.confirm(`Give ${m.name} a new temporary password? Their current password stops working.`)) return;
                  temp.mutate({ salonId, staffId: m.id }, {
                    onSuccess: (r) => { setShown({ name: m.name, email: r.email ?? "", password: r.password, created: false }); onChanged(); },
                  });
                }}>
                <KeyRound className="mr-1.5 h-3.5 w-3.5" /> Temporary password
              </Button>
            ) : (
              <Button size="sm" variant="outline" onClick={() => { setSettingUp(m); setEmail(m.email ?? ""); }}>
                <UserPlus className="mr-1.5 h-3.5 w-3.5" /> Set up login
              </Button>
            )}
          </li>
        ))}
      </ul>

      <Dialog open={Boolean(settingUp)} onOpenChange={(o) => { if (!o) setSettingUp(null); }}>
        <DialogContent className="groomigo-site" data-gs-theme={gsTheme}>
          <DialogHeader>
            <DialogTitle>Set up a login for {settingUp?.name}</DialogTitle>
            <DialogDescription>
              They sign in with this email and a temporary password you'll see next.
              {settingUp && ` As a ${settingUp.role}, they get ${settingUp.role === "owner" || settingUp.role === "groomer" ? "the full app" : "the staff view"}.`}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1">
            <Label htmlFor="login-email" className="text-xs text-muted-foreground">Sign-in email</Label>
            <Input id="login-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setSettingUp(null)}>Cancel</Button>
            <Button disabled={!email.trim() || create.isPending}
              onClick={() => settingUp && create.mutate({ salonId, staffId: settingUp.id, email }, {
                onSuccess: (r) => { setShown({ name: settingUp.name, email: r.email, password: r.password, created: true }); setSettingUp(null); onChanged(); },
              })}>
              {create.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Create login
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(shown)} onOpenChange={(o) => { if (!o) setShown(null); }}>
        <DialogContent className="groomigo-site" data-gs-theme={gsTheme}>
          <DialogHeader>
            <DialogTitle>{shown?.created ? `Login ready for ${shown?.name}` : `New password for ${shown?.name}`}</DialogTitle>
            <DialogDescription>This is the only time it's shown. Give it to them, then they change it in Settings.</DialogDescription>
          </DialogHeader>
          <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted-foreground">Email</dt><dd>{shown?.email}</dd>
            <dt className="text-muted-foreground">Password</dt>
            <dd className="flex items-center gap-2">
              <code className="rounded-md bg-[var(--gs-surface-2)] px-2.5 py-1 font-mono text-base tracking-wide text-[var(--gs-accent-ink)]">{shown?.password}</code>
              <Button size="sm" variant="ghost" aria-label="Copy password"
                onClick={() => { void navigator.clipboard?.writeText(shown?.password ?? "").then(() => toast.success("Copied"), () => toast.error("Couldn't copy")); }}>
                <Copy className="h-3.5 w-3.5" />
              </Button>
            </dd>
          </dl>
          <DialogFooter><Button onClick={() => setShown(null)}>Done</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

/** Andy, 07/12/2026: "Add in feature to delete salons". For good: typed name to confirm. */
function DeleteSalon({ salonId, name, hasStripe }: { salonId: number; name: string; hasStripe: boolean }) {
  const [gsTheme] = useGroomigoTheme();
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const del = trpc.groomigoAdmin.deleteSalon.useMutation({
    onSuccess: (r) => {
      toast.success(`${r.name} deleted: ${r.rowsDeleted.toLocaleString("en-AU")} records removed`);
      void utils.groomigoAdmin.salons.invalidate();
      navigate("/groomigo-admin/salons");
    },
    onError: (e) => toast.error(e.message),
  });
  const matches = typed.trim().toLowerCase() === name.trim().toLowerCase();
  return (
    <section className={`${card} border-red-500/30`}>
      <h2 className="text-lg text-red-300">Delete salon</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Removes {name} and everything in it: clients, pets, bookings, invoices, team and logins. It can't be undone.
      </p>
      {hasStripe && <p className="mt-2 text-xs text-amber-300">This salon still has a Stripe subscription. Cancel it in the Plan section first.</p>}
      <Button size="sm" variant="outline" className="mt-4 border-red-500/40 text-red-300 hover:bg-red-500/10" disabled={hasStripe}
        onClick={() => { setTyped(""); setOpen(true); }}>
        <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Delete salon…
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="groomigo-site" data-gs-theme={gsTheme}>
          <DialogHeader>
            <DialogTitle>Delete {name} for good?</DialogTitle>
            <DialogDescription>Every record in this salon is removed and cannot be brought back. Type the salon's name to confirm.</DialogDescription>
          </DialogHeader>
          <Input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={name} autoFocus aria-label="Salon name" />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>Keep it</Button>
            <Button className="bg-red-600 text-white hover:bg-red-700" disabled={!matches || del.isPending}
              onClick={() => del.mutate({ salonId, confirmName: typed })}>
              {del.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Delete for good
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
