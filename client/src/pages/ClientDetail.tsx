import { clientVisitDates, BRISBANE_TIME_ZONE } from "@shared/clientVisitDates";
import { PinnedClientNotes } from "@/components/PinnedClientNotes";
import { correctedCreditAmount } from "@shared/storeCreditCorrection";
import { NewPortalMessageDialog } from "@/components/NewPortalMessageDialog";
import { importedNotesForClient } from "@shared/groomerNoteArchive";
import { LateFeeOption, useLateCancelFee } from "@/components/LateCancelFee";
import { isLateCancellation } from "@shared/lateCancellation";
import { TextClientLink } from "@/components/TextClientLink";
import { describeDeclineHistory } from "@shared/declineHistory";
import { usualGroomerChangeQuestion } from "@shared/usualGroomerChange";
import { portalSetupAddress, type PortalAccountStatus } from "@shared/portalSetupLink";
import { cleanClientName } from "@shared/clientName";
import { canCancelFromClientPage } from "@shared/cancelFromClientPage";
import { calendarAppointmentHref } from "@shared/calendarDeepLink";
import { bookingCompanions } from "@shared/bookingCompanions";
import { MembershipActions } from "@/pages/Memberships";
import { PrepaidCreditBanner } from "@/components/PrepaidCreditBanner";
import { formatPrepaidCents, isPrepaidMembership, prepaidGroomValueCents } from "@shared/prepaidMembership";
import { nextBillingLine } from "@shared/membershipPause";
import { brisbaneDateKey } from "@shared/localDateTime";
import { ClientBookingsCalendar } from "@/components/ClientBookingsCalendar";
import { VipMark } from "@/components/VipMark";
import { MemberTierBanner, MemberTierLadder, MemberTierPill } from "@/components/MemberTierCard";
import { clientMemberTier, groomCountLabel } from "@shared/memberTierCard";
import { memberTagNote, showsMemberTag, type MemberTagNote } from "@shared/memberTag";
import DashboardLayout from "@/components/DashboardLayout";
import { BookingWarnings } from "@/components/BookingWarnings";
import { presenceKey } from "@shared/presence";
import { usePresence } from "@/hooks/usePresence";
import { AddKnownClientToWaitlist, EditWaitlistEntry } from "@/components/WaitlistEntryFields";
import { PresenceIndicator } from "@/components/PresenceIndicator";
import { PetNoteArchive } from "@/components/PetNoteArchive";
import { MoegoBadge } from "@/components/MoegoBadge";
import { BookingRequestActions } from "@/components/BookingRequestActions";
import { isOpenBookingRequest } from "@shared/bookingRequests";
import { PetCodePicker } from "@/components/PetCodePicker";
import { PassingReviewDialog } from "@/components/PassingReviewDialog";
import { dogColourLabel } from "@shared/dogColour";
import { PetEditorDialog, type EditablePet } from "@/components/PetEditorDialog";
import type { PassingReview } from "@shared/petPassingReview";
import { describeCancelledBookings } from "@shared/petPassingBookings";
import { companionsOf, joinNames } from "@shared/familyBookingRows";
import { billedTogetherWith, familyBillingOffer, formatCents, groupPayments, isSetupRow, paymentMergeOffer, paymentStatusLabel } from "@shared/familyBilling";
import {
  membershipBillingState, BILLING_STATE_LABEL, billingStateHint, needsAttention,
  suspendedForPayment,
} from "@shared/membershipBillingState";
import { canAdministerStaff } from "@shared/staffAdministrators";
import { shouldActOnSignal } from "@shared/openOnSignal";
import { parsePetCodes } from "@shared/petCodes";
import { membershipsByCoveredPet } from "@shared/membershipCoveredPets";
import { parseClientTags, clientTagTone } from "@shared/clientTags";
import { describePetCode, petCodeMeaning } from "@shared/petCodeMeanings";
import { canChargeOffSession } from "@shared/stripeBilling";
import { AddMembershipButton, CombinePaymentsPanel, FamilyBillingPanel, SendCardLinkButton } from "@/components/client-record/MembershipActions";
import {
  SIZE_BAND_IDS, sizeBandLabel, SIZE_BAND_SOURCE_LABELS,
  type DogSizeBand, type SizeBandSource,
} from "@shared/dogSizeBand";
import { StripeCardPanel } from "@/components/StripeCardPanel";
import { BookingPetPricing, type StagedAddOn } from "@/components/BookingPetPricing";
import { PetAvatar } from "@/components/PetAvatar";
import { SizeChangePriceDialog } from "@/components/SizeChangePriceDialog";
import { trpc } from "@/lib/trpc";
import { PetWeightHistoryPanel } from "@/components/PetWeightHistoryPanel";
import { useParams } from "wouter";
import { useLocation } from "wouter";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageNumbers } from "@/components/PageNumbers";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { portalAccessSummary } from "@shared/portalAccessSummary";
import { moveAsksAboutText } from "@shared/moveTextQuestion";
import { MoveTextQuestion } from "@/components/MoveTextQuestion";
import { ClientMetrics, ClientNotesPanel, ClientReviewsPanel, ClientWaitlistPanel } from "@/components/client-record/ClientOverview";
import { TextUpcomingDatesButton } from "@/components/TextUpcomingDatesButton";
import { AppointmentAddOns } from "@/components/AppointmentAddOns";
import { ClientAgreementsPanel } from "@/components/client-record/ClientAgreements";
import { ClientPackagesPanel, PetPaperworkPanel } from "@/components/client-record/ClientPackages";
import { describeCancelAll, describeCancelAllResult } from "@shared/cancelAllUpcoming";
import { bookingBucket, countBookingBuckets, sortBookingsForBucket, BOOKING_BUCKETS, BOOKING_BUCKET_LABELS, type BookingBucket } from "@shared/bookingBuckets";
import { ClientPetsAside } from "@/components/client-record/ClientPetsAside";
import { Separator } from "@/components/ui/separator";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { brisbaneLocalInputValue, parseBrisbaneLocalDateTime } from "@shared/localDateTime";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  CLIENT_STATUS_COPY, SETTABLE_CLIENT_STATUSES, isSettableClientStatus,
} from "@shared/clientStatus";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/DateField";
import { DateTimeField } from "@/components/DateTimeField";
import { Label } from "@/components/ui/label";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  CalendarDays,
  ChevronDown,
  ClipboardList,
  Clock,
  Copy,
  CreditCard,
  Dog,
  DollarSign,
  ImagePlus,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UserRoundPlus,
  X,
} from "lucide-react";
import { Link2, Link2Off, Search, LayoutDashboard, Star, FileSignature, PackageOpen, Syringe, MessageSquare, MessageCircle, ShieldCheck as ShieldCheckIcon } from "lucide-react";
import { Link } from "wouter";
import { useState, useEffect, useRef, useCallback } from "react";
import { toast } from "sonner";
import { Archive, HeartCrack, History, Replace, Unlink } from "lucide-react";
import { isPetArchived, isPetCurrent } from "@shared/petArchive";
import { ArchivedPetsSection } from "@/components/client-record/ArchivedPetsSection";
import { getDepartedMembershipBillingImpact, getReplacementWeightBand, isEligibleMembershipReplacement, replacementEligibilityMessage } from "@shared/departedPetMembership";
import { resolveAppointmentMembershipCoverage } from "@shared/appointmentMembershipCoverage";
import { getActiveTimeZone } from "@/lib/timezone";
import { BreedInput } from "@/components/BreedInput";

import { resolveBookingEnd, isDaycareService, DEFAULT_DAYCARE_END } from "@shared/bookingEnd";
const SERVICE_LABELS: Record<string, string> = {
  classic_groom: "Classic Groom", styled_groom: "Styled Groom",
  bath_only: "Bath", fft: "FFT (Face, Feet & Hygiene Tidy)", nail_trim: "Nail Trim",
  daycare: "Daycare", deshed: "De-shed", other: "Other",
};

const SERVICE_COLOUR: Record<string, string> = {
  classic_groom: "#22c55e", styled_groom: "#22c55e",
  bath_only: "#3b82f6", fft: "#ec4899", nail_trim: "#a78bfa",
  daycare: "#f59e0b", deshed: "#f97316", other: "#94a3b8",
};

const TIER_COLOURS: Record<string, { bg: string; text: string; border: string }> = {
  diamond: { bg: "bg-violet-50 dark:bg-violet-950/40", text: "text-violet-800 dark:text-violet-300", border: "border-violet-200 dark:border-violet-900/50" },
  platinum: { bg: "bg-muted", text: "text-foreground", border: "border-border" },
  gold:     { bg: "bg-amber-50 dark:bg-amber-950/40", text: "text-amber-800 dark:text-amber-300", border: "border-amber-200 dark:border-amber-900/50" },
  silver:   { bg: "bg-muted", text: "text-foreground", border: "border-border" },
  bronze:   { bg: "bg-amber-50 dark:bg-amber-950/40", text: "text-amber-800 dark:text-amber-300", border: "border-amber-200 dark:border-amber-900/50" },
};

const TIER_ICONS: Record<string, string> = {
  diamond: "💎", platinum: "🥈", gold: "🥇", silver: "🪙", bronze: "🏅",
};

/**
 * A dog's membership pill. With `onOpen` it is a button that takes staff to
 * that membership on the Memberships tab, where it can be paused, billed or
 * stopped (Andy, 25/11/2026: "Make the membership of any dog clickable to
 * take them to the membership screen so we can pause, stop payments etc.").
 */
function MembershipBadge({ tier, name, note, onOpen }: { tier: string; name: string; note: MemberTagNote; onOpen?: () => void }) {
  const colours = TIER_COLOURS[tier] ?? TIER_COLOURS.bronze;
  const icon = TIER_ICONS[tier] ?? "🏅";
  // `max-w-full` + a truncating name keeps the pill on one line and inside
  // its container: tier names run to "Gold VIP Styled - Giant (36-80 kg)",
  // which overflowed every row it was put in. The full text stays on hover.
  const className = `inline-flex max-w-full items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${colours.bg} ${colours.text} ${colours.border}`;
  const content = (
    <>
      <span aria-hidden="true">{icon}</span>
      <span className="truncate">{name}</span>
      {note && (
        <span className={note.tone === "warning"
          ? "shrink-0 rounded-full bg-red-600 px-1.5 text-[10px] font-bold uppercase tracking-wide text-white"
          : "shrink-0 opacity-60"}>
          {note.tone === "warning" ? note.label : `(${note.label})`}
        </span>
      )}
    </>
  );
  if (!onOpen) return <span title={name} className={className}>{content}</span>;
  return (
    <button
      type="button"
      title={`${name}: open membership`}
      aria-label={`Open ${name} membership`}
      onClick={(event) => { event.stopPropagation(); onOpen(); }}
      className={`${className} cursor-pointer hover:ring-2 hover:ring-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary`}
    >
      {content}
    </button>
  );
}

// Sub-component to show linked family pets (uses its own query per pet)
function FamilyLinkedPets({ petId }: { petId: number }) {
  const { data: familyPets } = trpc.family.getFamily.useQuery({ petId });
  if (!familyPets || familyPets.length <= 1) return null;
  const others = familyPets.filter(p => p.id !== petId);
  if (others.length === 0) return null;
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {others.map(p => (
        <Link key={p.id} href={`/clients/${p.clientId}`}>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-900/50 hover:bg-violet-100 dark:hover:bg-violet-950/50 cursor-pointer transition-colors">
            <Link2 className="h-2.5 w-2.5" />
            {p.name}
          </span>
        </Link>
      ))}
    </div>
  );
}

function AlertBadge({ level, warnings }: { level: string; warnings?: string | null }) {
  if (level === "danger") return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 dark:bg-red-950/50 text-red-800 dark:text-red-300 border border-red-200 dark:border-red-900/50" title={warnings ?? ""}>
      <AlertTriangle className="h-3 w-3" /> DANGER {warnings ? `— ${warnings}` : ""}
    </span>
  );
  if (level === "caution") return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-900/50" title={warnings ?? ""}>
      <AlertTriangle className="h-3 w-3" /> CAUTION {warnings ? `— ${warnings}` : ""}
    </span>
  );
  return null;
}

function ClientProfileSkeleton() {
  return (
    <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="Loading client profile" data-testid="client-profile-skeleton">
      <div className="flex items-center justify-between"><div className="h-8 w-32 rounded-md bg-muted" /><div className="h-9 w-40 rounded-md bg-muted" /></div>
      <div className="rounded-2xl border bg-card p-6"><div className="flex gap-5"><div className="h-16 w-16 rounded-full bg-muted" /><div className="flex-1 space-y-3"><div className="h-7 w-52 rounded bg-muted" /><div className="h-4 w-80 max-w-full rounded bg-muted" /><div className="h-4 w-60 max-w-full rounded bg-muted" /></div></div></div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{Array.from({ length: 4 }).map((_, index) => <div key={index} className="h-20 rounded-xl border bg-card" />)}</div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 3 }).map((_, index) => <div key={index} className="h-48 rounded-xl border bg-card" />)}</div>
    </div>
  );
}

