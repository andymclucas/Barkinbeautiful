import { useState } from "react";
import { Loader2, Lock, ShieldCheck, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { trpc } from "@/lib/trpc";
import { PORTAL_PAY_CAP_CENTS, PORTAL_TOP_UP_MIN_CENTS } from "@shared/portalAppointmentPay";
/**
 * Pay toward upcoming grooms (fix desk 0193, Andy 27/12/2026).
 *
 * For a client who would rather pay a little each fortnight than one big
 * bill on the day. Any amount from $10 goes on their account as store
 * credit, and staff take it off the bill on the day. Shown only while a
 * groom is booked; the server checks that again, and the amount, when
 * they press Pay.
 */
export function PayTowardUpcomingCard({ token, readOnly, hasUpcoming, creditBalance }: { token?: string; readOnly?: boolean; hasUpcoming: boolean; creditBalance: number }) {
  const [amount, setAmount] = useState<string>("");
  const pay = trpc.clientPortal.payTowardUpcoming.useMutation({
    onSuccess: (r) => { window.location.href = r.url; },
    onError: (e) => toast.error(e.message),
  });
  if (readOnly || !hasUpcoming) return null;
  const money = (n: number) => "$" + n.toFixed(2);
  const typed = Number(amount);
  const valid = amount.trim() !== "" && Number.isFinite(typed) && typed >= PORTAL_TOP_UP_MIN_CENTS / 100 && typed <= PORTAL_PAY_CAP_CENTS / 100;
  return (
    <Card data-testid="pay-toward-upcoming">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Wallet className="h-5 w-5 text-primary" /> Pay toward upcoming grooms</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Rather spread the cost? Pay any amount now and it goes on your account as credit, taken off your bill on the day.
          {creditBalance > 0 ? " You have " + money(creditBalance) + " on your account already." : ""}
        </p>
        <div className="space-y-1.5">
          <label htmlFor="portal-topup-amount" className="text-sm font-medium">Amount</label>
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">$</span>
            <Input id="portal-topup-amount" inputMode="decimal" className="max-w-[10rem]" placeholder="50.00" value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} />
          </div>
          {!valid && amount.trim() !== "" && (
            <p className="text-xs text-destructive">
              {typed < PORTAL_TOP_UP_MIN_CENTS / 100 ? "Please pay at least " + money(PORTAL_TOP_UP_MIN_CENTS / 100) + "." : "The most you can pay here is " + money(PORTAL_PAY_CAP_CENTS / 100) + "."}
            </p>
          )}
        </div>
        <Button className="w-full gap-2 sm:w-auto" disabled={!valid || pay.isPending}
          onClick={() => pay.mutate({ token, amountCents: Math.round(typed * 100) })}>
          {pay.isPending ? <><Loader2 className="h-4 w-4 animate-spin" /> Opening secure page…</> : <><Lock className="h-4 w-4" /> {valid ? "Pay " + money(typed) : "Pay"}</>}
        </Button>
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
          You pay on Stripe's secure page. We never see your full card number.
        </p>
      </CardContent>
    </Card>
  );
}

