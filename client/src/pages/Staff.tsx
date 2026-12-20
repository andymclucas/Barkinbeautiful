import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { WEEKDAYS, WEEKDAY_LABELS } from "@shared/weekdayClipCapacity";
import { weekdayCapacityFromForm, weekdayCapacityToForm, weekdayFormKey } from "@/lib/staffWeekdayCapacityForm";
import { NewClientClosedDatesCard } from "@/components/NewClientClosedDatesCard";
import DashboardLayout from "@/components/DashboardLayout";
import { trpc } from "@/lib/trpc";
import { isActiveStaffValue } from "@/lib/staffStatus";
import { formatAustralianAuditTimestamp } from "@shared/auditTimestamp";
import { useEffect, useState } from "react";
import { useLocation, useParams } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/DateField";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { StaffAvatar } from "@/components/StaffAvatar";
import { StaffOnlineBookingCards } from "@/components/StaffOnlineBookingCards";
import { BlockoutDialog, type BlockoutEditing } from "@/components/BlockoutDialog";
import { blockoutDateKey, todayDateKey, addDaysToDateKey, blockoutIsPast } from "@shared/staffBlockouts";
import { StaffAdminRightsDialog, type StaffRightsTarget } from "@/components/StaffAdminRightsDialog";
import { canAdministerStaff } from "@shared/staffAdministrators";
import { RevenueTargets, StaffRevenueTarget } from "@/components/RevenueTargets";
import { describeGrant, summariseGrant, NAME_THE_GAP_UP_TO } from "@shared/staffPermissions";
import {
  Phone, Mail, MapPin, User, UserCog, Plus, Pencil, X,
  CalendarDays, TrendingUp, AlertCircle, AlertTriangle, ShieldCheck, ShieldOff, Smartphone, Send, CheckCircle2, Ban, Globe2, Download, ArrowLeft, ArrowUpRight, ChevronDown, ChevronRight
} from "lucide-react";
import { getActiveTimeZone } from "@/lib/timezone";

const ROLE_LABELS: Record<string, string> = {
  owner: "Owner", groomer: "Groomer", bather: "Bather",
  receptionist: "Receptionist", manager: "Manager",
};
const ROLE_COLOURS: Record<string, string> = {
  owner: "bg-violet-100 dark:bg-violet-950/50 text-violet-800 dark:text-violet-300 border-violet-200 dark:border-violet-900/50",
  groomer: "bg-violet-100 dark:bg-violet-950/50 text-violet-800 dark:text-violet-300 border-violet-200 dark:border-violet-900/50",
  bather: "bg-blue-100 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-900/50",
  receptionist: "bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-900/50",
  manager: "bg-red-100 dark:bg-red-950/50 text-red-800 dark:text-red-300 border-red-200 dark:border-red-900/50",
};
const PORTAL_STATUS_META: Record<string, { label: string; className: string }> = {
  not_invited: { label: "Uninvited", className: "bg-muted text-foreground border-border" },
  invited: { label: "Invited", className: "bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-900/50" },
  awaiting_approval: { label: "Awaiting approval", className: "bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-900/50" },
  approved: { label: "Mobile access", className: "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900/50" },
  revoked: { label: "Access revoked", className: "bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-900/50" },
};
const portalStatusMeta = (status?: string) => PORTAL_STATUS_META[status ?? "not_invited"] ?? PORTAL_STATUS_META.not_invited;

function formatTimingMinutes(minutes: number | null | undefined) {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes) || minutes < 0) return "—";
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return hours > 0 ? `${hours}h ${remainingMinutes}m` : `${remainingMinutes}m`;
}

function dateInputValue(date: Date) {
  return date.toISOString().slice(0, 10);
}

function makeTimingRange(days: number, endDateInput?: string) {
  const end = endDateInput ? new Date(`${endDateInput}T12:00:00`) : new Date();
  const start = new Date(end);
  start.setDate(start.getDate() - (days - 1));
  return { start: dateInputValue(start), end: dateInputValue(end) };
}

function formatTrendDate(date: string) {
  return new Date(`${date}T00:00:00`).toLocaleDateString("en-AU", { timeZone: getActiveTimeZone(), day: "numeric", month: "short" });
}