function StoreCreditCard({ clientId, externalOpenSignal }: { clientId: number; externalOpenSignal?: number }) {
  const [addOpen, setAddOpen] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<"cash" | "bank_transfer" | "card" | "other">("bank_transfer");
  const [note, setNote] = useState("");
  /* Correcting a credit that was typed wrong (Andy, 01/12/2026). */
  const [editing, setEditing] = useState<{ id: number; current: number } | null>(null);
  const [editAmount, setEditAmount] = useState("");
  const [editReason, setEditReason] = useState("");

  // Lets the "Add Store Credit" item in the top Quick Actions dropdown open
  // this same dialog without needing its own separate implementation —
  // bumping externalOpenSignal triggers it.
  //
  // Only on a CHANGE. The old version opened whenever the signal was not
  // undefined, and the parent always passes a number, so the very first
  // run — on mount — matched. Opening the Payments tab mounts this card,
  // so the dialog appeared every time anyone looked at a client's
  // payments, with nobody having asked for it.
  //
  // Comparing against the mounted value rather than testing for 0 means a
  // parent that starts the counter anywhere cannot bring this back.
  const lastOpenSignal = useRef(externalOpenSignal);
  useEffect(() => {
    if (!shouldActOnSignal(externalOpenSignal, lastOpenSignal.current)) return;
    lastOpenSignal.current = externalOpenSignal;
    setAddOpen(true);
  }, [externalOpenSignal]);

  const utils = trpc.useUtils();
  const { data: balanceData } = trpc.storeCredit.getBalance.useQuery({ clientId });
  const { data: history } = trpc.storeCredit.getHistory.useQuery({ clientId }, { enabled: showHistory });
  const balance = Number(balanceData?.balance ?? 0);

  const addCreditMutation = trpc.storeCredit.addCredit.useMutation({
    onSuccess: () => {
      toast.success("Store credit added");
      utils.storeCredit.getBalance.invalidate({ clientId });
      utils.storeCredit.getHistory.invalidate({ clientId });
      setAddOpen(false);
      setAmount("");
      setNote("");
    },
    onError: (e) => toast.error(e.message),
  });

  const correctCredit = trpc.storeCredit.correctCredit.useMutation({
    onSuccess: (r) => {
      toast.success(`Credit corrected to $${r.to.toFixed(2)}`);
      utils.storeCredit.getBalance.invalidate({ clientId });
      utils.storeCredit.getHistory.invalidate({ clientId });
      setEditing(null);
    },
    onError: (e) => toast.error(e.message),
  });

  const typeLabel: Record<string, string> = {
    credit_added: "Credit added",
    appointment_deduction: "Used on appointment",
    refund: "Refund",
    adjustment: "Adjustment",
  };

  return (
    <Card className="mb-4">
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-base flex items-center gap-2">
          <DollarSign className="h-4 w-4 text-primary" /> Store Credit
        </CardTitle>
        <Button size="sm" onClick={() => setAddOpen(true)}>
          <Plus className="h-3.5 w-3.5 mr-1" /> Add credit
        </Button>
      </CardHeader>
      <CardContent>
        <div className="flex items-baseline gap-2">
          <span className="text-2xl font-bold">${balance.toFixed(2)}</span>
          <span className="text-sm text-muted-foreground">available</span>
        </div>
        <p className="text-xs text-muted-foreground mt-1">
          Taken automatically from bookings set to pay by store credit. For anything else, choose Store credit when taking payment.
        </p>
        <button
          className="text-sm text-primary font-medium mt-3 flex items-center gap-1"
          onClick={() => setShowHistory(!showHistory)}
        >
          <History className="h-3.5 w-3.5" /> {showHistory ? "Hide" : "View"} history
          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showHistory ? "rotate-180" : ""}`} />
        </button>
        {showHistory && (
          <div className="mt-3 border rounded-lg divide-y">
            {!history || history.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">No store credit activity yet.</p>
            ) : (
              history.map((tx: any) => (
                <div key={tx.id} className="flex items-center justify-between px-3 py-2 text-sm">
                  <div>
                    <div className="font-medium">{typeLabel[tx.type] ?? tx.type}</div>
                    <div className="text-xs text-muted-foreground">
                      {new Date(tx.createdAt).toLocaleDateString("en-AU", { timeZone: getActiveTimeZone(), day: "numeric", month: "short", year: "numeric" })}
                      {tx.method ? ` · ${tx.method.replace("_", " ")}` : ""}
                      {tx.createdByName ? ` · ${tx.createdByName}` : ""}
                      {tx.note ? ` · ${tx.note}` : ""}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <span className={`font-semibold ${Number(tx.amount) >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"}`}>
                      {Number(tx.amount) >= 0 ? "+" : ""}{Number(tx.amount).toFixed(2)}
                    </span>
                    {tx.type === "credit_added" && (
                      <Button
                        variant="ghost" size="sm" className="h-7 w-7 p-0" aria-label="Correct this credit"
                        title="Correct the amount"
                        onClick={() => {
                          const current = correctedCreditAmount(tx, history ?? []);
                          setEditing({ id: tx.id, current });
                          setEditAmount(current.toFixed(2));
                          setEditReason("");
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </CardContent>

      <Dialog open={editing !== null} onOpenChange={(o) => { if (!o) setEditing(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Correct store credit</DialogTitle></DialogHeader>
          <div className="space-y-3 py-2">
            <p className="text-sm text-muted-foreground">
              This entry is ${editing?.current.toFixed(2)}. Enter the right amount, or $0 to cancel it; the difference is added to the history as a correction, and the balance updates.
            </p>
            <div className="space-y-1.5">
              <Label htmlFor="sc-edit-amount">Right amount ($)</Label>
              <Input id="sc-edit-amount" value={editAmount} onChange={(e) => setEditAmount(e.target.value)} inputMode="decimal" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sc-edit-reason">Reason (optional)</Label>
              <Input id="sc-edit-reason" value={editReason} onChange={(e) => setEditReason(e.target.value)} placeholder="e.g. Typed $2,970, should be $2,972" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button
              disabled={correctCredit.isPending || !editAmount.trim()}
              onClick={() => editing && correctCredit.mutate({ transactionId: editing.id, amount: editAmount.trim(), reason: editReason.trim() || undefined })}
            >
              {correctCredit.isPending ? "Saving…" : "Save correction"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Add store credit</DialogTitle></DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label>Amount ($)</Label>
              <Input value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="600.00" />
            </div>
            <div className="space-y-1.5">
              <Label>Payment method</Label>
              <Select value={method} onValueChange={(v: any) => setMethod(v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="bank_transfer">Bank transfer</SelectItem>
                  <SelectItem value="cash">Cash</SelectItem>
                  <SelectItem value="card">Card</SelectItem>
                  <SelectItem value="other">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Note (optional)</Label>
              <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Full year prepay" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button
              disabled={addCreditMutation.isPending}
              onClick={() => addCreditMutation.mutate({ clientId, amount: amount.trim(), method, note: note.trim() || undefined })}
            >
              Add credit
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

export default function ClientDetail() {
  const params = useParams<{ id: string }>();
  const clientId = parseInt(params.id ?? "0");
  const { data, isLoading } = trpc.clients.getProfile.useQuery({ clientId }, { enabled: !!clientId });
  const { data: currentUser } = trpc.auth.me.useQuery();
  const utils = trpc.useUtils();
  // Who else has this client open. Registered above the loading guards
  // below, because hooks cannot run conditionally — and because you are
  // on the record from the moment you navigate to it, not from the
  // moment the query comes back.
  const clientViewers = usePresence(presenceKey("client", clientId));
  const [uploadingPhotoForPetId, setUploadingPhotoForPetId] = useState<number | null>(null);
  const [addCreditSignal, setAddCreditSignal] = useState(0);
  // Overview first: the figures and the notes are what someone opening a
  // client actually came for.
  /**
   * `?pet=` opens this record on Pets, with that dog scrolled to.
   *
   * A dog's name is a link everywhere in the app now, and there is no
   * route for a pet — this page is the only thing that holds one. So a
   * dog link lands here, and without this it would land on the top of
   * the Overview tab, which is not the dog anybody clicked.
   */
  const petFromUrl = (() => {
    if (typeof window === "undefined") return null;
    const raw = new URLSearchParams(window.location.search).get("pet");
    const id = Number(raw);
    return raw && Number.isInteger(id) && id > 0 ? id : null;
  })();
  /**
   * `?membership=` opens this record on Memberships, with that one scrolled
   * to and ringed, so a membership can be linked to from anywhere.
   */
  const membershipFromUrl = (() => {
    if (typeof window === "undefined") return null;
    const raw = new URLSearchParams(window.location.search).get("membership");
    const id = Number(raw);
    return raw && Number.isInteger(id) && id > 0 ? id : null;
  })();
  const [activeClientTab, setActiveClientTab] = useState(membershipFromUrl ? "memberships" : petFromUrl ? "pets" : "overview");
  /** The membership a badge was clicked for, ringed on the Memberships tab. */
  const [focusedMembershipId, setFocusedMembershipId] = useState<number | null>(membershipFromUrl);
  const openMembership = useCallback((membershipId: number) => {
    setActiveClientTab("memberships");
    setFocusedMembershipId(membershipId);
  }, []);
  // Scroll once the card exists. It appears only when the tab is active
  // AND the client's record has loaded, which on a ?membership= link is a
  // second or so after this runs, so look for it a few times rather than
  // once (one 80 ms try missed it on the live site, 25/11/2026).
  useEffect(() => {
    if (activeClientTab !== "memberships" || focusedMembershipId == null) return;
    let tries = 0;
    const timer = window.setInterval(() => {
      const card = document.getElementById(`membership-${focusedMembershipId}`);
      tries += 1;
      if (card) card.scrollIntoView({ block: "center", behavior: "smooth" });
      if (card || tries >= 40) window.clearInterval(timer);
    }, 100);
    return () => window.clearInterval(timer);
  }, [activeClientTab, focusedMembershipId]);
  /**
   * Scrolled to and ringed. A client with eight dogs otherwise opens
   * the right tab and still leaves the one that was clicked somewhere
   * below the fold.
   *
   * A callback ref rather than an effect, because the card mounts when
   * the Pets tab renders and an effect would have to guess when that
   * happened. `scrolledToPet` keeps it to once, so re-renders do not
   * drag the page back while somebody is reading.
   */
  const scrolledToPet = useRef(false);
  const highlightedPetRef = useCallback((node: HTMLDivElement | null) => {
    if (!node || scrolledToPet.current) return;
    scrolledToPet.current = true;
    node.scrollIntoView({ block: "center", behavior: "smooth" });
  }, []);
  // Bookings sub-view. Ten a page, matching MoeGo, so a salon moving
  // across finds the same rows in the same places.
  const [bookingTab, setBookingTab] = useState<BookingBucket>("upcoming");
  // Deleting a booking is irreversible and takes every pet in a shared
  // session with it, so it goes through a named confirm rather than a
  // window.confirm — the same shape the calendar's Delete booking uses.
  const [confirmDeleteAppt, setConfirmDeleteAppt] = useState<{ id: number; label: string; petName: string | null; companions: string } | null>(null);
  const [confirmCancelAll, setConfirmCancelAll] = useState(false);
  const [confirmCancelAppt, setConfirmCancelAppt] = useState<{ id: number; label: string; petName: string | null; together: string; togetherCount: number; scheduledStart?: Date | string; bookedOnline?: boolean | number | null; createdAt?: Date | string | null } | null>(null);
  /* Ticket 0109: the late-cancellation fee tick. */
  const [chargeLateFee, setChargeLateFee] = useState(true);
  const lateFee = useLateCancelFee();
  /*
   * Andy, 04/11/2026: "Add feature to be able to delete clients - just
   * in case there are duplicates etc." Owner-only and refuses the
   * moment there is history attached — see shared/clientDeletion.ts.
   */
  const [confirmDeleteClient, setConfirmDeleteClient] = useState(false);
  const [waitlistOpen, setWaitlistOpen] = useState(false);
  const [editWaitlistId, setEditWaitlistId] = useState<number | null>(null);
  /* Drives both the overview card and whether "Add to waitlist" is
     offered. One query, so the menu and the card cannot disagree. */
  const { data: waitlistEntries } = trpc.waitlist.listEntries.useQuery(
    { clientId, status: "active" },
  );
  // Every dog on every entry — an entry can hold several since 11/11/2026.
  const waitlistedPetIds = new Set((waitlistEntries ?? []).flatMap((entry) => entry.petIds ?? [entry.petId]));
  const editingWaitlistEntry = (waitlistEntries ?? []).find((entry) => entry.id === editWaitlistId);
  /**
   * Removing a groom photo, with the same named confirm a booking gets.
   *
   * Charlie, 29/10/2026: "How do we delete photos. I accidentally picked
   * the wrong photo, it's the wrong dog." There was no delete path at
   * all — the upload route could create a row and nothing could remove
   * one — so a mis-picked photo stayed on the dog's record for good.
   *
   * The image is held in the row itself, not in S3, so this really is
   * gone afterwards. Hence the confirm, and hence naming the dog in it:
   * picking the wrong dog is exactly how the wrong photo got there.
   */
  const [confirmDeletePhoto, setConfirmDeletePhoto] = useState<{ photoId: number; petId: number; petName: string } | null>(null);
  /**
   * Adjusting a booking's time without leaving the client.
   *
   * Andy, 28/10/2026: "Poppy is set for the wrong time today and I need to
   * adjust it. Add feature to adjust in the client tab." Until now this
   * table could only DELETE a booking, so fixing a time meant finding the
   * dog again on the calendar — and a daycare dog booked against a groomer
   * is not where you would look for it.
   */
  const [editAppt, setEditAppt] = useState<
    {
      id: number; petName: string | null; label: string; scheduledStart: string; scheduledEnd: string;
      /** Where the booking is now, so a move to another day can ask about the text. */
      originalStart: string;
      /** The other dogs on this booking, already joined for display; "" when there are none. */
      companions: string;
      /** Whether Save moves them too. On by default: a family that arrives together moves together. */
      moveTogether: boolean;
    } | null
  >(null);
  const [bookingPage, setBookingPage] = useState(1);
  const [paymentFilter, setPaymentFilter] = useState("all");
  /**
   * Split view: the month beside the Bookings list (Andy, 09/12/2026).
   * On unless this device has turned it off (Andy, 09/12/2026: "Make
   * the default as the calendar is on"). Remembered on the device.
   */
  const [splitCalendar, setSplitCalendar] = useState(() => {
    try { return localStorage.getItem("clientBookings.splitCalendar") !== "0"; } catch { return true; }
  });
  const toggleSplitCalendar = () => {
    setSplitCalendar((on) => {
      const next = !on;
      try { localStorage.setItem("clientBookings.splitCalendar", next ? "1" : "0"); } catch { /* private mode */ }
      if (!next) setCalendarDay(null);
      return next;
    });
  };
  /** A day picked on the split calendar narrows the list to it. */
  const [calendarDay, setCalendarDay] = useState<string | null>(null);
  const BOOKINGS_PER_PAGE = 10;
  const [departedPet, setDepartedPet] = useState<{ id: number; name: string } | null>(null);
  const [petEditor, setPetEditor] = useState<{ pet: EditablePet | null } | null>(null);
  const [departureNote, setDepartureNote] = useState("");
  const [membershipAction, setMembershipAction] = useState<{ membershipId: number; petId: number; petName: string; membershipName: string } | null>(null);
  const [departureMembershipAction, setDepartureMembershipAction] = useState<"remove" | "transfer">("transfer");
  const [replacementPetId, setReplacementPetId] = useState("");
  const [membershipActionNote, setMembershipActionNote] = useState("");
  const [addingReplacementPet, setAddingReplacementPet] = useState(false);
  const [replacementPetForm, setReplacementPetForm] = useState({ name: "", breed: "", weightKg: "" });
  const [showMembershipActionSummary, setShowMembershipActionSummary] = useState(false);
  const [portalLink, setPortalLink] = useState<string | null>(null);
  const [portalLinkExpiresAt, setPortalLinkExpiresAt] = useState<Date | null>(null);
  const [portalSetupLink, setPortalSetupLink] = useState<string | null>(null);
  const [portalSetupExpiresAt, setPortalSetupExpiresAt] = useState<Date | null>(null);
  const [portalSetupEmail, setPortalSetupEmail] = useState<string | null>(null);
  const [portalLinkOpen, setPortalLinkOpen] = useState(false);
  // A portal message to this client (ticket 0118).
  const [portalMessageOpen, setPortalMessageOpen] = useState(false);
  const [portalRevokeConfirm, setPortalRevokeConfirm] = useState(false);
  const [portalAccountRevokeConfirm, setPortalAccountRevokeConfirm] = useState(false);
  const [contactForm, setContactForm] = useState({ name: "", phone: "", email: "", relationship: "" });
  const [editDetailsOpen, setEditDetailsOpen] = useState(false);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [editDetailsForm, setEditDetailsForm] = useState({ firstName: "", lastName: "", email: "", phone: "", address: "", notes: "", referralSource: "", smsOptedOut: false, status: "active" as string });
  const updateClientDetails = trpc.clients.updateDetails.useMutation({
    onSuccess: async () => {
      await utils.clients.getProfile.invalidate({ clientId });
      // The portal window reads the login email too; refresh it with the rest.
      void utils.clientPortal.getAccountStatus.invalidate({ clientId });
      setEditDetailsOpen(false);
      toast.success("Client details updated");
    },
    onError: (error) => toast.error(error.message),
  });
  const [weightHistoryPetId, setWeightHistoryPetId] = useState<number | null>(null);
  const [editingWeightPetId, setEditingWeightPetId] = useState<number | null>(null);
  const [weightDraft, setWeightDraft] = useState("");
  const isAdmin = currentUser?.role === "admin";
  // Ticket 0167: pinned client notes under the name. Owner/admin surface,
  // same query (and cache) as the Client notes list further down.
  const clientNotesQuery = trpc.clientNotes.forClient.useQuery(
    { clientId },
    { enabled: currentUser?.role !== "staff" && clientId > 0 },
  );
  // Six of eight accounts hold role "admin", four of them groomers, so
  // isAdmin cannot gate money. Matches requireStaffAdministrator server-side.
  const isOwner = canAdministerStaff(currentUser ?? null);
  // Prepaid credit running low (Andy, 04/12/2026). Owners and admins, like
  // the store credit balance it reads; restricted staff are not asked.
  const { data: prepaidCredit } = trpc.prepaidCredit.status.useQuery(
    { clientId },
    { enabled: Boolean(clientId) && Boolean(currentUser) && currentUser?.role !== "staff" },
  );
  const [, navigate] = useLocation();
  const { data: portalAccess } = trpc.clientPortal.getAccessStatus.useQuery(
    { clientId },
    { enabled: isAdmin && Boolean(clientId) },
  );
  const { data: portalAccount } = trpc.clientPortal.getAccountStatus.useQuery(
    { clientId },
    { enabled: isAdmin && Boolean(clientId) },
  );
  // The same procedure the calendar's own edit dialog uses, so a booking
  // moved from here behaves exactly as one moved by dragging it.
  const [moveTextCall, setMoveTextCall] = useState<
    { appointmentId: number; scheduledStart: string; scheduledEnd: string; withBooking: boolean } | null
  >(null);
  const rescheduleAppointment = trpc.calendar.reschedule.useMutation({
    onSuccess: async (result) => {
      await utils.clients.getProfile.invalidate({ clientId });
      setEditAppt(null);
      toast.success(result.movedWith > 0
        ? `Booking time updated for ${result.movedWith + 1} dogs`
        : "Booking time updated");
    },
    onError: (error) => toast.error(error.message || "Could not change that booking"),
  });
  /*
   * Cancelling from the client's own page (Lauren, 17/11/2026: "need to
   * have a click button on status to cancel. she texted"). This list
   * only had a pencil and a bin, and a bin DELETES: no cancellation on
   * the dog's history, nothing to undo. This is the calendar's own
   * cancel (calendar.updateWorkflowState), so everything that follows a
   * cancellation there follows it here, the text to the client included.
   */
  const afterCancel = async () => {
    await utils.clients.getProfile.invalidate({ clientId });
    await utils.calendar.invalidate();
    void utils.workflow.getBoard.invalidate();
    void utils.workflow.getTodayBoard.invalidate();
    setConfirmCancelAppt(null);
  };
  /** Staff are told whether the client was texted, because not every cancellation sends one. */
  const textOutcome = (notice: { sent: boolean } | null | undefined) =>
    notice?.sent ? "The client has been texted." : "No text was sent to the client.";
  const cancelAppointment = trpc.calendar.updateWorkflowState.useMutation({
    onSuccess: async (result) => {
      await afterCancel();
      toast.success(`Booking cancelled. ${textOutcome(result.clientNotice)}`);
    },
    onError: (error) => toast.error(error.message || "Could not cancel that booking"),
  });
  /*
   * Every dog of the booking in one press, and ONE text. Cancelling a
   * family's dogs one at a time sends the client a text for each, which
   * is the thing Andy ruled out ("Do not ever send 2 or 3"); the calendar
   * avoids it the same way.
   */
  const cancelWholeBooking = trpc.calendar.cancelWholeBooking.useMutation({
    onSuccess: async (result) => {
      await afterCancel();
      const left = result.blocked.length > 0 ? ` ${result.blocked.join(", ")} left alone, already at the salon or groomed.` : "";
      toast.success(`${result.cancelled} dog${result.cancelled === 1 ? "" : "s"} cancelled.${left} ${textOutcome(result.notice)}`);
    },
    onError: (error) => toast.error(error.message || "Could not cancel that booking"),
  });
  /*
   * Every upcoming booking at once (Lauren, 21/11/2026: a client moving
   * away, five bookings to cancel one by one). Cancels, never deletes,
   * and sends no text: shared/cancelAllUpcoming.ts.
   */
  const cancelAllUpcoming = trpc.calendar.cancelAllUpcoming.useMutation({
    onSuccess: async (result) => {
      await afterCancel();
      setConfirmCancelAll(false);
      toast.success(describeCancelAllResult(result.cancelled, result.inSalon));
    },
    onError: (error) => toast.error(error.message || "Could not cancel those bookings"),
  });
  const deleteAppointment = trpc.calendar.deleteAppointment.useMutation({
    onSuccess: async () => {
      await utils.clients.getProfile.invalidate({ clientId });
      setConfirmDeleteAppt(null);
      toast.success("Booking deleted");
    },
    // A silent failure here looks exactly like success, because the dialog
    // would close either way.
    onError: (error) => toast.error(error.message || "Could not delete that booking"),
  });

  const deleteClient = trpc.clients.remove.useMutation({
    onSuccess: (r) => {
      toast.success(
        r.petsRemoved > 0
          ? `${r.name || "Client"} deleted, along with ${r.petsRemoved} unused dog${r.petsRemoved === 1 ? "" : "s"}.`
          : `${r.name || "Client"} deleted.`,
      );
      setConfirmDeleteClient(false);
      navigate("/clients");
    },
    // The server's refusal names what is attached, so show it as-is
    // rather than replacing it with something vaguer.
    onError: (e) => toast.error(e.message),
  });

  // Raised after a passing when money is still attached to the household.
  // Nothing in it is applied automatically — see PassingReviewDialog.
  const [passingReview, setPassingReview] = useState<PassingReview | null>(null);
  const markDeparted = trpc.pets.markDeparted.useMutation({
    onSuccess: async (result) => {
      await utils.clients.getProfile.invalidate({ clientId });
      setDepartedPet(null);
      setDepartureNote("");
      await utils.calendar.invalidate();
      toast.success(
        result.alreadyRecorded
          ? `${result.petName} is already recorded as passed away`
          : result.cancelledBookings > 0
            ? `${result.petName} has been recorded as passed away. ${describeCancelledBookings(result.cancelledBookings)} cancelled, with no text sent.`
            : `${result.petName} has been recorded as passed away`,
      );
      if (result.heldPausedMemberships > 0) {
        toast.info("A paused membership was due to restart", {
          description: "Its restart date has been taken off, so nothing is charged until someone resumes or cancels it.",
        });
      }
      if (result.review && !result.review.isEmpty) setPassingReview(result.review);
    },
    onError: (error) => toast.error(error.message),
  });
  /*
   * Archive a dog (shared/petArchive.ts). Opening the dialog asks the
   * server first (`check: true`) so a dog with bookings or a membership
   * says why before anyone presses the button. `blocker` is undefined
   * while that answer is on its way.
   */
  const [archiveTarget, setArchiveTarget] = useState<{ id: number; name: string; blocker?: string | null } | null>(null);
  const archivePet = trpc.pets.archive.useMutation({
    onSuccess: async (result) => {
      if (result.checked) {
        setArchiveTarget(current => current ? { ...current, blocker: result.blocker } : current);
        return;
      }
      await utils.clients.getProfile.invalidate({ clientId });
      setArchiveTarget(null);
      toast.success(`${result.petName} has been archived`);
    },
    onError: (error) => toast.error(error.message),
  });
  const openArchive = (pet: { id: number; name: string }) => {
    setArchiveTarget({ id: pet.id, name: pet.name });
    archivePet.mutate({ petId: pet.id, check: true });
  };
  const restorePet = trpc.pets.restore.useMutation({
    onSuccess: async (result) => {
      await utils.clients.getProfile.invalidate({ clientId });
      toast.success(`${result.petName} has been restored`);
    },
    onError: (error) => toast.error(error.message),
  });
  const manageDepartedPetMembership = trpc.memberships.manageDepartedPet.useMutation({
    onSuccess: async (result) => {
      await utils.clients.getProfile.invalidate({ clientId });
      setMembershipAction(null);
      setReplacementPetId("");
      setMembershipActionNote("");
      setShowMembershipActionSummary(false);
      toast.success(result.action === "transferred" ? `Membership transferred to ${result.replacementPetName}` : "Membership removed and billing stopped");
    },
    onError: (error) => toast.error(error.message),
  });
  const reviewAction = trpc.memberships.manageDepartedPet.useMutation({
    onSuccess: async (result) => {
      await utils.clients.getProfile.invalidate({ clientId });
      toast.success(result.action === "transferred"
        ? `Membership moved to ${result.replacementPetName}`
        : "Membership stopped");
      setPassingReview(null);
    },
    onError: (e) => toast.error(e.message),
  });

  const createReplacementPet = trpc.pets.create.useMutation({
    onSuccess: async (result) => {
      await utils.clients.getProfile.invalidate({ clientId });
      setReplacementPetId(String(result.id));
      setReplacementPetForm({ name: "", breed: "", weightKg: "" });
      setAddingReplacementPet(false);
      toast.success("Replacement pet added. Review eligibility, then continue.");
    },
    onError: (error) => toast.error(error.message),
  });
  const setPetTestFlag = trpc.pets.setTestFlag.useMutation({
    onSuccess: async (result) => {
      await utils.clients.getProfile.invalidate({ clientId });
      toast.success(result.isTest ? "Marked as a test dog" : "No longer a test dog");
    },
    onError: (e) => toast.error(e.message),
  });
  const updatePreferredGroomer = trpc.pets.updatePreferredGroomer.useMutation({
    onSuccess: async () => {
      await utils.clients.getProfile.invalidate({ clientId });
      toast.success("Usual groomer saved");
    },
    onError: (e) => toast.error(e.message),
  });
  /* The dog whose size band has just moved, so its upcoming prices are
     asked about (Andy, 18/11/2026; components/SizeChangePriceDialog). */
  const [sizePricePetId, setSizePricePetId] = useState<number | null>(null);
  const closeSizePrice = useCallback(() => setSizePricePetId(null), []);
  const updatePetSizeBand = trpc.pets.updateSizeBand.useMutation({
    onSuccess: async (result, variables) => {
      await utils.clients.getProfile.invalidate({ clientId });
      toast.success("Size band saved");
      if (result.sizeBandChanged) setSizePricePetId(variables.petId);
    },
    onError: (error) => toast.error(error.message),
  });
  const updatePetWeight = trpc.pets.updateWeight.useMutation({
    onSuccess: async (result, variables) => {
      await utils.clients.getProfile.invalidate({ clientId });
      setEditingWeightPetId(null);
      setWeightDraft("");
      toast.success("Recorded dog weight saved");
      if (result.sizeBandChanged) setSizePricePetId(variables.petId);
    },
    onError: (error) => toast.error(error.message),
  });
  // The safe option, and the one staff actually want most of the time: send
  // the client their link again, changing nothing. The two below both destroy
  // something — see resendPortalLink's note in routers.ts.
  const resendPortalLink = trpc.clientPortal.resendPortalLink.useMutation({
    onSuccess: (result) => {
      toast.success(
        result.mode === "account"
          ? `Sign-in link emailed to ${result.sentTo}. Their password is unchanged.`
          : `Portal link emailed to ${result.sentTo}. Any link they already had still works.`,
      );
      void utils.clientPortal.getAccessStatus.invalidate({ clientId });
    },
    onError: (error) => toast.error(error.message),
  });

  const issuePortalLink = trpc.clientPortal.issueAccessLink.useMutation({
    onSuccess: async (result) => {
      setPortalLink(result.portalUrl);
      setPortalLinkExpiresAt(result.expiresAt);
      setPortalSetupLink(null);
      await utils.clientPortal.getAccessStatus.invalidate({ clientId });
      toast.success("Secure client portal link generated. Share it manually when ready.");
    },
    onError: (error) => toast.error(error.message),
  });
  const issuePortalAccountSetupLink = trpc.clientPortal.issueAccountSetupLink.useMutation({
    onSuccess: async (result, variables) => {
      await utils.clientPortal.getAccountStatus.invalidate({ clientId });
      // Emailed: say so and stay on the options. Not emailed — on purpose
      // (Generate set up link) or because the email failed — show the
      // link to copy, so it is never lost.
      if (result.emailSent) {
        toast.success(`Set-up email sent to ${result.loginEmail}.`);
        return;
      }
      setPortalSetupLink(result.setupUrl);
      setPortalSetupExpiresAt(result.expiresAt);
      setPortalSetupEmail(result.loginEmail);
      setPortalLink(null);
      if (variables.sendEmail) toast.error("The email couldn't be sent — copy the link and send it another way.");
    },
    onError: (error) => toast.error(error.message),
  });
  const revokePortalLink = trpc.clientPortal.revokeAccess.useMutation({
    onSuccess: async (result) => {
      setPortalRevokeConfirm(false);
      setPortalLink(null);
      await utils.clientPortal.getAccessStatus.invalidate({ clientId });
      toast[result.revoked ? "success" : "message"](result.revoked ? "Client portal link revoked" : "No active client portal link to revoke");
    },
    onError: (error) => toast.error(error.message),
  });
  const revokePortalAccount = trpc.clientPortal.revokeAccount.useMutation({
    onSuccess: async () => {
      setPortalAccountRevokeConfirm(false);
      setPortalSetupLink(null);
      await utils.clientPortal.getAccountStatus.invalidate({ clientId });
      toast.success("Client portal account access revoked");
    },
    onError: (error) => toast.error(error.message),
  });
  const addClientContact = trpc.clients.addContact.useMutation({
    onSuccess: async () => {
      await utils.clients.getProfile.invalidate({ clientId });
      setContactForm({ name: "", phone: "", email: "", relationship: "" });
      toast.success("Additional pickup contact saved");
    },
    onError: (error) => toast.error(error.message),
  });
  const removeClientContact = trpc.clients.removeContact.useMutation({
    onSuccess: async () => {
      await utils.clients.getProfile.invalidate({ clientId });
      toast.success("Additional pickup contact removed");
    },
    onError: (error) => toast.error(error.message),
  });

  /* Bumped whenever a dog's pictures change, so the avatar on this page
     re-fetches immediately for the person who changed it rather than
     waiting out the route's cache. */
  const [photoRefresh, setPhotoRefresh] = useState(0);

  const handleGroomPhotoUpload = async (petId: number, file: File) => {
    if (!file.type.startsWith("image/")) { toast.error("Please choose an image file"); return; }
    if (file.size > 20 * 1024 * 1024) { toast.error("Photo must be 20 MB or smaller"); return; }
    setUploadingPhotoForPetId(petId);
    try {
      const caption = encodeURIComponent(file.name.replace(/\.[^.]+$/, ""));
      const response = await fetch(`/api/upload/pet-groom-photo?petId=${petId}&caption=${caption}`, {
        method: "POST",
        headers: { "Content-Type": file.type || "image/jpeg" },
        body: file,
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Photo upload failed");
      await utils.clients.getProfile.invalidate({ clientId });
      setPhotoRefresh(n => n + 1);
      toast.success("Groom photo added to this pet\u2019s history");
    } catch (error: any) {
      toast.error(error.message ?? "Photo upload failed");
    } finally {
      setUploadingPhotoForPetId(null);
    }
  };

  const deletePetPhoto = trpc.clients.deletePetPhoto.useMutation({
    onSuccess: async result => {
      await utils.clients.getProfile.invalidate({ clientId });
      setPhotoRefresh(n => n + 1);
      setConfirmDeletePhoto(null);
      toast.success(result.deleted ? "Photo removed" : "That photo had already been removed");
    },
    onError: error => toast.error(error.message),
  });

  // Family Link state (must be before early returns)
  const [familyLinkPetId, setFamilyLinkPetId] = useState<number | null>(null);
  const [familySearch, setFamilySearch] = useState("");
  const [familySearchActive, setFamilySearchActive] = useState(false);
  const { data: familySearchResults } = trpc.family.searchPets.useQuery(
    { query: familySearch, excludePetId: familyLinkPetId ?? undefined },
    { enabled: familySearchActive && familySearch.length >= 2 }
  );
  const linkPets = trpc.family.linkPets.useMutation({
    onSuccess: () => {
      toast.success("Pets linked as family!");
      setFamilyLinkPetId(null);
      setFamilySearch("");
      setFamilySearchActive(false);
    },
    onError: (e) => toast.error(e.message),
  });
  const unlinkPet = trpc.family.unlinkPet.useMutation({
    onSuccess: () => toast.success("Pet removed from family group"),
    onError: (e) => toast.error(e.message),
  });
  // Walk-in client search state

  // Book Appointment state and data hooks must run before every early return.
  const [bookOpen, setBookOpen] = useState(false);
  const [bookPetId, setBookPetId] = useState<string>("");
  const [bookFamilyPetIds, setBookFamilyPetIds] = useState<string[]>([]);
  const [bookService, setBookService] = useState("classic_groom");
  /**
   * Per-dog price and extras, keyed by pet id.
   *
   * Lauren, 02/11/2026: "I still can't do seperate add ons to each dog
   * on the initial putting the appointment into Groomigo."
   *
   * The server has taken both since per-dog extras were built, and the
   * calendar's dialog has sent them all along. This one never did: it
   * posted one serviceType and one price for every dog on the booking,
   * so a second dog's nail trim had to be added afterwards on the
   * appointment, or not at all. Booking a transferred client from their
   * own page is exactly when a regular's extras are known.
   */
  const [bookPriceByPetId, setBookPriceByPetId] = useState<Record<string, string>>({});
  const [bookAddOnsByPetId, setBookAddOnsByPetId] = useState<Record<string, StagedAddOn[]>>({});
  const [bookDate, setBookDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [bookTime, setBookTime] = useState("09:00");
  /**
   * Day care carries a real pick-up time. Everything else had a flat
   * ninety minutes, which for a dog dropped at nine meant a booked
   * collection of half ten on the day care board.
   */
  const [bookEndTime, setBookEndTime] = useState(DEFAULT_DAYCARE_END);
  /**
   * Typing in a booking the client already has elsewhere.
   *
   * Nothing in the data can tell this from a new booking — a
   * hand-entered MoeGo booking carries no import id — so the person
   * typing it has to say. Lauren, 28/10/2026: "Kevin was in moego but
   * not synced over to Groomigo so put it in manually. It sent her a
   * text."
   */
  const [alreadyArranged, setAlreadyArranged] = useState(false);
  const [bookStaffId, setBookStaffId] = useState<string>("");
  /** "Bella is usually groomed by Charlie…", while it waits for an answer. */
  const [usualGroomerQuestion, setUsualGroomerQuestion] = useState<string | null>(null);
  const { data: staffList } = trpc.staff.list.useQuery({});
  const createAppt = trpc.calendar.createMultiPetAppointment.useMutation({
    onSuccess: () => {
      toast.success("Appointment booked!");
      setBookOpen(false);
    },
    onError: (e) => toast.error(e.message),
  });

  if (isLoading) return (
    <DashboardLayout>
      <ClientProfileSkeleton />
    </DashboardLayout>
  );

  if (!data) return (
    <DashboardLayout>
      <div className="text-center py-20 text-muted-foreground">Client not found.</div>
    </DashboardLayout>
  );

  const { client, pets, memberships, appointments, payments, photos } = data;
  const styleNotes = data.styleNotes ?? [];
  // Whether Stripe could actually charge this client off-session. Same
  // predicate the server uses before starting a subscription, so the button
  // offered here and the call it makes cannot disagree.
  const clientHasCardOnFile = canChargeOffSession(client);
  const additionalContacts = data.contacts ?? [];
  const petMembershipEvents = data.petMembershipEvents ?? [];
  const activePets = pets.filter(pet => isPetCurrent(pet.status));
  // Archived dogs leave the card grid for the folded section below it.
  const cardPets = pets.filter(pet => !isPetArchived(pet.status));
  const archivedPets = pets.filter(pet => isPetArchived(pet.status));
  const selectedBookingPet = activePets.find(pet => String(pet.id) === bookPetId);
  // Every other current dog of this client, family-linked or not
  // (shared/bookingCompanions.ts, Lauren 25/11/2026).
  const bookingFamilyCompanions = bookingCompanions(activePets, selectedBookingPet?.id ?? null);
  // Coverage of a booking still needs an ACTIVE membership.
  const activeMemberships = memberships.filter(m => m.status === "active");
  // The tag, VIP mark and tier show for every LIVE membership, so a
  // declined card still reads as a member (shared/memberTag.ts, 0194).
  const taggedMemberships = memberships.filter(m => showsMemberTag(m.status));
  // The member tier card (shared/memberTierCard.ts): the highest live
  // tier, and how many grooms the client has completed with us.
  const memberTier = clientMemberTier(memberships, showsMemberTag);
  const memberGrooms = appointments.filter(a => a.workflowState === "complete").length;
  const bookingPetIds = Array.from(new Set([bookPetId, ...bookFamilyPetIds])).map(id => Number(id)).filter(id => Number.isInteger(id) && id > 0);
  // The dogs this booking is actually for, for the warning panel. Follows
  // the selection, so adding a family companion brings its warnings with it.
  const bookingPets = pets.filter((pet) => bookingPetIds.includes(pet.id));
  const bookingMembershipCoverage = resolveAppointmentMembershipCoverage(
    bookingPetIds,
    bookService as "classic_groom" | "styled_groom" | "bath_only" | "fft" | "nail_trim" | "daycare" | "deshed" | "other",
    activeMemberships,
  );
  // Last / Today / Next by Brisbane calendar day (shared/clientVisitDates.ts,
  // Andy 11/11/2026): today's groom stays "today" until the day passes.
  const visitDates = clientVisitDates(appointments);
  const lastVisit = visitDates.last?.scheduledStart;
  const todaysVisits = visitDates.today;
  const nextVisit = visitDates.next;

  /**
   * The dog's usual groomer as the booking form holds it ("" for none),
   * so booking from the client's page opens on them just as the calendar
   * does. Somebody who has left the roster is not a usual groomer.
   */
  const usualGroomerOf = (petId: string): string => {
    const usual = activePets.find(pet => String(pet.id) === petId)?.preferredGroomerId ?? null;
    return usual !== null && staffList?.some(s => s.id === usual && s.isActive) ? String(usual) : "";
  };
  const handleBook = (groomerConfirmed = false) => {
    if (!bookPetId) { toast.error("Please select a pet"); return; }
    if (!groomerConfirmed) {
      const chosen = new Set([bookPetId, ...bookFamilyPetIds]);
      const question = usualGroomerChangeQuestion(
        activePets.filter(pet => chosen.has(String(pet.id))).map(pet => ({
          petName: pet.name,
          serviceType: bookService,
          usualGroomerId: pet.preferredGroomerId,
          newGroomerId: bookStaffId ? parseInt(bookStaffId) : null,
        })),
        id => staffList?.find(s => s.id === id && s.isActive)?.name,
      );
      if (question) { setUsualGroomerQuestion(question); return; }
    }
    const start = new Date(`${bookDate}T${bookTime}:00`);
    const end = resolveBookingEnd({ start, serviceType: bookService, endTime: bookEndTime });
    if (!end) {
      // Only day care can fail here, and only on a pick-up time that
      // is not after the drop-off. Said out loud rather than booking
      // something nobody meant.
      toast.error("Pick-up time has to be after the drop-off time");
      return;
    }
    createAppt.mutate({
      clientId: client.id,
      petIds: Array.from(new Set([bookPetId, ...bookFamilyPetIds])).map(id => parseInt(id)),
      staffId: bookStaffId ? parseInt(bookStaffId) : undefined,
      serviceType: bookService as "classic_groom",
      alreadyArranged,
      scheduledStart: start.toISOString(),
      scheduledEnd: end.toISOString(),
      price: bookingMembershipCoverage.fullyCovered ? "0.00" : undefined,
      priceByPetId: bookPriceByPetId,
      addOnsByPetId: bookAddOnsByPetId,
    });
  };

  /*
   * Every dog each plan covers, not just the dog it is filed under.
   *
   * `coveredPetIds` is the plan's own dog plus any added to it through
   * Set covered pets, unioned on the server by `planCoveredPetIds`.
   * Reading `m.petId` alone left a household's second dog with no tier
   * colour on its card and — worse — no transfer-or-remove dialog if it
   * died, because `manageableDepartedMemberships` below is built from
   * this same map. The dog was covered and paid for, and this page
   * could not see it.
   */
  const petMemberships = membershipsByCoveredPet(memberships);
  const photosByPet = (photos ?? []).reduce<Record<number, typeof photos>>((grouped, photo) => {
    (grouped[photo.petId] ??= []).push(photo);
    return grouped;
  }, {});
  const manageableDepartedMemberships = pets.flatMap(pet =>
    pet.status === "departed"
      ? (petMemberships[pet.id] ?? []).filter(membership => !["cancelled", "expired"].includes(membership.status)).map(membership => ({ pet, membership }))
      : []
  );

  const openDepartedMembershipAction = (pet: typeof pets[number], membership: typeof memberships[number]) => {
    setMembershipAction({ membershipId: membership.id, petId: pet.id, petName: pet.name, membershipName: membership.name });
    setDepartureMembershipAction("transfer");
    setReplacementPetId("");
    setShowMembershipActionSummary(false);
  };

  // One call decides both the tab counts and the rows beneath them, so
  // a tab reading "(4)" above three rows is not possible.
  const bookingCounts = countBookingBuckets(appointments);
  // Same bucketing as the Bookings tab, so Overview cannot disagree with it.
  const upcomingBookings = appointments
    .filter(a => bookingBucket(a) === "upcoming")
    .slice()
    .sort((a, b) => new Date(a.scheduledStart).getTime() - new Date(b.scheduledStart).getTime())
    .slice(0, 5);
  /* Soonest-first for Upcoming, most-recent-first for the rest — see
     sortBookingsForBucket. This list had no sort at all and inherited the
     server's newest-first order, which reads a 4-weekly series backwards. */
  const bookingsInTabAllDays = sortBookingsForBucket(
    appointments
      .filter(a => bookingBucket(a) === bookingTab)
      .filter(a => paymentFilter === "all" || (a.paymentStatus ?? "unpaid") === paymentFilter),
    bookingTab,
  );
  // The split calendar draws every booking in the tab, and the list
  // narrows to one day only while a day is picked on it.
  const bookingsInTab = splitCalendar && calendarDay
    ? bookingsInTabAllDays.filter(a => brisbaneDateKey(new Date(a.scheduledStart)) === calendarDay)
    : bookingsInTabAllDays;
  const bookingPageCount = Math.max(1, Math.ceil(bookingsInTab.length / BOOKINGS_PER_PAGE));
  // Deleting or filtering can strand you past the end; clamp on render
  // rather than leaving a blank table with no way back.
  const currentBookingPage = Math.min(bookingPage, bookingPageCount);
  const pagedBookings = bookingsInTab.slice(
    (currentBookingPage - 1) * BOOKINGS_PER_PAGE,
    currentBookingPage * BOOKINGS_PER_PAGE,
  );

  return (
    <DashboardLayout>
      <SizeChangePriceDialog petId={sizePricePetId} onClose={closeSizePrice} />
      {/* Andy, 10/11/2026, with a photo of the record: "It looks like
          it's justified left and squashed. On desktop, let's have this
          cover the entire page."

          It was capped at max-w-5xl — 1024px — so on a 1900px screen two
          thirds of the desk was empty and the pet cards were 320px wide
          with groomer notes wrapping every four words. The cap made
          sense when the record was a narrow column beside a rail; with
          the rail across the top there is nothing to leave room for. */}
      <div className="space-y-6">
        {/* Above everything, including the back button: somebody who came
            here to change a card or a membership should see that Lauren
            is already in it before they start, not after. */}
        <PresenceIndicator viewers={clientViewers} />
        {/* A prepaid client whose credit is under one groom cycle, so
            Lauren rings them (Andy, 04/12/2026). Nothing while there is
            enough, and nothing for a client who is not prepaid. */}
        <PrepaidCreditBanner position={prepaidCredit} />
        {/* Back button */}
        {/* flex-wrap: without it the right-hand group runs off the
            screen on a phone and "Quick actions" is half cut off, which
            is what Andy sent a photo of on 04/11/2026.

            The INNER group needed it too. Andy, 10/11/2026: "book appt
            button is off screen" — the outer row wrapped the group onto
            its own line, and the group itself then ran three buttons
            wide past the edge. On a phone the group takes the full
            width, the two secondary buttons share a row, and Book
            Appointment gets a row of its own. */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link href="/clients">
            <Button variant="ghost" size="sm" className="gap-1.5">
              <ArrowLeft className="h-4 w-4" /> Back to Clients
            </Button>
          </Link>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end">
            {isAdmin && <Button variant="outline" size="sm" className="flex-1 gap-1.5 sm:flex-none" onClick={() => { setPortalLink(null); setPortalSetupLink(null); setPortalRevokeConfirm(false); setPortalAccountRevokeConfirm(false); setPortalLinkOpen(true); }}><ShieldCheck className="h-4 w-4" /> Client portal</Button>}
            {isAdmin && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" className="flex-1 gap-1.5 sm:flex-none"><ClipboardList className="h-4 w-4" /> Quick actions <ChevronDown className="h-3.5 w-3.5" /></Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-72">
                  <DropdownMenuLabel>Pet & membership management</DropdownMenuLabel>
                  <DropdownMenuItem onSelect={() => { setActiveClientTab("payments"); setAddCreditSignal(s => s + 1); }}>
                    Add Store Credit
                  </DropdownMenuItem>
                  {/* Andy, 04/11/2026: "Add a quick action of 'add to
                      waitlist' option." The calendar has had a waitlist
                      panel all along, but it starts by searching for a
                      client — and from here the client is the page you
                      are already looking at. */}
                  {/*
                    * Andy, 05/11/2026: "remove the option to add them to
                    * the waitlist if they've already been added."
                    *
                    * Per DOG, not per client. A two-dog household can have
                    * one waiting and the other not, so Add stays while any
                    * active dog is still off the list and disappears only
                    * once they are all on it. Edit appears alongside as
                    * soon as there is something to edit.
                    */}
                  {activePets.some(pet => !waitlistedPetIds.has(pet.id)) && (
                    <DropdownMenuItem disabled={activePets.length === 0} onSelect={() => setWaitlistOpen(true)}>
                      Add to waitlist
                    </DropdownMenuItem>
                  )}
                  {(waitlistEntries ?? []).map(entry => (
                    <DropdownMenuItem key={entry.id} onSelect={() => setEditWaitlistId(entry.id)}>
                      Edit {entry.petName}'s waitlist entry
                    </DropdownMenuItem>
                  ))}
                  {manageableDepartedMemberships.length > 0 && <DropdownMenuSeparator />}
                  {manageableDepartedMemberships.map(({ pet, membership }) => (
                    <DropdownMenuItem key={membership.id} onSelect={() => openDepartedMembershipAction(pet, membership)}>
                      Manage {membership.name} for {pet.name}
                    </DropdownMenuItem>
                  ))}
                  {pets.some(pet => isPetCurrent(pet.status)) && <><DropdownMenuSeparator /><DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Record a passing from the relevant pet card below.</DropdownMenuLabel></>}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            <Button size="sm" className="w-full gap-1.5 sm:w-auto" disabled={activePets.length === 0} onClick={() => { setBookPetId(activePets[0] ? String(activePets[0].id) : ""); setBookFamilyPetIds([]); setBookStaffId(usualGroomerOf(activePets[0] ? String(activePets[0].id) : "")); setBookOpen(true); }}>
              <Plus className="h-4 w-4" /> Book Appointment
            </Button>
          </div>
        </div>

        <Dialog open={waitlistOpen} onOpenChange={setWaitlistOpen}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>Add {client.firstName} {client.lastName} to the waitlist</DialogTitle>
            </DialogHeader>
            <p className="text-sm text-muted-foreground">
              They are offered a slot when one frees up inside this window. Nothing is sent
              now, and nothing is booked until they claim it.
            </p>
            <AddKnownClientToWaitlist
              clientId={clientId}
              pets={activePets
                .filter((pet) => !waitlistedPetIds.has(pet.id))
                .map((pet) => ({ id: pet.id, name: pet.name }))}
              onAdded={() => setWaitlistOpen(false)}
            />
          </DialogContent>
        </Dialog>

        <Dialog open={editWaitlistId !== null} onOpenChange={(open) => !open && setEditWaitlistId(null)}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>Waitlist entry</DialogTitle>
            </DialogHeader>
            {editingWaitlistEntry && (
              <>
                <p className="text-sm text-muted-foreground">
                  {editingWaitlistEntry.petName} {(editingWaitlistEntry.petIds?.length ?? 1) > 1 ? "are" : "is"} waiting
                  for a cancellation. Change the dogs, the window or the note, or take them off.
                </p>
                <EditWaitlistEntry
                  entry={{
                    id: editingWaitlistEntry.id,
                    petName: editingWaitlistEntry.petName,
                    earliestDate: editingWaitlistEntry.earliestDate,
                    latestDate: editingWaitlistEntry.latestDate,
                    timeOfDay: editingWaitlistEntry.timeOfDay,
                    preferredStaffId: editingWaitlistEntry.preferredStaffId ?? null,
                    note: editingWaitlistEntry.note ?? null,
                    petIds: editingWaitlistEntry.petIds ?? [editingWaitlistEntry.petId],
                  }}
                  // This client's current dogs, minus any already waiting on
                  // a DIFFERENT entry, so one dog is never on the list twice.
                  pets={activePets.filter((pet) =>
                    (editingWaitlistEntry.petIds ?? [editingWaitlistEntry.petId]).includes(pet.id)
                    || !waitlistedPetIds.has(pet.id))}
                  onSaved={() => setEditWaitlistId(null)}
                />
              </>
            )}
          </DialogContent>
        </Dialog>

        <Dialog open={portalLinkOpen} onOpenChange={setPortalLinkOpen}>
          <DialogContent className="sm:max-w-2xl">
            <DialogHeader><DialogTitle>Client portal access</DialogTitle></DialogHeader>
            {!portalLink && !portalSetupLink && !portalRevokeConfirm && !portalAccountRevokeConfirm && (() => {
              /*
               * Four options, in the order a client goes through them (Andy,
               * 11/11/2026): set them up, resend if it did not arrive, make a
               * link to send another way, and see what they see. The set-up
               * link is the agreement-first onboarding — sign the service
               * agreement, then choose a password.
               *
               * The quick-look link and the old "Resend their portal link"
               * are no longer offered here. Quick-look links already in
               * clients' hands keep working until they lapse.
               */
              const status = portalAccount?.portalAccountStatus ?? "not_enabled";
              const isActive = status === "active";
              const isPending = status === "setup_pending";
              const isRevoked = status === "revoked";
              // The client record the page already shows first: it is refreshed
              // by Edit details, where this window's own status query was not —
              // so an email just added read as missing until a reload (Lauren,
              // 11/11/2026).
              // The address the next set-up email will go to, by the same rule
              // the server uses: the client's own email until the portal is in
              // use (Lauren, 17/11/2026: the panel kept showing an old address).
              const loginEmail = portalSetupAddress({
                status: status as PortalAccountStatus,
                portalLoginEmail: portalAccount?.portalLoginEmail,
                clientEmail: client.email || portalAccount?.email,
              }) || null;
              // Where the LAST set-up email actually went, which can differ from
              // where the next one will go once the client's email is corrected.
              const sentTo = isPending ? (portalAccount?.portalLoginEmail ?? "").trim().toLowerCase() || null : null;
              const addressChanged = Boolean(sentTo && loginEmail && sentTo !== loginEmail);
              const day = (d: Date | string) => new Date(d).toLocaleDateString("en-AU", { timeZone: getActiveTimeZone(), day: "numeric", month: "long", year: "numeric" });
              const statusLine = isActive
                ? `Using the portal as ${loginEmail ?? "this client"}${portalAccount?.portalLastSignedInAt ? `, last signed in ${day(portalAccount.portalLastSignedInAt)}` : ""}.`
                : isPending
                  ? portalAccount?.setupExpired
                    ? `A set-up link was sent to ${sentTo ?? loginEmail ?? "them"} but it has expired. Resend it.`
                    : `Set-up link sent to ${sentTo ?? loginEmail ?? "them"}${portalAccount?.portalSetupExpiresAt ? `, works until ${day(portalAccount.portalSetupExpiresAt)}` : ""}. Not finished yet.`
                  : isRevoked
                    ? "Portal access was turned off. Setting them up again turns it back on."
                    : "Not set up yet.";
              const sending = issuePortalAccountSetupLink.isPending;
              const sendingWhich = sending ? issuePortalAccountSetupLink.variables?.sendEmail : undefined;
              const noEmail = !loginEmail;
              const option = (title: string, body: string, action: React.ReactNode, tone = "") => (
                <div className={`flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between ${tone}`}>
                  <div className="min-w-0">
                    <h3 className="font-semibold">{title}</h3>
                    <p className="text-sm text-muted-foreground">{body}</p>
                  </div>
                  <div className="shrink-0">{action}</div>
                </div>
              );
              return <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/40 px-3 py-2 text-sm">
                  <Badge variant="outline">{isActive ? "On the portal" : isPending ? (portalAccount?.setupExpired ? "Link expired" : "Invite sent") : isRevoked ? "Turned off" : "Not set up"}</Badge>
                  <span className="text-muted-foreground">{statusLine}</span>
                </div>
                {addressChanged && (
                  <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
                    That link went to {sentTo}. The email on this client is now {loginEmail}, so Resend set up will send a fresh link there and make it their login.
                  </p>
                )}
                {noEmail && !isActive && (
                  <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
                    There's no email address on this client. Add one in Edit details first — their login is their email.
                  </p>
                )}
                {option(
                  "Set up first time",
                  "Emails them a link to set up their portal. They read and sign the service agreement first, then choose a password.",
                  <Button size="sm" disabled={sending || isActive || isPending || noEmail}
                    title={isActive ? "They are already on the portal." : isPending ? "A set-up link has already gone out — use Resend set up." : undefined}
                    onClick={() => issuePortalAccountSetupLink.mutate({ clientId, sendEmail: true })}>
                    <Mail className="mr-1.5 h-4 w-4" />{sending && sendingWhich && !isPending ? "Sending…" : "Send set-up email"}
                  </Button>,
                  "border-primary/25 bg-primary/5",
                )}
                {option(
                  "Resend set up",
                  "In case they didn't get the first one. The same email again, with a fresh link — the earlier link stops working.",
                  <Button size="sm" variant="outline" disabled={sending || !isPending || noEmail}
                    title={!isPending ? "Nothing has been sent yet — use Set up first time." : undefined}
                    onClick={() => issuePortalAccountSetupLink.mutate({ clientId, sendEmail: true })}>
                    <Mail className="mr-1.5 h-4 w-4" />{sending && sendingWhich && isPending ? "Sending…" : "Resend set-up email"}
                  </Button>,
                )}
                {option(
                  "Generate set up link",
                  "Makes the same link without sending anything, for you to copy and send however you like — text, Messenger, in person.",
                  <Button size="sm" variant="outline" disabled={sending || isActive || noEmail}
                    title={isActive ? "They are already on the portal." : undefined}
                    onClick={() => issuePortalAccountSetupLink.mutate({ clientId, sendEmail: false })}>
                    <Copy className="mr-1.5 h-4 w-4" />{sending && sendingWhich === false ? "Making link…" : "Generate link"}
                  </Button>,
                )}
                {option(
                  "View client portal",
                  "Their portal as they see it once they're set up. Read-only — changes nothing for them.",
                  <Button size="sm" variant="outline" onClick={() => navigate(`/portal/preview/${clientId}`)}>
                    View portal
                  </Button>,
                )}
                {(isActive || isPending) && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs">
                    {isActive && (
                      <button type="button" className="text-muted-foreground underline underline-offset-2 hover:text-foreground disabled:opacity-50"
                        disabled={sending}
                        onClick={() => issuePortalAccountSetupLink.mutate({ clientId, sendEmail: true })}
                        title="Emails a link to set a new password. Their current password keeps working until they do.">
                        Email a password reset
                      </button>
                    )}
                    <button type="button" className="text-destructive underline underline-offset-2"
                      onClick={() => setPortalAccountRevokeConfirm(true)}>
                      Turn off portal access
                    </button>
                  </div>
                )}
                <DialogFooter><Button variant="outline" onClick={() => setPortalLinkOpen(false)}>Close</Button></DialogFooter>
              </div>;
            })()}
            {!portalLink && portalRevokeConfirm && <div className="space-y-4"><p className="text-sm text-muted-foreground">Revoke the active client portal link now? It will stop working immediately and cannot be restored. Groomigo will not notify the client.</p><DialogFooter><Button variant="outline" onClick={() => setPortalRevokeConfirm(false)}>Keep active</Button><Button variant="destructive" disabled={revokePortalLink.isPending} onClick={() => revokePortalLink.mutate({ clientId })}>{revokePortalLink.isPending ? "Revoking…" : "Revoke link"}</Button></DialogFooter></div>}
            {!portalSetupLink && portalAccountRevokeConfirm && <div className="space-y-4"><p className="text-sm text-muted-foreground">Revoke this client’s portal login now? Their password will stop working and any pending setup link will be invalidated. Groomigo will not notify the client.</p><DialogFooter><Button variant="outline" onClick={() => setPortalAccountRevokeConfirm(false)}>Keep access</Button><Button variant="destructive" disabled={revokePortalAccount.isPending} onClick={() => revokePortalAccount.mutate({ clientId })}>{revokePortalAccount.isPending ? "Revoking…" : "Revoke login"}</Button></DialogFooter></div>}
            {portalLink && <div className="space-y-4"><p className="text-sm text-muted-foreground">Share this link manually. It expires {portalLinkExpiresAt ? new Date(portalLinkExpiresAt).toLocaleDateString("en-AU", { timeZone: getActiveTimeZone(), day: "numeric", month: "long", year: "numeric" }) : "in 30 days"}.</p><div className="rounded-lg border bg-muted/40 p-3 break-all text-xs">{portalLink}</div><DialogFooter><Button variant="outline" onClick={() => setPortalLinkOpen(false)}>Close</Button><Button onClick={() => { navigator.clipboard.writeText(portalLink); toast.success("Client portal link copied"); }}><Copy className="mr-1.5 h-4 w-4" /> Copy link</Button></DialogFooter></div>}
            {portalSetupLink && <div className="space-y-4"><p className="text-sm text-muted-foreground">Copy this set-up link and send it to {portalSetupEmail ?? "the client"} however suits. It expires {portalSetupExpiresAt ? new Date(portalSetupExpiresAt).toLocaleDateString("en-AU", { timeZone: getActiveTimeZone(), day: "numeric", month: "long", year: "numeric" }) : "in 30 days"}. It opens the agreement first, then they choose a password. Any earlier set-up link has stopped working.</p><div className="rounded-lg border bg-muted/40 p-3 break-all text-xs">{portalSetupLink}</div><DialogFooter><Button variant="outline" onClick={() => setPortalLinkOpen(false)}>Close</Button><Button onClick={() => { navigator.clipboard.writeText(portalSetupLink); toast.success("Client portal setup link copied"); }}><Copy className="mr-1.5 h-4 w-4" /> Copy setup link</Button></DialogFooter></div>}
          </DialogContent>
        </Dialog>

        <NewPortalMessageDialog
          open={portalMessageOpen}
          onOpenChange={setPortalMessageOpen}
          clientId={clientId}
        />
        <MoveTextQuestion
          open={moveTextCall !== null}
          onAnswer={(answer) => {
            const call = moveTextCall;
            setMoveTextCall(null);
            if (call && answer !== null) rescheduleAppointment.mutate({ ...call, textClient: answer });
          }}
        />
        {/* Hero header */}
        <div className="bg-card rounded-2xl border shadow-sm overflow-hidden">
          {/* The member's tier in metal across the top (Andy, 01/12/2026). */}
          {memberTier && <MemberTierBanner tier={memberTier} grooms={memberGrooms} />}
          <div className="p-6">
          <div className="flex items-start gap-5 flex-wrap">
            {/* Avatar, lifted onto the banner for a member. */}
            <div className={`h-16 w-16 rounded-full flex-shrink-0 ${memberTier ? "relative z-10 -mt-14 bg-card ring-4 ring-card shadow-md" : ""}`}>
            <div className="h-16 w-16 rounded-full bg-primary/10 flex items-center justify-center">
              <span className="text-2xl font-bold text-primary">
                {client.firstName[0]}{client.lastName[0]}
              </span>
            </div>
            </div>

            {/* Name + contact */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-3 flex-wrap">
                {/*
                  * break-words, and the column is min-w-0.
                  *
                  * A flex child with min-w-0 may shrink below its
                  * longest unbreakable word, and nothing here wrapped
                  * one — so "Blackaby" overflowed the column and
                  * printed straight over the "Edit details" button
                  * beside it. A name is exactly the string that cannot
                  * be relied on to contain a space in a useful place.
                  */}
                <h1 className="text-2xl font-bold font-display break-words">{client.firstName} {client.lastName}</h1>
                {/* VIP on every member's profile (Andy, 12/11/2026). */}
                {taggedMemberships.length > 0 && <VipMark className="scale-125" />}
                {memberTier && <MemberTierPill tier={memberTier} />}
                <Badge className={
                  client.status === "active" ? "bg-emerald-100 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900/50" :
                  client.status === "blocked" ? "bg-red-100 dark:bg-red-950/50 text-red-800 dark:text-red-300 border-red-200 dark:border-red-900/50" :
                  "bg-muted text-muted-foreground"
                }>
                  {client.status}
                </Badge>
                {taggedMemberships.map(m => (
                  <MembershipBadge key={m.id} tier={m.tier} name={m.name} note={memberTagNote(m)} onOpen={() => openMembership(m.id)} />
                ))}
                {/* Portal access, beside the name (Lauren, 19/11/2026: "need
                    to move Portal access up the top near their name"). It
                    was the last tile on the overview. Same gate as the
                    Client portal button, which it opens. */}
                {isAdmin && portalAccount && (() => {
                  const portal = portalAccessSummary(portalAccount, (when) =>
                    new Date(when).toLocaleDateString("en-AU", { timeZone: getActiveTimeZone() }));
                  return (
                    <button
                      type="button"
                      onClick={() => { setPortalLink(null); setPortalSetupLink(null); setPortalRevokeConfirm(false); setPortalAccountRevokeConfirm(false); setPortalLinkOpen(true); }}
                      title="Open client portal access"
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold hover:bg-muted ${portal.hasAccess
                        ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/50 dark:text-emerald-300"
                        : "border-border bg-muted/50 text-muted-foreground"}`}
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Portal access: {portal.label}
                      <span className="font-normal">· {portal.detail}</span>
                    </button>
                  );
                })()}
              </div>

              {/* Ticket 0167: pinned notes in bold under the name. */}
              {currentUser?.role !== "staff" && <PinnedClientNotes notes={clientNotesQuery.data?.notes} className="mt-2" />}

              <div className="flex items-center gap-4 mt-2 flex-wrap text-sm text-muted-foreground">
                {client.phone && (
                  <span className="flex items-center gap-1">
                    <a href={`tel:${client.phone}`} className="flex items-center gap-1.5 hover:text-foreground transition-colors">
                      <Phone className="h-3.5 w-3.5" /> {client.phone}
                    </a>
                    <TextClientLink phone={client.phone} />
                  </span>
                )}
                {client.email && (
                  <a href={`mailto:${client.email}`} className="flex items-center gap-1.5 hover:text-foreground transition-colors">
                    <Mail className="h-3.5 w-3.5" /> {client.email}
                  </a>
                )}
                {client.address && (
                  <span className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5" /> {client.address}
                  </span>
                )}
              </div>

              {/*
                * Andy, 04/11/2026: a Send SMS button on the card, and
                * "Move the 'Edit Details' button under the client name
                * and details section."
                *
                * Both sit with the details they act on rather than in
                * the corner opposite them. Edit details was over in the
                * "Client since" column, as far from the phone number it
                * edits as the card allows.
                */}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {/*
                  * Hidden from restricted staff rather than disabled.
                  * /clients IS open to them and /messages is NOT
                  * (shared/staffRoutes.ts), so for a groomer this
                  * button would be a door that bounces them — worse
                  * than no button. Same gate as Client portal and
                  * Quick actions above.
                  */}
                {isAdmin && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!client.phone}
                  title={client.phone
                    ? "Open this client's conversation in Messages"
                    : "No phone number on file for this client"}
                  onClick={() => navigate(`/messages?clientId=${clientId}`)}
                >
                  <MessageSquare className="h-3.5 w-3.5 mr-1.5" /> Send SMS
                </Button>
                )}
                {/* Ticket 0118: write to the client's portal instead of a
                    text, whether or not they have written in before. */}
                {isAdmin && (
                <Button variant="outline" size="sm" onClick={() => setPortalMessageOpen(true)} title="Send a message to this client's portal chat">
                  <MessageCircle className="h-3.5 w-3.5 mr-1.5" /> Portal message
                </Button>
                )}
                {/* outline, like Send SMS beside it. As ghost buttons these
                    two had invisible padding, so when the row wrapped on a
                    phone "Preferences" started a line indented from the
                    button above it. */}
                <Button
                  variant="outline" size="sm"
                  onClick={() => {
                    setEditDetailsForm({
                      firstName: client.firstName ?? "",
                      lastName: client.lastName ?? "",
                      email: client.email ?? "",
                      phone: client.phone ?? "",
                      address: client.address ?? "",
                      notes: client.notes ?? "",
                      referralSource: client.referralSource ?? "",
                      smsOptedOut: Boolean(client.smsOptedOutAt),
                      status: client.status ?? "active",
                    });
                    setEditDetailsOpen(true);
                  }}
                >
                  <Pencil className="h-3.5 w-3.5 mr-1.5" /> Edit details
                </Button>
                {/* Andy, 10/11/2026: "Add a preferences button within the
                    client details that has automated texts button option
                    to turn on or off."

                    The switch behind it is not new — it was a checkbox
                    buried in Edit details, four clicks and a scroll from
                    here, under a dialog headed with somebody's address.
                    Whether a client gets texted is not a contact detail;
                    it is a standing instruction from them, and it now has
                    a door of its own. */}
                <Button
                  variant="outline" size="sm"
                  onClick={() => setPreferencesOpen(true)}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 mr-1.5" /> Preferences
                </Button>
              </div>

              {(() => {
                // MoeGo's client tags. Most are informational, but a few mean
                // "do not take this booking" — BANNED, DONT BOOK IN, Refuse
                // new bookings, Owes money, MUST PRE-PAY — and those have to
                // read differently or they vanish into a row of grey chips.
                const tags = parseClientTags(client.moegoTags);
                if (tags.length === 0) return null;
                return (
                  <div className="mt-2 flex flex-wrap items-center gap-1">
                    {tags.map(tag => {
                      const tone = clientTagTone(tag);
                      return (
                        <span
                          key={tag}
                          className={`inline-flex items-center rounded px-2 py-0.5 text-[11px] font-semibold ${
                            tone === "blocking"
                              ? "bg-red-600 text-white"
                              : tone === "caution"
                                ? "bg-amber-500 text-white"
                                : "bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100"
                          }`}
                        >
                          {tag}
                        </span>
                      );
                    })}
                  </div>
                );
              })()}

              {client.moegoNotes?.trim() && (
                <p className="mt-2 whitespace-pre-wrap rounded-md bg-muted/60 px-2.5 py-2 text-xs leading-5 text-foreground">
                  {client.moegoNotes.trim()}
                </p>
              )}

              {client.status && client.status !== "active" && (
                /* Only when it is not the default: a badge on every one of
                   the salon's ~10,000 active clients would be noise, and
                   the whole point is that the exceptions stand out. */
                <div className="mt-1.5">
                  <Badge
                    variant={client.status === "blocked" ? "destructive" : "secondary"}
                    className="text-xs"
                  >
                    {CLIENT_STATUS_COPY[client.status as keyof typeof CLIENT_STATUS_COPY]?.label
                      ?? client.status}
                  </Badge>
                </div>
              )}

              {client.referralSource && (
                <p className="text-xs text-muted-foreground mt-1.5">Referred via: {client.referralSource}</p>
              )}
            </div>

            {/* Client since */}
            {/*
              * Full width below the name on a phone, its own column
              * from `sm` up. flex-shrink-0 on a narrow screen made this
              * hold its width and squeeze the name column until the
              * name overflowed; text-right then left "Delete client"
              * floating against the edge.
              *
              * pl-[84px] on a phone is the avatar (64px) plus the gap
              * (20px): without it this sat under the avatar, on a
              * different edge from every other line of the card.
              */}
            <div className="w-full pl-[84px] text-left sm:w-auto sm:pl-0 sm:text-right text-sm text-muted-foreground sm:flex-shrink-0">
              <p className="text-xs">Client since</p>
              <p className="font-medium text-foreground">
                {new Date(client.createdAt).toLocaleDateString("en-AU", { timeZone: getActiveTimeZone(), month: "short", year: "numeric" })}
              </p>
            </div>
          </div>

          {client.notes ? (
            <>
              <Separator className="my-4" />
              <p className="text-sm text-muted-foreground italic">{client.notes}</p>
            </>
          ) : (
            <>
              <Separator className="my-4" />
              <button
                className="text-left text-sm text-muted-foreground/70 hover:text-muted-foreground italic underline decoration-dotted underline-offset-2"
                onClick={() => {
                  setEditDetailsForm({
                    firstName: client.firstName ?? "",
                    lastName: client.lastName ?? "",
                    email: client.email ?? "",
                    phone: client.phone ?? "",
                    address: client.address ?? "",
                    notes: client.notes ?? "",
                    referralSource: client.referralSource ?? "",
                    smsOptedOut: Boolean(client.smsOptedOutAt),
                    status: client.status ?? "active",
                  });
                  setEditDetailsOpen(true);
                }}
              >
                + Add a note about this client (pickup arrangements, family bookings, preferences...)
              </button>
            </>
          )}

          {/*
            * Andy, 04/11/2026: "Delete client button is moving to the
            * very bottom of the client card as this won't be a heavily
            * used feature."
            *
            * It sat beside Edit details in the top corner, which gave a
            * destructive action the same prominence as the one staff
            * press daily. Owner-only still: users.role = "admin"
            * includes four groomers, so it is not the right gate for
            * something that removes a record.
            */}
          {memberTier && (
            <div className="mt-5 border-t pt-4">
              <div className="mb-3 flex items-baseline justify-between gap-2">
                <p className="text-sm font-semibold">Membership tier</p>
                <p className="text-xs text-muted-foreground">{groomCountLabel(memberGrooms)} with us</p>
              </div>
              <MemberTierLadder tier={memberTier} />
            </div>
          )}
          {isOwner && (
            <div className="mt-5 flex justify-end border-t pt-3">
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs text-muted-foreground hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                onClick={() => setConfirmDeleteClient(true)}
                title="Delete this client record. Refused if anything is attached."
              >
                <Trash2 className="h-3 w-3 mr-1" /> Delete client
              </Button>
            </div>
          )}
          </div>
        </div>

        {/* Straight under the client's own contact details.
            Lauren, 25/11/2026: "can this area be move up to just under
            the main contact details on the client card." It used to sit
            below the whole record, out of sight when a pickup number was
            needed. */}
        {isAdmin && (
          <Card>
            <CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-base"><UserRoundPlus className="h-4 w-4 text-primary" /> Pickup contacts</CardTitle><p className="text-sm text-muted-foreground">The primary client number and any contacts listed here are available when staff send a ready-for-pickup message after a completed appointment.</p></CardHeader>
            <CardContent className="space-y-3">
              {client.phone && <div className="flex items-center justify-between rounded-lg border bg-muted/30 px-3 py-2"><div><p className="text-sm font-medium">{client.firstName} {client.lastName} <Badge variant="outline" className="ml-1.5">Primary</Badge></p><p className="text-xs text-muted-foreground">{client.phone}</p></div></div>}
              {additionalContacts.map(contact => <div key={contact.id} className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2"><div className="min-w-0"><p className="text-sm font-medium truncate">{contact.name}{contact.relationship ? <span className="ml-1.5 text-xs font-normal text-muted-foreground">{contact.relationship}</span> : null}</p><p className="text-xs text-muted-foreground">{contact.phone}{contact.email ? ` · ${contact.email}` : ""}</p></div><Button size="icon" variant="ghost" className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive" title={`Remove ${contact.name}`} disabled={removeClientContact.isPending} onClick={() => removeClientContact.mutate({ clientId, contactId: contact.id })}><Trash2 className="h-4 w-4" /></Button></div>)}
              <div className="grid grid-cols-1 gap-2 border-t pt-3 sm:grid-cols-2 lg:grid-cols-4">
                <Input placeholder="Contact name" value={contactForm.name} onChange={event => setContactForm(current => ({ ...current, name: event.target.value }))} />
                <Input placeholder="Mobile number" value={contactForm.phone} onChange={event => setContactForm(current => ({ ...current, phone: event.target.value }))} />
                <Input placeholder="Relationship (optional)" value={contactForm.relationship} onChange={event => setContactForm(current => ({ ...current, relationship: event.target.value }))} />
                <div className="flex gap-2"><Input className="min-w-0" placeholder="Email (optional)" value={contactForm.email} onChange={event => setContactForm(current => ({ ...current, email: event.target.value }))} /><Button className="shrink-0" disabled={addClientContact.isPending || !contactForm.name.trim() || !contactForm.phone.trim()} onClick={() => addClientContact.mutate({ clientId, name: contactForm.name, phone: contactForm.phone, email: contactForm.email || undefined, relationship: contactForm.relationship || undefined })}>{addClientContact.isPending ? "Saving…" : "Add"}</Button></div>
              </div>
            </CardContent>
          </Card>
        )}

        <Dialog open={editDetailsOpen} onOpenChange={setEditDetailsOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader><DialogTitle>Edit client details</DialogTitle></DialogHeader>
            <div className="space-y-3">
              {/* Lauren, 17/11/2026: "wont let me edit the last name
                  spelling". There were no name fields here, and nowhere
                  else to fix one either. */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="edit-client-first-name">First name</Label>
                  <Input id="edit-client-first-name" value={editDetailsForm.firstName} maxLength={100} onChange={e => setEditDetailsForm(f => ({ ...f, firstName: e.target.value }))} />
                </div>
                <div>
                  <Label htmlFor="edit-client-last-name">Last name</Label>
                  <Input id="edit-client-last-name" value={editDetailsForm.lastName} maxLength={100} onChange={e => setEditDetailsForm(f => ({ ...f, lastName: e.target.value }))} />
                </div>
              </div>
              <div>
                <Label>Email</Label>
                <Input value={editDetailsForm.email} onChange={e => setEditDetailsForm(f => ({ ...f, email: e.target.value }))} placeholder="client@example.com" />
              </div>
              <div>
                {/* Until 30/10/2026 there was no way to change this —
                    anywhere. A number typed wrong at the counter was
                    permanent, and it is the number the salon rings and
                    texts. */}
                <Label>Phone</Label>
                <Input
                  inputMode="tel"
                  value={editDetailsForm.phone}
                  onChange={e => setEditDetailsForm(f => ({ ...f, phone: e.target.value }))}
                  placeholder="0431 322 218"
                />
              </div>
              <div>
                <Label>Address</Label>
                <Input value={editDetailsForm.address} onChange={e => setEditDetailsForm(f => ({ ...f, address: e.target.value }))} placeholder="123 Example St, Suburb" />
              </div>
              <div>
                <Label>Referral source</Label>
                <Input value={editDetailsForm.referralSource} onChange={e => setEditDetailsForm(f => ({ ...f, referralSource: e.target.value }))} placeholder="e.g. Instagram, word of mouth" />
              </div>
              {/*
                * Andy, 07/11/2026: "Have you sorted active, inactive etc
                * clients so they can be filtered yet?" The Clients page
                * had filtered and sorted on this column for months while
                * nothing could set it, so every client sat on the
                * `active` default and three of the four filter options
                * matched nothing. This is the missing half.
                *
                * Three options, not four. `lapsed` is computed from visit
                * history on the Reporting page, and a hand-set copy would
                * be a second answer that disagrees — see
                * shared/clientStatus.ts. A client already recorded as
                * lapsed still shows it, and is left alone unless somebody
                * actively picks something else.
                */}
              <div>
                <Label>Status</Label>
                <Select
                  value={editDetailsForm.status}
                  onValueChange={v => setEditDetailsForm(f => ({ ...f, status: v }))}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {SETTABLE_CLIENT_STATUSES.map(status => (
                      <SelectItem key={status} value={status}>
                        {CLIENT_STATUS_COPY[status].label}
                      </SelectItem>
                    ))}
                    {!isSettableClientStatus(editDetailsForm.status) && (
                      <SelectItem value={editDetailsForm.status} disabled>
                        {CLIENT_STATUS_COPY.lapsed.label}
                      </SelectItem>
                    )}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground mt-1.5">
                  {CLIENT_STATUS_COPY[editDetailsForm.status as keyof typeof CLIENT_STATUS_COPY]?.meaning}
                </p>
              </div>
              {/*
                * Chris Roulstone, via Lauren, 03/11/2026: "he asked if he
                * is on a reoccurring booking can he NOT get reminder
                * texts. How do I turn off any texts to him."
                *
                * The field was already honoured everywhere that matters -
                * mass texts exclude it, booking confirmations refuse on
                * it - but until now only the client replying STOP could
                * set it, so somebody who asked a person instead could not
                * be opted out at all.
                *
                * The caption says what this does NOT cover on purpose. It
                * stops automated sends; it cannot stop a groomer typing a
                * message, and promising otherwise would be worse than
                * saying nothing.
                */}
              {/* The automated-texts switch moved to Preferences on
                  10/11/2026 and is deliberately NOT here as well. Two
                  controls for one column means one of them is read from a
                  form that was loaded before the other changed it, and
                  the loser silently wins on save. Saving this dialog no
                  longer sends the field at all. */}
              <div>
                <Label>Notes</Label>
                <Textarea
                  value={editDetailsForm.notes}
                  onChange={e => setEditDetailsForm(f => ({ ...f, notes: e.target.value }))}
                  placeholder="e.g. Dad Raymond usually does pickup and drop-off — we text him too. Sister's dogs (Mae) are often booked the same day."
                  rows={4}
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setEditDetailsOpen(false)} disabled={updateClientDetails.isPending}>Cancel</Button>
              <Button
                onClick={() => {
                  /* smsOptedOut is dropped, not passed through: it is
                     owned by Preferences now, and sending a value this
                     form loaded minutes ago would undo a change made
                     there in between. */
                  const { status, smsOptedOut: _ownedByPreferences, ...rest } = editDetailsForm;
                  updateClientDetails.mutate({
                    clientId,
                    ...rest,
                    ...(isSettableClientStatus(status) ? { status } : {}),
                  });
                }}
                disabled={updateClientDetails.isPending || !cleanClientName(editDetailsForm.firstName)}
                title={cleanClientName(editDetailsForm.firstName) ? undefined : "A client needs a first name"}
              >
                {updateClientDetails.isPending ? "Saving…" : "Save changes"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/*
          * What this client has asked the salon to do, as opposed to how
          * to reach them.
          *
          * Andy, 10/11/2026: "Add a preferences button within the client
          * details that has automated texts button option to turn on or
          * off."
          *
          * One switch today and room for the next one. It saves on the
          * flick rather than behind a Save button, because there is
          * nothing here to get half-right and a preference somebody
          * forgot to save is a client who keeps being texted.
          */}
        <Dialog open={preferencesOpen} onOpenChange={setPreferencesOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Preferences</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-4 rounded-lg border p-3">
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-medium">Automated texts</p>
                  <p className="text-xs text-muted-foreground">
                    Reminders, booking confirmations and mass texts. Turning this off
                    does not stop a groomer texting them by hand, and a reply to a
                    missed call still goes out &mdash; so this promises only what it
                    can keep.
                  </p>
                  {client.smsOptedOutAt && (
                    <p className="text-xs text-muted-foreground">
                      Turned off {new Date(client.smsOptedOutAt).toLocaleDateString("en-AU", {
                        timeZone: getActiveTimeZone(), day: "numeric", month: "short", year: "numeric",
                      })}
                    </p>
                  )}
                </div>
                {/* On means they GET them. The column underneath records
                    the opposite — smsOptedOutAt — and showing a switch
                    labelled by what it prevents is how somebody turns
                    texts off by turning something on. */}
                <Switch
                  checked={!client.smsOptedOutAt}
                  disabled={updateClientDetails.isPending}
                  aria-label="Automated texts"
                  onCheckedChange={next => updateClientDetails.mutate({ clientId, smsOptedOut: !next })}
                />
              </div>
              {/* Two narrower switches (Andy, 11/11/2026), after Lauren
                  cancelled a sick dog and did not want the owner texted
                  "call us any time to rebook". Each stops ONE automated
                  text for this client; the switch above still stops them
                  all, so these read as off and locked while it is off. */}
              {([
                { key: "confirmationSmsOff", at: client.confirmationSmsOffAt, title: "Booking confirmation texts", help: "The text sent when a booking is made for them." },
                { key: "cancellationSmsOff", at: client.cancellationSmsOffAt, title: "Cancellation texts", help: "The text sent when one of their bookings is cancelled." },
              ] as const).map((item) => (
                <div key={item.key} className="flex items-start justify-between gap-4 rounded-lg border p-3">
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-medium">{item.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {client.smsOptedOutAt ? "Off while automated texts are off." : item.help}
                    </p>
                    {!client.smsOptedOutAt && item.at && (
                      <p className="text-xs text-muted-foreground">
                        Turned off {new Date(item.at).toLocaleDateString("en-AU", {
                          timeZone: getActiveTimeZone(), day: "numeric", month: "short", year: "numeric",
                        })}
                      </p>
                    )}
                  </div>
                  <Switch
                    checked={!client.smsOptedOutAt && !item.at}
                    disabled={updateClientDetails.isPending || Boolean(client.smsOptedOutAt)}
                    aria-label={item.title}
                    onCheckedChange={next => updateClientDetails.mutate({ clientId, [item.key]: !next })}
                  />
                </div>
              ))}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setPreferencesOpen(false)}>Done</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>



        {/* Stats row */}
        {/* The four-tile row that used to sit here is gone. Every figure
            on it was already elsewhere — Pets, Bookings and Memberships
            are counted in the rail, and the eight tiles on Overview
            carry the rest — and its "Total Spend" disagreed with them.
            It summed the price of every appointment including cancelled
            and unpaid ones, so Carole Adams read $1,580 spent beside
            $3,838 actually paid, with nothing to say which was which. */}

        {/* Last / Next visit */}
        {(lastVisit || todaysVisits.length > 0 || nextVisit) && (
          <div className="flex gap-3 flex-wrap">
            {/* Brisbane dates, always: "AEST timezone. No alternatives." */}
            {lastVisit && (
              <div className="flex items-center gap-2 text-sm bg-card border rounded-lg px-3 py-2">
                <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="text-muted-foreground">Last visit:</span>
                <span className="font-medium">{new Date(lastVisit).toLocaleDateString("en-AU", { timeZone: BRISBANE_TIME_ZONE, day: "numeric", month: "short", year: "numeric" })}</span>
              </div>
            )}
            {todaysVisits.length > 0 && (
              <div className="flex items-center gap-2 text-sm bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 rounded-lg px-3 py-2">
                <CalendarDays className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                <span className="text-muted-foreground">Today:</span>
                <span className="font-medium text-emerald-800 dark:text-emerald-300">
                  {new Date(todaysVisits[0].scheduledStart).toLocaleTimeString("en-AU", { timeZone: BRISBANE_TIME_ZONE, hour: "numeric", minute: "2-digit", hour12: true })}
                </span>
                <span className="text-muted-foreground text-xs">({Array.from(new Set(todaysVisits.map((a) => a.petName).filter(Boolean))).join(" & ")})</span>
              </div>
            )}
            {nextVisit && (
              <div className="flex items-center gap-2 text-sm bg-primary/5 border border-primary/20 rounded-lg px-3 py-2">
                <CalendarDays className="h-3.5 w-3.5 text-primary" />
                <span className="text-muted-foreground">Next visit:</span>
                <span className="font-medium text-primary">{new Date(nextVisit.scheduledStart).toLocaleDateString("en-AU", { timeZone: BRISBANE_TIME_ZONE, weekday: "short", day: "numeric", month: "short", year: "numeric" })} at {new Date(nextVisit.scheduledStart).toLocaleTimeString("en-AU", { timeZone: BRISBANE_TIME_ZONE, hour: "numeric", minute: "2-digit", hour12: true })}</span>
                <span className="text-muted-foreground text-xs">({nextVisit.petName})</span>
              </div>
            )}
          </div>
        )}

        {/* The sections, across the top.
            Andy, 10/11/2026: "change the side bar buttons (overview,
            bookings, pets etc) and make them horizontally aligned with
            the pets directly under that."

            This was a vertical rail, on the reasoning that five
            horizontal tabs could not grow to twelve sections without
            wrapping into an unreadable row. That was true of a strip of
            natural-width tabs inside a 1024px column. It is not true of
            a GRID across a full-width page: ten even cells, five to a
            row on a laptop and all ten in one row from 2xl, so nothing
            wraps and nothing is ragged — which was the property the rail
            was built to get in the first place. */}
        <Tabs
          value={activeClientTab}
          onValueChange={setActiveClientTab}
          orientation="horizontal"
          className="flex flex-col gap-5"
        >
          {/* The rail is a column that runs the height of the record, not
              a list that stops after its last item. Without items-start
              the grid stretches it, so the divider runs the full length;
              the nav inside stays stuck to the top while you scroll. */}
          {/* A line under the sections rather than beside them, now
              that they run across the top. */}
          <div className="lg:border-b lg:border-border lg:pb-3">
          {/* tabs-rail squares the corners. index.css paints every tab list
              as a pill — right for a short, wide segmented control and an
              ellipse on a rail ten items tall, which closed over Overview
              at the top and History at the bottom.

              That rule is UNLAYERED, so it beats Tailwind utilities
              whatever their specificity: the `bg-transparent p-0` that
              used to be here never applied, and reading it would tell you
              the rail was unpainted when it was not. Removed rather than
              left to mislead — the stylesheet owns the fill, the border
              and the padding. */}
          {/* Two even columns on a phone, a vertical list from lg.

              Andy, 09/11/2026, with a photo of the client record:
              "Alignment is a bit off on these tabs. Maybe more of a
              centralised look with highlighted tabs able to be
              selected."

              It was a wrapped row of natural-width chips, so the ten
              items fell 3 / 2 / 3 / 2 and every row ended at a different
              place with a ragged gap down the right. Wrapping decides
              that from label lengths, which no amount of justifying
              fixes — centring a row of three wide chips and a row of two
              narrow ones still gives two different rows.

              A grid takes the decision away: five even rows, every chip
              the same width, nothing ragged. The rail at lg is unchanged
              — there it is one column already.

              One column below 360px. Two columns there leave a 136px
              chip, and "Memberships (12)" needs 122 of it before the
              icon and the padding, so the longest few labels truncate.
              Above that the pair fits with room to spare, measured at
              375 and 430 with three-digit counts. 360 is the width the
              arithmetic changes at, not a device. */}
          <TabsList className="tabs-rail grid h-auto w-full grid-cols-1 gap-1.5 min-[360px]:grid-cols-2 lg:grid-cols-5 2xl:grid-cols-10">
            {[
              { value: "overview", label: "Overview", icon: LayoutDashboard },
              { value: "pets", label: `Pets (${cardPets.length})`, icon: Dog },
              // Upcoming only (Lauren, 12/11/2026): "Bookings (22)" counted
              // twenty past visits; History keeps its own count beneath.
              // Same bucketing as the Upcoming sub-tab, so they always agree.
              { value: "appointments", label: `Bookings (${bookingCounts.upcoming})`, icon: CalendarDays },
              { value: "memberships", label: `Memberships (${memberships.length})`, icon: Award },
              { value: "payments", label: `Payments (${groupPayments(payments).length})`, icon: CreditCard },
              { value: "agreements", label: "Agreements", icon: FileSignature },
              { value: "packages", label: "Packages", icon: PackageOpen },
              { value: "paperwork", label: "Vaccinations", icon: Syringe },
              { value: "reviews", label: "Reviews", icon: Star },
              { value: "activity", label: `History (${petMembershipEvents.length})`, icon: History },
            ].map(item => (
              <TabsTrigger
                key={item.value}
                value={item.value}
                /* flex-none and h-auto undo two things the shadcn
                   TabsTrigger base assumes, both right for a single-row
                   equal-width tab strip and wrong for this.

                   `flex-1` gives every trigger flex-basis:0. It is inert
                   inside the grid on a phone, but from lg the rail is a
                   flex COLUMN, and there flex-basis:0 makes each of the
                   ten items stretch to share the column's height.

                   `h-[calc(100%-1px)]` is a percentage of a container
                   that is h-auto, so it has nothing to resolve against.

                   Nothing here sets the radius, the colours or the
                   selected state: index.css styles [role="tab"] without a
                   layer, which beats a Tailwind utility whatever its
                   specificity. A `rounded-lg` and three
                   `data-[state=active]:*` classes used to sit here doing
                   exactly nothing, and reading them told you the active
                   tab was a pale tint when the stylesheet was painting it
                   a brand gradient.

                   px-2 rather than px-3: at 375px the two-column cell is
                   164px, and "Memberships (2)" wanted 115 of the 114 the
                   wider padding left it — truncated by a single pixel.
                   Eight pixels back puts every label inside its chip with
                   room for three-digit counts. */
                /* Centred at every width now. The left edge existed so
                   ten labels stacked in a column had a common edge to
                   read down; in a row across the top each chip is its own
                   cell and a centred label sits in the middle of it. */
                className="h-auto w-full flex-none justify-center gap-2 px-2 py-2 text-sm lg:px-3"
              >
                <item.icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{item.label}</span>
              </TabsTrigger>
            ))}
          </TabsList>
          </div>

          <div className="min-w-0">
          <TabsContent value="overview" className="mt-0">
            <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,19rem)] xl:items-start">
              <div className="min-w-0 space-y-4">
                <ClientMetrics clientId={clientId} />

                <ClientWaitlistPanel clientId={clientId} onEdit={setEditWaitlistId} />

                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="flex items-center justify-between gap-2 text-base">
                      Upcoming appointments
                      <span className="flex items-center gap-1">
                        {/* Lauren, 06/11/2026, after setting a year of
                            bookings: "I want to send her a list of all her
                            dates in a sms too if possible." It belongs
                            beside the list it is about. */}
                        {upcomingBookings.length > 0 && (
                          <TextUpcomingDatesButton clientId={clientId} />
                        )}
                        <Button variant="ghost" size="sm" className="h-7 text-xs"
                          onClick={() => setActiveClientTab("appointments")}>
                          View all
                        </Button>
                      </span>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {upcomingBookings.length === 0 && (
                      <p className="text-sm text-muted-foreground">Nothing booked in.</p>
                    )}
                    {upcomingBookings.map(a => (
                      <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2.5">
                        <div className="min-w-0">
                          {/* Not truncated: "Teddy · Classic Gro…" hides
                              the one thing the row is for. The parent is
                              min-w-0 inside a flex-wrap row, so this wraps
                              to a second line instead of being cut. */}
                          <p className="text-sm font-medium">
                            {a.petName} &middot; {SERVICE_LABELS[a.serviceType] ?? a.serviceType}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {new Date(a.scheduledStart).toLocaleDateString("en-AU", { timeZone: getActiveTimeZone(), weekday: "short", day: "numeric", month: "short", year: "numeric" })}
                            {" · "}
                            {new Date(a.scheduledStart).toLocaleTimeString("en-AU", { timeZone: getActiveTimeZone(), hour: "numeric", minute: "2-digit", hour12: true })}
                            {a.staffName ? ` · ${a.staffName}` : ""}
                          </p>
                        </div>
                        <span className="text-sm font-medium tabular-nums">
                          {a.price ? `$${parseFloat(a.price).toFixed(2)}` : "—"}
                        </span>
                      </div>
                    ))}
                  </CardContent>
                </Card>

                <ClientNotesPanel clientId={clientId} />
              </div>

              <div className="min-w-0">
                <ClientPetsAside
                  clientId={clientId}
                  pets={pets}
                  vipPetIds={new Set(pets.filter(pet => (petMemberships[pet.id] ?? []).some(m => showsMemberTag(m.status))).map(pet => pet.id))}
                />
              </div>
            </div>
          </TabsContent>

          <TabsContent value="agreements" className="mt-0">
            <ClientAgreementsPanel
              clientId={clientId}
              clientName={`${client.firstName ?? ""} ${client.lastName ?? ""}`.trim()}
            />
          </TabsContent>

          <TabsContent value="packages" className="mt-0">
            <ClientPackagesPanel clientId={clientId} />
          </TabsContent>

          <TabsContent value="paperwork" className="mt-0">
            <PetPaperworkPanel clientId={clientId} />
          </TabsContent>

          <TabsContent value="reviews" className="mt-0">
            <ClientReviewsPanel clientId={clientId} />
          </TabsContent>

          {/* ── Pets tab ── */}
          <TabsContent value="pets" className="mt-0">
            {/* Adding, renaming and removing a dog. A card could change
                weight, size, codes and groomer but not its name or
                breed, and there was no way to remove one at all. */}
            <div className="mb-3 flex justify-end">
              <Button size="sm" className="gap-1.5" onClick={() => setPetEditor({ pet: null })}>
                <Plus className="h-4 w-4" /> Add a dog
              </Button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {cardPets.length === 0 && <p className="text-muted-foreground text-sm sm:col-span-2 lg:col-span-3">No pets on file.</p>}
              {cardPets.map(pet => {
                const pMemberships = petMemberships[pet.id] ?? [];
                const activePetMembership = pMemberships.find(m => showsMemberTag(m.status));
                return (
                  <Card
                    key={pet.id}
                    id={`pet-${pet.id}`}
                    ref={pet.id === petFromUrl ? highlightedPetRef : undefined}
                    className={`relative overflow-hidden ${pet.id === petFromUrl ? "ring-2 ring-primary/60" : ""} ${pet.status === "departed" ? "border-amber-300 dark:border-amber-800 bg-gradient-to-br from-amber-50/80 dark:from-amber-950/80 via-card to-red-50/50 dark:to-red-950/50 shadow-[0_0_0_1px_rgba(245,158,11,0.12)]" : ""}`}>
                    {/* Colour strip */}
                    <div className="h-1.5 w-full" style={{ background: pet.status === "departed" ? "#d97706" : activePetMembership ? (TIER_COLOURS[activePetMembership.tier]?.text.replace("text-", "var(--") ?? "#6366f1") : "#6366f1" }} />
                    {pet.status === "departed" && (
                      <div className="absolute right-3 top-4 flex h-9 w-9 items-center justify-center rounded-full border-2 border-amber-300 dark:border-amber-800 bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 shadow-sm" title="Memorial — passed away">
                        <HeartCrack className="h-4 w-4" aria-hidden="true" />
                      </div>
                    )}
                    <CardHeader className="pb-2 pt-4 px-4">
                      <CardTitle className="text-base space-y-1.5">
                        {/* Photo and name own the first line. `pr-10` only when
                            departed, to clear the memorial icon pinned to the
                            card's top-right corner. */}
                        <div className={`flex items-center gap-2 min-w-0 ${pet.status === "departed" ? "pr-10" : ""}`}>
                          {/* Same photo the Workflow board shows, from the
                              same endpoint, so the dog is recognisable in
                              both places rather than a photo existing here
                              and a letter appearing there. */}
                          <PetAvatar petId={pet.id} petName={pet.name} className="h-8 w-8" version={photoRefresh} />
                          <span className="truncate">{pet.name}</span>
                          {/* Covered by an active plan, including the second
                              dog on an x2 plan (membershipsByCoveredPet). */}
                          {pMemberships.some(m => showsMemberTag(m.status)) && <VipMark />}
                          <button
                            type="button"
                            className="ml-auto shrink-0 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                            aria-label={`Edit ${pet.name}`}
                            onClick={() => setPetEditor({ pet: { id: pet.id, name: pet.name, breed: pet.breed, sizeBand: pet.sizeBand, gender: pet.gender, desexed: pet.desexed, colour: pet.colour } })}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        {/* Badges go UNDER the photo and name. They used to sit
                            beside them in a justify-between row, where a tier
                            name like "Gold VIP Styled - Giant (36-80 kg)" had
                            nowhere to go and ran into the dog's name. */}
                        {(pet.status === "departed" || activePetMembership) && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {pet.status === "departed" && (
                              <Badge variant="outline" className="border-amber-400 bg-amber-100 dark:bg-amber-950/50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-900 dark:text-amber-200">
                                <HeartCrack className="mr-1 h-3 w-3" /> Memorial · Passed away
                              </Badge>
                            )}
                            {activePetMembership && (
                              <MembershipBadge tier={activePetMembership.tier} name={activePetMembership.name} note={memberTagNote(activePetMembership)} onOpen={() => openMembership(activePetMembership.id)} />
                            )}
                          </div>
                        )}
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="px-4 pb-4 space-y-1.5 text-sm">
                      {/* The dog's codes, editable. They were read-only
                          chips until 22/10/2026 — the salon could see
                          "SENSITIVE" but only a database write could add
                          it. The picker offers the catalogue and still
                          takes anything typed, because the person who
                          finds out a dog bites is holding it. */}
                      <PetCodePicker
                        petId={pet.id}
                        petName={pet.name}
                        codes={pet.moegoCodeLabels}
                      />
                      {/* Every note written on this dog, newest first.
                          They already existed one per appointment, but
                          reading them back meant opening bookings one at
                          a time — so nobody did, and what happened last
                          groom never reached the groomer doing this one. */}
                      <PetNoteArchive appointments={appointments} styleNotes={styleNotes} petId={pet.id} petName={pet.name} />
                      <div className="flex items-start gap-2 overflow-x-auto pb-1">
                        {(photosByPet[pet.id] ?? []).slice(0, 6).map(photo => (
                          <div key={photo.id} className="relative shrink-0 group">
                            <a href={photo.url} target="_blank" rel="noreferrer" className="block" title={photo.caption ?? "View groom photo"}>
                              <img src={photo.url} alt={photo.caption ?? `${pet.name} groom photo`} className="h-16 w-16 rounded-lg object-cover border transition-transform duration-200 group-hover:scale-105" />
                            </a>
                            {/* Always visible rather than revealed on hover: the
                                salon floor works on tablets and phones, where
                                there is no hover and a hidden control is no
                                control at all. */}
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePhoto({ photoId: photo.id, petId: pet.id, petName: pet.name })}
                              aria-label={`Remove this photo from ${pet.name}`}
                              title={`Remove this photo from ${pet.name}`}
                              className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full border border-background bg-foreground/75 text-background shadow-sm transition-colors hover:bg-destructive hover:text-destructive-foreground"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                        <label className="h-16 w-16 shrink-0 cursor-pointer rounded-lg border border-dashed border-primary/40 bg-primary/5 text-primary flex flex-col items-center justify-center gap-1 text-[10px] font-medium hover:bg-primary/10 transition-colors">
                          <ImagePlus className="h-4 w-4" />
                          {uploadingPhotoForPetId === pet.id ? "Uploading" : "Add photo"}
                          <input
                            type="file"
                            accept="image/*"
                            className="sr-only"
                            disabled={uploadingPhotoForPetId === pet.id}
                            onChange={event => {
                              const file = event.target.files?.[0];
                              if (file) void handleGroomPhotoUpload(pet.id, file);
                              event.currentTarget.value = "";
                            }}
                          />
                        </label>
                      </div>
                      {pet.breed && <p><span className="text-muted-foreground">Breed:</span> <span className="font-medium">{pet.breed}</span></p>}
                      {/* Fix desk 0177: a household's same-breed dogs looked
                          identical here. Set from the pencil, under Colour. */}
                      {dogColourLabel(pet.colour) && <p><span className="text-muted-foreground">Colour:</span> <span className="font-medium">{dogColourLabel(pet.colour)}</span></p>}
                      <div className="flex flex-wrap items-center gap-4">
                        {editingWeightPetId === pet.id ? (
                          <div className="flex flex-wrap items-center gap-2 rounded-md bg-primary/5 px-2 py-1.5">
                            <Label htmlFor={`pet-weight-${pet.id}`} className="text-xs text-muted-foreground">Weight (kg)</Label>
                            <Input
                              id={`pet-weight-${pet.id}`}
                              type="number"
                              min="0"
                              max="80"
                              step="0.1"
                              inputMode="decimal"
                              className="h-8 w-24 bg-background text-sm"
                              value={weightDraft}
                              onChange={event => setWeightDraft(event.target.value)}
                              aria-describedby={`pet-weight-help-${pet.id}`}
                            />
                            <span id={`pet-weight-help-${pet.id}`} className="text-[11px] text-muted-foreground">Leave blank if unknown</span>
                            <Button
                              type="button"
                              size="sm"
                              className="h-8"
                              disabled={updatePetWeight.isPending}
                              onClick={() => {
                                const enteredWeight = weightDraft.trim();
                                const parsedWeight = enteredWeight === "" ? null : Number(enteredWeight);
                                if (parsedWeight !== null && (!Number.isFinite(parsedWeight) || parsedWeight < 0 || parsedWeight > 80)) {
                                  toast.error("Enter a weight from 0 to 80 kg, or leave it blank if unknown");
                                  return;
                                }
                                updatePetWeight.mutate({ petId: pet.id, weightKg: parsedWeight });
                              }}
                            >
                              {updatePetWeight.isPending ? "Saving" : "Save"}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-8"
                              disabled={updatePetWeight.isPending}
                              onClick={() => { setEditingWeightPetId(null); setWeightDraft(""); }}
                            >
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <p><span className="text-muted-foreground">Weight:</span> {pet.weightKg ? `${pet.weightKg} kg` : "Not recorded"}</p>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2 text-xs"
                              onClick={() => { setEditingWeightPetId(pet.id); setWeightDraft(pet.weightKg ?? ""); }}
                            >
                              Edit weight
                            </Button>
                            {/* Opened on demand, not with the card: a client
                                can have six dogs and six history queries on
                                every page load is the shape of problem that
                                took the salon down on 05/11/2026. */}
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2 text-xs"
                              aria-expanded={weightHistoryPetId === pet.id}
                              onClick={() => setWeightHistoryPetId((current) => current === pet.id ? null : pet.id)}
                            >
                              {weightHistoryPetId === pet.id ? "Hide history" : "History"}
                            </Button>
                          </div>
                        )}
                        <PetWeightHistoryPanel
                          petId={pet.id}
                          petName={pet.name}
                          open={weightHistoryPetId === pet.id}
                        />
                        <p><span className="text-muted-foreground">Gender:</span> {pet.gender === "male" ? "Male" : pet.gender === "female" ? "Female" : "Not known"}{pet.desexed ? " (desexed)" : ""}</p>
                      </div>
                      {/* Size band. Shown next to the weight because they
                          answer different questions: the weight is what the
                          dog weighed, the band is what it grooms like — and
                          most dogs here have a band and no weight, because
                          MoeGo never gave us one. Recording a weight sets
                          the band automatically; this is for the dogs
                          nobody is going to put on the scales. */}
                      {/*
                        * w-full, not a fixed width.
                        *
                        * Andy, 05/11/2026, with a photo of this card:
                        * "Fix alignment so no boxes are cut off." At
                        * w-[200px] these two dropdowns were the only
                        * things in the card that did not reach its
                        * right edge — every other box sat 16px from
                        * each side, and these stopped at 42, so they
                        * read as truncated. The pet card is a narrow
                        * column whose width changes with the layout,
                        * so any fixed width is wrong at most sizes.
                        *
                        * w-full and not flex-1: the Size row carries a
                        * third item, the "from the recorded weight"
                        * caption, so flex-1 makes the box share the
                        * line with it and the dropdown collapses to
                        * 46px. Measured both on the real card before
                        * choosing. w-full puts the box on its own
                        * line at the card's full width, which is what
                        * every other box in the card already does.
                        *
                        * min-w-0 because a flex item will not shrink
                        * below its content otherwise, which is how a
                        * long groomer name would push the box back
                        * out past the edge.
                        */}
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-muted-foreground text-sm">Size:</span>
                        <Select
                          value={pet.sizeBand ?? "none"}
                          onValueChange={(value) =>
                            updatePetSizeBand.mutate({
                              petId: pet.id,
                              sizeBand: value === "none" ? null : (value as DogSizeBand),
                            })
                          }
                        >
                          <SelectTrigger className="h-8 w-full min-w-0 text-sm"><SelectValue placeholder="Not set" /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">Not set</SelectItem>
                            {SIZE_BAND_IDS.map((band) => (
                              <SelectItem key={band} value={band}>{sizeBandLabel(band)}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {pet.sizeBandSource && (
                          <span className="text-[11px] text-muted-foreground">
                            {SIZE_BAND_SOURCE_LABELS[pet.sizeBandSource as SizeBandSource] ?? pet.sizeBandSource}
                          </span>
                        )}
                      </div>
                      {/* The groomer this dog usually goes to.
                          Kept on the whiteboard in red marker until now
                          ("Char", "Ash"), which meant it was also what the
                          MoeGo import had nothing to fall back on when it
                          could not resolve a staff name — 107 forward
                          bookings landed on no column for want of it. */}
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-muted-foreground text-sm">Usually:</span>
                        <Select
                          value={pet.preferredGroomerId ? String(pet.preferredGroomerId) : "none"}
                          onValueChange={(value) =>
                            updatePreferredGroomer.mutate({
                              petId: pet.id,
                              preferredGroomerId: value === "none" ? null : Number(value),
                            })
                          }
                        >
                          <SelectTrigger className="h-8 w-full min-w-0 text-sm" aria-label={`Usual groomer for ${pet.name}`}>
                            <SelectValue placeholder="No preference" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">No preference</SelectItem>
                            {(staffList ?? [])
                              .filter((member: { isActive?: boolean | number }) => member.isActive !== false && member.isActive !== 0)
                              .map((member: { id: number; name: string }) => (
                                <SelectItem key={member.id} value={String(member.id)}>{member.name}</SelectItem>
                              ))}
                          </SelectContent>
                        </Select>
                      </div>
                      {/* A dog that is not a real customer's. Owner-only,
                          because taking a dog out of the salon's figures is
                          not a groomer's call. It does NOT hide him from the
                          calendar — the point of a test dog is seeing him
                          while testing. */}
                      {isAdmin && (
                        <label className="flex items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            className="h-3.5 w-3.5 accent-violet-700"
                            checked={Boolean((pet as { isTest?: boolean }).isTest)}
                            disabled={setPetTestFlag.isPending}
                            onChange={(e) => setPetTestFlag.mutate({ petId: pet.id, isTest: e.target.checked })}
                          />
                          <span className="text-muted-foreground">Test dog — keep out of the salon’s figures</span>
                        </label>
                      )}
                      {(pet as { isTest?: boolean }).isTest && (
                        <span className="inline-flex rounded-sm border border-border bg-card/70 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                          Test
                        </span>
                      )}
                      {pet.coatType && <p><span className="text-muted-foreground">Coat:</span> {pet.coatType}</p>}
                      {pet.colour && <p><span className="text-muted-foreground">Colour:</span> {pet.colour}</p>}
                      {(pet.alertLevel === "danger" || pet.alertLevel === "caution") && (
                        <div className="mt-2">
                          <AlertBadge level={pet.alertLevel} warnings={pet.warnings} />
                        </div>
                      )}
                      {pet.behaviourNotes && (
                        <div className="mt-2 p-2 bg-amber-50 dark:bg-amber-950/40 rounded text-xs text-amber-800 dark:text-amber-300 border border-amber-100 dark:border-amber-950/50">
                          <span className="font-semibold">Behaviour:</span> {pet.behaviourNotes}
                        </div>
                      )}
                      {pet.groomingNotes && (
                        <div className="mt-1 p-2 bg-blue-50 dark:bg-blue-950/40 rounded text-xs text-blue-800 dark:text-blue-300 border border-blue-100 dark:border-blue-950/50">
                          <span className="font-semibold">Grooming:</span> {pet.groomingNotes}
                        </div>
                      )}
                      {/* All memberships for this pet */}
                      {pMemberships.length > 0 && (
                        <div className="mt-2 pt-2 border-t space-y-1">
                          {pMemberships.map(m => (
                            <div key={m.id} className="flex items-center justify-between gap-2 text-xs">
                              {/* min-w-0 lets the pill truncate instead of
                                  shoving the price off the row. */}
                              <div className="min-w-0">
                                <MembershipBadge tier={m.tier} name={m.name} note={memberTagNote(m)} onOpen={() => openMembership(m.id)} />
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5">
                                <span className="text-muted-foreground">${m.pricePerCycle}/wk</span>
                                {isAdmin && pet.status === "departed" && !["cancelled", "expired"].includes(m.status) && (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-6 px-2 text-[10px]"
                                    onClick={() => {
                                      setMembershipAction({ membershipId: m.id, petId: pet.id, petName: pet.name, membershipName: m.name });
                                      setDepartureMembershipAction("transfer");
                                      setReplacementPetId("");
                                      setShowMembershipActionSummary(false);
                                    }}
                                  >
                                    Manage
                                  </Button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                      {isAdmin && pet.status !== "departed" && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="mt-2 h-8 w-full border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 hover:text-amber-900 dark:hover:text-amber-200"
                          onClick={() => setDepartedPet({ id: pet.id, name: pet.name })}
                        >
                          <HeartCrack className="mr-1.5 h-3.5 w-3.5" /> Record passing
                        </Button>
                      )}
                      {/* Andy, 10/11/2026: "Let's make an 'archive dog'
                          button." For a dog that has stopped coming or a
                          duplicate record — so nobody has to record a
                          death to get it off the booking list. Every
                          groomer, not just admins: "All groomers should
                          have access." */}
                      {isPetCurrent(pet.status) && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="mt-2 h-8 w-full text-muted-foreground"
                          onClick={() => openArchive({ id: pet.id, name: pet.name })}
                        >
                          <Archive className="mr-1.5 h-3.5 w-3.5" /> Archive dog
                        </Button>
                      )}
                      {/* Family Link section */}
                      <div className="mt-2 pt-2 border-t">
                        {familyLinkPetId === pet.id ? (
                          <div className="space-y-1.5">
                            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1">
                              <Link2 className="h-3 w-3" /> Link to another dog
                            </p>
                            <div className="flex gap-1">
                              <Input
                                value={familySearch}
                                onChange={e => { setFamilySearch(e.target.value); setFamilySearchActive(true); }}
                                placeholder="Search dog or owner..."
                                className="h-7 text-xs"
                              />
                              <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => { setFamilyLinkPetId(null); setFamilySearch(""); }}>
                                <Link2Off className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                            {familySearchResults && familySearchResults.length > 0 && (
                              <div className="border rounded-lg overflow-hidden bg-card shadow-sm">
                                {familySearchResults.map(r => (
                                  <button
                                    key={r.id}
                                    className="w-full text-left px-2 py-1.5 text-xs hover:bg-primary/5 border-b last:border-0 flex items-center justify-between gap-2"
                                    onClick={() => linkPets.mutate({ petIds: [pet.id, r.id] })}
                                  >
                                    <span><strong>{r.name}</strong> ({r.breed ?? "unknown breed"}) — {r.clientFirstName} {r.clientLastName}</span>
                                    <Link2 className="h-3 w-3 text-primary flex-shrink-0" />
                                  </button>
                                ))}
                              </div>
                            )}
                            {familySearch.length >= 2 && familySearchResults?.length === 0 && (
                              <p className="text-xs text-muted-foreground">No dogs found</p>
                            )}
                          </div>
                        ) : (
                          <button
                            className="flex items-center gap-1 text-xs text-muted-foreground hover:text-primary transition-colors"
                            onClick={() => setFamilyLinkPetId(pet.id)}
                          >
                            <Link2 className="h-3 w-3" />
                            {(pet as any).familyGroupId ? "Manage family link" : "Link to family"}
                          </button>
                        )}
                        {/* Show linked family pets as clickable badges */}
                        {(pet as any).familyGroupId && (
                          <FamilyLinkedPets petId={pet.id} />
                        )}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
            <div className="mt-4">
              <ArchivedPetsSection
                pets={archivedPets}
                canRestore
                restoringId={restorePet.isPending ? restorePet.variables?.petId ?? null : null}
                onRestore={(pet) => restorePet.mutate({ petId: pet.id })}
              />
            </div>
            {petMembershipEvents.length > 0 && (
              <div className="mt-4 rounded-xl border bg-muted/20 p-4">
                <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
                  <History className="h-4 w-4 text-primary" /> Pet & membership care history
                </div>
                <div className="space-y-2">
                  {petMembershipEvents.map(event => {
                    const sourcePet = pets.find(pet => pet.id === event.petId)?.name ?? "Pet";
                    const replacementPet = pets.find(pet => pet.id === event.replacementPetId)?.name;
                    const membership = memberships.find(item => item.id === event.membershipId)?.name;
                    const description = event.eventType === "pet_marked_departed"
                      ? `${sourcePet} was recorded as passed away`
                      : event.eventType === "membership_transferred"
                        ? `${membership ?? "Membership"} moved from ${sourcePet} to ${replacementPet ?? "replacement pet"}`
                        : `${membership ?? "Membership"} was removed for ${sourcePet}`;
                    return (
                      <div key={event.id} className="rounded-lg border bg-card px-3 py-2 text-xs">
                        <div className="flex flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between">
                          <span className="font-medium">{description}</span>
                          <span className="text-muted-foreground">{new Date(event.changedAt).toLocaleDateString("en-AU", { timeZone: getActiveTimeZone() })} · {event.changedByName ?? "Administrator"}</span>
                        </div>
                        {event.note && <p className="mt-1 text-muted-foreground italic">{event.note}</p>}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </TabsContent>

          {/* ── Appointments tab ── */}
          <TabsContent value="appointments" className="mt-0 space-y-3">
            {/* Sub-tabs and their counts come from one bucketing call,
                shared with the server-side reporting, so the number on a
                tab always matches the rows under it. */}
            <div className="flex flex-wrap items-center gap-1 border-b pb-2">
              {BOOKING_BUCKETS.map(bucket => (
                <button
                  key={bucket}
                  type="button"
                  onClick={() => { setBookingTab(bucket); setBookingPage(1); setCalendarDay(null); }}
                  className={`rounded-lg px-3 py-1.5 text-sm transition-colors ${
                    bookingTab === bucket
                      ? "bg-primary/10 font-semibold text-primary"
                      : "text-muted-foreground hover:bg-muted"
                  }`}
                >
                  {BOOKING_BUCKET_LABELS[bucket]} ({bookingCounts[bucket]})
                </button>
              ))}
              <div className="ml-auto flex items-center gap-2">
                {/* Ticket 0165 (Lauren, 14/12/2026): text the client their
                    next dates from here, instead of going into the calendar
                    and finding the appointment. Same button, same preview,
                    as Upcoming appointments on the overview. */}
                {bookingCounts.upcoming > 0 && (
                  <TextUpcomingDatesButton clientId={clientId} />
                )}
                {bookingTab === "upcoming" && bookingCounts.upcoming > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 border-red-200 text-xs text-red-700 hover:bg-red-50 hover:text-red-800"
                    onClick={() => setConfirmCancelAll(true)}
                  >
                    Cancel all upcoming
                  </Button>
                )}
                <Button
                  type="button"
                  variant={splitCalendar ? "default" : "outline"}
                  size="sm"
                  className="h-8 gap-1.5 text-xs"
                  aria-pressed={splitCalendar}
                  onClick={toggleSplitCalendar}
                  title="Show a month calendar beside the bookings"
                >
                  <CalendarDays className="h-3.5 w-3.5" />
                  Calendar
                </Button>
                <Select value={paymentFilter} onValueChange={(v) => { setPaymentFilter(v); setBookingPage(1); setCalendarDay(null); }}>
                  <SelectTrigger className="h-8 w-[11rem] text-xs" aria-label="Payment status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Any payment status</SelectItem>
                    <SelectItem value="paid">Paid</SelectItem>
                    <SelectItem value="partial">Part paid</SelectItem>
                    <SelectItem value="unpaid">Unpaid</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className={splitCalendar ? "flex flex-col gap-3 lg:flex-row lg:items-start" : undefined}>
            {splitCalendar && (
              <div className="shrink-0 lg:sticky lg:top-4">
                <ClientBookingsCalendar
                  bookings={bookingsInTabAllDays}
                  selectedDayKey={calendarDay}
                  onSelectDay={(day) => { setCalendarDay(day); setBookingPage(1); }}
                />
              </div>
            )}
            <div className="min-w-0 flex-1 space-y-3">
            <div className="bg-card rounded-xl border overflow-hidden shadow-sm">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 border-b">
                  <tr>
                    <th className="text-left p-3 font-medium text-muted-foreground">Date & Time</th>
                    <th className="text-left p-3 font-medium text-muted-foreground">Pet</th>
                    <th className="text-left p-3 font-medium text-muted-foreground hidden md:table-cell">Service</th>
                    <th className="text-left p-3 font-medium text-muted-foreground hidden lg:table-cell">Groomer</th>
                    <th className="text-left p-3 font-medium text-muted-foreground">Status</th>
                    <th className="text-left p-3 font-medium text-muted-foreground hidden sm:table-cell">Payment</th>
                    <th className="text-right p-3 font-medium text-muted-foreground">Price</th>
                    <th className="w-10 p-3 hidden sm:table-cell"><span className="sr-only">Delete</span></th>
                  </tr>
                </thead>
                <tbody>
                  {pagedBookings.length === 0 && (
                    <tr><td colSpan={7} className="text-center py-10 text-muted-foreground">
                      {appointments.length === 0
                        ? "No appointments yet."
                        : `Nothing in ${BOOKING_BUCKET_LABELS[bookingTab].toLowerCase()}${paymentFilter === "all" ? "" : " with that payment status"}.`}
                    </td></tr>
                  )}
                  {pagedBookings.map((a) => {
                    const isFuture = new Date(a.scheduledStart) > new Date();
                    const openEdit = () => setEditAppt({
                      id: a.id,
                      petName: a.petName,
                      label: `${a.petName} — ${SERVICE_LABELS[a.serviceType] ?? a.serviceType}`,
                      scheduledStart: brisbaneLocalInputValue(new Date(a.scheduledStart)),
                      scheduledEnd: brisbaneLocalInputValue(new Date(a.scheduledEnd)),
                      originalStart: new Date(a.scheduledStart).toISOString(),
                      // Only dogs at the SAME time move with it; one
                      // already put on another day is left there.
                      companions: joinNames(companionsOf(a, appointments)
                        .filter(o => new Date(o.scheduledStart).getTime() === new Date(a.scheduledStart).getTime())
                        .map(o => o.petName)),
                      moveTogether: true,
                    });
                    const openDelete = () => setConfirmDeleteAppt({
                      id: a.id,
                      petName: a.petName,
                      companions: joinNames(companionsOf(a, appointments).map(o => o.petName)),
                      label: `${a.petName}'s booking on ${new Date(a.scheduledStart).toLocaleDateString("en-AU", { timeZone: getActiveTimeZone(), day: "numeric", month: "short", year: "numeric" })}`,
                    });
                    return (
                      <tr key={a.id} className={`border-b last:border-0 hover:bg-muted/20 ${isFuture ? "bg-primary/3" : ""}`}>
                        <td className="p-3">
                          {/* Straight to that booking on the calendar (Andy,
                              12/11/2026): its day, with its dialog open. */}
                          <Link
                            href={calendarAppointmentHref(a.id, brisbaneDateKey(new Date(a.scheduledStart)))}
                            className="group block"
                            title="Open this booking on the calendar"
                          >
                            <div className="font-medium text-primary group-hover:underline">{new Date(a.scheduledStart).toLocaleDateString("en-AU", { timeZone: getActiveTimeZone(), weekday: "short", day: "numeric", month: "short", year: "numeric" })}</div>
                            <div className="text-xs text-muted-foreground">{new Date(a.scheduledStart).toLocaleTimeString("en-AU", { timeZone: getActiveTimeZone(), hour: "2-digit", minute: "2-digit", hour12: true })}</div>
                          </Link>
                        </td>
                        <td className="p-3">
                          <span className="font-medium">{a.petName}</span>
                          {a.petBreed && <div className="text-xs text-muted-foreground">{a.petBreed}</div>}
                          {/* One row per dog, so a two-dog booking is two
                              rows with the same date. Say they belong
                              together, or the second reads as a duplicate
                              (shared/familyBookingRows.ts). */}
                          {(() => {
                            const others = companionsOf(a, appointments);
                            return others.length > 0
                              ? <div className="text-[11px] font-medium text-primary">Same booking as {joinNames(others.map(o => o.petName))}</div>
                              : null;
                          })()}
                          {/* Service, groomer and whether it was paid. All
                              three sat behind breakpoints, so a phone
                              reading a dog's history saw a date, a name and
                              a status — not what was done or by whom. */}
                          <div className="mt-0.5 text-[11px] text-muted-foreground lg:hidden">
                            <span className="md:hidden">{SERVICE_LABELS[a.serviceType] ?? a.serviceType}</span>
                            {a.staffName ? <span className="md:before:content-none before:content-['_·_']">{a.staffName}</span> : null}
                            {a.paymentStatus ? (
                              <span className="sm:hidden">
                                {" · "}
                                {a.paymentStatus === "paid" ? "Paid"
                                  : a.paymentStatus === "partial" ? "Part paid" : "Unpaid"}
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td className="p-3 hidden md:table-cell">
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="inline-block px-2 py-0.5 rounded text-xs font-semibold text-white" style={{ background: SERVICE_COLOUR[a.serviceType] ?? "#64748b" }}>
                              {SERVICE_LABELS[a.serviceType] ?? a.serviceType}
                            </span>
                            {/* So a price that does not match the catalogue
                                reads as "imported" rather than as a mistake. */}
                            <MoegoBadge moegoAppointmentId={(a as { moegoAppointmentId?: string | null }).moegoAppointmentId} />
                          </div>
                        </td>
                        <td className="p-3 hidden lg:table-cell text-muted-foreground text-xs">{a.staffName ?? "—"}</td>
                        <td className="p-3">
                          <Badge className={
                            a.workflowState === "complete" ? "bg-emerald-100 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900/50" :
                            a.status === "cancelled" ? "bg-red-100 dark:bg-red-950/50 text-red-800 dark:text-red-300 border-red-200 dark:border-red-900/50" :
                            isFuture ? "bg-primary/10 text-primary border-primary/20" :
                            "bg-muted text-muted-foreground"
                          } variant="outline">
                            {isFuture ? "Upcoming" : a.workflowState === "complete" ? "Complete" : a.status}
                          </Badge>
                          {/* Fix desk 0186, Andy 19/12/2026: an online request
                              is approved or declined here too, not only on
                              Booking requests. Declining replaces Cancel,
                              which would send the cancellation text. */}
                          {isOpenBookingRequest({ bookedOnline: a.bookedOnline ?? null, status: a.status, workflowState: a.workflowState, scheduledStart: a.scheduledStart }) ? (
                            <BookingRequestActions
                              appointmentId={a.id}
                              scheduledStart={a.scheduledStart}
                              clientFirstName={client.firstName ?? null}
                              petNames={[a.petName, ...companionsOf(a, appointments)
                                .filter(o => isOpenBookingRequest({ bookedOnline: o.bookedOnline ?? null, status: o.status, workflowState: o.workflowState, scheduledStart: o.scheduledStart }))
                                .map(o => o.petName)].filter((n): n is string => !!n)}
                            />
                          ) : canCancelFromClientPage({ scheduledStart: a.scheduledStart, status: a.status, workflowState: a.workflowState }, new Date()) && (
                            <button
                              type="button"
                              className="ml-2 rounded border border-red-200 px-1.5 py-0.5 text-[11px] font-medium text-red-700 transition-colors hover:bg-red-50 dark:border-red-900/50 dark:text-red-300 dark:hover:bg-red-950/40"
                              title="Cancel this booking. It stays on the dog's history and can be undone from the calendar."
                              aria-label={`Cancel ${a.petName}'s booking`}
                              onClick={() => {
                                // The other dogs of this client booked at the SAME time and still
                                // cancellable: exactly the set "cancel the whole booking" cancels.
                                const together = appointments.filter(o => o.id !== a.id
                                  && new Date(o.scheduledStart).getTime() === new Date(a.scheduledStart).getTime()
                                  && canCancelFromClientPage({ scheduledStart: o.scheduledStart, status: o.status, workflowState: o.workflowState }, new Date()));
                                setChargeLateFee(true);
                                setConfirmCancelAppt({
                                id: a.id,
                                scheduledStart: a.scheduledStart, bookedOnline: a.bookedOnline, createdAt: a.createdAt,
                                petName: a.petName,
                                together: joinNames(together.map(o => o.petName)),
                                togetherCount: together.length,
                                label: `${a.petName}'s booking on ${new Date(a.scheduledStart).toLocaleDateString("en-AU", { timeZone: getActiveTimeZone(), day: "numeric", month: "short", year: "numeric" })}`,
                                });
                              }}
                            >
                              Cancel
                            </button>
                          )}
                          {/* Fix desk 0175, Lauren 16/12/2026: on a phone the
                              last column is off the edge of the card, so a
                              booking made by mistake could only be cancelled,
                              and cancelling texts the client. Delete texts
                              nobody. Here, beside Cancel, on phones only. */}
                          <span className="ml-1 inline-flex align-middle sm:hidden">
                            <button
                              type="button"
                              className="rounded p-1 text-muted-foreground hover:bg-primary/10 hover:text-primary"
                              aria-label={`Edit ${a.petName}'s booking`}
                              onClick={openEdit}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              className="rounded p-1 text-muted-foreground hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                              aria-label={`Delete ${a.petName}'s booking`}
                              onClick={openDelete}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </span>
                        </td>
                        <td className="p-3 hidden sm:table-cell">
                          {a.paymentStatus
                            ? <Badge variant="outline" className={
                                a.paymentStatus === "paid" ? "border-emerald-200 bg-emerald-100 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/50 dark:text-emerald-300"
                                : a.paymentStatus === "partial" ? "border-amber-200 bg-amber-100 text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/50 dark:text-amber-300"
                                : "border-red-200 bg-red-100 text-red-800 dark:border-red-900/50 dark:bg-red-950/50 dark:text-red-300"
                              }>
                                {a.paymentStatus === "paid" ? "Paid" : a.paymentStatus === "partial" ? "Part paid" : "Unpaid"}
                              </Badge>
                            : <span className="text-xs text-muted-foreground">—</span>}
                        </td>
                        <td className="p-3 text-right font-medium">{a.price ? `$${parseFloat(a.price).toFixed(2)}` : "—"}</td>
                        <td className="p-3 text-right whitespace-nowrap hidden sm:table-cell">
                          <button
                            className="rounded p-1 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
                            title="Edit this booking"
                            aria-label={`Edit ${a.petName}'s booking`}
                            onClick={() => openEdit()}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            className="rounded p-1 text-muted-foreground transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                            title="Delete this booking"
                            aria-label={`Delete ${a.petName}'s booking`}
                            onClick={() => openDelete()}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {bookingsInTab.length > BOOKINGS_PER_PAGE && (
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-muted-foreground">
                  {(currentBookingPage - 1) * BOOKINGS_PER_PAGE + 1}&ndash;
                  {Math.min(currentBookingPage * BOOKINGS_PER_PAGE, bookingsInTab.length)} of {bookingsInTab.length}
                </p>
                <PageNumbers page={currentBookingPage} totalPages={bookingPageCount} onPage={setBookingPage} label="Booking pages" />
              </div>
            )}
            </div>
            </div>
          </TabsContent>

          {/* ── Memberships tab ── */}
          <TabsContent value="memberships" className="mt-0">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground">
                  {memberships.length === 0
                    ? "No memberships on file."
                    : `${memberships.length} membership${memberships.length === 1 ? "" : "s"} on file.`}
                </p>
                <AddMembershipButton
                  clientId={clientId}
                  pets={cardPets.map(p => ({ id: p.id, name: p.name, breed: p.breed }))}
                  onChanged={() => { void utils.clients.getProfile.invalidate({ clientId }); }}
                />
              </div>
              {/* One payment for the household (shared/familyBilling.ts).
                  Owners only, like Set Weekly Billing: it starts a charge. */}
              {isOwner && (() => {
                const offer = familyBillingOffer(memberships);
                if (offer) {
                  return <FamilyBillingPanel
                    offer={offer}
                    hasCardOnFile={clientHasCardOnFile}
                    onChanged={() => { void utils.clients.getProfile.invalidate({ clientId }); }}
                  />;
                }
                // Already paying separately for each dog: combine them.
                const merge = paymentMergeOffer(memberships);
                return merge
                  ? <CombinePaymentsPanel
                      offer={merge}
                      onChanged={() => { void utils.clients.getProfile.invalidate({ clientId }); }}
                    />
                  : null;
              })()}
              {memberships.map(m => {
                const colours = TIER_COLOURS[m.tier] ?? TIER_COLOURS.bronze;
                const icon = TIER_ICONS[m.tier] ?? "🏅";
                // Whether Groomigo can actually charge this, not just what
                // the status column says. Every one of the salon's
                // memberships read "✓ Active" while Groomigo charged none.
                // From the CLIENT, not the membership. The card is a property
                // of the person, and getProfile never put one on a membership
                // row — so this read false for everybody, including clients
                // with a card. That made Set Weekly Billing take the "no card"
                // path and write a date instead of creating the Stripe
                // subscription: marked as billing, charging nobody, which is
                // the exact failure the button exists to fix.
                const hasCardOnFile = clientHasCardOnFile;
                const billing = membershipBillingState({
                  status: m.status,
                  nextBillingDate: m.nextBillingDate,
                  stripeSubscriptionId: (m as { stripeSubscriptionId?: string | null }).stripeSubscriptionId ?? null,
                  gatewaySubscriptionId: (m as { gatewaySubscriptionId?: string | null }).gatewaySubscriptionId ?? null,
                  hasCardOnFile,
                  paymentGateway: m.paymentGateway,
                });
                const prepaid = isPrepaidMembership(m);
                const tone =
                  billing === "prepaid" ? "bg-sky-100 text-sky-900 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-900/50" :
                  billing === "live" ? "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900/50" :
                  billing === "needs_migration" ? "bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900/50" :
                  billing === "added_not_live" ? "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-900/60 dark:text-slate-300" :
                  billing === "payment_failing" ? "bg-red-100 text-red-800 border-red-300 dark:bg-red-950/50 dark:text-red-300 dark:border-red-900/50" :
                  billing === "ended" ? "bg-red-100 text-red-800 border-red-200 dark:bg-red-950/50 dark:text-red-300" :
                  "bg-muted text-muted-foreground";
                return (
                  <Card key={m.id} id={`membership-${m.id}`} className={`scroll-mt-6 border-2 ${colours.border} ${m.id === focusedMembershipId ? "outline outline-2 outline-offset-2 outline-primary" : ""}`}>
                    <CardContent className="p-5">
                      <div className="flex items-start justify-between gap-4 flex-wrap">
                        <div className="flex items-center gap-3">
                          <div className={`h-10 w-10 rounded-full flex items-center justify-center text-lg ${colours.bg} border ${colours.border}`}>
                            {icon}
                          </div>
                          <div>
                            <p className="font-semibold text-base">{m.name}</p>
                            <p className="text-sm text-muted-foreground">
                              {m.petName && <span>For <strong>{m.petName}</strong> · </span>}
                              {prepaid
                                ? <>${m.pricePerCycle}/wk · prepaid, {formatPrepaidCents(prepaidGroomValueCents(m))} a groom from store credit</>
                                : <>${m.pricePerCycle}/wk · {m.billingCycleWeeks}wk billing cycle</>}
                            </p>
                            {/* Every declined payment on record (Lauren,
                                26/11/2026: "record how many times it happens"). */}
                            {describeDeclineHistory(m.declineHistory, getActiveTimeZone()) && (
                              <p className="text-xs font-medium text-red-700 dark:text-red-400">
                                {describeDeclineHistory(m.declineHistory, getActiveTimeZone())}
                              </p>
                            )}
                            {(() => {
                              const together = billedTogetherWith(m, memberships);
                              return together.length > 0
                                ? <p className="text-xs font-medium text-primary">
                                    One payment with {joinNames(together.map(o => o.petName ?? o.name))}
                                  </p>
                                : null;
                            })()}
                          </div>
                        </div>
                        {/* Right-hand column: the billing state, and under it the
                            same controls as the Memberships list (Pause, Cancel
                            membership, Resume, Retry, Set Weekly Billing, the
                            cycle switch). One shared block, so the two screens
                            cannot drift apart; admin-only like that list.
                            Andy, 25/11/2026: "Put the pause and cancel buttons
                            over to the right hand side under the weekly billing
                            section." */}
                        <div className="flex w-full flex-col items-stretch gap-3 sm:w-80">
                          <Badge className={`${tone} self-end px-2.5 py-1 text-xs`} title={billingStateHint(billing) ?? undefined}>
                            {billing === "live" ? "✓ " : needsAttention(billing) ? "⚠ " : ""}
                            {BILLING_STATE_LABEL[billing]}
                          </Badge>
                          {isAdmin && m.status !== "cancelled" && m.status !== "expired" && (
                            /* Full-size here (Andy, 25/11/2026: "Make the
                               buttons bigger and better aligned"). The same
                               controls are table-sized on the Memberships
                               list, so they are sized up from this wrapper
                               rather than changed for both screens. */
                            <div className="flex flex-col gap-2
                              [&_[data-slot=button]]:h-10 [&_[data-slot=button]]:rounded-lg [&_[data-slot=button]]:px-4 [&_[data-slot=button]]:text-sm [&_[data-slot=button]]:font-medium [&_[data-slot=button]]:shadow-sm
                              [&_[data-slot=button]_svg]:size-4
                              [&_.gap-1]:gap-2
                              [&_[data-slot=badge]]:self-start [&_[data-slot=badge]]:px-2.5 [&_[data-slot=badge]]:py-1 [&_[data-slot=badge]]:text-xs
                              [&_button:not([data-slot])]:text-sm [&_button:not([data-slot])]:text-right">
                              {/* Pause | Cancel side by side, equal width. */}
                              <MembershipActions m={{
                                  id: m.id,
                                  clientId,
                                  name: m.name,
                                  tier: m.tier,
                                  serviceType: m.serviceType,
                                  status: m.status,
                                  pauseMode: m.pauseMode ?? null,
                                  pauseResumesAt: m.pauseResumesAt ?? null,
                                  pricePerCycle: m.pricePerCycle,
                                  billingCycle: m.billingCycle ?? null,
                                  billingCycleWeeks: m.billingCycleWeeks,
                                  nextBillingDate: m.nextBillingDate,
                                  failedPaymentCount: m.failedPaymentCount,
                                  bookingSuspended: m.bookingSuspended,
                                  stripeSubscriptionId: m.stripeSubscriptionId ?? null,
                                  paymentGateway: m.paymentGateway ?? null,
                                  isTest: m.isTest,
                                  clientFirstName: client.firstName,
                                  clientLastName: client.lastName,
                                  clientPhone: client.phone,
                                  petName: m.petName,
                                  petBreed: m.petBreed ?? null,
                                }} />
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
                        <div>
                          <p className="text-xs text-muted-foreground">Started</p>
                          <p className="font-medium">{new Date(m.startedAt).toLocaleDateString("en-AU", { timeZone: getActiveTimeZone(), day: "numeric", month: "short", year: "numeric" })}</p>
                        </div>
                        {/* While paused, the restart date, not the old next
                            billing date (shared/membershipPause.ts,
                            nextBillingLine; Andy, 25/11/2026). */}
                        {(() => {
                          const line = nextBillingLine({
                            status: m.status,
                            pauseMode: m.pauseMode ?? null,
                            pauseResumesAt: m.pauseResumesAt ? new Date(m.pauseResumesAt) : null,
                            failedPaymentCount: m.failedPaymentCount,
                            bookingSuspended: m.bookingSuspended,
                            nextBillingDate: m.nextBillingDate ? new Date(m.nextBillingDate) : null,
                          });
                          if (!line || prepaid) return null;
                          return (
                            <div>
                              <p className="text-xs text-muted-foreground">{line.label === "Restarts" ? "Billing restarts" : "Next Billing"}</p>
                              <p className="font-medium">
                                {"date" in line
                                  ? line.date.toLocaleDateString("en-AU", { timeZone: getActiveTimeZone(), day: "numeric", month: "short", year: "numeric" })
                                  : line.text}
                              </p>
                            </div>
                          );
                        })()}
                        {m.cancelledAt && (
                          <div>
                            <p className="text-xs text-muted-foreground">Cancelled</p>
                            <p className="font-medium text-red-600 dark:text-red-400">{new Date(m.cancelledAt).toLocaleDateString("en-AU", { timeZone: getActiveTimeZone(), day: "numeric", month: "short", year: "numeric" })}</p>
                          </div>
                        )}
                        <div>
                          <p className="text-xs text-muted-foreground">Tier</p>
                          <p className={`font-semibold capitalize ${colours.text}`}>{icon} {m.tier}</p>
                        </div>
                      </div>
                      {/* Suspended for failed payments is stored as "paused",
                          so it used to show Paused and offer nothing
                          (Lauren, 19/11/2026: "why cant I press retry on
                          myside"). Said plainly here, with the retry. */}
                      {suspendedForPayment(m) && (
                        <div className="mt-4 flex flex-wrap items-center gap-2 border-t pt-3">
                          <p className="text-xs text-muted-foreground flex-1 min-w-[12rem]">
                            Stopped because the payment failed. A payment that goes through makes it active again.
                          </p>
                        </div>
                      )}
                      {needsAttention(billing) && (
                        <div className="mt-4 flex flex-wrap items-center gap-2 border-t pt-3">
                          <p className="text-xs text-muted-foreground flex-1 min-w-[12rem]">
                            {billingStateHint(billing)}
                          </p>
                          {isAdmin && (
                            <SendCardLinkButton
                              clientId={clientId}
                              clientEmail={client.email}
                              hasCardOnFile={hasCardOnFile}
                            />
                          )}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </TabsContent>

          {/* ── Payments tab ── */}
          <TabsContent value="payments" className="mt-0">
            <StripeCardPanel clientId={client.id} />
            <StoreCreditCard clientId={client.id} externalOpenSignal={addCreditSignal} />

            <div className="bg-card rounded-xl border overflow-hidden shadow-sm">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 border-b">
                  <tr>
                    <th className="text-left p-3 font-medium text-muted-foreground">Date</th>
                    <th className="text-left p-3 font-medium text-muted-foreground">Membership</th>
                    <th className="text-left p-3 font-medium text-muted-foreground">Status</th>
                    <th className="text-right p-3 font-medium text-muted-foreground">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.length === 0 && (
                    <tr><td colSpan={4} className="text-center py-10 text-muted-foreground">No payment records.</td></tr>
                  )}
                  {/* One row per PAYMENT, as the card was charged. A family
                      payment is booked per dog but taken as one amount, so
                      it shows the total with each dog's share under it
                      (shared/familyBilling.ts, groupPayments). */}
                  {groupPayments(payments).map(p => (
                    <tr key={p.key} className="border-b last:border-0 hover:bg-muted/20 align-top">
                      <td className="p-3">
                        {p.date ? new Date(p.date).toLocaleDateString("en-AU", { timeZone: getActiveTimeZone(), day: "numeric", month: "short", year: "numeric" }) : "—"}
                      </td>
                      <td className="p-3 text-muted-foreground">
                        {p.lines.length > 1 ? (
                          <>
                            <span className="font-medium text-foreground">Family payment · {p.lines.length} dogs</span>
                            <ul className="mt-1 space-y-0.5 text-xs">
                              {p.lines.map(line => (
                                <li key={line.id} className="flex justify-between gap-4">
                                  <span>{line.petName ? `${line.petName} · ` : ""}{line.membershipName ?? "Membership"}</span>
                                  <span className="shrink-0 tabular-nums">{formatCents(line.cents)}</span>
                                </li>
                              ))}
                            </ul>
                          </>
                        ) : (
                          <>{p.lines[0]?.petName ? `${p.lines[0].petName} · ` : ""}{p.lines[0]?.membershipName ?? "—"}</>
                        )}
                      </td>
                      <td className="p-3">
                        <Badge className={
                          // The $0.00 set-up row is not money in: grey, not green.
                          isSetupRow(p.status, p.totalCents) ? "bg-muted text-muted-foreground border-border" :
                          p.status === "paid" ? "bg-emerald-100 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900/50" :
                          p.status === "failed" ? "bg-red-100 dark:bg-red-950/50 text-red-800 dark:text-red-300 border-red-200 dark:border-red-900/50" :
                          p.status === "refunded" ? "bg-blue-100 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-900/50" :
                          "bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-900/50"
                        } variant="outline">
                          {paymentStatusLabel(p.status, p.totalCents)}
                        </Badge>
                      </td>
                      <td className="p-3 text-right font-medium tabular-nums">{formatCents(p.totalCents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </TabsContent>

          <TabsContent value="activity" className="mt-0">
            <div className="rounded-xl border bg-card shadow-sm">
              <div className="border-b bg-muted/30 px-5 py-4">
                <div className="flex items-center gap-2 font-semibold"><History className="h-4 w-4 text-primary" />Membership & pet activity</div>
                <p className="mt-1 text-xs text-muted-foreground">A timestamped record of departed-pet updates, membership swaps and removals.</p>
              </div>
              {petMembershipEvents.length === 0 ? (
                <p className="px-5 py-10 text-center text-sm text-muted-foreground">No membership or departed-pet changes have been recorded for this client.</p>
              ) : (
                <div className="divide-y">
                  {petMembershipEvents.map(event => {
                    const sourcePet = pets.find(pet => pet.id === event.petId)?.name ?? "Pet";
                    const replacementPet = pets.find(pet => pet.id === event.replacementPetId)?.name;
                    const membership = memberships.find(item => item.id === event.membershipId)?.name;
                    const isTransfer = event.eventType === "membership_transferred";
                    const description = event.eventType === "pet_marked_departed"
                      ? `${sourcePet} was recorded as passed away`
                      : isTransfer
                        ? `${membership ?? "Membership"} moved from ${sourcePet} to ${replacementPet ?? "replacement pet"}`
                        : `${membership ?? "Membership"} was removed for ${sourcePet}`;
                    return <div key={event.id} className="flex gap-3 px-5 py-4">
                      <div className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${event.eventType === "pet_marked_departed" ? "bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300" : isTransfer ? "bg-violet-100 dark:bg-violet-950/50 text-violet-800 dark:text-violet-300" : "bg-red-100 dark:bg-red-950/50 text-red-800 dark:text-red-300"}`}><History className="h-4 w-4" /></div>
                      <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><p className="font-medium text-sm">{description}</p><Badge variant="outline" className="text-[10px]">{event.eventType === "pet_marked_departed" ? "Pet status" : isTransfer ? "Membership transfer" : "Membership removed"}</Badge></div>{event.note && <p className="mt-1 text-sm text-muted-foreground italic">{event.note}</p>}<p className="mt-1 text-xs text-muted-foreground">{new Date(event.changedAt).toLocaleString("en-AU", { timeZone: getActiveTimeZone(), dateStyle: "medium", timeStyle: "short" })} · {event.changedByName ?? "Administrator"}</p></div>
                    </div>;
                  })}
                </div>
              )}
            </div>
          </TabsContent>
          </div>
        </Tabs>

        {/* MoeGo import lines, folded at the bottom of the page rather than
            on the dog cards (Andy, 01/12/2026: "hidden unless clicked on for
            all clients"). shared/groomerNoteArchive.ts splits them out. */}
        {(() => {
          const imported = importedNotesForClient(appointments);
          if (imported.length === 0) return null;
          return (
            <details className="group rounded-xl border bg-card" data-testid="imported-moego-notes">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-5 py-3 text-sm font-medium text-muted-foreground hover:text-foreground">
                <span>Notes imported from MoeGo ({imported.length})</span>
                <span className="text-xs group-open:hidden">Show</span>
                <span className="hidden text-xs group-open:inline">Hide</span>
              </summary>
              <ul className="divide-y border-t text-sm">
                {imported.map((n) => (
                  <li key={n.key} className="px-5 py-2.5">
                    <p className="text-xs text-muted-foreground">
                      {[n.petName, n.when.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: getActiveTimeZone() })].filter(Boolean).join(" · ")}
                    </p>
                    <p className="break-words">{n.text}</p>
                  </li>
                ))}
              </ul>
            </details>
          );
        })()}

      </div>

      {/* ── Book Appointment Dialog ── */}
      <Dialog open={bookOpen} onOpenChange={open => { setBookOpen(open); if (!open) { setBookFamilyPetIds([]); setBookPriceByPetId({}); setBookAddOnsByPetId({}); } }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CalendarDays className="h-5 w-5 text-primary" />
              Book Appointment — {client.firstName} {client.lastName}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {/* Above the pickers on purpose. The thing that should stop a
                booking cannot sit below the thing that completes it — on
                02/11/2026 a blacklisted client's dog could be booked from
                here with no flag shown anywhere in this dialog. */}
            <BookingWarnings
              client={{ name: `${client.firstName} ${client.lastName}`.trim(), status: client.status }}
              pets={bookingPets}
            />
            {/* Pet selector */}
            <div className="space-y-1.5">
              <Label>Pet</Label>
	              <Select value={bookPetId} onValueChange={value => {
	                // Follow the newly chosen dog's usual groomer, unless
	                // somebody has picked a groomer by hand.
	                if (bookStaffId === usualGroomerOf(bookPetId)) setBookStaffId(usualGroomerOf(value));
	                setBookPetId(value); setBookFamilyPetIds([]);
	              }}>
                <SelectTrigger>
                  <SelectValue placeholder="Select pet..." />
                </SelectTrigger>
                <SelectContent>
                  {activePets.map(p => (
                    <SelectItem key={p.id} value={String(p.id)}>
                      {p.name} {p.breed ? `— ${p.breed}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {bookingFamilyCompanions.length > 0 && <div className="mt-3 rounded-lg border border-violet-200 dark:border-violet-900/50 bg-violet-50/70 dark:bg-violet-950/70 p-3"><p className="text-sm font-semibold text-violet-950 dark:text-violet-100">Other dogs</p><p className="mt-0.5 text-xs text-violet-800 dark:text-violet-300">Add them to this appointment?</p><div className="mt-2 flex flex-wrap gap-2">{bookingFamilyCompanions.map(pet => { const included = bookFamilyPetIds.includes(String(pet.id)); return <Button key={pet.id} type="button" size="sm" variant={included ? "default" : "outline"} className={included ? "bg-violet-700 hover:bg-violet-800" : "border-violet-300 dark:border-violet-800 bg-card text-violet-900 dark:text-violet-200 hover:bg-violet-100 dark:hover:bg-violet-950/50"} onClick={() => setBookFamilyPetIds(current => included ? current.filter(id => id !== String(pet.id)) : [...current, String(pet.id)])}>{included ? "✓ " : "+ "}{pet.name}</Button>; })}</div></div>}
              {bookingPetIds.length > 0 && bookingMembershipCoverage.fullyCovered && <div className="mt-3 rounded-lg border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-emerald-950 dark:text-emerald-100"><div className="flex flex-wrap items-center gap-2"><Badge className="bg-emerald-600 text-white">Weekly membership active</Badge>{Object.values(bookingMembershipCoverage.membershipByPetId).map(membership => <span key={membership.id} className="text-xs font-medium">{membership.name} · {membership.tier}</span>)}</div><p className="mt-1 text-xs text-emerald-800 dark:text-emerald-300">Every selected dog is covered for this service. This appointment is recorded as $0.00 because payment is managed through the weekly membership.</p></div>}
              {bookingPetIds.length > 0 && !bookingMembershipCoverage.fullyCovered && bookingMembershipCoverage.coveredPetIds.length > 0 && <div className="mt-3 rounded-lg border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs text-amber-800 dark:text-amber-300">Some selected dogs have an active membership, but not every selected dog is covered for this service. Review the appointment price before saving.</div>}
            </div>
            {/* Service */}
            <div className="space-y-1.5">
              <Label>Service</Label>
              <Select value={bookService} onValueChange={setBookService}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="classic_groom">Classic Groom</SelectItem>
                  <SelectItem value="styled_groom">Styled Groom</SelectItem>
                  <SelectItem value="bath_only">Bath</SelectItem>
                  <SelectItem value="fft">FFT (Face, Feet &amp; Hygiene Tidy)</SelectItem>
                  <SelectItem value="deshed">De-shed</SelectItem>
                  <SelectItem value="nail_trim">Nail Trim</SelectItem>
                  <SelectItem value="daycare">Daycare</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {/* A price box and an extras picker per dog, the same
                component the calendar's dialog uses. */}
            {bookingPetIds.length > 0 && (
              <BookingPetPricing
                clientId={client.id}
                petIds={bookingPetIds}
                serviceType={bookService}
                membershipCovered={bookingMembershipCoverage.fullyCovered}
                priceByPetId={bookPriceByPetId}
                onPricesChange={setBookPriceByPetId}
                addOnsByPetId={bookAddOnsByPetId}
                onAddOnsChange={setBookAddOnsByPetId}
                onServiceTypeChange={setBookService}
                onRepeatLast={last => {
                  // Only fill a groomer nobody has chosen yet, so
                  // repeating last time cannot undo a deliberate pick.
                  // The usual groomer the form opened on is not a pick:
                  // "repeat last" still means last time's groomer, and
                  // Book then asks if that is not the usual one.
                  if (last.staffId && (!bookStaffId || bookStaffId === usualGroomerOf(bookPetId))) setBookStaffId(String(last.staffId));
                }}
              />
            )}
            {/* Date + Time */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Date</Label>
                <DateField value={bookDate} onChange={next => setBookDate(next)} />
              </div>
              <div className="space-y-1.5">
                <Label>{isDaycareService(bookService) ? "Drop-off" : "Time"}</Label>
                <Input type="time" value={bookTime} onChange={e => setBookTime(e.target.value)} />
              </div>
              {/* Ticked when back-filling something already booked in
                  MoeGo, so the client is not texted a confirmation for
                  an appointment they made weeks ago. */}
              <label className="col-span-full flex items-start gap-2 rounded-lg border bg-muted/40 p-2.5 text-xs">
                <input
                  type="checkbox"
                  className="mt-0.5 accent-primary"
                  checked={alreadyArranged}
                  onChange={(e) => setAlreadyArranged(e.target.checked)}
                />
                <span>
                  <span className="font-medium">Already booked elsewhere &mdash; don&rsquo;t text the client</span>
                  <span className="block text-muted-foreground">
                    Tick when copying a booking in from MoeGo. They have already been told.
                  </span>
                </span>
              </label>
              {/* Only day care asks. Every other service still runs on
                  the ninety minutes it always did; changing grooming
                  durations is a separate decision with its own numbers
                  behind it. */}
              {isDaycareService(bookService) && (
                <div className="space-y-1.5">
                  <Label>Pick-up</Label>
                  <Input type="time" value={bookEndTime} onChange={e => setBookEndTime(e.target.value)} />
                  <p className="text-xs text-muted-foreground">
                    Shown as the &ldquo;Out&rdquo; time on the day care board.
                  </p>
                </div>
              )}
            </div>
            {/* Groomer */}
            <div className="space-y-1.5">
              <Label>Groomer (optional)</Label>
              <Select value={bookStaffId || "__none__"} onValueChange={v => setBookStaffId(v === "__none__" ? "" : v)}>
                <SelectTrigger><SelectValue placeholder="Any available" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Any available</SelectItem>
                  {staffList?.filter(s => s.isActive).map(s => (
                    <SelectItem key={s.id} value={String(s.id)}>{s.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBookOpen(false)}>Cancel</Button>
            <Button onClick={() => handleBook()} disabled={createAppt.isPending}>
              {createAppt.isPending ? "Booking..." : "Book Appointment"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Booking a dog with somebody other than its usual groomer asks
          first, as the calendar does (shared/usualGroomerChange.ts). */}
      <Dialog open={usualGroomerQuestion !== null} onOpenChange={open => { if (!open) setUsualGroomerQuestion(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Change the groomer?</DialogTitle>
          </DialogHeader>
          <p className="text-sm">{usualGroomerQuestion}</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setUsualGroomerQuestion(null)}>Go back</Button>
            <Button onClick={() => { setUsualGroomerQuestion(null); handleBook(true); }}>Change anyway</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(archiveTarget)} onOpenChange={(open) => { if (!open && !archivePet.isPending) setArchiveTarget(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Archive className="h-5 w-5" /> Archive {archiveTarget?.name}?</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-1 text-sm">
            <p>For a dog that no longer comes, or a duplicate record. <strong>{archiveTarget?.name}</strong> will be hidden from bookings, the clients list and the client portal. Past bookings, notes, photos and payments all stay.</p>
            <p className="text-muted-foreground">It does not record a passing, and it can be restored any time from <strong>Archived dogs</strong> under the pet cards.</p>
            {archiveTarget?.blocker === undefined && <p className="text-muted-foreground">Checking for bookings and memberships…</p>}
            {archiveTarget?.blocker && (
              <p role="alert" className="rounded-lg border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs text-amber-900 dark:text-amber-200">{archiveTarget.blocker}</p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={archivePet.isPending && archiveTarget?.blocker !== undefined} onClick={() => setArchiveTarget(null)}>Cancel</Button>
            <Button
              disabled={!archiveTarget || archiveTarget.blocker !== null || archivePet.isPending}
              onClick={() => archiveTarget && archivePet.mutate({ petId: archiveTarget.id })}
            >
              {archivePet.isPending && archiveTarget?.blocker === null ? "Archiving…" : "Archive dog"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(departedPet)} onOpenChange={(open) => { if (!open && !markDeparted.isPending) setDepartedPet(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-amber-900 dark:text-amber-200"><HeartCrack className="h-5 w-5" /> Record a pet’s passing</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-1 text-sm">
            <p>This keeps <strong>{departedPet?.name}</strong> in the client’s history. It will not delete past appointments, grooming reports or payment records.</p>
            <p>Any <strong>future bookings</strong> for {departedPet?.name} are cancelled when you save. The client is not sent a cancellation text.</p>
            <p className="rounded-lg border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs text-amber-900 dark:text-amber-200">If there is an active membership, use its <strong>Manage</strong> button after saving to either transfer it to an eligible same-size replacement pet or remove it and stop future billing.</p>
            <div className="space-y-1.5">
              <Label htmlFor="departure-note">Private care note (optional)</Label>
              <Input id="departure-note" value={departureNote} onChange={event => setDepartureNote(event.target.value)} placeholder="For example: client advised us today" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={markDeparted.isPending} onClick={() => setDepartedPet(null)}>Cancel</Button>
            <Button className="bg-amber-700 hover:bg-amber-800" disabled={markDeparted.isPending || !departedPet} onClick={() => departedPet && markDeparted.mutate({ petId: departedPet.id, note: departureNote || undefined })}>
              {markDeparted.isPending ? "Saving…" : "Record passing"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(membershipAction) && !showMembershipActionSummary} onOpenChange={(open) => { if (!open && !manageDepartedPetMembership.isPending) { setMembershipAction(null); setShowMembershipActionSummary(false); } }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Manage {membershipAction?.membershipName}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-1 text-sm">
            <p><strong>{membershipAction?.petName}</strong> remains in the client’s care history. Choose how to handle this membership; no historical records will be deleted.</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Button type="button" variant={departureMembershipAction === "transfer" ? "default" : "outline"} className="h-auto min-h-20 whitespace-normal" onClick={() => setDepartureMembershipAction("transfer")}>
                <Replace className="mr-1.5 h-4 w-4" /> Transfer to replacement
              </Button>
              <Button type="button" variant={departureMembershipAction === "remove" ? "destructive" : "outline"} className="h-auto min-h-20 whitespace-normal" onClick={() => setDepartureMembershipAction("remove")}>
                <Unlink className="mr-1.5 h-4 w-4" /> Remove membership
              </Button>
            </div>
            {departureMembershipAction === "transfer" ? (
              <div className="space-y-1.5">
                <Label>Eligible replacement pet</Label>
                {!addingReplacementPet ? (
                  <>
                    <Select value={replacementPetId} onValueChange={setReplacementPetId}>
                      <SelectTrigger><SelectValue placeholder="Select a same-size active pet..." /></SelectTrigger>
                      <SelectContent>
                        {pets.filter(pet => pet.status === "active" && pet.id !== membershipAction?.petId).map(pet => {
                          const source = pets.find(item => item.id === membershipAction?.petId);
                          const eligible = source ? isEligibleMembershipReplacement(source, pet) : false;
                          /* "weight required" was wrong for most of the salon: a dog
                             with no weight but a recorded size band is eligible, and
                             the label told staff to go and weigh a dead dog's sibling
                             when the band was already on file. */
                          const size = pet.weightKg ? `· ${pet.weightKg}kg` : getReplacementWeightBand(pet) ? `· ${getReplacementWeightBand(pet)?.label} (no weight)` : "· no weight or size on file";
                          return <SelectItem key={pet.id} value={String(pet.id)} disabled={!eligible}>{pet.name} {size}{eligible ? "" : " · different band"}</SelectItem>;
                        })}
                      </SelectContent>
                    </Select>
                    <Button type="button" variant="outline" size="sm" className="mt-2 w-full border-dashed" onClick={() => { setAddingReplacementPet(true); setReplacementPetForm({ name: "", breed: "", weightKg: "" }); }}>
                      <Plus className="mr-1.5 h-3.5 w-3.5" /> Add new pet
                    </Button>
                  </>
                ) : (
                  <div className="space-y-3 rounded-lg border border-primary/20 bg-primary/5 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-primary">Add a replacement pet</p>
                      <Button type="button" variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={() => setAddingReplacementPet(false)}>Use an existing pet</Button>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div className="space-y-1">
                        <Label htmlFor="replacement-pet-name" className="text-xs">Name</Label>
                        <Input id="replacement-pet-name" value={replacementPetForm.name} onChange={event => setReplacementPetForm(form => ({ ...form, name: event.target.value }))} placeholder="New dog’s name" />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="replacement-pet-weight" className="text-xs">Weight (kg)</Label>
                        <Input id="replacement-pet-weight" type="number" min="0" max="80" step="0.1" value={replacementPetForm.weightKg} onChange={event => setReplacementPetForm(form => ({ ...form, weightKg: event.target.value }))} placeholder="Required" />
                      </div>
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="replacement-pet-breed" className="text-xs">Breed (optional)</Label>
                      <BreedInput id="replacement-pet-breed" value={replacementPetForm.breed} onChange={breed => setReplacementPetForm(form => ({ ...form, breed }))} />
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      className="w-full"
                      disabled={createReplacementPet.isPending || !replacementPetForm.name.trim() || !replacementPetForm.weightKg}
                      onClick={() => {
                        const source = pets.find(pet => pet.id === membershipAction?.petId);
                        const candidate = { id: 0, weightKg: replacementPetForm.weightKg, status: "active" as const };
                        if (!source || !isEligibleMembershipReplacement(source, candidate)) {
                          toast.error("The new pet must be in the same configured weight band before this membership can be transferred.");
                          return;
                        }
                        createReplacementPet.mutate({ clientId, name: replacementPetForm.name.trim(), breed: replacementPetForm.breed.trim() || undefined, weightKg: replacementPetForm.weightKg });
                      }}
                    >
                      {createReplacementPet.isPending ? "Adding pet…" : "Add and select this pet"}
                    </Button>
                  </div>
                )}
                {replacementPetId && (() => {
                  const source = pets.find(pet => pet.id === membershipAction?.petId);
                  const replacement = pets.find(pet => pet.id === Number(replacementPetId));
                  return source && replacement ? <p className="text-xs text-muted-foreground">{replacementEligibilityMessage(source, replacement)}</p> : null;
                })()}
                <p className="text-xs text-muted-foreground">Transfers are limited to an active pet on this client’s account in the same configured weight band.</p>
              </div>
            ) : (
              <p className="rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-800 dark:text-red-300">This cancels the membership record for future billing and preserves its payments and care history.</p>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="membership-care-note">Private care note (optional)</Label>
              <Input id="membership-care-note" value={membershipActionNote} onChange={event => setMembershipActionNote(event.target.value)} placeholder="Optional administrative note" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={manageDepartedPetMembership.isPending} onClick={() => setMembershipAction(null)}>Cancel</Button>
            <Button variant={departureMembershipAction === "remove" ? "destructive" : "default"} disabled={manageDepartedPetMembership.isPending || (departureMembershipAction === "transfer" && !replacementPetId)} onClick={() => setShowMembershipActionSummary(true)}>
              Review changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(membershipAction) && showMembershipActionSummary} onOpenChange={(open) => { if (!open && !manageDepartedPetMembership.isPending) setShowMembershipActionSummary(false); }}>
        <DialogContent className="max-w-md">
          {(() => {
            const selectedMembership = memberships.find(item => item.id === membershipAction?.membershipId);
            const replacementPet = pets.find(pet => pet.id === Number(replacementPetId));
            const billingImpact = getDepartedMembershipBillingImpact(departureMembershipAction, selectedMembership?.pricePerCycle, selectedMembership?.nextBillingDate);
            return (
              <>
                <DialogHeader>
                  <DialogTitle>{departureMembershipAction === "transfer" ? "Confirm membership transfer" : "Confirm membership removal"}</DialogTitle>
                </DialogHeader>
                <div className="space-y-4 py-2 text-sm">
                  <p>Review the outcome below. Nothing has been changed yet.</p>
                  <div className={`rounded-xl border p-4 ${departureMembershipAction === "remove" ? "border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40" : "border-primary/20 bg-primary/5"}`}>
                    <div className="flex items-start gap-3">
                      {departureMembershipAction === "transfer" ? <Replace className="mt-0.5 h-5 w-5 text-primary" /> : <Unlink className="mt-0.5 h-5 w-5 text-red-700 dark:text-red-300" />}
                      <div className="space-y-2">
                        <p className="font-semibold">{selectedMembership?.name ?? membershipAction?.membershipName}</p>
                        <p><span className="text-muted-foreground">Current pet:</span> <strong>{membershipAction?.petName}</strong></p>
                        {departureMembershipAction === "transfer" ? (
                          <>
                            <p><span className="text-muted-foreground">Replacement pet:</span> <strong>{replacementPet?.name}</strong>{replacementPet?.weightKg ? ` · ${replacementPet.weightKg}kg` : ""}</p>
                            <p><span className="text-muted-foreground">Future billing:</span> {billingImpact}</p>
                            <p className="text-xs text-muted-foreground">The membership tier, payment history and care records remain unchanged; only the eligible pet assignment changes.</p>
                          </>
                        ) : (
                          <>
                            <p><span className="text-muted-foreground">Future billing:</span> <strong className="text-red-800 dark:text-red-300">{billingImpact}</strong></p>
                            <p className="text-xs text-muted-foreground">Past payments, invoices, appointments and grooming history remain preserved on this client record.</p>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  {membershipActionNote && <p className="rounded-lg border bg-muted/30 p-3 text-xs"><span className="font-semibold">Private note:</span> {membershipActionNote}</p>}
                </div>
                <DialogFooter>
                  <Button variant="outline" disabled={manageDepartedPetMembership.isPending} onClick={() => setShowMembershipActionSummary(false)}>Back</Button>
                  <Button variant={departureMembershipAction === "remove" ? "destructive" : "default"} disabled={manageDepartedPetMembership.isPending || (departureMembershipAction === "transfer" && !replacementPetId)} onClick={() => membershipAction && manageDepartedPetMembership.mutate({ membershipId: membershipAction.membershipId, petId: membershipAction.petId, action: departureMembershipAction, replacementPetId: departureMembershipAction === "transfer" ? Number(replacementPetId) : undefined, note: membershipActionNote || undefined })}>
                    {manageDepartedPetMembership.isPending ? "Saving…" : departureMembershipAction === "transfer" ? "Confirm transfer" : "Confirm removal"}
                  </Button>
                </DialogFooter>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* Same warning the calendar gives, because it is the same delete: a
          shared booking takes every pet in it, and payments survive without
          their appointment link rather than disappearing. */}
      <Dialog open={!!editAppt} onOpenChange={open => { if (!open) setEditAppt(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit booking</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">{editAppt?.label}</p>
          <div className="space-y-3 pt-1">
            <div className="space-y-1.5">
              <Label htmlFor="appt-start">Starts</Label>
              <DateTimeField
                id="appt-start"
                aria-label="Starts"
                value={editAppt?.scheduledStart ?? ""}
                onChange={next => setEditAppt(prev => {
                  if (!prev) return prev;
                  const scheduledStart = next;
                  // The end follows the start by the length the booking
                  // already had, so moving a dog an hour later does not
                  // silently stretch or collapse it. Still editable below.
                  const previousLength = new Date(prev.scheduledEnd).getTime()
                    - new Date(prev.scheduledStart).getTime();
                  const nextEnd = Number.isFinite(previousLength) && previousLength > 0 && scheduledStart
                    ? brisbaneLocalInputValue(
                        new Date(parseBrisbaneLocalDateTime(scheduledStart).getTime() + previousLength),
                      )
                    : prev.scheduledEnd;
                  return { ...prev, scheduledStart, scheduledEnd: nextEnd };
                })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="appt-end">Ends</Label>
              <DateTimeField
                id="appt-end"
                aria-label="Ends"
                value={editAppt?.scheduledEnd ?? ""}
                onChange={next => setEditAppt(prev => prev ? { ...prev, scheduledEnd: next } : prev)}
              />
            </div>
          </div>

          {/*
            * Extras on a booking that has not happened yet.
            *
            * Lauren, 06/11/2026: "I want to be able to edit future
            * booking and put the add on in there." This dialog did one
            * thing — the start and end — and its title said so, so the
            * only way to put a nail paint on a January booking was to
            * find the day in the diary and open it there.
            *
            * The same panel the calendar uses, so there is one place
            * that knows what an extra costs and how it is charged. It
            * saves on its own as each line is added rather than waiting
            * for the button below, which is why it sits outside the
            * footer: "Save time" means the time.
            */}
          {editAppt?.companions && (
            <label className="flex cursor-pointer items-start gap-2 rounded-lg border bg-muted/40 p-3 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4"
                checked={editAppt.moveTogether}
                onChange={e => setEditAppt(prev => prev ? { ...prev, moveTogether: e.target.checked } : prev)}
              />
              <span>
                <span className="font-semibold">Move {editAppt.companions} too</span>
                <span className="block text-xs text-muted-foreground">
                  {editAppt.companions} is on the same booking. Untick to move only {editAppt.petName ?? "this dog"}, which puts them on different times.
                </span>
              </span>
            </label>
          )}
          {editAppt && (
            <div className="border-t pt-3">
              <AppointmentAddOns appointmentId={editAppt.id} petName={editAppt.petName} />
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setEditAppt(null)}>Cancel</Button>
            <Button
              disabled={
                rescheduleAppointment.isPending
                || !editAppt?.scheduledStart
                || !editAppt?.scheduledEnd
                // A booking that ends before it starts is a typo, not a plan.
                || new Date(editAppt.scheduledEnd).getTime() <= new Date(editAppt.scheduledStart).getTime()
              }
              onClick={() => {
                if (!editAppt) return;
                const call = {
                  appointmentId: editAppt.id,
                  scheduledStart: editAppt.scheduledStart,
                  scheduledEnd: editAppt.scheduledEnd,
                  withBooking: editAppt.companions !== "" && editAppt.moveTogether,
                };
                // A move to another day asks about the text first
                // (Lauren, 19/11/2026; shared/moveTextQuestion.ts).
                if (moveAsksAboutText({ previousStart: editAppt.originalStart, newStartLocal: editAppt.scheduledStart })) {
                  setMoveTextCall(call);
                  return;
                }
                rescheduleAppointment.mutate(call);
              }}
            >
              {rescheduleAppointment.isPending ? "Saving…" : "Save time"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/*
        * Deleting a client. Owner-only, and the server refuses the
        * moment anything is attached — this dialog promises nothing it
        * cannot keep, so it says the delete may be refused rather than
        * pretending to know in advance.
        */}
      <Dialog open={confirmDeleteClient} onOpenChange={open => { if (!open) setConfirmDeleteClient(false); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete this client?</DialogTitle>
          </DialogHeader>
          <div className="space-y-2 text-sm text-muted-foreground">
            <p>
              This permanently removes <strong className="text-foreground">{client?.firstName} {client?.lastName}</strong>,
              their contacts and notes, and any dogs that have never been booked in.
            </p>
            <p>
              It will be <strong className="text-foreground">refused</strong> if there is anything on
              record — a booking, an invoice, a payment, a membership, a signed agreement or a text
              message. For a duplicate that has history, merge it into the record you are keeping
              instead.
            </p>
            <p>This cannot be undone.</p>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setConfirmDeleteClient(false)}>Cancel</Button>
            <Button
              variant="destructive"
              disabled={deleteClient.isPending}
              onClick={() => clientId && deleteClient.mutate({ clientId })}
            >
              {deleteClient.isPending ? "Deleting…" : "Delete client"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={confirmCancelAll} onOpenChange={open => { if (!open && !cancelAllUpcoming.isPending) setConfirmCancelAll(false); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Cancel all upcoming bookings?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">{describeCancelAll(bookingCounts.upcoming)}</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmCancelAll(false)} disabled={cancelAllUpcoming.isPending}>Keep them</Button>
            <Button
              variant="destructive"
              disabled={cancelAllUpcoming.isPending}
              onClick={() => cancelAllUpcoming.mutate({ clientId })}
            >
              {cancelAllUpcoming.isPending ? "Cancelling..." : `Cancel ${bookingCounts.upcoming === 1 ? "1 booking" : `all ${bookingCounts.upcoming}`}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!confirmCancelAppt} onOpenChange={open => { if (!open) setConfirmCancelAppt(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Cancel this booking?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Cancel <strong className="text-foreground">{confirmCancelAppt?.label}</strong>?
            {(confirmCancelAppt?.togetherCount ?? 0) > 0
              ? <> {confirmCancelAppt?.together} {confirmCancelAppt?.togetherCount === 1 ? "is" : "are"} booked at the same time.</>
              : null}
          </p>
          <p className="text-xs text-muted-foreground">
            A cancelled booking stays on the dog&rsquo;s history and can be put back from the calendar.
            The client is usually texted that it is cancelled; you will be told whether a text went.
            {(confirmCancelAppt?.togetherCount ?? 0) > 0
              ? " Cancelling the dogs together sends one text. Cancelling them one at a time sends one for each."
              : null}
          </p>
          <LateFeeOption scheduledStart={confirmCancelAppt?.scheduledStart} bookedOnline={confirmCancelAppt?.bookedOnline} createdAt={confirmCancelAppt?.createdAt} checked={chargeLateFee} onChange={setChargeLateFee} />
          <DialogFooter className="flex-wrap gap-2">
            <Button variant="outline" onClick={() => setConfirmCancelAppt(null)}>Keep booked</Button>
            {(confirmCancelAppt?.togetherCount ?? 0) > 0 && (
              <Button
                variant="outline"
                disabled={cancelAppointment.isPending || cancelWholeBooking.isPending}
                onClick={() => {
                  if (!confirmCancelAppt) return;
                  const target = confirmCancelAppt;
                  const withFee = chargeLateFee && !!target.scheduledStart && isLateCancellation({ scheduledStart: target.scheduledStart, bookedOnline: target.bookedOnline, createdAt: target.createdAt });
                  cancelAppointment.mutate({ appointmentId: target.id, newState: "cancelled" }, { onSuccess: () => { if (withFee) lateFee.charge(target.id); } });
                }}
              >
                Just {confirmCancelAppt?.petName ?? "this dog"}
              </Button>
            )}
            <Button
              disabled={cancelAppointment.isPending || cancelWholeBooking.isPending}
              onClick={() => {
                if (!confirmCancelAppt) return;
                const target = confirmCancelAppt;
                const withFee = chargeLateFee && !!target.scheduledStart && isLateCancellation({ scheduledStart: target.scheduledStart, bookedOnline: target.bookedOnline, createdAt: target.createdAt });
                const after = { onSuccess: () => { if (withFee) lateFee.charge(target.id); } };
                if (target.togetherCount > 0) cancelWholeBooking.mutate({ appointmentId: target.id }, after);
                else cancelAppointment.mutate({ appointmentId: target.id, newState: "cancelled" }, after);
              }}
            >
              {cancelAppointment.isPending || cancelWholeBooking.isPending
                ? "Cancelling…"
                : (confirmCancelAppt?.togetherCount ?? 0) > 0
                  ? `Cancel all ${(confirmCancelAppt?.togetherCount ?? 0) + 1} dogs`
                  : "Cancel the booking"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!confirmDeleteAppt} onOpenChange={open => { if (!open) setConfirmDeleteAppt(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete this booking?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Are you sure you want to delete <strong className="text-foreground">{confirmDeleteAppt?.label}</strong>?
            {confirmDeleteAppt?.companions
              ? <> Only {confirmDeleteAppt.petName ?? "this dog"} is removed. {confirmDeleteAppt.companions}, on the same booking, {confirmDeleteAppt.companions.includes(" and ") ? "stay" : "stays"} booked.</>
              : null}
            {" "}Financial records are retained without the appointment link. This cannot be undone.
          </p>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setConfirmDeleteAppt(null)}>Cancel</Button>
            <Button
              variant="destructive"
              disabled={deleteAppointment.isPending}
              onClick={() => confirmDeleteAppt && deleteAppointment.mutate({ appointmentId: confirmDeleteAppt.id, onlyThisDog: true })}
            >
              {deleteAppointment.isPending ? "Deleting…" : "Delete booking"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!confirmDeletePhoto} onOpenChange={open => { if (!open) setConfirmDeletePhoto(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Remove this photo?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            This removes the photo from{" "}
            <strong className="text-foreground">{confirmDeletePhoto?.petName}</strong>&rsquo;s record.
            The image is stored on the record itself, so this cannot be undone.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDeletePhoto(null)}>Keep it</Button>
            <Button
              variant="destructive"
              disabled={deletePetPhoto.isPending}
              onClick={() => confirmDeletePhoto && deletePetPhoto.mutate({ photoId: confirmDeletePhoto.photoId, petId: confirmDeletePhoto.petId })}
            >
              {deletePetPhoto.isPending ? "Removing\u2026" : "Remove photo"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <PetEditorDialog
        open={petEditor !== null}
        pet={petEditor?.pet ?? null}
        clientId={clientId}
        onClose={() => setPetEditor(null)}
        onSaved={() => utils.clients.getProfile.invalidate({ clientId })}
      />
      <PassingReviewDialog
        review={passingReview}
        clientId={clientId}
        busy={reviewAction.isPending}
        onClose={() => setPassingReview(null)}
        onMove={(membershipId, toPetId) => {
          const row = passingReview?.memberships.find((m) => m.membership.id === membershipId);
          if (!row?.membership.petId) return;
          reviewAction.mutate({
            membershipId,
            petId: row.membership.petId,
            action: "transfer",
            replacementPetId: toPetId,
          });
        }}
        onCancelPlan={(membershipId) => {
          const row = passingReview?.memberships.find((m) => m.membership.id === membershipId);
          if (!row?.membership.petId) return;
          reviewAction.mutate({ membershipId, petId: row.membership.petId, action: "remove" });
        }}
      />
    </DashboardLayout>
  );
}
