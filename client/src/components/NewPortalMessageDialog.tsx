import { useEffect, useState } from "react";
import { Send, Search, UserRound } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/**
 * Write a portal message to any client, whether or not they have ever
 * written in (ticket 0118, Lauren 01/12/2026: "how do I message her on the
 * portal to save texts?"). Opened from Portal messages with a client search,
 * or from a client's card with that client already chosen.
 *
 * Nothing is texted or emailed; the client reads it in their portal. The
 * screen says so, and warns when their portal is not set up yet.
 */
export function NewPortalMessageDialog({
  open,
  onOpenChange,
  clientId: fixedClientId,
  onSent,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Already chosen, from a client's card. Omitted, staff search for one. */
  clientId?: number;
  onSent?: (threadId: number) => void;
}) {
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<number | null>(fixedClientId ?? null);
  const [body, setBody] = useState("");

  useEffect(() => {
    if (!open) return;
    setQuery(""); setBody(""); setPicked(fixedClientId ?? null);
  }, [open, fixedClientId]);

  const search = trpc.search.everything.useQuery(
    { query: query.trim(), kinds: ["client"], limit: 8 },
    { enabled: open && !fixedClientId && !picked && query.trim().length >= 2, staleTime: 15_000 },
  );
  const status = trpc.portalChat.portalStatusFor.useQuery({ clientId: picked ?? 0 }, { enabled: open && !!picked });
  const send = trpc.portalChat.startThread.useMutation({
    onSuccess: (r) => {
      toast.success(`Sent to ${status.data?.name ?? "the client"}'s portal`);
      onSent?.(r.threadId);
      onOpenChange(false);
    },
    onError: (e) => toast.error(e.message),
  });

  const clients = (search.data ?? []).filter((h: { kind: string }) => h.kind === "client") as Array<{ id: number; title: string; subtitle?: string | null }>;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New portal message</DialogTitle>
          <DialogDescription>It goes to the client's portal chat. No text or email is sent.</DialogDescription>
        </DialogHeader>

        {!picked ? (
          <div className="space-y-2">
            <Label htmlFor="pm-search">Client</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input id="pm-search" autoFocus className="pl-8" placeholder="Name, phone or email" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            {query.trim().length >= 2 && (
              <ul className="max-h-60 divide-y overflow-y-auto rounded-md border" data-testid="pm-results">
                {search.isLoading && <li className="px-3 py-2 text-sm text-muted-foreground">Searching…</li>}
                {!search.isLoading && clients.length === 0 && <li className="px-3 py-2 text-sm text-muted-foreground">No clients found.</li>}
                {clients.map((c) => (
                  <li key={c.id}>
                    <button type="button" className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-accent" onClick={() => setPicked(c.id)}>
                      <span className="font-medium">{c.title}</span>
                      {c.subtitle && <span className="text-xs text-muted-foreground">{c.subtitle}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm">
              <span className="flex items-center gap-2 font-medium"><UserRound className="h-4 w-4 text-primary" />{status.data?.name ?? "Loading…"}</span>
              {!fixedClientId && <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setPicked(null)}>Change</Button>}
            </div>
            {status.data && !status.data.portalActive && (
              <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200" data-testid="pm-no-portal">
                This client hasn't set up their portal yet, so they won't see it until they do.
              </p>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="pm-body">Message</Label>
              <Textarea id="pm-body" rows={4} maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} />
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button className="gap-1.5" disabled={!picked || !body.trim() || send.isPending} onClick={() => picked && send.mutate({ clientId: picked, body: body.trim() })}>
            <Send className="h-4 w-4" /> {send.isPending ? "Sending…" : "Send"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