function csvCell(value: string | number | null | undefined) {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

const ACTIVITY_EVENT_LABELS: Record<string, string> = {
  invited: "Invitation prepared",
  accepted: "Account setup completed",
  approved: "Access approved",
  revoked: "Access revoked",
  workflow_updated: "Workflow updated",
  bath_priority_updated: "Bath priority updated",
  grooming_card_uploaded: "Grooming card uploaded",
};

function australianDateKey(timestamp: number | string | Date | null | undefined) {
  if (!timestamp) return "";
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-AU", {
    timeZone: getActiveTimeZone(),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date).reduce<Record<string, string>>((result, part) => {
    if (part.type !== "literal") result[part.type] = part.value;
    return result;
  }, {});
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function OnlineBookingControls() {
  const utils = trpc.useUtils();
  const { data } = trpc.onlineBooking.getSettings.useQuery({});
  const [form, setForm] = useState({ enabled: false, membershipSignup: false, waitlistSignup: false, bathLimit: "3", bathCapacity: "3", slotMinutes: "30", leadHours: "24" });
  useEffect(() => {
    if (data) setForm({ enabled: data.onlineBookingEnabled, membershipSignup: data.membershipSignupEnabled, waitlistSignup: data.waitlistSignupEnabled, bathLimit: String(data.onlineBathOnlyDailyLimit), bathCapacity: String(data.onlineBathCapacityPerSlot), slotMinutes: String(data.onlineBookingSlotMinutes), leadHours: String(data.onlineBookingLeadHours) });
  }, [data]);
  const save = trpc.onlineBooking.updateSettings.useMutation({
    onSuccess: () => { toast.success("Online booking controls saved"); utils.onlineBooking.getSettings.invalidate({}); },
    onError: e => toast.error(e.message),
  });
  return <section className="rounded-2xl border border-violet-100 dark:border-violet-950/50 bg-gradient-to-br from-violet-50 dark:from-violet-950/40 to-violet-50/40 dark:to-violet-950/40 p-4 sm:p-5">
    <div className="flex items-start justify-between gap-3"><div className="flex items-start gap-3"><div className="rounded-xl bg-violet-600 text-white p-2"><Globe2 className="h-5 w-5" /></div><div><h2 className="font-bold">Online booking controls</h2><p className="text-sm text-muted-foreground mt-0.5">Keep public booking disabled while Groomigo remains in prototype. Internal bookings are unaffected by these limits.</p></div></div><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${form.enabled ? "bg-emerald-100 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300" : "bg-accent text-muted-foreground"}`}>{form.enabled ? "Live" : "Prototype off"}</span></div>
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 mt-4">
      <label className="flex items-center gap-2 rounded-lg border bg-card/80 px-3 py-2 text-sm font-medium cursor-pointer"><input type="checkbox" checked={form.enabled} onChange={e => setForm(p => ({ ...p, enabled: e.target.checked }))} className="h-4 w-4 accent-violet-600" /> Enable public booking</label>
      {/* Separate from public booking on purpose: this one is a link you
          send a client, not an open diary. It turns on /join. */}
      <label className="flex items-center gap-2 rounded-lg border bg-card/80 px-3 py-2 text-sm font-medium cursor-pointer" title="Lets clients join a membership from /join. Every sign-up still needs approving on the Memberships page before anything is charged or booked."><input type="checkbox" checked={form.membershipSignup} onChange={e => setForm(p => ({ ...p, membershipSignup: e.target.checked }))} className="h-4 w-4 accent-violet-600" /> Enable membership sign-up</label>
      {/* A third switch because it is a third decision: this one takes no
          slot and moves no money, but it does create a client record
          from a public form. It turns on /waitlist. */}
      <label className="flex items-center gap-2 rounded-lg border bg-card/80 px-3 py-2 text-sm font-medium cursor-pointer" title="Lets clients add themselves to the waitlist from /waitlist. Nothing is booked or charged — you still choose who to offer a freed slot to."><input type="checkbox" checked={form.waitlistSignup} onChange={e => setForm(p => ({ ...p, waitlistSignup: e.target.checked }))} className="h-4 w-4 accent-violet-600" /> Enable waitlist sign-up</label>
      <div><Label>Bath-only online cap/day</Label><Input className="mt-1 bg-card" type="number" min="0" max="30" value={form.bathLimit} onChange={e => setForm(p => ({ ...p, bathLimit: e.target.value }))} /></div>
      <div><Label>Bath stations per slot</Label><Input className="mt-1 bg-card" type="number" min="1" max="20" value={form.bathCapacity} onChange={e => setForm(p => ({ ...p, bathCapacity: e.target.value }))} /></div>
      <div><Label>Slot interval (minutes)</Label><Input className="mt-1 bg-card" type="number" min="15" step="15" value={form.slotMinutes} onChange={e => setForm(p => ({ ...p, slotMinutes: e.target.value }))} /></div>
      <div><Label>Minimum notice (hours)</Label><Input className="mt-1 bg-card" type="number" min="0" value={form.leadHours} onChange={e => setForm(p => ({ ...p, leadHours: e.target.value }))} /></div>
    </div>
    <div className="mt-4 flex items-center justify-between gap-3"><p className="text-xs text-muted-foreground">Set each person’s online booking below before switching public booking on.</p><Button size="sm" onClick={() => save.mutate({ onlineBookingEnabled: form.enabled, membershipSignupEnabled: form.membershipSignup, waitlistSignupEnabled: form.waitlistSignup, onlineBathOnlyDailyLimit: Math.max(0, Number(form.bathLimit) || 0), onlineBathCapacityPerSlot: Math.max(1, Number(form.bathCapacity) || 1), onlineBookingSlotMinutes: Math.max(15, Number(form.slotMinutes) || 30), onlineBookingLeadHours: Math.max(0, Number(form.leadHours) || 0) })} disabled={save.isPending}>{save.isPending ? "Saving…" : "Save controls"}</Button></div>
  </section>;
}

function StaffProfilePanel({ staffId, onClose, initialTimingRange, showClose = true }: { staffId: number; onClose: () => void; initialTimingRange?: { start: string; end: string }; showClose?: boolean }) {
  const utils = trpc.useUtils();
  const [, navigate] = useLocation();
  const [timingRange, setTimingRange] = useState(() => initialTimingRange ?? makeTimingRange(7));
  const { data, isLoading } = trpc.staff.getProfile.useQuery({ staffId, dateFrom: timingRange.start, dateTo: timingRange.end });
  // Its own check: this panel is rendered from two places and must not rely
  // on a caller remembering to gate it. The server refuses the data anyway.
  const { data: viewer } = trpc.auth.me.useQuery();
  const canSeeRevenue = canAdministerStaff(viewer ?? null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoExpanded, setPhotoExpanded] = useState(false);

  // Uploads the chosen image and puts the returned URL into the form. It is not
  // persisted until the panel is saved, so cancelling leaves the record as-is.
  async function handlePhotoUpload(file: File) {
    if (!file.type.startsWith("image/")) { toast.error("Please choose an image file"); return; }
    if (file.size > 8 * 1024 * 1024) { toast.error("Image too large (max 8 MB)"); return; }
    setPhotoUploading(true);
    try {
      const res = await fetch("/api/upload/staff-photo", {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? "Upload failed");
      setForm(prev => ({ ...prev, onlineProfilePhotoUrl: data.url }));
      // Persist straight away. Previously this only set form state and relied on
      // the operator also pressing Save — easy to miss, and the photo was lost
      // if the panel was closed. The sidebar's own-photo control already saved
      // immediately; these two now behave the same.
      photoMutation.mutate({ staffId, onlineProfilePhotoUrl: data.url });
    } catch (err: any) {
      toast.error(err?.message ?? "Could not upload the photo");
    } finally {
      setPhotoUploading(false);
    }
  }
  const [portalOpen, setPortalOpen] = useState(false);
  const [portalEmail, setPortalEmail] = useState("");
  const [activitySearch, setActivitySearch] = useState("");
  const [activityType, setActivityType] = useState("all");
  const [activityScope, setActivityScope] = useState<"selected_dates" | "all_time">("selected_dates");
  const [activitySort, setActivitySort] = useState<"newest" | "oldest">("newest");
  // Collapsed by default. The feed rendered every recorded event, so a
  // staff member with months of history pushed the rest of the profile off
  // the page and there was no way to shorten it.
  const [activityExpanded, setActivityExpanded] = useState(false);
  // Closed by default: the audit trail is long and rarely needed (Andy, 21/12/2026).
  const [activityOpen, setActivityOpen] = useState(false);
  const ACTIVITY_PREVIEW_COUNT = 5;
  const { data: invitations = [] } = trpc.staff.listPortalInvitations.useQuery({});
  const { data: accessHistory = [] } = trpc.staff.getAccessHistory.useQuery({ staffId });

  // Separate from updateMutation because that one closes the edit panel on
  // success, which would be wrong for an inline photo change.
  const photoMutation = trpc.staff.update.useMutation({
    onSuccess: () => {
      toast.success("Profile photo updated");
      utils.staff.list.invalidate();
      utils.staff.getProfile.invalidate({ staffId });
      utils.staff.listOperational.invalidate();
      utils.workflow.getStaff.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const updateMutation = trpc.staff.update.useMutation({
    onSuccess: () => {
      toast.success("Staff member updated");
      utils.staff.list.invalidate();
      utils.staff.getProfile.invalidate({ staffId });
      setEditing(false);
    },
    onError: (e) => toast.error(e.message),
  });

  const invitePortalMutation = trpc.staff.invitePortalAccount.useMutation({
    onSuccess: (result) => {
      toast.success(result.emailSent ? `Invitation emailed to ${result.email}` : `Invitation prepared for ${result.email}. Email delivery needs attention.`);
      utils.staff.list.invalidate();
      utils.staff.getProfile.invalidate({ staffId });
      utils.staff.listPortalInvitations.invalidate({});
      setPortalOpen(false);
    },
    onError: (e) => toast.error(e.message),
  });
  const approvePortalMutation = trpc.staff.approveInvitation.useMutation({
    onSuccess: () => { toast.success("Staff access approved"); utils.staff.getProfile.invalidate({ staffId }); utils.staff.listPortalInvitations.invalidate({}); },
    onError: (e) => toast.error(e.message),
  });
  const revokePortalMutation = trpc.staff.revokePortalAccess.useMutation({
    onSuccess: () => { toast.success("Staff portal access revoked"); utils.staff.getProfile.invalidate({ staffId }); utils.staff.listPortalInvitations.invalidate({}); },
    onError: (e) => toast.error(e.message),
  });
  const restorePortalMutation = trpc.staff.restorePortalAccess.useMutation({
    onSuccess: () => { toast.success("Staff portal access restored"); utils.staff.getProfile.invalidate({ staffId }); utils.staff.listPortalInvitations.invalidate({}); },
    onError: (e) => toast.error(e.message),
  });

  const exportTimingCsv = () => {
    const timing = (data as any)?.timingAnalytics;
    if (!data || !timing) return;
    const metrics = [
      ["Bath", timing.bath],
      ["Dry", timing.dry],
      ["Groom", timing.groom],
      ["Total", timing.total],
    ] as const;
    const rows: Array<Array<string | number | null | undefined>> = [
      ["Groomigo staff timing analytics"],
      ["Team member", data.name],
      ["Period start", timing.range.startDate],
      ["Period end", timing.range.endDate],
      ["Days included", timing.range.days],
      [],
      ["Metric", "Average minutes", "Completed records"],
      ...metrics.map(([label, metric]) => [label, metric.averageMinutes, metric.completedCount]),
      [],
      ["Date", "Bath avg minutes", "Bath completed", "Dry avg minutes", "Dry completed", "Groom avg minutes", "Groom completed", "Total avg minutes", "Total completed"],
      ...timing.dailyTrend.map((day: any) => [day.date, day.bathAverageMinutes, day.bathCompletedCount, day.dryAverageMinutes, day.dryCompletedCount, day.groomAverageMinutes, day.groomCompletedCount, day.totalAverageMinutes, day.totalCompletedCount]),
    ];
    const blob = new Blob([rows.map(row => row.map(csvCell).join(",")).join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `groomigo-${data.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-timing-${timing.range.startDate}-to-${timing.range.endDate}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const eventTimestamp = (event: any) => event.occurredAtMs ?? new Date(event.createdAt).getTime();
  const reviewFindings = (data as any)?.timingAnalytics?.reviewFindings ?? [];
  const reviewFindingsForActivity = (event: any) => {
    if (event.eventType !== "workflow_updated" || !event.appointmentId) return [];
    return reviewFindings.filter((finding: any) => {
      if (finding.appointmentId !== event.appointmentId) return false;
      if (finding.stage === "Total") return event.workflowToState === "complete";
      const activeState = finding.stage === "Bath" ? "bathing" : finding.stage === "Dry" ? "drying" : finding.stage === "Groom" ? "grooming" : null;
      return activeState !== null && event.workflowFromState === activeState && event.workflowToState !== activeState;
    });
  };
  const filteredActivity = accessHistory
    .filter((event: any) => {
      const searchText = `${ACTIVITY_EVENT_LABELS[event.eventType] ?? event.eventType} ${event.note ?? ""} ${event.actorName ?? ""} ${event.actorEmail ?? ""} ${event.appointmentId ?? ""}`.toLowerCase();
      if (activitySearch.trim() && !searchText.includes(activitySearch.trim().toLowerCase())) return false;
      if (activityType !== "all" && event.eventType !== activityType) return false;
      if (activityScope === "selected_dates") {
        const eventDate = australianDateKey(eventTimestamp(event));
        if (eventDate < timingRange.start || eventDate > timingRange.end) return false;
      }
      return true;
    })
    .sort((left: any, right: any) => activitySort === "newest" ? Number(eventTimestamp(right)) - Number(eventTimestamp(left)) : Number(eventTimestamp(left)) - Number(eventTimestamp(right)));

  const exportActivityCsv = () => {
    const rows: Array<Array<string | number | null | undefined>> = [
      ["Groomigo staff activity audit"],
      ["Team member", data?.name],
      ["Activity scope", activityScope === "selected_dates" ? `${timingRange.start} to ${timingRange.end}` : "All recorded activity"],
      ["Action filter", activityType === "all" ? "All actions" : ACTIVITY_EVENT_LABELS[activityType] ?? activityType],
      ["Search", activitySearch || "None"],
      ["Sort", activitySort === "newest" ? "Newest first" : "Oldest first"],
      [],
      ["Exact Brisbane timestamp", "Raw audit timestamp (UTC)", "Action", "Details", "Recorded by", "Appointment ID", "From workflow state", "To workflow state", "Review trigger"],
      ...filteredActivity.map((event: any) => {
        const timestamp = eventTimestamp(event);
        const triggers = reviewFindingsForActivity(event).map((finding: any) => `${finding.stage}: ${formatTimingMinutes(finding.durationMinutes)} recorded, ${formatTimingMinutes(finding.durationMinutes - finding.thresholdMinutes)} above guide`).join(" | ");
        return [formatAustralianAuditTimestamp(timestamp), new Date(timestamp).toISOString(), ACTIVITY_EVENT_LABELS[event.eventType] ?? event.eventType, event.note, event.actorName || event.actorEmail || "", event.appointmentId, event.workflowFromState, event.workflowToState, triggers || "No timing review trigger"];
      }),
    ];
    const blob = new Blob([rows.map(row => row.map(csvCell).join(",")).join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    const staffNameForFile = (data?.name ?? `staff-${staffId}`).toLowerCase().replace(/[^a-z0-9]+/g, "-");
    anchor.download = `groomigo-${staffNameForFile}-activity-audit.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const startEdit = () => {
    if (!data) return;
    setForm({
      name: data.name ?? "",
      email: data.email ?? "",
      phone: data.phone ?? "",
      address: (data as any).address ?? "",
      notes: (data as any).notes ?? "",
      dateOfBirth: (data as any).dateOfBirth ?? "",
      emergencyContact: (data as any).emergencyContact ?? "",
      emergencyPhone: (data as any).emergencyPhone ?? "",
      role: data.role ?? "groomer",
      colourHex: data.colourHex ?? "#6366f1",
      xeroEmployeeId: data.xeroEmployeeId ?? "",
      onlineBookable: String((data as any).onlineBookable ?? false),
      rostered: String((data as any).rostered ?? true),
      onlineProfilePhotoUrl: (data as any).onlineProfilePhotoUrl ?? "",
      onlineBio: (data as any).onlineBio ?? "",
      onlineServices: (() => { try { return ((data as any).onlineServices ? JSON.parse((data as any).onlineServices) : []).join(", "); } catch { return ""; } })(),
      onlineMaxDogsPerSlot: String((data as any).onlineMaxDogsPerSlot ?? 1),
      onlineMaxDogsPerDay: String((data as any).onlineMaxDogsPerDay ?? 0),
      onlineStartTimes: (() => { try { return ((data as any).onlineStartTimes ? JSON.parse((data as any).onlineStartTimes) : []).join(", "); } catch { return ""; } })(),
      onlineMaxWeightKg: (data as any).onlineMaxWeightKg == null ? "" : String((data as any).onlineMaxWeightKg),
      // Blank, not 0 — a bather genuinely has no clip figure and a 0
      // would read as "can clip none" rather than "does not clip".
      dailyClipCapacity: (data as any).dailyClipCapacity == null ? "" : String((data as any).dailyClipCapacity),
      dailyBathCapacity: (data as any).dailyBathCapacity == null ? "" : String((data as any).dailyBathCapacity),
      // One box per weekday; blank means "the usual number" (fix desk 0179).
      ...weekdayCapacityToForm((data as any).clipCapacityByWeekday),
    });
    setEditing(true);
  };

  const saveEdit = () => {
    updateMutation.mutate({
      staffId,
      name: form.name || undefined,
      email: form.email || null,
      phone: form.phone || null,
      address: form.address || null,
      notes: form.notes || null,
      dateOfBirth: form.dateOfBirth || null,
      emergencyContact: form.emergencyContact || null,
      emergencyPhone: form.emergencyPhone || null,
      role: (form.role as any) || undefined,
      colourHex: form.colourHex || undefined,
      xeroEmployeeId: form.xeroEmployeeId || null,
      onlineBookable: form.onlineBookable === "true",
      rostered: form.rostered !== "false",
      onlineProfilePhotoUrl: form.onlineProfilePhotoUrl || null,
      onlineBio: form.onlineBio || null,
      onlineServices: JSON.stringify(form.onlineServices.split(",").map(s => s.trim()).filter(Boolean)),
      onlineMaxDogsPerSlot: Math.max(1, Number(form.onlineMaxDogsPerSlot) || 1),
      // form is Record<string, string>, so TypeScript cannot see a
      // missing key and .trim() on undefined would throw.
      dailyClipCapacity: (form.dailyClipCapacity ?? "").trim() === "" ? null : Math.max(0, Number(form.dailyClipCapacity) || 0),
      clipCapacityByWeekday: weekdayCapacityFromForm(form),
      dailyBathCapacity: (form.dailyBathCapacity ?? "").trim() === "" ? null : Math.max(0, Number(form.dailyBathCapacity) || 0),
      onlineMaxDogsPerDay: Math.max(0, Number(form.onlineMaxDogsPerDay) || 0),
      onlineStartTimes: (form.onlineStartTimes ?? "").split(",").map(s => s.trim()).filter(Boolean),
      onlineMaxWeightKg: (form.onlineMaxWeightKg ?? "").trim() === "" ? null : Math.min(80, Math.max(1, Math.round(Number(form.onlineMaxWeightKg)) || 1)),
    });
  };

  if (isLoading) return (
    <div className="flex items-center justify-center py-20">
      <div className="animate-spin rounded-full h-8 w-8 border-2 border-primary border-t-transparent" />
    </div>
  );
  if (!data) return <div className="text-center py-10 text-muted-foreground">Staff member not found.</div>;

  const photoUrl: string | null = (data as any).onlineProfilePhotoUrl ?? null;
  const latestInvitation = invitations.filter(invitation => invitation.staffId === staffId)[0];
  const portalStatus = (data as any).portalStatus ?? "not_invited";

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-4">
          {/* This used to hand-roll an initials circle, so the profile was the
              one place a staff member's photo never appeared — even though
              the card behind it showed one. StaffAvatar falls back to the
              same initials on the same roster colour when there is no photo,
              so nothing is lost when there isn't one. */}
          {photoUrl ? (
            <button
              type="button"
              onClick={() => setPhotoExpanded(true)}
              className="shrink-0 rounded-full ring-offset-background transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              title={`View ${data.name}'s photo`}
              aria-label={`View ${data.name}'s photo full size`}
            >
              <StaffAvatar photoUrl={photoUrl} name={data.name} colourHex={data.colourHex} className="h-16 w-16 text-xl" />
            </button>
          ) : (
            <StaffAvatar name={data.name} colourHex={data.colourHex} className="h-16 w-16 text-xl" />
          )}
          <div>
            <h2 className="text-xl font-bold">{data.name}</h2>
            <div className="flex items-center gap-2 mt-1 flex-wrap">
              <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${ROLE_COLOURS[data.role] ?? ROLE_COLOURS.groomer}`}>
                {ROLE_LABELS[data.role] ?? data.role}
              </span>
              <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${data.isActive ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900/50" : "bg-muted text-muted-foreground border-border"}`}>
                {data.isActive ? "Active" : "Inactive"}
              </span>
              <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${portalStatusMeta((data as any).portalStatus).className}`}>
                {portalStatusMeta((data as any).portalStatus).label}
              </span>
            </div>
          </div>
        </div>
        {/* pr-8 keeps Edit clear of the dialog's sticky X, which floats over
            this corner of the header when the card opens as a dialog. */}
        <div className={`flex gap-2 ${showClose ? "" : "pr-8"}`}>
          {!editing && <Button size="sm" variant="outline" onClick={startEdit} className="gap-1.5"><Pencil className="h-3.5 w-3.5" /> Edit</Button>}
          {/* In the dialog the dialog's own sticky X closes the card, so a
              second X here drew two crosses side by side (Andy, 21/12/2026). */}
          {showClose && <Button size="sm" variant="ghost" onClick={onClose} className="h-8 w-8 p-0" aria-label="Close"><X className="h-4 w-4" /></Button>}
        </div>
      </div>

      {/* Full-size photo. A roster thumbnail is 24px on the calendar; staff
          wanting to check it is actually the right person need to see it
          properly. */}
      <Dialog open={photoExpanded} onOpenChange={setPhotoExpanded}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{data.name}</DialogTitle></DialogHeader>
          {photoUrl && (
            <img
              src={photoUrl}
              alt={data.name}
              className="max-h-[70vh] w-full rounded-xl object-contain"
            />
          )}
        </DialogContent>
      </Dialog>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[
          { label: "Total appts", value: (data as any).stats?.total ?? 0 },
          { label: "Last 30 days", value: (data as any).stats?.last30 ?? 0 },
          { label: "Last 7 days", value: (data as any).stats?.last7 ?? 0 },
        ].map(s => (
          <div key={s.label} className="bg-muted/40 rounded-xl p-3 text-center">
            <p className="text-2xl font-bold">{s.value}</p>
            <p className="text-xs text-muted-foreground mt-0.5">{s.label}</p>
          </div>
        ))}
      </div>

      {canSeeRevenue && (
        <StaffRevenueTarget staffId={staffId} from={timingRange.start} to={timingRange.end} />
      )}

      <section className="rounded-xl border border-blue-100 dark:border-blue-950/50 bg-gradient-to-br from-blue-50/70 dark:from-blue-950/70 to-white p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-blue-950"><TrendingUp className="h-4 w-4 text-blue-600 dark:text-blue-400" /> Timing performance</h3>
            <p className="mt-0.5 text-xs text-blue-800 dark:text-blue-300">Completed workflow stages for the selected dates. Waiting time between stages is excluded from stage averages.</p>
          </div>
          <Button type="button" size="sm" variant="outline" className="shrink-0 gap-1 border-blue-200 dark:border-blue-900/50 bg-card text-blue-800 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/40" onClick={exportTimingCsv} disabled={!(data as any)?.timingAnalytics} title="Download the selected timing analytics as a CSV file"><Download className="h-3.5 w-3.5" /> Export CSV</Button>
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-2 rounded-lg border border-blue-100 dark:border-blue-950/50 bg-card/70 p-2.5">
          <div><Label htmlFor={`timing-start-${staffId}`} className="text-[11px] text-muted-foreground">From</Label><DateField id={`timing-start-${staffId}`}  className="mt-1 h-8 w-[142px] bg-card text-xs" value={timingRange.start} max={timingRange.end} onChange={next => setTimingRange(range => ({ ...range, start: next }))} /></div>
          <div><Label htmlFor={`timing-end-${staffId}`} className="text-[11px] text-muted-foreground">To</Label><DateField id={`timing-end-${staffId}`}  className="mt-1 h-8 w-[142px] bg-card text-xs" value={timingRange.end} min={timingRange.start} max={dateInputValue(new Date())} onChange={next => setTimingRange(range => ({ ...range, end: next }))} /></div>
          <div className="flex flex-wrap gap-1 pb-0.5"><Button type="button" size="sm" variant="ghost" className="h-8 px-2 text-xs text-blue-800 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-950/50" onClick={() => setTimingRange(makeTimingRange(7))}>Last 7 days</Button><Button type="button" size="sm" variant="ghost" className="h-8 px-2 text-xs text-blue-800 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-950/50" onClick={() => setTimingRange(makeTimingRange(28))}>Last 4 weeks</Button></div>
          <p className="ml-auto pb-1 text-[11px] text-muted-foreground">{(data as any).timingAnalytics?.range?.days ?? 0} days selected</p>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { label: "Bath", metric: (data as any).timingAnalytics?.bath, colour: "text-blue-700 dark:text-blue-300" },
            { label: "Dry", metric: (data as any).timingAnalytics?.dry, colour: "text-violet-700 dark:text-violet-300" },
            { label: "Groom", metric: (data as any).timingAnalytics?.groom, colour: "text-amber-700 dark:text-amber-300" },
            { label: "Total", metric: (data as any).timingAnalytics?.total, colour: "text-blue-700 dark:text-blue-300" },
          ].map(item => <div key={item.label} className="rounded-lg border border-white bg-card/85 p-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{item.label} average</p>
            <p className={`mt-1 font-mono text-lg font-bold ${item.colour}`}>{formatTimingMinutes(item.metric?.averageMinutes)}</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">{item.metric?.completedCount ?? 0} completed record{item.metric?.completedCount === 1 ? "" : "s"}</p>
          </div>)}
        </div>
        <div className="mt-4 rounded-lg border border-blue-100 dark:border-blue-950/50 bg-card p-3">
          <div className="mb-2 flex items-baseline justify-between gap-3"><div><p className="text-sm font-semibold text-foreground">Daily average timing trend</p><p className="text-[11px] text-muted-foreground">Average completed minutes by workflow stage. Days without recorded completed work are omitted.</p></div><span className="text-[11px] text-muted-foreground">Minutes</span></div>
          {(data as any).timingAnalytics?.dailyTrend?.length ? <div className="h-[260px] w-full"><ResponsiveContainer width="100%" height="100%"><BarChart data={(data as any).timingAnalytics.dailyTrend} margin={{ top: 8, right: 6, left: -18, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" /><XAxis dataKey="date" tickFormatter={formatTrendDate} tick={{ fontSize: 10, fill: "#64748b" }} axisLine={false} tickLine={false} /><YAxis tick={{ fontSize: 10, fill: "#64748b" }} axisLine={false} tickLine={false} allowDecimals={false} /><Tooltip labelFormatter={(label) => formatTrendDate(String(label))} formatter={value => value === null || value === undefined ? "—" : `${String(value)} min`} contentStyle={{ borderRadius: 8, borderColor: "#c7d2fe", fontSize: 12 }} /><Legend wrapperStyle={{ fontSize: 11 }} /><Bar dataKey="bathAverageMinutes" name="Bath avg" fill="#3b82f6" radius={[3, 3, 0, 0]} /><Bar dataKey="dryAverageMinutes" name="Dry avg" fill="#8b5cf6" radius={[3, 3, 0, 0]} /><Bar dataKey="groomAverageMinutes" name="Groom avg" fill="#f59e0b" radius={[3, 3, 0, 0]} /><Bar dataKey="totalAverageMinutes" name="Total avg" fill="#4f46e5" radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer></div> : <div className="py-8 text-center"><p className="text-sm font-medium text-foreground">No completed workflow timings were recorded in this period.</p><p className="mt-1 text-xs text-muted-foreground">Choose Last 7 days or Last 4 weeks to include prior completed appointments. A booking contributes only after staff record its stage timings and mark it complete.</p></div>}
        </div>
        {/* The timing-review panel lived here: amber alerts firing when a
            stage exceeded a configured threshold. Removed on request - the
            thresholds produced noise rather than decisions, and the review
            triggers were being read as faults on the staff member rather than
            questions about the day. The underlying per-stage timing is
            untouched and still recorded; shared/stageDurations.ts now also
            derives the WAITING time between stages, which is the number that
            actually distinguishes a capacity problem from a training one. */}
      </section>

      <Separator />

      {editing ? (
        <div className="space-y-3">
          {/* One column on a phone, two from `sm` up. The full-width rows
              are `sm:col-span-2`, not `col-span-2`: spanning two columns
              of a ONE-column grid makes the browser invent a second,
              content-sized column, and every single-width field is then
              squeezed into what is left. That is what stacked "Emergency
              Contact" on top of "Emergency Phone" on Lauren's phone
              (13/11/2026). */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2"><Label>Full Name</Label><Input className="mt-1" value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} /></div>
            <div><Label>Phone</Label><Input className="mt-1" value={form.phone} onChange={e => setForm(p => ({ ...p, phone: e.target.value }))} placeholder="+61 4xx xxx xxx" /></div>
            <div><Label>Email</Label><Input className="mt-1" type="email" value={form.email} onChange={e => setForm(p => ({ ...p, email: e.target.value }))} /></div>
            <div className="sm:col-span-2"><Label>Address</Label><Input className="mt-1" value={form.address} onChange={e => setForm(p => ({ ...p, address: e.target.value }))} placeholder="Street, Suburb, State, Postcode" /></div>
            <div><Label>Date of Birth</Label><DateField className="mt-1" value={form.dateOfBirth} onChange={next => setForm(p => ({ ...p, dateOfBirth: next }))} /></div>
            <div><Label>Salon role</Label>
              <Select value={form.role} onValueChange={v => setForm(p => ({ ...p, role: v }))}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>{Object.entries(ROLE_LABELS).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
              </Select>
              <p className="mt-1 text-xs text-muted-foreground">Sets the staff member’s salon role and calendar grouping. Approved mobile users retain Operations access: appointments and workflow only, with no analytics or administrator areas.</p>
            </div>
            <div><Label>Emergency Contact</Label><Input className="mt-1" value={form.emergencyContact} onChange={e => setForm(p => ({ ...p, emergencyContact: e.target.value }))} /></div>
            <div><Label>Emergency Phone</Label><Input className="mt-1" value={form.emergencyPhone} onChange={e => setForm(p => ({ ...p, emergencyPhone: e.target.value }))} /></div>
            <div><Label>Xero Employee ID</Label><Input className="mt-1" value={form.xeroEmployeeId} onChange={e => setForm(p => ({ ...p, xeroEmployeeId: e.target.value }))} /></div>
            <div><Label>Colour</Label><div className="flex items-center gap-2 mt-1"><input type="color" value={form.colourHex} onChange={e => setForm(p => ({ ...p, colourHex: e.target.value }))} className="h-9 w-16 rounded border cursor-pointer" /></div></div>
            {/* Fix desk 0183: "How do I take Greg off the calendar?" Unticked,
                they get no column and cannot be picked for a booking. A day
                that still has bookings in their name keeps the column, so
                no booking ever disappears; move those to someone else. */}
            <label className="sm:col-span-2 flex items-start gap-2 rounded-lg border px-3 py-2 text-sm cursor-pointer">
              <input type="checkbox" data-testid="staff-on-calendar" checked={form.rostered !== "false"} onChange={e => setForm(p => ({ ...p, rostered: String(e.target.checked) }))} className="mt-0.5 h-4 w-4" />
              <span><span className="font-medium">On the calendar</span><span className="block text-xs text-muted-foreground">Untick to take them off the calendar and the booking lists. They keep their login. A day that still has bookings in their name keeps their column until those are moved.</span></span>
            </label>
            <div className="sm:col-span-2 mt-2 border-t pt-3"><p className="text-sm font-semibold text-violet-800 dark:text-violet-300">Online booking profile</p><p className="text-xs text-muted-foreground mt-0.5">Keep this disabled until this groomer is approved for customer-selected online bookings.</p></div>
            <label className="sm:col-span-2 flex items-center gap-2 rounded-lg border bg-violet-50/50 dark:bg-violet-950/50 px-3 py-2 text-sm cursor-pointer"><input type="checkbox" checked={form.onlineBookable === "true"} onChange={e => setForm(p => ({ ...p, onlineBookable: String(e.target.checked) }))} className="h-4 w-4 accent-violet-600" /><span className="font-medium">Available for online booking</span></label>
            <div className="sm:col-span-2"><Label>Customer-facing bio</Label><textarea className="mt-1 w-full rounded-md border px-3 py-2 text-sm resize-none h-16 focus:outline-none focus:ring-2 focus:ring-ring" value={form.onlineBio} onChange={e => setForm(p => ({ ...p, onlineBio: e.target.value }))} placeholder="A short introduction that customers can read when choosing a groomer." /></div>
            <div className="sm:col-span-2">
              <Label>Profile photo</Label>
              <p className="text-xs text-muted-foreground mt-0.5">Shown beside this person's name on the Appointments calendar and the Workflow board, and on the online booking page.</p>
              <div className="mt-2 flex items-center gap-3">
                <StaffAvatar photoUrl={form.onlineProfilePhotoUrl} name={form.name} colourHex={form.colourHex} className="h-14 w-14" />
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex">
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      disabled={photoUploading}
                      onChange={e => { const f = e.target.files?.[0]; if (f) handlePhotoUpload(f); e.currentTarget.value = ""; }}
                    />
                    <span className={`inline-flex h-9 cursor-pointer items-center rounded-md border bg-card px-3 text-sm font-medium hover:bg-accent hover:text-accent-foreground ${photoUploading ? "pointer-events-none opacity-60" : ""}`}>
                      {photoUploading ? "Uploading…" : form.onlineProfilePhotoUrl ? "Change photo" : "Upload photo"}
                    </span>
                  </label>
                  {form.onlineProfilePhotoUrl && (
                    <Button type="button" variant="ghost" size="sm" onClick={() => { setForm(p => ({ ...p, onlineProfilePhotoUrl: "" })); photoMutation.mutate({ staffId, onlineProfilePhotoUrl: null }); }}>Remove</Button>
                  )}
                </div>
              </div>
              <Input className="mt-2" value={form.onlineProfilePhotoUrl} onChange={e => setForm(p => ({ ...p, onlineProfilePhotoUrl: e.target.value }))} placeholder="…or paste an image URL" />
            </div>
            <div className="sm:col-span-2"><Label>Online services</Label><Input className="mt-1" value={form.onlineServices} onChange={e => setForm(p => ({ ...p, onlineServices: e.target.value }))} placeholder="classic_groom, styled_groom, bath_only" /><p className="mt-1 text-xs text-muted-foreground">Leave blank to allow every service. Use service names separated by commas.</p></div>
            <div><Label>Dogs per time slot</Label><Input className="mt-1" type="number" min="1" max="10" value={form.onlineMaxDogsPerSlot} onChange={e => setForm(p => ({ ...p, onlineMaxDogsPerSlot: e.target.value }))} /></div>
            {/* A day's work, per person. Both were set straight in the
                database until 30/10/2026 and could not be corrected
                without a developer. Blank means "does not do that job",
                which is what keeps each capacity counting the right
                people — a bather has no clip figure, a groomer no bath
                figure. */}
            <div>
              <Label htmlFor="daily-clip">Clips a day</Label>
              <Input id="daily-clip" className="mt-1" type="number" min="0" max="50" placeholder="Does not clip"
                value={form.dailyClipCapacity ?? ""}
                onChange={e => setForm(p => ({ ...p, dailyClipCapacity: e.target.value }))} />
            </div>
            {/* Fix desk 0179: a short day ("Thursdays 6 max, she works 9-3").
                Blank = the usual number above. */}
            <div className="sm:col-span-2">
              <Label>Clips on particular days</Label>
              <div className="mt-1 grid grid-cols-7 gap-1">
                {WEEKDAYS.map(day => (
                  <div key={day} className="text-center">
                    <Label htmlFor={`clip-${day}`} className="text-[11px] text-muted-foreground">{WEEKDAY_LABELS[day]}</Label>
                    <Input id={`clip-${day}`} className="mt-0.5 h-8 px-1 text-center" type="number" min="1" max="50"
                      placeholder={form.dailyClipCapacity ?? ""}
                      value={form[weekdayFormKey(day)] ?? ""}
                      onChange={e => setForm(p => ({ ...p, [weekdayFormKey(day)]: e.target.value }))} />
                  </div>
                ))}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">Only fill in a day that's different, e.g. a short Thursday. Blank uses the clips a day above.</p>
            </div>
            <div>
              <Label htmlFor="daily-bath">Baths a day</Label>
              <Input id="daily-bath" className="mt-1" type="number" min="0" max="50" placeholder="Does not bath"
                value={form.dailyBathCapacity ?? ""}
                onChange={e => setForm(p => ({ ...p, dailyBathCapacity: e.target.value }))} />
              <p className="mt-1 text-[11px] text-muted-foreground">
                Measured over 90 days to 30/10/2026: Stephanie 9, Sabina 14, Akilah 10, Bailey 14 on a busy day.
              </p>
            </div>
            <div><Label>Online dogs per day</Label><Input className="mt-1" type="number" min="0" max="50" value={form.onlineMaxDogsPerDay} onChange={e => setForm(p => ({ ...p, onlineMaxDogsPerDay: e.target.value }))} /><p className="mt-1 text-xs text-muted-foreground">0 = no daily cap</p></div>
            <div><Label htmlFor="online-max-weight">Largest dog online (kg)</Label><Input id="online-max-weight" className="mt-1" type="number" min="1" max="80" placeholder="No limit" value={form.onlineMaxWeightKg ?? ""} onChange={e => setForm(p => ({ ...p, onlineMaxWeightKg: e.target.value }))} /><p className="mt-1 text-xs text-muted-foreground">Heavier dogs can't book this person online. Blank = no limit.</p></div>
            <div className="sm:col-span-2"><Label htmlFor="online-start-times">Online start times</Label><Input id="online-start-times" className="mt-1" value={form.onlineStartTimes ?? ""} onChange={e => setForm(p => ({ ...p, onlineStartTimes: e.target.value }))} placeholder="Every time the salon offers" /><p className="mt-1 text-xs text-muted-foreground">Only these start times are offered online for this person, for example 11:00, 12:00, 12:30, 13:00. Leave blank for every time the salon offers.</p></div>
            <div className="sm:col-span-2"><Label>Notes</Label><textarea className="mt-1 w-full rounded-md border px-3 py-2 text-sm resize-none h-20 focus:outline-none focus:ring-2 focus:ring-ring" value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} placeholder="Internal notes..." /></div>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setEditing(false)} className="flex-1">Cancel</Button>
            <Button onClick={saveEdit} disabled={updateMutation.isPending} className="flex-1">{updateMutation.isPending ? "Saving..." : "Save Changes"}</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {data.phone && <div className="flex items-start gap-3"><Phone className="h-4 w-4 text-muted-foreground mt-0.5 flex-shrink-0" /><div><p className="text-xs text-muted-foreground uppercase tracking-wide font-medium">Phone</p><p className="text-sm font-medium">{data.phone}</p></div></div>}
            {data.email && <div className="flex items-start gap-3"><Mail className="h-4 w-4 text-muted-foreground mt-0.5 flex-shrink-0" /><div><p className="text-xs text-muted-foreground uppercase tracking-wide font-medium">Email</p><p className="text-sm font-medium break-all">{data.email}</p></div></div>}
            {(data as any).address && <div className="flex items-start gap-3 sm:col-span-2"><MapPin className="h-4 w-4 text-muted-foreground mt-0.5 flex-shrink-0" /><div><p className="text-xs text-muted-foreground uppercase tracking-wide font-medium">Address</p><p className="text-sm font-medium">{(data as any).address}</p></div></div>}
            {(data as any).dateOfBirth && <div className="flex items-start gap-3"><User className="h-4 w-4 text-muted-foreground mt-0.5 flex-shrink-0" /><div><p className="text-xs text-muted-foreground uppercase tracking-wide font-medium">Date of Birth</p><p className="text-sm font-medium">{new Date((data as any).dateOfBirth).toLocaleDateString("en-AU", { timeZone: getActiveTimeZone(), day: "numeric", month: "long", year: "numeric" })}</p></div></div>}
            {(data as any).emergencyContact && <div className="flex items-start gap-3"><AlertCircle className="h-4 w-4 text-muted-foreground mt-0.5 flex-shrink-0" /><div><p className="text-xs text-muted-foreground uppercase tracking-wide font-medium">Emergency Contact</p><p className="text-sm font-medium">{(data as any).emergencyContact}</p>{(data as any).emergencyPhone && <p className="text-sm text-muted-foreground">{(data as any).emergencyPhone}</p>}</div></div>}
            {data.xeroEmployeeId && <div className="flex items-start gap-3"><ShieldCheck className="h-4 w-4 text-muted-foreground mt-0.5 flex-shrink-0" /><div><p className="text-xs text-muted-foreground uppercase tracking-wide font-medium">Xero Employee ID</p><p className="text-sm font-medium font-mono">{data.xeroEmployeeId}</p></div></div>}
          </div>
          <div className="rounded-xl border border-violet-100 dark:border-violet-950/50 bg-violet-50/50 dark:bg-violet-950/50 p-3 flex items-center justify-between gap-3">
            <div className="flex items-start gap-2 min-w-0">
              <Smartphone className="h-4 w-4 text-violet-700 dark:text-violet-300 mt-0.5 flex-shrink-0" />
              <div>
                <p className="text-sm font-semibold text-violet-950 dark:text-violet-100">Groomigo mobile access</p>
                <p className="text-xs text-violet-800 dark:text-violet-300">{portalStatus === "approved" ? "Approved: this staff member can view assigned appointments and update workflow stages." : portalStatus === "awaiting_approval" ? "Account setup is complete and waiting for administrator approval." : portalStatus === "invited" ? "Invitation sent; waiting for the staff member to set up their account." : portalStatus === "revoked" ? "Portal access is currently revoked." : "Send a secure invitation for phone or iPad access."}</p>
              </div>
            </div>
            {portalStatus === "approved" ? <Button size="sm" variant="outline" className="gap-1.5 border-red-200 dark:border-red-900/50 bg-card text-red-700 dark:text-red-300 flex-shrink-0" disabled={revokePortalMutation.isPending} onClick={() => revokePortalMutation.mutate({ staffId })}><Ban className="h-3.5 w-3.5" /> Revoke</Button> : portalStatus === "revoked" && data.userId ? <Button size="sm" className="gap-1.5 flex-shrink-0" disabled={restorePortalMutation.isPending} onClick={() => restorePortalMutation.mutate({ staffId })}><CheckCircle2 className="h-3.5 w-3.5" /> Restore</Button> : portalStatus === "awaiting_approval" && latestInvitation ? <Button size="sm" className="gap-1.5 flex-shrink-0" disabled={approvePortalMutation.isPending} onClick={() => approvePortalMutation.mutate({ invitationId: latestInvitation.id })}><CheckCircle2 className="h-3.5 w-3.5" /> Approve</Button> : <Button size="sm" variant="outline" className="gap-1.5 border-violet-200 dark:border-violet-900/50 bg-card flex-shrink-0" onClick={() => { setPortalEmail(data.email ?? ""); setPortalOpen(true); }}><Send className="h-3.5 w-3.5" /> Invite</Button>}
          </div>
          {portalOpen && (
            <div className="rounded-xl border p-4 space-y-3 bg-card">
              <div className="flex items-center justify-between"><p className="font-semibold text-sm">Invite staff to Groomigo</p><button className="text-xs text-muted-foreground hover:text-foreground" onClick={() => setPortalOpen(false)}>Cancel</button></div>
              <div><Label>Staff email</Label><Input className="mt-1" type="email" value={portalEmail} onChange={e => setPortalEmail(e.target.value)} placeholder="staff@example.com" /></div>
              <p className="text-xs text-muted-foreground">Groomigo emails a secure seven-day acceptance link. The staff member creates their own password, then an administrator must approve access before they can sign in.</p>
              <Button className="w-full" disabled={invitePortalMutation.isPending || !portalEmail} onClick={() => invitePortalMutation.mutate({ staffId, email: portalEmail })}>{invitePortalMutation.isPending ? "Sending…" : "Send secure invitation"}</Button>
            </div>
          )}
          <section className="rounded-xl border border-border bg-muted/70 p-3">
            <button type="button" data-testid="staff-activity-toggle" aria-expanded={activityOpen} onClick={() => setActivityOpen(v => !v)} className="flex w-full items-center justify-between gap-3 text-left">
              <span><span className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground">Staff access activity</span><span className="mt-0.5 block text-[11px] text-muted-foreground">{accessHistory.length} recorded event{accessHistory.length === 1 ? "" : "s"}</span></span>
              <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${activityOpen ? "rotate-180" : ""}`} />
            </button>
            {activityOpen && <>
            <div className="mt-3 flex flex-wrap items-start justify-between gap-3"><p className="text-[11px] text-muted-foreground">Exact timestamped audit trail. Amber entries correspond to an active timing review in the selected dates.</p><Button type="button" size="sm" variant="outline" className="h-8 gap-1 border-border bg-card text-foreground hover:bg-muted" onClick={exportActivityCsv} disabled={filteredActivity.length === 0} title="Download the visible staff activity audit as CSV"><Download className="h-3.5 w-3.5" /> Export CSV</Button></div>
            {/* Two columns, not lg:grid-cols-4: lg is the WINDOW width, and this
                card is a narrow dialog, so four columns squeezed the dropdowns
                over each other. w-full on each trigger so it fills its cell. */}
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div><Label htmlFor={`activity-search-${staffId}`} className="text-[11px] text-muted-foreground">Search actions</Label><Input id={`activity-search-${staffId}`} className="mt-1 h-8 bg-card text-xs" value={activitySearch} onChange={event => setActivitySearch(event.target.value)} placeholder="Action, appointment or user" /></div>
              <div><Label className="text-[11px] text-muted-foreground">Action type</Label><Select value={activityType} onValueChange={setActivityType}><SelectTrigger className="mt-1 h-8 w-full bg-card text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All actions</SelectItem>{Object.entries(ACTIVITY_EVENT_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select></div>
              <div><Label className="text-[11px] text-muted-foreground">Timeframe</Label><Select value={activityScope} onValueChange={(value: "selected_dates" | "all_time") => setActivityScope(value)}><SelectTrigger className="mt-1 h-8 w-full bg-card text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="selected_dates">Selected dates above</SelectItem><SelectItem value="all_time">All recorded activity</SelectItem></SelectContent></Select></div>
              <div><Label className="text-[11px] text-muted-foreground">Sort</Label><Select value={activitySort} onValueChange={(value: "newest" | "oldest") => setActivitySort(value)}><SelectTrigger className="mt-1 h-8 w-full bg-card text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="newest">Newest first</SelectItem><SelectItem value="oldest">Oldest first</SelectItem></SelectContent></Select></div>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1"><p className="text-[11px] text-muted-foreground">Showing {filteredActivity.length} of {accessHistory.length} recorded event{accessHistory.length === 1 ? "" : "s"}.{!activityExpanded && filteredActivity.length > ACTIVITY_PREVIEW_COUNT && <> Showing the latest {ACTIVITY_PREVIEW_COUNT}.</>}</p>{filteredActivity.length > ACTIVITY_PREVIEW_COUNT && <button type="button" onClick={() => setActivityExpanded(v => !v)} className="text-[11px] font-semibold text-primary underline-offset-2 hover:underline">{activityExpanded ? "Show fewer" : `See all ${filteredActivity.length}`}</button>}{activityScope === "selected_dates" && <p className="text-[11px] text-muted-foreground">Using {timingRange.start} to {timingRange.end}</p>}</div>
            {filteredActivity.length > 0 ? <div className="mt-2 space-y-2">
              {(activityExpanded ? filteredActivity : filteredActivity.slice(0, ACTIVITY_PREVIEW_COUNT)).map((event: any) => {
                const timestamp = eventTimestamp(event);
                return <div key={event.id} className="rounded-lg border border-border bg-card/80 p-3 text-xs">
                  <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start"><div><div className="flex flex-wrap items-center gap-1.5"><p className="font-semibold text-foreground">{ACTIVITY_EVENT_LABELS[event.eventType] ?? event.eventType.replaceAll("_", " ")}</p></div>{event.note && <p className="mt-0.5 text-muted-foreground">{event.note}</p>}{(event.actorName || event.actorEmail) && <p className="mt-0.5 text-[11px] text-muted-foreground">Recorded by {event.actorName || event.actorEmail}</p>}</div><time className="shrink-0 text-right text-muted-foreground" dateTime={new Date(timestamp).toISOString()} title={`Audit timestamp: ${new Date(timestamp).toISOString()}`}>{formatAustralianAuditTimestamp(timestamp)}</time></div>
                </div>;
              })}
            </div> : <p className="mt-3 rounded-lg border border-dashed border-border bg-card/70 px-3 py-5 text-center text-sm text-muted-foreground">No staff activity matches these filters.</p>}
            </>}
          </section>
          {(data as any).notes && <div className="p-3 bg-muted/40 rounded-lg text-sm text-muted-foreground"><p className="text-xs font-semibold uppercase tracking-wide mb-1">Notes</p>{(data as any).notes}</div>}
          {!data.phone && !data.email && !(data as any).address && <p className="text-sm text-muted-foreground text-center py-4">No contact details on file. Click Edit to add them.</p>}
        </div>
      )}
    </div>
  );
}

