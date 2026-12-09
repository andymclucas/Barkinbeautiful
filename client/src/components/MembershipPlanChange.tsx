import { useState } from "react";
import { ArrowDownRight, ArrowUpRight, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { DateField } from "@/components/DateField";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { decidePlanChange, describePlanChange } from "@shared/membershipPlanChange";
import { weeklyToMonthly } from "@shared/membershipBillingCycle";
import type { MembershipWeightClass } from "@shared/membershipPackages";

const WEIGHT_CLASSES: readonly MembershipWeightClass[] = ["small", "small_medium", "medium", "large", "extra_large", "giant"];

function formatDay(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-AU", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

/**
 * Upgrade or downgrade a membership, from today or a chosen day
 * (shared/membershipPlanChange.ts; Andy, 10/12/2026).
 *
 * Lives in the shared membership actions, so the client card and the
 * Memberships list offer the same thing. The plan list is fetched only
 * once the dialog opens; the waiting change comes from ONE salon-wide
 * query that every row shares, because the Memberships list draws ~150.
 */
export function MembershipPlanChangeControl({ membershipId }: { membershipId: number }) {
  const utils = trpc.useUtils();
  const [open, setOpen] = useState(false);
  const [packageId, setPackageId] = useState("");
  const [band, setBand] = useState("");
  const [effectiveOn, setEffectiveOn] = useState("");

  const options = trpc.membershipPlanChanges.options.useQuery(
    { membershipId },
    { enabled: open, retry: false, staleTime: 0 },
  );
  const waiting = trpc.membershipPlanChanges.scheduled.useQuery(undefined, { retry: false, staleTime: 60_000 });

  const refresh = () => {
    utils.membershipPlanChanges.invalidate();
    utils.memberships.list.invalidate();
    utils.clients.getProfile.invalidate();
  };

  const change = trpc.membershipPlanChanges.change.useMutation({
    onSuccess: (result) => {
      toast.success(result.applied
        ? `Now on ${result.toName}.${result.repricedAtStripe ? " The card payment takes the new price from the next charge." : ""}`
        : `Moves to ${result.toName} on ${formatDay(result.effectiveOn)}.`);
      refresh();
      close();
    },
    onError: (error) => toast.error(error.message),
  });

  const cancel = trpc.membershipPlanChanges.cancel.useMutation({
    onSuccess: () => { toast.success("Plan change called off."); refresh(); },
    onError: (error) => toast.error(error.message),
  });

  function close() {
    setOpen(false);
    setPackageId("");
    setBand("");
    setEffectiveOn("");
  }

  const data = options.data;
  const scheduled = waiting.data?.find((c) => c.membershipId === membershipId) ?? null;
  const today = data?.today ?? "";
  const day = effectiveOn || today;
  const needsBand = Boolean(data && !data.weightBand);
  const chosenBand = band || data?.suggestedBand?.id || "";
  const weightClass = needsBand ? WEIGHT_CLASSES.find((c) => c === chosenBand) : undefined;
  const offered = (data?.packages ?? []).filter((p) => !needsBand || !p.weightClass || p.weightClass === chosenBand);
  const chosen = offered.find((p) => p.id === packageId) ?? null;
  const target = chosen ? { tier: chosen.tier, serviceType: chosen.serviceType, name: chosen.name, price: chosen.weeklyPrice } : null;
  const current = data
    ? { tier: data.membership.tier, serviceType: data.membership.serviceType, name: data.membership.name, price: data.membership.pricePerCycle }
    : null;
  const decision = data && target
    ? decidePlanChange({ membership: { ...data.membership, prepaid: false }, target, effectiveOn: day, todayKey: today })
    : null;
  const summary = current && target ? describePlanChange(current, target) : null;
  const monthly = data?.membership.billingCycle === "monthly" && chosen ? weeklyToMonthly(chosen.weeklyPrice) : null;
  const directionLabel = decision?.ok
    ? `${decision.direction === "upgrade" ? "Upgrade" : decision.direction === "downgrade" ? "Downgrade" : "Change"}${decision.applyNow ? " from today" : ` from ${formatDay(day)}`}`
    : "";

  return (
    <>
      {scheduled && (
        <div className="rounded-md border border-sky-200 bg-sky-50 p-2 text-xs text-sky-900 dark:border-sky-900/50 dark:bg-sky-950/40 dark:text-sky-200">
          <p>
            Moves to <strong>{scheduled.toName}</strong> (${Number(scheduled.toPrice).toFixed(2)}/wk) on {formatDay(scheduled.effectiveOn)}.
          </p>
          <button
            type="button"
            className="mt-1 font-medium underline disabled:opacity-50"
            disabled={cancel.isPending}
            onClick={() => cancel.mutate({ changeId: scheduled.id })}
          >
            {cancel.isPending ? "Calling off…" : "Call off this change"}
          </button>
        </div>
      )}
      <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setOpen(true)}>
        <ArrowUpRight className="h-3.5 w-3.5" /> Upgrade or downgrade
      </Button>

      <Dialog open={open} onOpenChange={(v) => { if (!v && !change.isPending) close(); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base">Change membership plan</DialogTitle>
            <DialogDescription className="text-xs">
              {data
                ? `Now on ${data.membership.name}, $${Number(data.membership.pricePerCycle).toFixed(2)} a week.`
                : "Finding this dog's plans…"}
            </DialogDescription>
          </DialogHeader>

          {options.error && <p className="text-xs text-red-600 dark:text-red-400">{options.error.message}</p>}
          {!data && !options.error && (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Loader2 className="h-3 w-3 animate-spin" /> Loading…
            </p>
          )}

          {data && (
            <div className="space-y-3">
              {needsBand && (
                <div className="space-y-1.5">
                  <Label className="text-xs">Weight band</Label>
                  <Select value={chosenBand} onValueChange={(v) => { setBand(v); setPackageId(""); }}>
                    <SelectTrigger className="w-full"><SelectValue placeholder="No weight on file. Choose a band" /></SelectTrigger>
                    <SelectContent>
                      {data.weightBands.map((b) => <SelectItem key={b.id} value={b.id}>{b.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="space-y-1.5">
                <Label className="text-xs">New plan</Label>
                <Select value={packageId} onValueChange={setPackageId}>
                  <SelectTrigger className="w-full"><SelectValue placeholder="Choose a plan" /></SelectTrigger>
                  <SelectContent>
                    {offered.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name} · ${p.weeklyPrice.toFixed(2)}/wk
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">New plan starts</Label>
                <DateField value={day} onChange={(next) => setEffectiveOn(next)} />
                <p className="text-[11px] text-muted-foreground">Today by default. Pick a later day if the client wants it to start then.</p>
              </div>

              {summary && decision && (decision.ok ? (
                <div className="space-y-1 rounded-md border bg-muted/40 p-2.5 text-xs">
                  <p className="flex items-center gap-1 font-semibold">
                    {decision.direction === "downgrade" ? <ArrowDownRight className="h-3.5 w-3.5" /> : <ArrowUpRight className="h-3.5 w-3.5" />}
                    {directionLabel}
                  </p>
                  <p>{summary.plans}</p>
                  <p>{summary.price}{monthly ? ` ($${monthly}/month)` : ""}</p>
                  <p className="text-muted-foreground">
                    Nothing already paid is refunded or charged again.
                    {data.membership.onCardPayment ? " The card payment takes the new price from the first charge on or after that day." : ""}
                    {" "}Future bookings stay where they are, so rebook them if the cadence changes.
                  </p>
                </div>
              ) : (
                <p className="text-xs text-red-600 dark:text-red-400">{decision.error}</p>
              ))}
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={close} disabled={change.isPending}>Cancel</Button>
            <Button
              disabled={!chosen || !decision?.ok || change.isPending || (needsBand && !weightClass)}
              onClick={() => chosen && change.mutate({ membershipId, packageId: chosen.id, manualWeightClass: weightClass, effectiveOn: day })}
            >
              {change.isPending
                ? <Loader2 className="h-4 w-4 animate-spin" />
                : decision?.ok && !decision.applyNow ? "Schedule change" : "Change plan"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
