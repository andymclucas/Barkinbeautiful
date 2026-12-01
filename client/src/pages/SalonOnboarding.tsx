import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Check, ExternalLink, Loader2 } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { AUTH_FIELD_STYLE, GroomigoAuthShell } from "@/components/GroomigoAuthShell";
import {
  MIGRATION_SOURCES, MIGRATION_SOURCE_LABELS, ONBOARDING_STEPS, ONBOARDING_STEP_LABELS,
  businessProblem, migrationProblem, ownerProblem,
  type BusinessDetails, type MigrationPlan, type MigrationSource, type OnboardingStep, type OwnerDetails,
} from "@shared/salonOnboarding";
import { IMPORT_PAGE_PATH, MIGRATION_GUIDES } from "@shared/migrationGuides";
import { moveSalonTo } from "@shared/salonHosts";

/**
 * The steps a new salon finishes before it gets into Groomigo, straight
 * after sign-up. Rules: shared/salonOnboarding.ts. The app sends any
 * signed-in salon that has not finished here (DashboardLayout).
 */
export default function SalonOnboarding() {
  const { user, loading, logout } = useAuth();
  const status = trpc.salonOnboarding.status.useQuery(undefined, { enabled: Boolean(user) });
  const [step, setStep] = useState<OnboardingStep>("business");
  const [business, setBusiness] = useState<BusinessDetails | null>(null);
  const [owner, setOwner] = useState<OwnerDetails | null>(null);
  const [plan, setPlan] = useState<MigrationPlan | null>(null);
  const [source, setSource] = useState<MigrationSource | null>(null);
  const [sourceOther, setSourceOther] = useState("");

  useEffect(() => { document.title = "Set up your salon — Groomigo"; }, []);
  useEffect(() => {
    if (!loading && !user) window.location.href = "/login";
  }, [loading, user]);

  // Fill the forms once, from what sign-up and any earlier visit saved,
  // and open on the first step not yet done.
  const data = status.data;
  useEffect(() => {
    if (!data) return;
    const move = moveSalonTo({ moveTo: data.moveTo, currentHost: window.location.host, currentPath: "/welcome" });
    if (move) { window.location.href = move; return; }
    if (!data.required) { window.location.href = "/"; return; }
    if (business === null) setBusiness(data.business);
    if (owner === null) setOwner({ name: data.owner.name, mobile: data.owner.mobile });
    if (business === null) setStep(data.ownerSaved && data.businessSaved ? "migration" : data.businessSaved ? "owner" : "business");
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveBusiness = trpc.salonOnboarding.saveBusiness.useMutation({
    onSuccess: () => setStep("owner"),
    onError: (e) => toast.error(e.message),
  });
  const saveOwner = trpc.salonOnboarding.saveOwner.useMutation({
    onSuccess: () => setStep("migration"),
    onError: (e) => toast.error(e.message),
  });
  const finish = trpc.salonOnboarding.finish.useMutation({
    onSuccess: () => {
      // Hard navigation: every query in the app should start from a salon
      // that is now set up.
      window.location.href = plan === "self" ? IMPORT_PAGE_PATH : "/";
    },
    onError: (e) => toast.error(e.message),
  });

  if (loading || !user || !data || !data.required || !business || !owner) {
    return (
      <GroomigoAuthShell wide>
        <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      </GroomigoAuthShell>
    );
  }

  const index = ONBOARDING_STEPS.indexOf(step);
  const businessBlocker = businessProblem(business);
  const ownerBlocker = ownerProblem(owner);
  const migrationBlocker = migrationProblem({ plan, source });
  const guide = source ? MIGRATION_GUIDES[source] : null;

  return (
    <GroomigoAuthShell
      wide
      footer={
        <>
          Signed in as {data.owner.email}.{" "}
          <button type="button" className="underline hover:no-underline" onClick={() => logout()}>Sign out</button>
          <span className="mt-2 block">Your clients&rsquo; details are yours. Nobody at another salon can ever see them.</span>
        </>
      }
    >
      <ol className="mb-6 flex items-center gap-2 text-xs" aria-label="Setup steps">
        {ONBOARDING_STEPS.map((s, i) => (
          <li key={s} className="flex flex-1 items-center gap-2">
            <span
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
                i < index ? "bg-primary text-primary-foreground" : i === index ? "border-2 border-primary text-primary" : "border text-muted-foreground"
              }`}
            >
              {i < index ? <Check className="h-3.5 w-3.5" /> : i + 1}
            </span>
            <span className={i === index ? "font-semibold text-foreground" : "text-muted-foreground"}>{ONBOARDING_STEP_LABELS[s]}</span>
          </li>
        ))}
      </ol>

      {step === "business" && (
        <form
          className="space-y-4"
          onSubmit={(e) => { e.preventDefault(); if (!businessBlocker) saveBusiness.mutate(business); }}
        >
          <Heading title="Your business" text="These go on your invoices and tell your clients who they are dealing with." />
          <Field id="trading" label="Trading name" value={business.tradingName} onChange={(v) => setBusiness({ ...business, tradingName: v })} placeholder="Paws & Whiskers" />
          <Field id="legal" label="Legal entity name" hint="The name the ABN is registered to, e.g. Harding Pty Ltd or Jo Harding." value={business.legalName} onChange={(v) => setBusiness({ ...business, legalName: v })} autoComplete="organization" />
          <Field id="abn" label="ABN" value={business.abn} onChange={(v) => setBusiness({ ...business, abn: v })} placeholder="51 824 753 556" inputMode="numeric" />
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={business.gstRegistered} onCheckedChange={(c) => setBusiness({ ...business, gstRegistered: c === true })} />
            Registered for GST
          </label>
          <Field id="address" label="Salon address" value={business.address} onChange={(v) => setBusiness({ ...business, address: v })} placeholder="1 Main Street, Brisbane QLD 4000" autoComplete="street-address" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="phone" label="Salon phone" value={business.phone} onChange={(v) => setBusiness({ ...business, phone: v })} placeholder="07 3000 0000" type="tel" />
            <Field id="bemail" label="Salon email" value={business.email} onChange={(v) => setBusiness({ ...business, email: v })} type="email" />
          </div>
          <Next blocker={businessBlocker} pending={saveBusiness.isPending} />
        </form>
      )}

      {step === "owner" && (
        <form
          className="space-y-4"
          onSubmit={(e) => { e.preventDefault(); if (!ownerBlocker) saveOwner.mutate(owner); }}
        >
          <Heading title="About you" text="The business owner. Groomigo uses this to reach you; your clients never see your mobile." />
          <Field id="oname" label="Your full name" value={owner.name} onChange={(v) => setOwner({ ...owner, name: v })} autoComplete="name" />
          <Field id="omobile" label="Your mobile" value={owner.mobile} onChange={(v) => setOwner({ ...owner, mobile: v })} placeholder="0412 345 678" type="tel" autoComplete="tel" />
          <div className="space-y-1.5">
            <Label className="text-sm" style={{ color: "var(--auth-text-body)" }}>Your sign-in email</Label>
            <p className="text-sm text-foreground">{data.owner.email}</p>
          </div>
          <Next blocker={ownerBlocker} pending={saveOwner.isPending} back={() => setStep("business")} />
        </form>
      )}

      {step === "migration" && (
        <form
          className="space-y-4"
          onSubmit={(e) => { e.preventDefault(); if (!migrationBlocker) finish.mutate({ plan, source, sourceOther }); }}
        >
          <Heading title="Bringing your clients" text="Moving from another system? Bring your client list with you." />
          <div className="space-y-2">
            <Choice selected={plan === "none"} onSelect={() => setPlan("none")} title="No, I'm starting fresh" text="Nothing to bring across." />
            <Choice selected={plan === "self"} onSelect={() => setPlan("self")} title="Yes, I'll export it myself" text="We show you how to get it out of your current system, then you upload it here." />
            <Choice selected={plan === "done_for_you"} onSelect={() => setPlan("done_for_you")} title="Yes, do it for me" text="For a fee, the Groomigo team brings your clients, pets and history across. We'll be in touch with a quote; nothing is charged now." />
          </div>

          {plan && plan !== "none" && (
            <div className="space-y-1.5">
              <Label htmlFor="source" className="text-sm" style={{ color: "var(--auth-text-body)" }}>What are you using now?</Label>
              <select
                id="source"
                className="h-9 w-full rounded-md px-3 text-sm"
                style={AUTH_FIELD_STYLE}
                value={source ?? ""}
                onChange={(e) => setSource((e.target.value || null) as MigrationSource | null)}
              >
                <option value="">Choose…</option>
                {MIGRATION_SOURCES.map((s) => <option key={s} value={s}>{MIGRATION_SOURCE_LABELS[s]}</option>)}
              </select>
              {source === "other" && (
                <Input style={AUTH_FIELD_STYLE} placeholder="Which one?" value={sourceOther} onChange={(e) => setSourceOther(e.target.value)} />
              )}
            </div>
          )}

          {plan === "self" && guide && source && (
            <div className="rounded-lg border bg-muted/40 p-4 text-sm">
              <p className="mb-2 font-semibold">Getting your clients out of {MIGRATION_SOURCE_LABELS[source]}</p>
              <ol className="list-decimal space-y-1 pl-5">
                {guide.steps.map((s) => <li key={s}>{s}</li>)}
              </ol>
              {guide.history && <p className="mt-2 text-xs text-muted-foreground"><strong>Appointment history:</strong> {guide.history}</p>}
              {guide.note && <p className="mt-2 text-xs text-muted-foreground">{guide.note}</p>}
              <p className="mt-2 text-xs text-muted-foreground">
                When you have the file, Groomigo opens on Migration, where you upload it.
                {guide.source && (
                  <> <a href={guide.source} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-primary hover:underline">Their help article <ExternalLink className="h-3 w-3" /></a></>
                )}
              </p>
            </div>
          )}

          <Next
            blocker={migrationBlocker}
            pending={finish.isPending}
            back={() => setStep("owner")}
            label={plan === "self" ? "Finish and upload my clients" : "Finish and open Groomigo"}
          />
        </form>
      )}
    </GroomigoAuthShell>
  );
}

function Heading({ title, text }: { title: string; text: string }) {
  return (
    <div className="mb-2">
      <h1 className="mb-2 text-[clamp(26px,5vw,34px)] text-foreground">{title}</h1>
      <p className="text-sm" style={{ color: "var(--auth-text-muted)" }}>{text}</p>
    </div>
  );
}

function Field(props: {
  id: string; label: string; value: string; onChange: (v: string) => void; hint?: string;
  placeholder?: string; type?: string; autoComplete?: string; inputMode?: "numeric";
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={props.id} className="text-sm" style={{ color: "var(--auth-text-body)" }}>{props.label}</Label>
      <Input
        id={props.id} style={AUTH_FIELD_STYLE} value={props.value} placeholder={props.placeholder}
        type={props.type} autoComplete={props.autoComplete} inputMode={props.inputMode}
        onChange={(e) => props.onChange(e.target.value)}
      />
      {props.hint && <p className="text-xs text-muted-foreground">{props.hint}</p>}
    </div>
  );
}

function Choice({ selected, onSelect, title, text }: { selected: boolean; onSelect: () => void; title: string; text: string }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={`w-full rounded-lg border p-3 text-left transition-colors ${selected ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted/40"}`}
    >
      <span className="block text-sm font-semibold text-foreground">{title}</span>
      <span className="block text-xs text-muted-foreground">{text}</span>
    </button>
  );
}

function Next({ blocker, pending, back, label = "Continue" }: { blocker: string | null; pending: boolean; back?: () => void; label?: string }) {
  return (
    <div className="pt-2">
      <div className="flex gap-2">
        {back && <Button type="button" variant="outline" className="h-12 rounded-xl" onClick={back}>Back</Button>}
        <Button type="submit" className="h-12 flex-1 rounded-xl text-[15px]" disabled={Boolean(blocker) || pending}>
          {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {label}
        </Button>
      </div>
      {blocker && <p className="mt-2 text-center text-xs text-muted-foreground">{blocker}</p>}
    </div>
  );
}