export function StaffReviewProfile() {
  const params = useParams<{ staffId: string }>();
  const [, navigate] = useLocation();
  const staffId = Number(params.staffId);
  const reviewDate = new URLSearchParams(window.location.search).get("date");
  const initialTimingRange = reviewDate && /^\d{4}-\d{2}-\d{2}$/.test(reviewDate) ? makeTimingRange(7, reviewDate) : undefined;
  const isValidStaffId = Number.isInteger(staffId) && staffId > 0;

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-primary">Workflow timing review</p>
            <h1 className="mt-1 text-2xl font-bold">Team member performance</h1>
            <p className="mt-0.5 text-sm text-muted-foreground">Review one team member’s recorded timing exceptions and recommended actions.</p>
          </div>
          <Button variant="outline" onClick={() => navigate("/staff")} className="shrink-0 gap-1.5"><ArrowLeft className="h-4 w-4" /> Back to staff</Button>
        </div>
        {isValidStaffId ? <div className="rounded-2xl border bg-card p-4 shadow-sm sm:p-6"><StaffProfilePanel staffId={staffId} onClose={() => navigate("/staff")} initialTimingRange={initialTimingRange} /></div> : <div className="rounded-2xl border bg-card p-8 text-center"><p className="font-semibold">Team member not found</p><p className="mt-1 text-sm text-muted-foreground">Return to Staff and choose a valid team member.</p></div>}
      </div>
    </DashboardLayout>
  );
}


