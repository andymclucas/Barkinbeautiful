import { FormEvent, useState } from "react";
import { Smartphone } from "lucide-react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AgreementGate, type GateAgreement } from "@/components/portal/AgreementGate";

/**
 * "Text me a code" — sign in with the mobile the salon has on file
 * (ticket 0108, Andy, 30/11/2026). Works for any existing client, not
 * only those who were sent a portal invitation. The server answers the
 * same whatever the number, so the page only ever shows that answer.
 *
 * Up to three steps after the code, each resending the same code: pick a
 * name (a shared number), sign the service agreement (anyone who has not),
 * then in. The agreement is signed BEFORE the server opens a session.
 */
type AgreementStep = { agreements: GateAgreement[]; clientId: number; firstName: string | null; salonName: string };

export function PortalPhoneSignInForm({ autoFocus = false }: { autoFocus?: boolean }) {
  const [, navigate] = useLocation();
  const [mobile, setMobile] = useState("");
  const [code, setCode] = useState("");
  const [choices, setChoices] = useState<Array<{ clientId: number; name: string }> | null>(null);
  const [agreementStep, setAgreementStep] = useState<AgreementStep | null>(null);
  const send = trpc.portalPhoneSignIn.requestCode.useMutation();
  const redeem = trpc.portalPhoneSignIn.redeemCode.useMutation({
    onSuccess: (result) => {
      if (result.success) { navigate("/portal", { replace: true }); return; }
      if ("choose" in result && result.choose) setChoices(result.choose);
      if ("agreements" in result && result.agreements) {
        setChoices(null);
        setAgreementStep({ agreements: result.agreements, clientId: result.clientId, firstName: result.firstName ?? null, salonName: result.salonName });
      }
    },
  });
  const onRequest = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setChoices(null);
    send.mutate({ mobile });
  };
  const codeReady = code.replace(/\D/g, "").length === 6;
  const onRedeem = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (codeReady && !redeem.isPending) redeem.mutate({ mobile, code });
  };

  if (agreementStep) {
    return (
      <div className="fixed inset-0 z-50 overflow-y-auto bg-background">
        <AgreementGate
          agreements={agreementStep.agreements}
          salonName={agreementStep.salonName}
          firstName={agreementStep.firstName}
          submitting={redeem.isPending}
          error={redeem.error?.message}
          onSign={(signedName, documentIds) => redeem.mutate({ mobile, code, clientId: agreementStep.clientId, signedName, documentIds })}
        />
      </div>
    );
  }

  return (
    <div className="space-y-3 text-left">
      <form onSubmit={onRequest} className="space-y-3">
        <div className="space-y-2">
          <Label htmlFor="signin-mobile">Your mobile number</Label>
          <div className="relative">
            <Smartphone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="signin-mobile" className="pl-9" type="tel" inputMode="tel" autoComplete="tel" required
              autoFocus={autoFocus} value={mobile} onChange={event => setMobile(event.target.value)}
              placeholder="0412 345 678"
            />
          </div>
          <p className="text-xs text-muted-foreground">The number the salon has for you. We&rsquo;ll text it a 6-digit code.</p>
        </div>
        {send.data && <p role="status" className="rounded-lg bg-primary/10 p-3 text-sm">{send.data.message}</p>}
        {send.error && <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{send.error.message}</p>}
        <Button type="submit" className="w-full" disabled={send.isPending || mobile.replace(/\D/g, "").length < 9} variant={send.data ? "outline" : "default"}>
          {send.isPending ? "Sending…" : send.data ? "Text it again" : "Text me a code"}
        </Button>
      </form>
      {send.data && (
        <form onSubmit={onRedeem} className="space-y-2 border-t pt-3">
          <Label htmlFor="signin-mobile-code">Type the 6-digit code from the text</Label>
          <div className="flex gap-2">
            <Input
              id="signin-mobile-code" inputMode="numeric" autoComplete="one-time-code" maxLength={7}
              className="text-center text-lg tracking-[0.4em]" placeholder="123456"
              value={code} onChange={event => { setCode(event.target.value.replace(/[^0-9 ]/g, "")); setChoices(null); }}
            />
            <Button type="submit" disabled={redeem.isPending || !codeReady}>
              {redeem.isPending ? "Checking…" : "Sign in"}
            </Button>
          </div>
          {redeem.error && <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{redeem.error.message}</p>}
          {choices && (
            <div role="group" aria-label="Choose your name" className="space-y-2 rounded-lg bg-primary/10 p-3">
              <p className="text-sm">This number is on more than one account. Which one is you?</p>
              {choices.map((c) => (
                <Button key={c.clientId} type="button" variant="outline" className="w-full" disabled={redeem.isPending}
                  onClick={() => redeem.mutate({ mobile, code, clientId: c.clientId })}>
                  {c.name}
                </Button>
              ))}
            </div>
          )}
        </form>
      )}
    </div>
  );
}
