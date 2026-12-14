import { useEffect, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, Landmark, Link2, Loader2, Unlink } from "lucide-react";
import DashboardLayout from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";
import { XERO_RETURN_MESSAGES } from "@shared/xeroConnection";

/**
 * The salon's accounting links. Today: connecting the salon's own Xero
 * (Xero plan stage 2, 14/12/2026). Open to the salon's owner and to anyone
 * given "Accounting & Xero", which is how an accountant connects from
 * their end with their own Xero login.
 */
export default function Accounting() {
  return (
    <DashboardLayout>
      <div className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-primary p-2 text-primary-foreground"><Landmark className="h-5 w-5" /></div>
          <div>
            <h1 className="text-2xl font-bold">Accounting</h1>
            <p className="text-sm text-muted-foreground">Link this salon's books.</p>
          </div>
        </div>
        <XeroCard />
      </div>
    </DashboardLayout>
  );
}

export function XeroCard() {
  const utils = trpc.useUtils();
  const status = trpc.xero.status.useQuery(undefined, { retry: false });
  const refresh = () => { void utils.xero.status.invalidate(); };
  const start = trpc.xero.startConnect.useMutation({
    onSuccess: ({ url }) => { window.location.href = url; },
    onError: (e) => toast.error(e.message),
  });
  const choose = trpc.xero.chooseOrganisation.useMutation({
    onSuccess: ({ orgName }) => { toast.success(`Using ${orgName}`); refresh(); },
    onError: (e) => toast.error(e.message),
  });
  const check = trpc.xero.checkConnection.useMutation({
    onSuccess: (r) => r.ok ? toast.success(`Connected to ${r.orgName}`) : toast.error("Xero didn't answer for this organisation. Disconnect and connect again."),
    onError: (e) => toast.error(e.message),
  });
  const disconnect = trpc.xero.disconnect.useMutation({
    onSuccess: (r) => {
      toast.success(r.xeroNotified ? "Xero disconnected" : "Disconnected here. Xero couldn't be reached, so also remove Groomigo under Connected apps in Xero.");
      refresh();
    },
    onError: (e) => toast.error(e.message),
  });
  const [confirmingDisconnect, setConfirmingDisconnect] = useState(false);

  // The outcome word Xero's round trip comes back with, shown once.
  const [returned, setReturned] = useState<string | null>(null);
  useEffect(() => {
    const outcome = new URLSearchParams(window.location.search).get("xero");
    if (outcome && XERO_RETURN_MESSAGES[outcome]) {
      setReturned(outcome);
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);
  const returnedGood = returned === "connected" || returned === "choose";

  if (status.isLoading) return <Card><CardContent className="p-5 text-sm text-muted-foreground">Loading…</CardContent></Card>;
  if (status.error) return <Card><CardContent className="p-5 text-sm text-muted-foreground" data-testid="xero-not-allowed">{status.error.message}</CardContent></Card>;
  const data = status.data!;
  const connection = data.connection;

  return (
    <Card data-testid="xero-card">
      <CardContent className="space-y-4 p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-bold">Xero</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Sign in with your own Xero login and choose this salon's organisation. Groomigo never sees your Xero password, and you can disconnect at any time.
            </p>
          </div>
          <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${connection && !connection.choosing ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300" : "bg-accent text-muted-foreground"}`}>
            {connection && !connection.choosing ? "Connected" : "Not connected"}
          </span>
        </div>

        {returned && (
          <p role="status" data-testid="xero-returned"
            className={`rounded-lg border px-3 py-2 text-sm ${returnedGood ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200" : "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"}`}>
            {XERO_RETURN_MESSAGES[returned]}
          </p>
        )}

        {!data.configured && !connection && (
          <p className="text-sm text-muted-foreground" data-testid="xero-not-set-up">Xero isn't set up on Groomigo yet. It will be available here shortly.</p>
        )}

        {connection?.choosing && (
          <div className="space-y-2" data-testid="xero-choose">
            <p className="text-sm font-medium">Which Xero organisation is this salon?</p>
            <div className="flex flex-wrap gap-2">
              {connection.orgs.map((o) => (
                <Button key={o.tenantId} size="sm" variant="outline" disabled={choose.isPending}
                  onClick={() => choose.mutate({ xeroTenantId: o.tenantId })}>{o.name}</Button>
              ))}
            </div>
          </div>
        )}

        {connection && !connection.choosing && (
          <div className="flex items-center gap-2 text-sm" data-testid="xero-connected">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            <span>
              <span className="font-semibold">{connection.orgName}</span>
              {connection.connectedBy ? `, connected by ${connection.connectedBy}` : ""}
              {` on ${new Date(connection.connectedAt).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "Australia/Brisbane" })}`}
            </span>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {data.configured && !connection && (
            <Button size="sm" className="gap-1.5" disabled={start.isPending} onClick={() => start.mutate()}>
              {start.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />} Connect Xero
            </Button>
          )}
          {connection && !connection.choosing && data.configured && (
            <Button size="sm" variant="outline" disabled={check.isPending} onClick={() => check.mutate()}>
              {check.isPending ? "Checking…" : "Check connection"}
            </Button>
          )}
          {connection && (confirmingDisconnect ? (
            <>
              <Button size="sm" variant="destructive" className="gap-1.5" disabled={disconnect.isPending}
                onClick={() => { setConfirmingDisconnect(false); disconnect.mutate(); }}>
                <Unlink className="h-3.5 w-3.5" /> Yes, disconnect Xero
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirmingDisconnect(false)}>Keep it</Button>
            </>
          ) : (
            <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setConfirmingDisconnect(true)}>
              <Unlink className="h-3.5 w-3.5" /> Disconnect
            </Button>
          ))}
        </div>

        <p className="text-xs text-muted-foreground">Nothing is sent to Xero yet. Sending the day's sales comes next.</p>
      </CardContent>
    </Card>
  );
}
