import { Bell, Phone, X, CreditCard, AlertTriangle, MessageSquare, UserCheck, RotateCcw, MessageSquareWarning } from "lucide-react";
import { toast } from "sonner";
import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { failedPaymentDetail, failedPaymentHeadline, sortFailedPayments } from "@shared/failedPaymentNotice";
import { notificationForEvent } from "@shared/notificationDelivery";
import { useStaffNotifications } from "@/hooks/useStaffNotifications";
import { useAppBadge } from "@/hooks/useAppBadge";
import { SystemNotificationList, useSystemNotifications } from "@/components/SystemNotificationBell";
import {
  NOTIFICATION_TABS, NOTIFICATION_TAB_LABEL, badgeText, firstNotificationTab, notificationTabCounts, notificationTotal,
  unreadPortalThreads,
  type NotificationTab,
} from "@shared/notificationTabs";

function timeAgo(date: Date | string) {
  const d = typeof date === "string" ? new Date(date) : date;
  const seconds = Math.floor((Date.now() - d.getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export default function NotificationBell() {
  const [, setLocation] = useLocation();
  const { notify } = useStaffNotifications();
  const utils = trpc.useUtils();
  const markRead = trpc.sms.markNotificationRead.useMutation({
    onSuccess: () => utils.sms.getUnreadPreview.invalidate(),
  });
  const clearMissedCall = trpc.sms.clearMissedCall.useMutation({
    onSuccess: () => utils.sms.getUnreadPreview.invalidate(),
    // Silence here is how a dead button looks. If the dismissal fails, say so
    // rather than leaving someone clicking an X that appears to do nothing.
    onError: (error) => toast.error(error.message || "Could not clear that notification"),
  });
  // Failed payments are protectedProcedure, the same level as the unread
  // preview below, so this adds no exposure: restricted staff see neither.
  //
  // So do not ASK for them on a restricted staff login. The server refuses
  // every one, correctly, but the bell is on every page and polls: a
  // bather's tablet was sending a refused request every 20 seconds all
  // day, with retries, and filling its console with 403s (found testing
  // as a bather, 13/11/2026). `protectedProcedure` refuses exactly
  // `users.role === "staff"`, so that is the test here. Unknown until
  // the login has loaded, and nothing is asked before then.
  const { user } = useAuth();
  const ownerFeeds = !!user && user.role !== "staff";
  const { data: failedPaymentsRaw } = trpc.memberships.getFailedPayments.useQuery(
    {},
    { enabled: ownerFeeds, refetchInterval: 120_000 },
  );
  const { data } = trpc.sms.getUnreadPreview.useQuery(
    { limit: 6 },
    { enabled: ownerFeeds, refetchInterval: 20000, refetchOnWindowFocus: true }
  );
  // What has been handed to THIS person. operationalProcedure and scoped to
  // the caller's own staff row, so unlike the two queries above a restricted
  // groomer can actually read it — which matters, because they are the people
  // most likely to be handed a callback.
  const { data: mine } = trpc.sms.myAssignments.useQuery(
    {},
    { refetchInterval: 30_000, refetchOnWindowFocus: true },
  );
  // What happened to the problem reports THIS person sent (stage 2,
  // 11/11/2026). Operational and scoped to the caller's own reports, so a
  // groomer hears back about theirs and nobody else's.
  const { data: reportUpdates } = trpc.issueReports.myUpdates.useQuery(
    {},
    { refetchInterval: 120_000, refetchOnWindowFocus: true },
  );
  const markReportsSeen = trpc.issueReports.markSeen.useMutation({
    onSuccess: () => utils.issueReports.myUpdates.invalidate(),
    onError: (error) => toast.error(error.message || "Could not clear that"),
  });
  const markUnread = trpc.sms.markNotificationUnread.useMutation({
    onSuccess: () => {
      utils.sms.getUnreadPreview.invalidate();
      utils.sms.myAssignments.invalidate();
    },
    onError: (error) => toast.error(error.message || "Could not mark that unread"),
  });

  // Real-time push: the moment a new inbound SMS or missed-call voicemail
  // transcript arrives, the server pushes an event over this connection and
  // we refresh immediately, instead of waiting for the next 20-second poll.
  // The 20s poll above stays as a fallback in case this connection ever
  // drops and doesn't reconnect.
  useEffect(() => {
    const source = new EventSource("/api/events");
    source.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        if (payload?.type === "new-message") {
          utils.sms.getUnreadPreview.invalidate();
          utils.sms.getThreads.invalidate();
          utils.sms.getLogs.invalidate();
        } else if (payload?.type === "missed-call") {
          utils.sms.getUnreadPreview.invalidate();
        }
        // A data-changed event carries topics, never rows, so refetching here
        // goes back through myAssignments as this user — nobody is handed
        // somebody else's queue by the push.
        if (payload?.type === "data-changed" || payload?.type === "assignment") {
          utils.sms.myAssignments.invalidate();
        }

        // Ping whoever is signed in. The hook decides between an
        // operating-system popup and something in the page; a ringing
        // call returns null here because IncomingCallAlert already has
        // it, loudly.
        const ping = notificationForEvent(payload ?? {});
        if (ping) notify(ping);
      } catch {
        // ignore malformed events
      }
    };
    return () => source.close();
    // Deliberately once: re-running would drop the EventSource and open a
    // new one, and the server holds one listener per connected tab.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const messageCount = data?.unreadCount ?? 0; // unread only; the list below also shows read items
  const failedPayments = sortFailedPayments(failedPaymentsRaw ?? []);
  // Money that did not arrive belongs in the badge: it is the whole reason
  // for giving payments their own section rather than burying them.
  // Work handed to you personally belongs in your own badge; that is the
  // whole point of assigning it rather than leaving it in the shared pile.
  const assignedCount = mine?.total ?? 0;
  const updates = reportUpdates ?? [];
  // One bell, three tabs (shared/notificationTabs.ts). The owner's system
  // record used to be its own icon; it is the System tab now, and its
  // unread count is part of the one badge.
  const system = useSystemNotifications();
  // Messages clients send through their portal. They live in their own
  // threads, so the text-message feed above never carried them. A minute
  // between looks: the list reads every thread's messages to count unread.
  const { data: portalThreads } = trpc.portalChat.listThreads.useQuery(
    {},
    { enabled: ownerFeeds, refetchInterval: 60_000, refetchOnWindowFocus: true },
  );
  const portalUnread = unreadPortalThreads(portalThreads);
  // Bare Y / N replies to reminders, in their own tab (09/12/2026).
  const confirmationCount = data?.confirmations?.unreadCount ?? 0;
  const confirmationRecent = data?.confirmations?.recent ?? [];
  const counts = {
    unreadMessages: messageCount + portalUnread.length,
    unreadConfirmations: confirmationCount,
    assignedToMe: assignedCount,
    unreadSystem: system.unread,
    reportUpdates: updates.length,
    failedPayments: failedPayments.length,
  };
  const tabCounts = notificationTabCounts(counts);
  const unreadCount = notificationTotal(counts);
  const [open, setOpen] = useState(false);
  // null until somebody picks a tab: until then the bell opens on the
  // first tab that has something in it.
  const [pickedTab, setPickedTab] = useState<NotificationTab | null>(null);
  const tab = pickedTab ?? firstNotificationTab(counts);

  // The same number as the badge on the bell, on the Home Screen icon.
  // Driving it from here rather than its own query means the two cannot
  // show different counts.
  useAppBadge(unreadCount);
  const recent = data?.recent ?? [];

  // Opening a missed call (to see the caller's client record, say) never
  // clears it \u2014 a missed call stays as a notification until someone
  // explicitly dismisses it with the X, regardless of how many times it's
  // been viewed, so it can't quietly slip past everyone.
  const openItem = (item: any) => {
    // Who opened it, not just that someone did.
    if (!item.readAt) markRead.mutate({ kind: item.kind, id: item.id });
    if (item.kind === "missed_call") {
      if (item.clientId) setLocation(`/clients/${item.clientId}`);
      else setLocation("/messages");
      return;
    }
    const params = item.clientId ? `clientId=${item.clientId}` : `toNumber=${encodeURIComponent(item.toNumber)}`;
    setLocation(`/messages?${params}`);
  };

  return (
    <Popover open={open} onOpenChange={(next) => { setOpen(next); if (!next) setPickedTab(null); }}>
      <PopoverTrigger asChild>
        <button
          className="relative h-9 w-9 flex items-center justify-center rounded-xl bg-white/5 hover:bg-card/12 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring shrink-0"
          aria-label={unreadCount > 0 ? `${unreadCount} unread notifications` : "Notifications"}
        >
          <Bell className="h-4 w-4 text-muted-foreground" />
          {unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-semibold flex items-center justify-center">
              {badgeText(unreadCount)}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="flex max-h-[32rem] w-[400px] max-w-[calc(100vw-2rem)] flex-col p-0">
        <div className="px-4 py-3 border-b shrink-0">
          <h3 className="text-sm font-semibold">Notifications</h3>
          <p className="text-xs text-muted-foreground">
            {unreadCount === 0 ? "You're all caught up" : `${unreadCount} unread`}
          </p>
        </div>
        <div role="tablist" aria-label="Notifications" className="flex shrink-0 overflow-x-auto border-b px-1">
          {NOTIFICATION_TABS.map((name) => (
            <button
              key={name}
              role="tab"
              aria-selected={tab === name}
              className={`flex shrink-0 items-center gap-1.5 border-b-2 px-2.5 py-2 text-sm font-medium transition-colors ${tab === name ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
              onClick={() => setPickedTab(name)}
            >
              {NOTIFICATION_TAB_LABEL[name]}
              {tabCounts[name] > 0 && (
                <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold text-white">
                  {badgeText(tabCounts[name])}
                </span>
              )}
            </button>
          ))}
        </div>
        <div className="overflow-y-auto flex-1 min-h-0">
          {/* Answers to what you reported. First, because someone took the
              trouble to report it and is waiting to hear. */}
          {tab === "system" && updates.length > 0 && (
            <>
              <div className="flex items-center gap-1.5 bg-emerald-50 px-4 py-1.5 dark:bg-emerald-950/30">
                <MessageSquareWarning className="h-3 w-3 shrink-0 text-emerald-700 dark:text-emerald-400" />
                <span className="text-[11px] font-semibold uppercase tracking-wide text-emerald-800 dark:text-emerald-300">
                  Your problem reports ({updates.length})
                </span>
              </div>
              {updates.map((u) => (
                <div key={`report-${u.id}`} className="flex items-start gap-1 border-b px-4 py-3 last:border-b-0">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium">{u.headline}</span>
                      {u.at && <span className="shrink-0 text-[10px] text-muted-foreground">{timeAgo(u.at)}</span>}
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{u.what}</p>
                    {u.note && <p className="mt-1 text-xs"><span className="font-medium">Note:</span> {u.note}</p>}
                  </div>
                  <button
                    className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted-foreground/20"
                    title="Got it"
                    aria-label="Got it"
                    onClick={() => markReportsSeen.mutate({ ids: [u.id] })}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </>
          )}

          {/* Yours first. Everything below this is the salon's shared pile;
              this section is the only part that was handed to you by name. */}
          {tab === "messages" && assignedCount > 0 && (
            <>
              <div className="flex items-center gap-1.5 bg-violet-50 px-4 py-1.5 dark:bg-violet-950/30">
                <UserCheck className="h-3 w-3 shrink-0 text-violet-700 dark:text-violet-400" />
                <span className="text-[11px] font-semibold uppercase tracking-wide text-violet-800 dark:text-violet-300">
                  Assigned to you ({assignedCount})
                </span>
              </div>
              {(mine?.calls ?? []).map((call: any) => (
                <button
                  key={`mine-call-${call.id}`}
                  className="w-full border-b px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-accent"
                  onClick={() => setLocation(call.clientId ? `/clients/${call.clientId}` : "/messages")}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1.5 truncate text-sm font-medium">
                      <Phone className="h-3 w-3 shrink-0 text-violet-600 dark:text-violet-400" />
                      {call.callerName || call.fromNumber}
                    </span>
                    {call.assignedAt && (
                      <span className="shrink-0 text-[10px] text-muted-foreground">{timeAgo(call.assignedAt)}</span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    {call.transcriptText || "Voicemail"}
                  </p>
                </button>
              ))}
              {(mine?.messages ?? []).map((msg: any) => (
                <button
                  key={`mine-msg-${msg.id}`}
                  className="w-full border-b px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-accent"
                  onClick={() => setLocation(msg.clientId ? `/messages?clientId=${msg.clientId}` : "/messages")}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1.5 truncate text-sm font-medium">
                      <MessageSquare className="h-3 w-3 shrink-0 text-violet-600 dark:text-violet-400" />
                      {msg.toNumber}
                    </span>
                    {msg.assignedAt && (
                      <span className="shrink-0 text-[10px] text-muted-foreground">{timeAgo(msg.assignedAt)}</span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">{msg.body}</p>
                </button>
              ))}
            </>
          )}

          {/* Payments next, deliberately. A failed payment sitting under six
              voicemails is a payment nobody chases. */}
          {tab === "payments" && failedPayments.length > 0 && (
            <>
              <div className="flex items-center gap-1.5 bg-amber-50 px-4 py-1.5 dark:bg-amber-950/30">
                <CreditCard className="h-3 w-3 shrink-0 text-amber-700 dark:text-amber-400" />
                <span className="text-[11px] font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                  Payments ({failedPayments.length})
                </span>
              </div>
              {failedPayments.map((item) => (
                <button
                  key={`failed-${item.membershipId}`}
                  className="w-full border-b px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-accent"
                  onClick={() => setLocation("/memberships?tab=failed_payments")}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1.5 truncate text-sm font-medium">
                      <AlertTriangle className="h-3 w-3 shrink-0 text-amber-600 dark:text-amber-400" />
                      {failedPaymentHeadline(item)}
                    </span>
                    {item.lastFailedAt && (
                      <span className="shrink-0 text-[10px] text-muted-foreground">{timeAgo(item.lastFailedAt)}</span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">{failedPaymentDetail(item)}</p>
                  {/* Stripe's own reason, as on the Failed Payments tab. */}
                  {item.failureReason && <p className="mt-0.5 text-xs text-muted-foreground">{item.failureReason}</p>}
                </button>
              ))}
            </>
          )}

          {/* Portal conversations waiting on the salon. */}
          {tab === "messages" && portalUnread.length > 0 && (
            <>
              <div className="flex items-center gap-1.5 bg-sky-50 px-4 py-1.5 dark:bg-sky-950/30">
                <MessageSquare className="h-3 w-3 shrink-0 text-sky-700 dark:text-sky-400" />
                <span className="text-[11px] font-semibold uppercase tracking-wide text-sky-800 dark:text-sky-300">
                  Portal messages ({portalUnread.length})
                </span>
              </div>
              {portalUnread.map((thread) => (
                <button
                  key={`portal-${thread.id}`}
                  className="w-full border-b px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-accent"
                  onClick={() => { setOpen(false); setLocation("/portal-messages"); }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium">{`${thread.firstName ?? ""} ${thread.lastName ?? ""}`.trim() || "Client"}</span>
                    {thread.lastMessageAt && <span className="shrink-0 text-[10px] text-muted-foreground">{timeAgo(thread.lastMessageAt)}</span>}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">{thread.preview}</p>
                </button>
              ))}
            </>
          )}

          {tab === "messages" && recent.length > 0 && (
            <>
              <div className="flex items-center gap-1.5 bg-muted/60 px-4 py-1.5">
                <MessageSquare className="h-3 w-3 shrink-0 text-muted-foreground" />
                <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Messages &amp; calls ({messageCount})
                </span>
              </div>
            </>
          )}
          {tab === "confirmations" && confirmationRecent.length > 0 && (
            <div className="flex items-center gap-1.5 bg-muted/60 px-4 py-1.5">
              <MessageSquare className="h-3 w-3 shrink-0 text-muted-foreground" />
              <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Y / N replies to reminders ({confirmationCount})
              </span>
            </div>
          )}
          {tab === "confirmations" && confirmationRecent.length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">No Y or N replies</p>
          )}
          {tab !== "messages" && tab !== "confirmations" ? null : (tab === "confirmations" ? confirmationRecent : recent).length > 0 ? (
          <div>
            {(tab === "confirmations" ? confirmationRecent : recent).map((item: any) => (
              <div
                key={`${item.kind}-${item.id}`}
                className={`w-full flex items-start gap-1 px-4 py-3 border-b last:border-b-0 hover:bg-accent transition-colors ${item.readAt ? "opacity-60" : ""}`}
              >
                <button className="min-w-0 flex-1 text-left" onClick={() => openItem(item)}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium truncate flex items-center gap-1.5">
                      {item.kind === "missed_call" && <Phone className="h-3 w-3 text-amber-600 dark:text-amber-400 shrink-0" />}
                      {item.clientName?.trim() || item.toNumber}
                    </span>
                    <span className="text-[10px] text-muted-foreground shrink-0">{timeAgo(item.at)}</span>
                  </div>
                  <p className="text-xs text-muted-foreground truncate mt-0.5">
                    {item.kind === "missed_call" ? `Missed call: "${item.body}"` : item.body}
                  </p>
                  {item.readAt && (
                    <p className="mt-0.5 truncate text-[10px] text-muted-foreground/80">
                      {item.readByName
                        ? `Read by ${item.readByName}, ${new Date(item.readAt).toLocaleString("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true })}`
                        : `Read ${timeAgo(item.readAt)}`}
                    </p>
                  )}
                </button>
                {/* Back in the queue. Shown only on something already read,
                    and it leaves the read history above intact — the line
                    still says who opened it and when. */}
                {item.readAt && (
                  <button
                    className="shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    aria-label="Mark as unread"
                    title="Mark as unread"
                    onClick={(e) => {
                      e.stopPropagation();
                      markUnread.mutate({ kind: item.kind, id: item.id });
                    }}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                )}
                {item.kind === "missed_call" && (
                  <button
                    className="shrink-0 h-5 w-5 mt-0.5 flex items-center justify-center rounded hover:bg-muted-foreground/20 text-muted-foreground"
                    title="Clear this notification"
                    onClick={() => clearMissedCall.mutate({ id: item.id })}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
          ) : tab === "messages" && assignedCount === 0 && portalUnread.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No new messages or calls</p>
          ) : null}

          {/* System: the owner's record of portal sign-ups and access
              changes. It was its own icon until 19/11/2026. */}
          {tab === "system" && system.allowed && (
            <SystemNotificationList items={system.items} onNavigate={() => setOpen(false)} />
          )}
          {tab === "system" && updates.length === 0 && (!system.allowed || system.items.length === 0) && (
            <p className="py-6 text-center text-sm text-muted-foreground">Nothing yet</p>
          )}

          {tab === "payments" && failedPayments.length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">No failed payments</p>
          )}
        </div>
        {(tab === "messages" || tab === "confirmations") && (
          <button
            className="w-full shrink-0 text-center text-xs font-medium text-primary py-2.5 border-t bg-background hover:bg-accent transition-colors"
            onClick={() => { setOpen(false); setLocation("/messages"); }}
          >
            View all messages
          </button>
        )}
        {tab === "payments" && failedPayments.length > 0 && (
          <button
            className="w-full shrink-0 text-center text-xs font-medium text-primary py-2.5 border-t bg-background hover:bg-accent transition-colors"
            onClick={() => { setOpen(false); setLocation("/memberships?tab=failed_payments"); }}
          >
            Open failed payments
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
}