/**
 * Blocked-out time, from the Staff page.
 *
 * The same dialog the Calendar uses, so there is one set of rules for
 * what a blockout is. This view exists because leave is a staff-admin
 * thing as much as a calendar thing: you come here to say "I'm away these
 * dates", and you should not have to find the right week on a calendar to
 * do it.
 *
 * Runs are shown as runs. The table stores a row per day, so a fortnight
 * off is twelve rows; listing those would bury the one fact that matters.
 */
/** "Fri 26 Mar 2027" from a YYYY-MM-DD key, read as a calendar date. */
function formatDayKey(key: string): string {
  return new Date(`${key}T00:00:00Z`).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

function BlockoutControls() {
  /**
   * The salon's today, not UTC's.
   *
   * This used to be `new Date(y, m, d).toISOString().slice(0, 10)`, and
   * local midnight in Brisbane is 14:00 UTC the previous day — so on
   * 20 October it asked for leave from the 19th, and a groomer who came
   * back that morning was still listed as away. `e6a4662` again.
   */
  const todayKey = todayDateKey();
  // A year back as well as forward: the past half is the archive.
  const fromKey = addDaysToDateKey(todayKey, -365);
  const toKey = addDaysToDateKey(todayKey, 365);

  const { data: staffList } = trpc.staff.list.useQuery({});
  const { data: blockouts, refetch } = trpc.staff.listBlockouts.useQuery({
    dateFrom: fromKey,
    dateTo: toKey,
  });
  const [showArchive, setShowArchive] = useState(false);

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<BlockoutEditing | null>(null);
  const [closeOpen, setCloseOpen] = useState(false);
  const [closeFrom, setCloseFrom] = useState("");
  const [closeTo, setCloseTo] = useState("");
  const [closeReason, setCloseReason] = useState("Salon closed");
  /*
   * Days with dogs on them: the list, and the day they would move to,
   * shown before anything changes (fix desk 0171, shared/closureMoves.ts).
   */
  type ClosurePending = {
    startDate: string; endDate: string; reason: string;
    bookings: Array<{ id: number; petName: string | null; clientName: string; startLocal: string; staffName: string | null; workflowState: string }>;
    target: string | null; alreadyOnTarget: number;
  };
  const [closurePending, setClosurePending] = useState<ClosurePending | null>(null);
  const [planBusy, setPlanBusy] = useState(false);
  const blockoutUtils = trpc.useUtils();
  const startClose = async (startDate: string, endDate: string, reason: string) => {
    setPlanBusy(true);
    try {
      const plan = await blockoutUtils.staff.closurePlan.fetch({ startDate, endDate });
      if (plan.bookings.length === 0) {
        closeSalon.mutate({ startDate, endDate, reason });
        return;
      }
      setClosurePending({ startDate, endDate, reason, ...plan });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not check the diary");
    } finally {
      setPlanBusy(false);
    }
  };
  // Queensland public holidays on open days (Lauren, 27/11/2026, ticket 0096).
  const holidays = trpc.staff.publicHolidays.useQuery(undefined, { enabled: closeOpen });
  const [holidayBusy, setHolidayBusy] = useState(false);
  const closeHolidays = async (dates: string[]) => {
    setHolidayBusy(true);
    let closed = 0;
    for (const date of dates) {
      try {
        await closeSalon.mutateAsync({ startDate: date, endDate: date, reason: "Public holiday" });
        closed += 1;
      } catch { /* closeSalon's own toast says why; carry on with the rest */ }
    }
    setHolidayBusy(false);
    if (closed > 1) toast.success(`Closed ${closed} public holidays`);
    void holidays.refetch();
    void refetch();
  };
  const closeSalon = trpc.staff.closeSalon.useMutation({
    onSuccess: (r) => {
      const movedNote = r.moved && r.movedTo
        ? ` · ${r.moved} dog${r.moved === 1 ? "" : "s"} moved to ${formatDayKey(r.movedTo)}, clients not texted`
        : "";
      toast.success(
        `Salon closed for ${r.days} day${r.days === 1 ? "" : "s"}`,
        { description: `${r.created} blockouts across ${r.staff} staff${r.alreadyBlocked ? ` · ${r.alreadyBlocked} already blocked` : ""}${movedNote}` },
      );
      setClosurePending(null);
      setCloseFrom(""); setCloseTo("");
      void refetch();
      void holidays.refetch();
    },
    onError: (e) => toast.error(e.message),
  });

  const activeStaff = (staffList ?? []).filter(s => isActiveStaffValue(s.isActive));

  // Collapse the per-day rows back into the runs they were created as.
  const runs = (() => {
    const byKey = new Map<string, typeof blockouts>();
    for (const b of blockouts ?? []) {
      const key = (b as { groupId?: string | null }).groupId ?? `single:${b.id}`;
      const list = byKey.get(key) ?? [];
      list.push(b);
      byKey.set(key, list as typeof blockouts);
    }
    return Array.from(byKey.values())
      .map(list => {
        const sorted = [...(list ?? [])].sort((a, b) =>
          blockoutDateKey(a.blockoutDate).localeCompare(blockoutDateKey(b.blockoutDate)));
        const first = sorted[0];
        return {
          first,
          days: sorted.length,
          startDate: blockoutDateKey(first.blockoutDate),
          endDate: blockoutDateKey(sorted[sorted.length - 1].blockoutDate),
        };
      })
      .sort((a, b) => a.startDate.localeCompare(b.startDate));
  })();

  /**
   * Leave that has finished is history, not a notice.
   *
   * A run ending TODAY is still current — they are back tomorrow, and
   * removing it while they are still away would be worse than leaving
   * it. The rows are never deleted, so the archive is simply the same
   * data read the other way.
   */
  const currentRuns = runs.filter(r => !blockoutIsPast(r.endDate, todayKey));
  const pastRuns = runs
    .filter(r => blockoutIsPast(r.endDate, todayKey))
    .sort((a, b) => b.startDate.localeCompare(a.startDate));

  const pretty = (key: string) =>
    new Date(`${key}T00:00:00Z`).toLocaleDateString("en-AU", {
      timeZone: "UTC", weekday: "short", day: "numeric", month: "short",
    });

  return (
    <div className="rounded-xl border bg-card p-4 space-y-3">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-semibold flex items-center gap-2"><Ban className="h-4 w-4 text-red-500" /> Block out calendar</h2>
          <p className="text-sm text-muted-foreground mt-0.5">
            Annual leave, personal leave or any other time a groomer is away. Blocked days stop online
            bookings and client reschedules.
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          {/* Lauren, 30/10/2026: "Also need block out days fully for
              Xmas break and public holidays." A closure is every
              groomer away at once, which is what staff_blockouts
              already models — so bookings, the calendar, next
              available and the capacity dots all honour it without
              being taught anything new. */}
          <Button
            size="sm" variant="outline"
            className="shrink-0 gap-1.5"
            onClick={() => setCloseOpen(true)}
          >
            <Ban className="h-4 w-4" /> Close the salon
          </Button>
          <Button
            size="sm" variant="outline"
            className="shrink-0 gap-1.5 text-red-600 dark:text-red-400 border-red-200 dark:border-red-900/50 hover:bg-red-50 dark:hover:bg-red-950/40"
            onClick={() => { setEditing(null); setOpen(true); }}
          >
            <Plus className="h-4 w-4" /> Block out
          </Button>
        </div>
      </div>

      {closeOpen && (
        <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 dark:border-amber-900/50 dark:bg-amber-950/30">
          <p className="text-sm font-semibold">Close the salon</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Blocks every active groomer for these days — Christmas, a public holiday, a shutdown.
            If dogs are booked on those days you&rsquo;ll see them first, and can move them to the next open day.
          </p>
          {closurePending && (
            <div className="mt-3 rounded-md border border-amber-300 bg-background p-3" data-testid="closure-move-plan">
              <p className="text-sm font-semibold">
                {closurePending.bookings.length} dog{closurePending.bookings.length === 1 ? " is" : "s are"} booked on {closurePending.startDate === closurePending.endDate ? formatDayKey(closurePending.startDate) : `${formatDayKey(closurePending.startDate)} to ${formatDayKey(closurePending.endDate)}`}
              </p>
              <ul className="mt-2 max-h-56 divide-y overflow-auto rounded border text-sm">
                {closurePending.bookings.map(b => (
                  <li key={b.id} className="flex flex-wrap justify-between gap-2 px-2 py-1.5">
                    <span><span className="font-medium">{b.petName ?? "Dog"}</span><span className="text-muted-foreground"> · {b.clientName}</span></span>
                    <span className="text-muted-foreground">{formatDayKey(b.startLocal.slice(0, 10))} {b.startLocal.slice(11, 16)}{b.staffName ? ` · ${b.staffName}` : ""}</span>
                  </li>
                ))}
              </ul>
              {closurePending.bookings.some(b => b.workflowState !== "scheduled") ? (
                <p className="mt-2 text-xs text-destructive">A dog is already at the salon on one of these days, so they can&rsquo;t be closed.</p>
              ) : closurePending.target ? (
                <>
                  <p className="mt-2 text-xs text-muted-foreground">
                    They&rsquo;ll move to <span className="font-medium text-foreground">{formatDayKey(closurePending.target)}</span>, the next open day, at the same time with the same groomer
                    {closurePending.alreadyOnTarget > 0 ? `. ${closurePending.alreadyOnTarget} dog${closurePending.alreadyOnTarget === 1 ? " is" : "s are"} already booked that day` : ""}.
                    Clients are not texted, so let them know.
                  </p>
                  <div className="mt-2 flex gap-2">
                    <Button size="sm" disabled={closeSalon.isPending}
                      onClick={() => closeSalon.mutate({
                        startDate: closurePending.startDate, endDate: closurePending.endDate,
                        reason: closurePending.reason, moveBookedTo: closurePending.target ?? undefined,
                      })}>
                      {closeSalon.isPending ? "Moving…" : `Move ${closurePending.bookings.length === 1 ? "it" : "them"} and close`}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setClosurePending(null)}>Cancel</Button>
                  </div>
                </>
              ) : (
                <p className="mt-2 text-xs text-destructive">No open day found in the two months after, so move these by hand.</p>
              )}
            </div>
          )}
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <div>
              <Label htmlFor="close-from" className="text-xs">From</Label>
              <DateField id="close-from" className="mt-1 h-9" value={closeFrom}
                onChange={next => setCloseFrom(next)} />
            </div>
            <div>
              <Label htmlFor="close-to" className="text-xs">To</Label>
              <DateField id="close-to" className="mt-1 h-9" value={closeTo}
                onChange={next => setCloseTo(next)} />
            </div>
            <div className="min-w-[160px]">
              <Label htmlFor="close-why" className="text-xs">Reason</Label>
              <select id="close-why" value={closeReason} onChange={(e) => setCloseReason(e.target.value)}
                className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm">
                <option>Salon closed</option>
                <option>Public holiday</option>
              </select>
            </div>
            <Button size="sm" disabled={!closeFrom || closeSalon.isPending || planBusy}
              onClick={() => void startClose(closeFrom, closeTo || closeFrom, closeReason)}>
              {closeSalon.isPending ? "Closing…" : planBusy ? "Checking…" : "Close these days"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setCloseOpen(false)}>Cancel</Button>
          </div>

          <div className="mt-4 border-t border-amber-200 pt-3 dark:border-amber-900/50" data-testid="qld-public-holidays">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold">Queensland public holidays</p>
              {(() => {
                const ready = (holidays.data ?? []).filter(h => !h.closed && h.dogsBooked === 0 && !h.brisbaneOnly);
                return ready.length > 1 ? (
                  <Button size="sm" variant="outline" disabled={holidayBusy} onClick={() => void closeHolidays(ready.map(h => h.date))}>
                    Close all {ready.length}
                  </Button>
                ) : null;
              })()}
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              The next 13 months, only those on a day the salon would open. Worked out each year, so nothing to keep up to date.
            </p>
            {holidays.isLoading ? (
              <p className="mt-2 text-xs text-muted-foreground">Loading…</p>
            ) : (holidays.data ?? []).length === 0 ? (
              <p className="mt-2 text-xs text-muted-foreground">None coming up on an open day.</p>
            ) : (
              <ul className="mt-2 divide-y rounded-md border bg-background">
                {(holidays.data ?? []).map(h => (
                  <li key={h.date} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                    <span>
                      <span className="font-medium">{new Date(`${h.date}T00:00:00Z`).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}</span>
                      <span className="text-muted-foreground"> · {h.name}{h.brisbaneOnly ? " (Brisbane area)" : ""}</span>
                    </span>
                    {h.closed ? (
                      <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">Closed</span>
                    ) : h.dogsBooked > 0 ? (
                      <span className="flex items-center gap-2">
                        <span className="text-xs text-amber-700 dark:text-amber-400">{h.dogsBooked} dog{h.dogsBooked === 1 ? "" : "s"} booked</span>
                        <Button size="sm" variant="outline" className="h-7" disabled={holidayBusy || planBusy || closeSalon.isPending} onClick={() => void startClose(h.date, h.date, "Public holiday")}>
                          Close…
                        </Button>
                      </span>
                    ) : (
                      <Button size="sm" variant="outline" className="h-7" disabled={holidayBusy || closeSalon.isPending} onClick={() => void closeHolidays([h.date])}>
                        Close
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {currentRuns.length === 0 ? (
        <p className="text-sm text-muted-foreground py-2">Nobody is away at the moment.</p>
      ) : (
        <div className="divide-y rounded-lg border">
          {currentRuns.map(({ first, days, startDate, endDate }) => (
            <button
              key={first.id}
              className="flex w-full items-center gap-3 p-2.5 text-left hover:bg-muted/50"
              onClick={() => {
                setEditing({
                  id: first.id,
                  staffId: first.staffId,
                  startDate, endDate,
                  isFullDay: first.isFullDay,
                  startTime: first.startTime,
                  endTime: first.endTime,
                  reason: first.reason,
                  groupId: (first as { groupId?: string | null }).groupId ?? null,
                });
                setOpen(true);
              }}
            >
              <StaffAvatar photoUrl={(first as { staffPhotoUrl?: string | null }).staffPhotoUrl} name={first.staffName ?? "?"} colourHex={first.staffColour} className="h-8 w-8" />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium truncate">{first.staffName ?? "Unknown"}</div>
                <div className="text-xs text-muted-foreground">
                  {startDate === endDate ? pretty(startDate) : `${pretty(startDate)} — ${pretty(endDate)}`}
                  {days > 1 && ` · ${days} days`}
                  {!first.isFullDay && first.startTime && ` · ${first.startTime}–${first.endTime}`}
                </div>
              </div>
              <span className="shrink-0 rounded border border-red-200 bg-red-50 px-1.5 py-0.5 text-[11px] font-medium text-red-600 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-400">
                {first.reason || "Blocked"}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Leave that has finished. Kept, not deleted — who was away and
          when is worth being able to answer later — but folded away,
          because a notice that someone is off is only a notice while
          they are off. */}
      {pastRuns.length > 0 && (
        <div className="pt-1">
          <button
            type="button"
            onClick={() => setShowArchive(v => !v)}
            className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            {showArchive ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            Previous leave ({pastRuns.length})
          </button>
          {showArchive && (
            <div className="mt-2 divide-y rounded-lg border bg-muted/20">
              {pastRuns.map(({ first, days, startDate, endDate }) => (
                <div key={first.id} className="flex items-center gap-3 p-2.5 opacity-70">
                  <StaffAvatar photoUrl={(first as { staffPhotoUrl?: string | null }).staffPhotoUrl} name={first.staffName ?? "?"} colourHex={first.staffColour} className="h-7 w-7" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm">{first.staffName ?? "Unknown"}</div>
                    <div className="text-xs text-muted-foreground">
                      {startDate === endDate ? pretty(startDate) : `${pretty(startDate)} — ${pretty(endDate)}`}
                      {days > 1 && ` · ${days} days`}
                    </div>
                  </div>
                  <span className="shrink-0 rounded border bg-card px-1.5 py-0.5 text-[11px] text-muted-foreground">
                    {first.reason || "Blocked"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <BlockoutDialog
        open={open}
        onOpenChange={(o) => { setOpen(o); if (!o) setEditing(null); }}
        staff={activeStaff.map(s => ({ id: s.id, name: s.name, colourHex: s.colourHex, photoUrl: (s as { photoUrl?: string | null }).photoUrl }))}
        editing={editing}
        onSaved={() => { void refetch(); }}
      />
    </div>
  );
}

export default function Staff() {
  const utils = trpc.useUtils();
  const { data: staffList, isLoading } = trpc.staff.list.useQuery({});
  const { data: me } = trpc.auth.me.useQuery();
  const ownerView = canAdministerStaff(me ?? null);
  const [rightsFor, setRightsFor] = useState<StaffRightsTarget | null>(null);
  const rightsUtils = trpc.useUtils();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  /**
   * Which section is showing. Not in the URL: the page is reached from the
   * sidebar rather than linked to, and a tab that survives a reload would
   * leave somebody staring at the booking limits when they wanted the team.
   */
  const [section, setSection] = useState("team");
  const [form, setForm] = useState({ name: "", email: "", phone: "", role: "groomer", colourHex: "#6366f1" });

  const closeStaffProfile = () => {
    setSelectedId(null);
  };

  const createMutation = trpc.staff.create.useMutation({
    onSuccess: () => {
      toast.success("Staff member added");
      utils.staff.list.invalidate();
      setAddOpen(false);
      setForm({ name: "", email: "", phone: "", role: "groomer", colourHex: "#6366f1" });
    },
    onError: (e) => toast.error(e.message),
  });
  /**
   * Revoke from the card.
   *
   * The profile page has had this for a while; the card had only "Send
   * invite", and only ever showed it because staff.list did not return
   * portalStatus — so every card claimed the person had never been
   * invited. Taking someone's access away should not need two clicks to
   * reach when granting it needs none.
   */
  const cardRevokeMutation = trpc.staff.revokePortalAccess.useMutation({
    onSuccess: () => {
      toast.success("Access revoked");
      utils.staff.list.invalidate();
      utils.staff.listPortalInvitations.invalidate({});
    },
    onError: (e) => toast.error(e.message),
  });

  const quickInviteMutation = trpc.staff.invitePortalAccount.useMutation({
    onSuccess: (result) => {
      toast.success(result.emailSent ? `Invitation emailed to ${result.email}` : `Invitation prepared for ${result.email}. Email delivery needs attention.`);
      utils.staff.list.invalidate();
      utils.staff.listPortalInvitations.invalidate({});
    },
    onError: (e) => toast.error(e.message),
  });

  // Old migrated records may omit isActive in an outdated cached response.
  // Only an explicit false/zero value means a staff member is inactive.
  const activeStaff = staffList?.filter(s => isActiveStaffValue(s.isActive)) ?? [];
  const inactiveStaff = staffList?.filter(s => !isActiveStaffValue(s.isActive)) ?? [];

  return (
    <DashboardLayout>
      <div className="space-y-6 max-w-5xl">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2"><UserCog className="h-6 w-6 text-primary" /> Staff</h1>
            <p className="text-sm text-muted-foreground mt-0.5">{activeStaff.length} active team members</p>
          </div>
          <Button onClick={() => setAddOpen(true)} className="gap-1.5"><Plus className="h-4 w-4" /> Add Staff Member</Button>
        </div>

        {/* Andy, 28/10/2026: "Give a different layout for this so it's not
            a single page scroll. Separate them into different sections."
            Four unrelated jobs were stacked down one page — the team, the
            revenue targets, the online booking limits and the block-out
            calendar — so reaching the roster meant scrolling past two
            settings panels that are touched once a month.

            The team is the default tab: it is what the page is named after
            and the only part most staff open it for. */}
        <Tabs value={section} onValueChange={setSection}>
          {/* Tabs are an inline-flex row: on a phone they ran past the right
              edge and took the page with them. Scroll instead. */}
          <TabsList className="max-w-full justify-start overflow-x-auto">
            <TabsTrigger value="team">Team</TabsTrigger>
            {/* Owner-only. The server refuses the data to anyone else; not
                rendering the tab means nobody has to see a permission error
                to learn the figures exist. */}
            {ownerView && <TabsTrigger value="targets">Revenue targets</TabsTrigger>}
            <TabsTrigger value="booking">Online booking</TabsTrigger>
            <TabsTrigger value="blockout">Block out</TabsTrigger>
          </TabsList>

        {ownerView && (
          <TabsContent value="targets" className="mt-4">
            <RevenueTargets />
          </TabsContent>
        )}

        <TabsContent value="booking" className="mt-4">
          <OnlineBookingControls />
          <div className="mt-6"><NewClientClosedDatesCard /></div>
          <div className="mt-6"><StaffOnlineBookingCards /></div>
        </TabsContent>

        <TabsContent value="blockout" className="mt-4">
          <BlockoutControls />
        </TabsContent>

        <TabsContent value="team" className="mt-4 space-y-6">
        {isLoading && <div className="flex justify-center py-16"><div className="animate-spin rounded-full h-8 w-8 border-2 border-primary border-t-transparent" /></div>}

        {activeStaff.length > 0 && (
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground mb-3">Active</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {activeStaff.map(s => {
                const portalStatus = (s as any).portalStatus ?? "not_invited";
                /**
                 * Someone with a login who was never invited DOES have
                 * access — they predate the invite flow, as the owner's own
                 * account does. Calling that "Uninvited" is the opposite of
                 * true, and offering to invite them is noise.
                 */
                const hasLoginWithoutInvite = portalStatus === "not_invited" && Boolean(s.userId);
                const status = hasLoginWithoutInvite
                  ? { label: "Has login", className: PORTAL_STATUS_META.approved.className }
                  : portalStatusMeta(portalStatus);
                /**
                 * Resending is as valid as a first send, so this asks only
                 * whether there is an address to send to. Tying it to
                 * "not_invited" meant an invited person with a perfectly
                 * good email was offered "Add email" instead of a resend.
                 */
                const canQuickInvite = Boolean(s.email);
                return <div key={s.id} role="button" tabIndex={0} onClick={() => setSelectedId(s.id)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedId(s.id); } }}
                  className="text-left bg-card border rounded-2xl p-4 hover:border-primary/40 hover:shadow-md transition-all group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50">
                  <div className="flex items-start gap-3">
                    {/* Was a hand-rolled initials circle, so an uploaded photo
                        never appeared here - only inside the edit dialog, which
                        is the one place StaffAvatar was already used. */}
                    <StaffAvatar
                      photoUrl={(s as { photoUrl?: string | null }).photoUrl}
                      name={s.name}
                      colourHex={s.colourHex}
                      className="h-12 w-12 text-lg flex-shrink-0 transition-transform group-hover:scale-105"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold truncate">{s.name}</p>
                      <div className="mt-0.5 flex flex-wrap gap-1">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${ROLE_COLOURS[s.role] ?? ROLE_COLOURS.groomer}`}>{ROLE_LABELS[s.role] ?? s.role}</span>
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${status.className}`}>{status.label}</span>
                      </div>
                    </div>
                  </div>
                  {s.email && <p className="text-xs text-muted-foreground mt-2 truncate flex items-center gap-1"><Mail className="h-3 w-3 flex-shrink-0" />{s.email}</p>}
                  {s.phone && <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1"><Phone className="h-3 w-3 flex-shrink-0" />{s.phone}</p>}
                  {/* Admin rights, at a glance and one click to change.
                      Only the owner sees it; the server enforces it too. */}
                  {ownerView && (
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); setRightsFor({ id: s.id, name: s.name, userId: (s as any).userId ?? null, isAdmin: (s as any).isAdmin ?? false, adminSections: (s as any).adminSections }); }}
                      className="mt-2 block w-full rounded-lg border bg-muted/40 px-2 py-1.5 text-left transition-colors hover:border-primary/40"
                      title={describeGrant({ isAdmin: (s as any).isAdmin, adminSections: (s as any).adminSections })}
                    >
                      {(() => {
                        // The whole grant, not a truncated sentence. Checking
                        // who can change pricing used to mean opening the
                        // dialog for each person in turn.
                        const grant = summariseGrant({ isAdmin: (s as any).isAdmin, adminSections: (s as any).adminSections });
                        return (
                          <>
                            <span className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                              {grant.isAdmin
                                ? <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                                : <ShieldOff className="h-3.5 w-3.5 shrink-0" />}
                              <span className="truncate">{grant.headline}</span>
                            </span>
                            {grant.missingLabels.length > 0 && grant.missingLabels.length <= NAME_THE_GAP_UP_TO && (
                              <span className="mt-1 block text-[10px] text-muted-foreground">
                                Not {grant.missingLabels.join(" or ")}
                              </span>
                            )}
                            {grant.labels.length > 0 && (
                              <span className="mt-1.5 flex flex-wrap gap-1">
                                {grant.labels.map(label => (
                                  <span
                                    key={label}
                                    className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium leading-tight text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200"
                                  >
                                    {label}
                                  </span>
                                ))}
                              </span>
                            )}
                          </>
                        );
                      })()}
                    </button>
                  )}
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <p className="text-xs text-primary/60 font-medium group-hover:text-primary transition-colors">View profile →</p>
                    {/* One action, matching where they actually are.
                        Invited but not accepted gets Resend; accepted gets
                        Revoke; waiting on an administrator gets Approve.
                        The status chip beside the name says which. */}
                    {portalStatus === "approved" ? (
                      <Button size="sm" variant="outline"
                        className="h-8 gap-1.5 border-red-200 text-red-700 dark:border-red-900/50 dark:text-red-300"
                        disabled={cardRevokeMutation.isPending}
                        onClick={(event) => { event.stopPropagation(); cardRevokeMutation.mutate({ staffId: s.id }); }}>
                        <Ban className="h-3.5 w-3.5" /> Revoke
                      </Button>
                    ) : portalStatus === "awaiting_approval" ? (
                      <Button size="sm" className="h-8 gap-1.5"
                        onClick={(event) => { event.stopPropagation(); setSelectedId(s.id); }}>
                        <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                      </Button>
                    ) : portalStatus === "revoked" ? (
                      <Button size="sm" variant="outline" className="h-8 gap-1.5"
                        onClick={(event) => { event.stopPropagation(); setSelectedId(s.id); }}>
                        <CheckCircle2 className="h-3.5 w-3.5" /> Restore
                      </Button>
                    ) : hasLoginWithoutInvite ? null : (
                      <Button size="sm" variant={canQuickInvite ? "outline" : "secondary"} className="h-8 gap-1.5"
                        disabled={quickInviteMutation.isPending && canQuickInvite}
                        onClick={(event) => { event.stopPropagation(); if (canQuickInvite) quickInviteMutation.mutate({ staffId: s.id, email: s.email! }); else setSelectedId(s.id); }}>
                        <Send className="h-3.5 w-3.5" />
                        {!canQuickInvite ? "Add email" : portalStatus === "invited" ? "Resend invite" : "Send invite"}
                      </Button>
                    )}
                  </div>
                </div>;
              })}
            </div>
          </div>
        )}

        {inactiveStaff.length > 0 && (
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground mb-3">Inactive / Former</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {inactiveStaff.map(s => (
                <button key={s.id} onClick={() => setSelectedId(s.id)}
                  className="text-left bg-card border rounded-2xl p-4 opacity-60 hover:opacity-90 hover:border-primary/30 transition-all">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-full flex items-center justify-center text-white font-bold flex-shrink-0 grayscale" style={{ background: s.colourHex }}>
                      {s.name.split(" ").map((n: string) => n[0]).join("").toUpperCase().slice(0, 2)}
                    </div>
                    <div><p className="font-medium text-sm truncate">{s.name}</p><p className="text-xs text-muted-foreground">{ROLE_LABELS[s.role] ?? s.role}</p></div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        </TabsContent>
        </Tabs>

        <Dialog open={selectedId !== null} onOpenChange={open => { if (!open) closeStaffProfile(); }}>
          <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
            {selectedId !== null && <StaffProfilePanel staffId={selectedId} onClose={closeStaffProfile} showClose={false} />}
          </DialogContent>
        </Dialog>

        <Dialog open={addOpen} onOpenChange={setAddOpen}>
          <DialogContent className="max-w-sm">
            <DialogHeader><DialogTitle>Add Staff Member</DialogTitle></DialogHeader>
            <div className="space-y-3 py-2">
              <div><Label>Full Name *</Label><Input className="mt-1" value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} placeholder="e.g. Sarah Jones" /></div>
              <div><Label>Email</Label><Input className="mt-1" type="email" value={form.email} onChange={e => setForm(p => ({ ...p, email: e.target.value }))} /></div>
              <div><Label>Phone</Label><Input className="mt-1" value={form.phone} onChange={e => setForm(p => ({ ...p, phone: e.target.value }))} /></div>
              <div><Label>Role</Label>
                <Select value={form.role} onValueChange={v => setForm(p => ({ ...p, role: v }))}>
                  <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>{Object.entries(ROLE_LABELS).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
                </Select>
                <p className="mt-1 text-xs text-muted-foreground">Bathers and groomers have the same approved operational access to appointment details and Workflow. Administration, payments, memberships, analytics and settings remain restricted.</p>
              </div>
              <div><Label>Colour</Label><div className="flex items-center gap-2 mt-1"><input type="color" value={form.colourHex} onChange={e => setForm(p => ({ ...p, colourHex: e.target.value }))} className="h-9 w-16 rounded border cursor-pointer" /><span className="text-sm text-muted-foreground">{form.colourHex}</span></div></div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
              <Button onClick={() => {
                if (!form.name.trim()) { toast.error("Name is required"); return; }
                createMutation.mutate({ name: form.name, email: form.email || undefined, phone: form.phone || undefined, role: form.role as any, colourHex: form.colourHex });
              }} disabled={createMutation.isPending}>
                {createMutation.isPending ? "Adding..." : "Add Staff Member"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
      <StaffAdminRightsDialog
        member={rightsFor}
        onOpenChange={(open) => { if (!open) setRightsFor(null); }}
        onChanged={() => { rightsUtils.staff.list.invalidate(); rightsUtils.staff.listOperational.invalidate(); }}
      />

    </DashboardLayout>
  );
}
