import { sessionDividerTop, AFTERNOON_SESSION_LABEL } from "@shared/sessionDivider";
import { PinnedClientNotes } from "@/components/PinnedClientNotes";
import { salonName } from "@shared/salonBrand";
import { applyStaffOrder, moveStaff } from "@shared/staffColumnOrder";
import DashboardLayout from "@/components/DashboardLayout";
import { BookingWarnings } from "@/components/BookingWarnings";
import { MoegoBadge } from "@/components/MoegoBadge";
import {
  priceAfterServiceChange,
  notRepricedMessage,
  bookablePetIdsForCoverage,
  coverageForServiceChange,
} from "@shared/repricing";
import type { DogSizeBand } from "@shared/dogSizeBand";
import { presenceKey } from "@shared/presence";
import { usePresence } from "@/hooks/usePresence";
import { PresenceIndicator } from "@/components/PresenceIndicator";
import { addsToGroomerDay, clipLoadFor, clipLoadOf, groomerDayLoad, isClip, overbookingWarning } from "@shared/groomerCapacity";
import { newAppointmentError, autoSelectedPetIds } from "@shared/newAppointmentValidation";
import { preferredGroomerDefaults } from "@shared/preferredGroomerDefaults";
import { usualGroomerChangeQuestion } from "@shared/usualGroomerChange";
import { formatCollectBy } from "@shared/collectBy";
import { workflowStateLabel } from "@shared/workflowStateLabels";
import { trpc } from "@/lib/trpc";
import {
  calendarColumnGroups,
  columnOwnsAppointment,
  isDaycareColumn,
  bookingStaffId,
  resolveCalendarStaffColumns,
  withDaycareColumn,
  withUnassignedColumn,
  DAYCARE_COLUMN,
} from "@/lib/calendarStaffColumns";
import {
  calendarStaffFilterKey,
  calendarUnassignedColumnKey,
  calendarDaycareColumnKey,
  parseShowUnassignedColumn,
  parseShowDaycareColumn,
  serialiseShowUnassignedColumn,
  serialiseShowDaycareColumn,
  coversAllStaff,
  DEFAULT_CALENDAR_STAFF_SELECTION,
  describeCalendarStaffSelection,
  parseCalendarStaffSelection,
  serialiseCalendarStaffSelection,
  splitCalendarStaff,
  toggleCalendarStaff,
  visibleStaffIds as resolveVisibleStaffIds,
  type CalendarStaffSelection,
} from "@shared/calendarStaffSelection";
import { useAuth } from "@/_core/hooks/useAuth";
import { getDayCalendarGridSizing } from "@/lib/calendarGridSizing";
import { appointmentCardDensity } from "@shared/appointmentCardDensity";
import { buildAestDragSchedule } from "@/lib/calendarDragSchedule";
import { GROOM_CONDITION_LABELS, GROOM_RATING_LABELS } from "@shared/groomingCard";
import type { GroomingExtraPhoto } from "@shared/groomingExtraPhotos";
import { GroomingExtraPhotosEditor } from "@/components/GroomingExtraPhotos";
import { arrivalLabel, hasArrivedOnSite } from "@shared/appointmentArrival";
import { buildSharedAppointmentPriceBreakdown } from "@shared/sharedAppointmentPricing";
import { buildCalendarDragTargetMinutes, formatCalendarDragTargetTime } from "@shared/calendarDragTarget";
import { formatSharedAppointmentName, formatAppointmentHeading, formatFamilyBookingCount, formatFamilyBookingLine } from "@shared/appointmentDisplay";
import {
  appointmentDetailChanges,
  hasAppointmentDetailChanges,
} from "@shared/appointmentDetailChanges";
import {
  contactBadgeLabel,
  contactChoiceIsStale,
  contactOptions,
  resolveAppointmentContact,
} from "@shared/appointmentContact";
import {
  EMPTY_STYLE_NOTE_DRAFT,
  activeStylePetId,
  styleDraftFromNote,
  styleNoteEditFromDraft,
  type StyleNoteDraft,
} from "@shared/styleNoteDraft";
import { formatAestDate, formatAestDateTime, formatAestTime } from "@shared/auditTimestamp";
import { getAutoDurationMinutesForPetServices, AUTO_DURATION_SERVICES } from "@shared/appointmentDuration";
import { serviceForPet } from "@shared/appointmentMembershipCoverage";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/DateField";
import { familyStatusChanges, familyStatusesDiffer, familyStatusLabel } from "@shared/familyStatus";
import { brisbaneLocalInputValue, parseBrisbaneLocalDateTime } from "@shared/localDateTime";
import { DateTimeField } from "@/components/DateTimeField";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Tooltip, TooltipContent, TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Popover, PopoverContent, PopoverTrigger,
} from "@/components/ui/popover";
import { Calendar as CalendarPicker } from "@/components/ui/calendar";
import { DAY_STEP_BUTTON, DAY_TODAY_BUTTON } from "@/lib/dayNavigation";
import { CalendarSidebar } from "@/components/CalendarSidebar";
import { PetPhotoQuickAdd } from "@/components/PetPhotoQuickAdd";
import { SplitPaymentPanel } from "@/components/SplitPaymentPanel";
import { ApptPanelFooter } from "@/components/ApptPanelFooter";
import { draftPriceDelta } from "@shared/draftPriceTotal";
import { describeWeeks, visitRhythm } from "@shared/visitRhythm";
import { PetCodesPanel } from "@/components/PetCodesPanel";
import { clipCapacityOn, type ClipCapacityStaff } from "@shared/weekdayClipCapacity";
import { RebookButton } from "@/components/RebookButton";
import { TextBookingButton } from "@/components/TextBookingButton";
import { ApplyDiscountDialog } from "@/components/ApplyDiscountDialog";
import { describeDiscount } from "@shared/appointmentDiscount";
import { summariseCalendar } from "@shared/calendarSummary";
import { appointmentPaymentDisplay } from "@shared/appointmentPaymentDisplay";
import { PaymentStamp } from "@/components/PaymentStamp";
import { VipMark } from "@/components/VipMark";
import { showsMembershipMark } from "@shared/membershipMark";
import { SessionDogCounts } from "@/components/SessionDogCounts";
import { skippedOccurrenceMessages } from "@shared/recurringSkipped";
import { moveAsksAboutText } from "@shared/moveTextQuestion";
import { repeatShiftHint, repeatShiftMs } from "@shared/repeatShift";
import { repeatSummaryLine } from "@shared/repeatSummary";
import { MoveTextQuestion } from "@/components/MoveTextQuestion";
import { liveSiblings, sameColumnSiblings, columnCardMembers, strayedSessionMembers } from "@shared/bookingSiblings";
import { splitAppointmentsByTime } from "@shared/appointmentHistorySplit";
import {
  ChevronLeft, ChevronRight, Plus, CalendarDays, Pencil, Filter, CalendarIcon, Ban, Trash2, AlertTriangle, Printer, Camera, X, Search,
  FileDown, Check, CheckCircle2, ImagePlus, Mail, ChevronDown, ChevronUp, Clock, ExternalLink,
  Clock3, Minus, Layers, Megaphone, Wallet,
} from "lucide-react";
import { WaitlistPanel } from "@/components/WaitlistPanel";
import { AppointmentStackPicker } from "@/components/AppointmentStackPicker";
import { AngelWings } from "@/components/AngelWings";
import { petHasPassedAway, PET_CANNOT_BE_SELECTED } from "@shared/petBookable";
import { useState, useMemo, useRef, useEffect, useCallback, useContext, createContext } from "react";
import { toast } from "sonner";
import { approvalToast } from "@shared/bookingRequests";
import { Link, useLocation, useSearch } from "wouter";
import { MassTextDialog } from "@/components/MassTextDialog";
import { AppointmentRetail } from "@/components/AppointmentRetail";
import { calendarAppointmentFromSearch, calendarDateFromSearch } from "@shared/calendarDeepLink";
import { isOpenBookingRequest } from "@shared/bookingRequests";
import { calendarTextLabel, calendarTextRange, canSendMassText } from "@shared/calendarMassText";
import { StaffAvatar } from "@/components/StaffAvatar";
import { LateFeeOption, LateFeePanel, useLateCancelFee } from "@/components/LateCancelFee";
import { isLateCancellation } from "@shared/lateCancellation";
import { PetAvatar } from "@/components/PetAvatar";
import { petHoverFacts } from "@shared/petHoverProfile";
import { BlockoutDialog, type BlockoutEditing } from "@/components/BlockoutDialog";
import { BookingPetPricing, type StagedAddOn } from "@/components/BookingPetPricing";
import { EditPriceTiers } from "@/components/EditPriceTiers";
import { NewClientQuickAdd } from "@/components/NewClientQuickAdd";
import { buildTimeSlots, splitLocalDateTime, joinLocalDateTime } from "@shared/bookingTimeSlots";
import { timeValueToMinutes } from "@shared/bookingTimeSlots";
import { annotateSlots, blockingClashes, busyFromRows, clashesFor, concurrentDogs, describeClash, unavailableWarning } from "@shared/groomerAvailability";
import type { BusyInterval } from "@shared/groomerAvailability";
import { takePendingBooking } from "@/lib/pendingBooking";
import { deleteBookingPrompt } from "@shared/deleteBookingPrompt";
import { familyRescheduleCalls } from "@shared/familyGroomerSave";
import { isCancelledAppointment, isNotComing, preservesOriginalSchedule, canDragAppointment } from "@shared/cancelledAppointment";
import {
  bookingAttendance, describeRemoval, describeAttendance,
  wholeBookingCancellation, describeWholeBookingCancellation,
} from "@shared/sharedBookingAttendance";
import { agendaRows, describeGroup } from "@shared/agendaGrouping";
import { QuickAppointmentDialog } from "@/components/QuickAppointmentDialog";
import { toastBookingConfirmation } from "@/lib/confirmationToast";
import { nextAvailableFrom } from "@shared/nextAvailableFrom";
import { NextAvailablePanel } from "@/components/NextAvailablePanel";
import {
  describeRecurrence, recurrenceStarts,
  MAX_FREQUENCY_WEEKS, MIN_FREQUENCY_WEEKS, ONGOING_MONTHS, type RecurrenceEnd,
} from "@shared/recurrenceRule";
import { overlapPlacement } from "@shared/appointmentCardOverlap";
import { appointmentStack, MIN_DRAWN_MINUTES } from "@shared/appointmentStack";
import { BASE_HOUR_HEIGHT } from "@shared/calendarZoom";
import { useCalendarZoom } from "@/hooks/useCalendarZoom";
import { AppointmentAddOns } from "@/components/AppointmentAddOns";
import { blockoutDateKey } from "@shared/staffBlockouts";
import { distinctClientCount, soleClientOf } from "@shared/appointmentSearch";
import { getActiveTimeZone } from "@/lib/timezone";

import { PetCodeChips } from "@/components/PetCodeChips";
import { parsePetCodes } from "@shared/petCodes";
import { bookingPetRows } from "@shared/appointmentPets";
import { PendingExtras } from "@shared/pendingExtras";
import { TailStylePicker } from "@/components/TailStylePicker";
import { EmailInvoiceButton } from "@/components/EmailInvoiceButton";
import { PaymentPlanControl } from "@/components/PaymentPlanControl";
import { MembershipGroomLink } from "@/components/MembershipGroomLink";
import { PrepaidCreditBadge } from "@/components/PrepaidCreditBanner";
// ── Constants ────────────────────────────────────────────────────────────────
const HOURS = Array.from({ length: 13 }, (_, i) => i + 7); // 7am–7pm (13 rows)
/*
 * How tall an hour is drawn. A constant until 05/11/2026, when Andy
 * asked for pinch zoom on the phone: "a zoom in and out function on
 * mobile which (like Google or Apple calendar works)".
 *
 * Fifteen places lay out against the time axis, so the page owns the
 * value and they read it from a context rather than taking it as a
 * prop through four levels of JSX. The default is the height the board
 * has always drawn at, so anything rendered outside the provider — a
 * test, the week grid — is unchanged.
 */
const HourHeightContext = createContext(BASE_HOUR_HEIGHT);
const useHourHeight = () => useContext(HourHeightContext);
const TIME_COL_W = 52; // px for the time gutter

/** Before the board is measured, assume the readable desktop width. */
const READABLE_COLUMN_FALLBACK = 320;

/** For a card too narrow for the full name. "Classic" vs "Styled" is
    the distinction a groomer actually needs at a glance. */
const SERVICE_LABELS_SHORT: Record<string, string> = {
  classic_groom: "Classic",
  styled_groom:  "Styled",
  bath_only:     "Bath",
  fft:           "FFT",
  nail_trim:     "Nails",
  daycare:       "Daycare",
  deshed:        "Deshed",
  other:         "Other",
};

const SERVICE_LABELS: Record<string, string> = {
  classic_groom: "Classic Groom",
  styled_groom:  "Styled Groom",
  bath_only:     "Bath",
  fft:           "FFT (Face, Feet & Hygiene Tidy)",
  nail_trim:     "Nail Trim",
  daycare:       "Daycare",
  deshed:        "Deshed",
  other:         "Other",
};

const SERVICE_COLOURS: Record<string, { bg: string; border: string; text: string }> = {
  classic_groom: { bg: "#dbeafe", border: "#3b82f6", text: "#1d4ed8" },
  styled_groom:  { bg: "#ede9fe", border: "#8b5cf6", text: "#6d28d9" },
  bath_only:     { bg: "#cffafe", border: "#06b6d4", text: "#0e7490" },
  fft:           { bg: "#fce7f3", border: "#ec4899", text: "#be185d" },
  nail_trim:     { bg: "#fef9c3", border: "#eab308", text: "#a16207" },
  daycare:       { bg: "#dcfce7", border: "#22c55e", text: "#15803d" },
  deshed:        { bg: "#fff7ed", border: "#f97316", text: "#c2410c" },
  other:         { bg: "#f1f5f9", border: "#94a3b8", text: "#475569" },
};

// All twelve, in workflow order. The three waiting states used to be
// missing, so a dog actually sitting in one — six of them right now —
// opened this dialog with a BLANK status, and saving from there was a
// guess. They are set from the workflow board, so they have to be
// readable here.
const WORKFLOW_COLOURS: Record<string, string> = {
  scheduled:  "bg-blue-100 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300",
  checked_in: "bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300",
  waiting_for_bath: "bg-slate-100 dark:bg-slate-900/60 text-slate-700 dark:text-slate-300",
  bathing:    "bg-violet-100 dark:bg-violet-950/50 text-violet-800 dark:text-violet-300",
  waiting_for_dry: "bg-slate-100 dark:bg-slate-900/60 text-slate-700 dark:text-slate-300",
  drying:     "bg-violet-100 dark:bg-violet-950/50 text-violet-800 dark:text-violet-300",
  waiting_for_groom: "bg-slate-100 dark:bg-slate-900/60 text-slate-700 dark:text-slate-300",
  grooming:   "bg-violet-100 dark:bg-violet-950/50 text-violet-800 dark:text-violet-300",
  ready:      "bg-emerald-100 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300",
  complete:   "bg-muted text-muted-foreground",
  cancelled:  "bg-red-100 dark:bg-red-950/50 text-red-700 dark:text-red-300",
  no_show:    "bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300",
};

// ── Helpers ──────────────────────────────────────────────────────────────────
function getWeekStart(date: Date) {
  const d = new Date(date);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

function getWeekDays(weekStart: Date) {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart);
    d.setDate(weekStart.getDate() + i);
    return d;
  });
}

const AEST_OFFSET_MS = 10 * 60 * 60 * 1000;

function toAESTDate(date: Date): Date {
  return new Date(date.getTime() + AEST_OFFSET_MS);
}

// Both functions produce a YYYY-MM-DD key in AEST so they always match
function aestDateKey(utcDate: Date): string {
  const d = toAESTDate(utcDate);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2,'0')}-${String(d.getUTCDate()).padStart(2,'0')}`;
}

/** Minutes past AEST midnight, for overlap maths against the slot grid. */
function aestMinutesInDay(utcDate: Date): number {
  const d = toAESTDate(utcDate);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

// dayDate is a local midnight Date (from setHours(0,0,0,0)) — treat it as AEST midnight
function dayDateKey(localMidnight: Date): string {
  // localMidnight was created with setHours(0,0,0,0) in the browser's local timezone.
  // We want the AEST calendar date for this day, which is simply the local date components.
  return `${localMidnight.getFullYear()}-${String(localMidnight.getMonth() + 1).padStart(2,'0')}-${String(localMidnight.getDate()).padStart(2,'0')}`;
}

/**
 * One formatter, not two.
 *
 * This hand-rolled the Brisbane offset and applied it internally, while
 * shared/auditTimestamp's formatAestTime — which says of itself "use
 * for appointment/workflow times everywhere" — sat one import away.
 * Two formatters for one job is what let the stack picker show a
 * 9:30 am dog as 7:30 pm on 05/11/2026: a caller pre-shifted the date
 * for the other one and the ten hours went on twice.
 *
 * The name stays so the eleven call sites read as they did; the body
 * now delegates. That also drops the hardcoded +10, so a salon in
 * another zone gets its own time rather than Brisbane's.
 *
 * Proven identical to the old implementation before the swap: every
 * minute of a full day and a year of samples, zero differences.
 */
function fmtTime(date: Date) {
  return formatAestTime(date, undefined, getActiveTimeZone());
}

const fmtSkippedDay = (when: Date | string) =>
  formatAestDate(when, { weekday: "short", day: "numeric", month: "short" });

function fmtDateShort(date: Date) {
  return formatAestDate(date, { weekday: "short", day: "numeric", month: "short" });
}

// "Today" per Brisbane's calendar, not whatever timezone the device's system
// clock happens to be set to. Without this, opening the calendar or clicking
// "Today" near a day boundary could silently land on the wrong day if the
// computer isn't set to Australian time.
function getTodayAEST(): Date {
  const aest = toAESTDate(new Date());
  return new Date(aest.getUTCFullYear(), aest.getUTCMonth(), aest.getUTCDate());
}

/** Convert AEST hour+minute into a pixel offset from the top of the grid (7am = 0) */
function timeToTop(aestDate: Date, hourHeight: number): number {
  const h = aestDate.getUTCHours();
  const m = aestDate.getUTCMinutes();
  return (h - 7 + m / 60) * hourHeight;
}

/** Compute collision columns so overlapping appts sit side-by-side */
function computeColumns<T extends { scheduledStart: Date; scheduledEnd: Date }>(appts: T[]) {
  const sorted = [...appts].sort(
    (a, b) => new Date(a.scheduledStart).getTime() - new Date(b.scheduledStart).getTime()
  );
  type Layout = { appt: T; col: number; totalCols: number };
  const result: Layout[] = [];
  let clusterEnd = 0;
  let clusterCols: number[] = [];

  for (const appt of sorted) {
    const start = new Date(appt.scheduledStart).getTime();
    const end   = new Date(appt.scheduledEnd).getTime();
    if (start >= clusterEnd) { clusterCols = []; clusterEnd = 0; }
    let col = clusterCols.findIndex(e => start >= e);
    if (col === -1) { col = clusterCols.length; clusterCols.push(end); }
    else clusterCols[col] = end;
    clusterEnd = Math.max(clusterEnd, end);
    result.push({ appt, col, totalCols: 0 });
  }

  // second pass: set totalCols per cluster
  let i = 0;
  while (i < result.length) {
    let maxEnd = new Date(result[i].appt.scheduledEnd).getTime();
    let j = i;
    while (j < result.length && (j === i || new Date(result[j].appt.scheduledStart).getTime() < maxEnd)) {
      maxEnd = Math.max(maxEnd, new Date(result[j].appt.scheduledEnd).getTime());
      j++;
    }
    const maxCol = Math.max(...result.slice(i, j).map(r => r.col)) + 1;
    for (let k = i; k < j; k++) result[k].totalCols = maxCol;
    i = j;
  }
  return result;
}

// ── Types ────────────────────────────────────────────────────────────────────
type Appt = {
  id: number;
  /** The dog is on an active plan — a profile fact for the dialog header, not coverage. */
  petIsVip?: boolean;
  /** The client holds an active plan (SQL EXISTS, so 0/1 from the driver). */
  clientHasMembership?: number | boolean | null;
  scheduledStart: Date;
  scheduledEnd: Date;
  workflowState: string;
  collectBy?: string | Date | null;
  status: string;
  /** Made by the client online or in the portal (shared/bookingRequests.ts). */
  bookedOnline?: boolean | number | null;
  serviceType: string;
  notes: string | null;
  price: string | null;
  /** Set when the booking came across from MoeGo. Null for one made here. */
  moegoAppointmentId?: string | null;
  /** What price was before the discount. price is the net figure. */
  preDiscountPrice: string | null;
  discountPercent: number | null;
  discountReason: string | null;
  staffId: number | null;
  clientId: number;
  petId: number;
  /**
   * Who to ring about this booking. Null is the client themselves, which is
   * the default and what every appointment made before contacts existed
   * means. The joined name comes with it so the board can show it without a
   * request per card.
   */
  contactId?: number | null;
  contactName?: string | null;
  contactPhone?: string | null;
  contactRelationship?: string | null;
  membershipId: number | null;
  clientFirstName: string | null;
  clientLastName: string | null;
  clientPhone: string | null;
  clientEmail?: string | null;
  petName: string | null;
  petBreed: string | null;
  petWeightKg?: string | null;
  petDateOfBirth?: Date | string | null;
  petGender?: string | null;
  /** Who usually grooms this dog (pets.preferred_groomer_id). */
  petPreferredGroomerId?: number | null;
  /** The dog's shorthand codes, as stored: "✂5f, SENSITIVE". */
  petMoegoCodeLabels: string | null;
  /** The dog's alert, for the warning panel on the edit dialog. */
  petAlertLevel?: string | null;
  petWarnings?: string | null;
  staffName: string | null;
  staffColour: string | null;
  sessionId: string | null;
  nextAppointmentDate?: Date | null;
  lastAppointmentDate?: Date | null;
  reminderStatus?: string | null;
};

// ── Shared time-grid appointment card ────────────────────────────────────────
/**
 * "This dog is here."
 *
 * Filled and leading the name, where the reminder-delivered tick is an
 * outline and trails it. Two green ticks on one block would be worse than
 * one, so they must not look alike.
 */
function ArrivedTick({ workflowState }: { workflowState: string }) {
  const label = arrivalLabel(workflowState);
  return (
    <span title={label} className="inline-flex align-[-2px]">
      <CheckCircle2
        aria-label={label}
        className="mr-1 h-3.5 w-3.5 shrink-0 fill-emerald-600 text-white dark:fill-emerald-500"
      />
    </span>
  );
}

function ApptBlock({
  appt,
  col,
  totalCols,
  containerHeight,
  onClick,
  onDragStart,
  onDragEnd,
  siblings,
  columnSiblings,
  columnWidth,
  stackCount = 0,
}: {
  appt: Appt;
  col: number;
  totalCols: number;
  containerHeight: number;
  /**
   * How many cards sit on this one's patch of column, this one
   * included. 0 or 1 means nothing is hidden behind it and the card
   * behaves exactly as it always has.
   */
  stackCount?: number;
  /**
   * The staff column's width in CSS pixels. Needed because density has
   * to know how much ROOM the card gets, and height alone said a long
   * booking in a 47px column was roomy.
   */
  columnWidth?: number;
  onClick: () => void;
  onDragStart?: (e: React.DragEvent, appt: Appt) => void;
  onDragEnd?: () => void;
  /**
   * Every other live dog on this BOOKING. Drives the shared price, the
   * booking total and the dog count — all facts about the booking, which
   * does not shrink when a family is split between two groomers.
   */
  siblings?: Appt[];
  /**
   * The subset of those drawn in THIS column, which is what the card may
   * name. Omit it and the card names the whole booking, as it used to.
   */
  columnSiblings?: Appt[];
}) {
  const HOUR_HEIGHT = useHourHeight();
  const start = toAESTDate(new Date(appt.scheduledStart));
  const top    = timeToTop(start, HOUR_HEIGHT);
  const durationMins = Math.max(
    (new Date(appt.scheduledEnd).getTime() - new Date(appt.scheduledStart).getTime()) / 60000,
    MIN_DRAWN_MINUTES
  );
  const height = Math.max((durationMins / 60) * HOUR_HEIGHT - 2, 22);
  const svc = SERVICE_COLOURS[appt.serviceType] ?? SERVICE_COLOURS.other;
  /*
   * Andy, 04/11/2026, with a photo of the day board on a phone: "Can we
   * overlap the appts that you can't read and have the ones above sit
   * over the top... Don't squash them so they are unreadable."
   *
   * Splitting the column stays while a split card is still readable —
   * the desktop's 320px column gives two dogs 160 each — and cascades
   * once it is not. A 94px phone column gave three dogs 31px apiece,
   * which is the single letter in the photo; cascaded they get 70,
   * which is where a start time starts fitting again.
   */
  const placement = overlapPlacement({
    col,
    totalCols,
    columnWidthPx: columnWidth ?? READABLE_COLUMN_FALLBACK,
  });
  /*
   * Width as well as height. The card's own width is whatever the
   * placement above actually gave it — a 94px column with two dogs
   * split gave each 47, which is where "CL GR" and "8." came from.
   */
  const isCancelled = isCancelledAppointment(appt);
  const canDrag = canDragAppointment(appt, Boolean(onDragStart));

  if (top > containerHeight || top + height < 0) return null;

  const wfLabel = workflowStateLabel(appt.workflowState);
  const sharedPetAppointments = (siblings && siblings.length > 0 ? [appt, ...siblings] : [appt])
    .sort((left, right) => left.id - right.id);
  /*
   * The dogs this card actually DRAWS.
   *
   * Andy, 09/11/2026: "There is also duplicates for Nov 11 for Benji &
   * Sweety Graham — they are under Stephanie & also in unassigned." One
   * appointment each, different groomers, so two cards is right — but
   * both took their name from the whole booking and both read "Benji &
   * Sweety Graham", which is what read as a duplicate. 107 upcoming
   * bookings were split across two columns that day.
   *
   * The name comes from these; everything else on the card still comes
   * from sharedPetAppointments above, because the booking is one booking.
   */
  const cardPetAppointments = [appt, ...(columnSiblings ?? siblings ?? [])]
    .sort((left, right) => left.id - right.id);
  const sharedAppointmentLabel = formatSharedAppointmentName({
    petNames: cardPetAppointments.map((pet) => pet.petName),
    surname: appt.clientLastName,
  });
  const sharedPriceBreakdown = siblings && siblings.length > 0
    ? buildSharedAppointmentPriceBreakdown([appt, ...siblings])
    : [];
  const storedSharedPrices = sharedPriceBreakdown.filter((entry) => entry.formattedAmount);
  const retainedBookingTotal = storedSharedPrices.length === 1
    ? storedSharedPrices[0].formattedAmount
    : sharedPriceBreakdown[0]?.formattedTotal ?? null;

  /* Lauren, 30/10/2026: "Can the box change colour completely? Cause I
     can't see unless I go through each appointment on the day to see if
     it's invoiced." Only a settled dog recolours — an unpaid one keeps
     its service colour, which is what makes a day readable to book. */
  const pay = appointmentPaymentDisplay((appt as any).paymentStatus, { isCancelled });
  const isVip = showsMembershipMark({ membershipId: appt.membershipId, isCancelled });

  /*
   * Density is computed HERE, not above the name and the stamps,
   * because it has to be told what else the card is already committed
   * to drawing.
   *
   * Andy, 04/11/2026: "Still missing details on appts view." The stamp
   * row, the VIP mark, the family line and a name that wraps to two
   * lines are all drawn unconditionally, and none of them were in the
   * height budget — so density granted a service badge and codes to a
   * card with no room left, and overflow-hidden ate them. Measured on
   * the live board that evening: 22 of the 34 cards were clipping.
   */
  const density = appointmentCardDensity({
    widthPx: placement.widthPx,
    heightPx: height,
    hasStampRow: Boolean(pay.label) || isVip,
    isCancelled,
    isFamilyBooking: siblings !== undefined && siblings.length > 0,
    nameLength: (siblings && siblings.length > 0
      ? sharedAppointmentLabel
      : `${appt.petName}${appt.clientLastName ? ` ${appt.clientLastName}` : ""}`).length,
  });
  const compact = !density.showTime;

  const block = (
    <div
      draggable={canDrag}
      /* hover:!z-[60] and hover:!opacity-100 carry an !important because
         the stacking order and the overlap opacity are INLINE styles,
         which an ordinary class cannot beat — without it, hovering a
         card buried under two others raised it to z-20 and left it
         exactly where it was, under siblings sitting at 21 and 22. */
      className={`absolute rounded-[10px] text-[11px] group overflow-hidden select-none transition-[box-shadow,filter] duration-150 ease-out ${isCancelled ? "cursor-default opacity-95" : "cursor-grab active:cursor-grabbing hover:!z-[60] hover:!opacity-100 focus-visible:!z-[60] focus-visible:!opacity-100 hover:shadow-md hover:brightness-[0.98]"}`}
      style={{
        top,
        height,
        left:  placement.leftPx + 1,
        width: Math.max(0, placement.widthPx - 2),

        // Cancelled blocks recede rather than shout. They used to be the
        // loudest thing on the board - red wash, red 4px spine, red shadow,
        // white-on-red badge - so a cancelled dog drew more attention than
        // the ones actually coming in. Now they keep the service colour at
        // low opacity so they read as "was here, gone" at a glance.
        /* Soft native (24/11/2026): one flat tint of the service colour,
           no gradient and no edge line, the way Apple and Notion Calendar
           draw an event. Paid still recolours the whole card (Lauren,
           30/10/2026), in a flat tint of the payment colour. */
        /* Soft tinted (Andy, 30/11/2026, chose "B" from a live preview):
           a little more colour, rounder corners, roomier padding, and no
           white rim or left spine. */
        background: isCancelled
          ? "#f8fafc"
          : pay.accent
            ? `color-mix(in oklch, ${pay.accent} 16%, white)`
            : `color-mix(in oklch, ${svc.border} 18%, white)`,
        /* The service colour does not vanish when a dog is paid — it
           moves to a spine, so the day can still be read by service
           after the money has come in. Only a paid or cancelled card
           needs one; an unpaid card IS the service colour. */
        border: isCancelled ? "1px dashed #cbd5e1" : undefined,
        /*
         * A cascaded card needs an edge, or a stack of them reads as
         * one wide card with a jumble of text in it. The shadow is
         * thrown LEFT, over the card beneath, so the seam between them
         * is visible exactly where they overlap.
         */
        boxShadow: isCancelled
          ? "none"
          : placement.covers > 0
            ? `-3px 0 8px -2px rgba(15,23,42,0.28), 0 0 0 1px rgba(255,255,255,0.9)`
            : "none",
        /*
         * Andy asked for opacity on the ones sitting over the top. Kept
         * mild on purpose: the card beneath shows through the overlap,
         * and the text on THIS card still has to be read against it.
         * Past about 0.9 the two sets of words start competing and both
         * become harder to read than either would be alone, which is
         * the opposite of what was asked for.
         */
        opacity: isCancelled ? 0.45 : placement.covers > 0 ? 0.94 : 1,
        /*
         * Cascaded cards declare their own order. Left to DOM order a
         * hovered card would still lose to a later sibling, because
         * hover raises to z-20 and the sibling is already there.
         */
        zIndex: placement.cascaded ? placement.zIndex : 2,
      }}
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      onDragStart={canDrag && onDragStart ? (e) => onDragStart(e, appt) : undefined}
      onDragEnd={onDragEnd}
      aria-label={`${isCancelled ? "Cancelled " : ""}appointment for ${sharedAppointmentLabel || "pet"}${hasArrivedOnSite(appt.workflowState, appt.status) ? ", checked in" : ""}${stackCount > 1 ? `, one of ${stackCount} overlapping — opens a list to choose from` : ""}`}
    >
      {/*
        * Says there is more here than you can see. Without it a stack
        * of three looks like one card with a thick left edge, and
        * nobody taps something they do not know is there.
        *
        * Bottom right, which is the corner the card's own text reaches
        * last. On a buried card it is under the one above — that is
        * unavoidable in a 14px sliver, and the top card is the one
        * being tapped anyway.
        */}
      {stackCount > 1 && (
        <div className="pointer-events-none absolute bottom-0.5 right-0.5 z-10 inline-flex items-center gap-0.5 rounded-full bg-slate-900/80 px-1.5 py-px text-[9px] font-bold text-white shadow-sm">
          <Layers className="h-2.5 w-2.5" aria-hidden="true" />
          {stackCount}
        </div>
      )}
      <div className="px-2.5 py-1.5 h-full overflow-hidden leading-tight">
        {isCancelled && <div className="mb-1 inline-flex rounded-sm border border-border bg-card/70 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Cancelled</div>}
        {(pay.label || isVip) && (
          /*
           * Beside the name on a card wide enough, above it otherwise.
           *
           * The pill is 39px and was taking a 24px row to itself on a
           * card 70px tall — and 16 of the 34 cards on the board are
           * exactly that, an hour-long booking. The row it was taking
           * is the row the service badge needed. Positioned against the
           * card itself, which is already `absolute`.
           */
          <div className={density.stampInline
            ? "absolute top-1 right-1 z-[1] flex items-center gap-1"
            : "mb-1 flex flex-wrap items-center gap-1"}>
            <PaymentStamp pay={pay} />
            {isVip && <VipMark />}
          </div>
        )}
        {siblings && siblings.length > 0 ? (
          <>
            <div className={`font-semibold text-[12px] leading-tight tracking-[-0.01em] ${density.stampInline ? "pr-11" : ""} ${isCancelled ? "line-through decoration-1 decoration-slate-400" : ""}`} style={{ color: isCancelled ? "#991b1b" : svc.text }}>
              {/*
                * line-clamp-2 is load-bearing, not cosmetic.
                *
                * appointmentCardDensity budgets at most two lines for
                * the name, because the solo branch below is clamped.
                * This branch was not, so "Stanley & Bear & Dottie
                * Warner" took THREE lines on a 70px card and pushed 13
                * pixels of itself out through overflow-hidden — the
                * only card still clipping after the budget was fixed.
                *
                * The full label stays available on the title attribute
                * and in the hover tooltip.
                */}
              <div className="leading-tight line-clamp-2" title={sharedAppointmentLabel}>
                {hasArrivedOnSite(appt.workflowState, appt.status) && <ArrivedTick workflowState={appt.workflowState} />}
                {sharedAppointmentLabel}
                {/*
                  * Inside the clamped div, not beside it.
                  *
                  * As a sibling of a block-level clamped box this tick
                  * took a line of its own — 15px that the height
                  * budget does not know about, which pushed a
                  * three-dog card 13px out through overflow-hidden.
                  * It only started showing on 05/11/2026, the morning
                  * the reminder texts first went out, so nothing had
                  * ever drawn it before. The solo branch below always
                  * had it inline.
                  */}
                {appt.reminderStatus === "delivered" && <CheckCircle2 aria-label="Reminder delivered" className="inline ml-1 h-3 w-3 text-emerald-600 dark:text-emerald-400" />}
              </div>
            </div>
            {/*
              * truncate, because this wraps.
              *
              * FAMILY_LINE_HEIGHT is one line, measured on a wide
              * card. On a 105px column "2 dogs · family booking" takes
              * two, costing 23px against a budget of 13 — which is
              * what put two of the three still-clipping cards over.
              * Losing the tail of the phrase costs nothing: the dog
              * count is the part that matters and it comes first.
              */}
            {density.showFamilyLine && <div className="mt-0.5 truncate text-[9px] font-black uppercase tracking-wide" style={{ color: isCancelled ? "#991b1b" : svc.text }}>{formatFamilyBookingLine({ onThisCard: cardPetAppointments.length, inBooking: sharedPetAppointments.length })}</div>}
            {!compact && (
              <div className="truncate text-[10.5px] mt-0.5 font-medium tabular-nums" style={{ color: isCancelled ? "#991b1b" : svc.text, opacity: 0.8 }}>
                {density.timeFormat === "range"
                  ? `${fmtTime(new Date(appt.scheduledStart))} – ${fmtTime(new Date(appt.scheduledEnd))}`
                  : fmtTime(new Date(appt.scheduledStart))}
              </div>
            )}
            {density.serviceFormat !== "none" && <div className="mt-1 block max-w-full truncate whitespace-nowrap text-[10.5px] font-medium" style={{ color: isCancelled ? "#991b1b" : svc.text, opacity: 0.85 }}>{(density.serviceFormat === "short" ? SERVICE_LABELS_SHORT[appt.serviceType] : SERVICE_LABELS[appt.serviceType]) ?? appt.serviceType}</div>}
          </>
        ) : (
          <>
            {/*
              * Wraps to two lines instead of truncating.
              *
              * Andy, 04/11/2026, with a photo of the day board: "A lot
              * of the appt details are still missing from the appt
              * card." The worst of it was the NAME — "Rom…", "Norm…",
              * "Oakle…" — on every card narrow enough to share a column.
              * The name is the only reason to look at the card, and
              * these cards are thin but TALL, so the room it needs was
              * there all along in the other direction.
              *
              * Clamped at two so a long double-barrelled surname cannot
              * push the service and the codes off a short booking.
              */}
            <div className={`font-semibold text-[12px] line-clamp-2 leading-tight tracking-[-0.01em] ${density.stampInline ? "pr-11" : ""} ${isCancelled ? "line-through decoration-1 decoration-slate-400" : ""}`} style={{ color: isCancelled ? "#991b1b" : svc.text }}>
              {hasArrivedOnSite(appt.workflowState, appt.status) && <ArrivedTick workflowState={appt.workflowState} />}
              {appt.petName}{appt.clientLastName ? ` ${appt.clientLastName}` : ""}
              {appt.reminderStatus === "delivered" && <CheckCircle2 aria-label="Reminder delivered" className="inline ml-1 h-3 w-3 text-emerald-600 dark:text-emerald-400" />}
            </div>
            {!compact && (
              <>
                <div className="truncate text-[10.5px] mt-0.5 font-medium tabular-nums" style={{ color: isCancelled ? "#991b1b" : svc.text, opacity: 0.8 }}>
                  {density.timeFormat === "range"
                    ? `${fmtTime(new Date(appt.scheduledStart))} – ${fmtTime(new Date(appt.scheduledEnd))}`
                    : fmtTime(new Date(appt.scheduledStart))}
                </div>
                {density.serviceFormat !== "none" && <div className="mt-1 block max-w-full truncate whitespace-nowrap text-[10.5px] font-medium" style={{ color: isCancelled ? "#991b1b" : svc.text, opacity: 0.85 }}>{(density.serviceFormat === "short" ? SERVICE_LABELS_SHORT[appt.serviceType] : SERVICE_LABELS[appt.serviceType]) ?? appt.serviceType}</div>}
                {/*
                  * Third in Andy's order: name, service, then these.
                  *
                  * EXCEPT a bite warning, which ignores the density rule
                  * entirely. Andy, 04/11/2026: "Any 'bites' warning need
                  * to be bold and red so it is very noticeable by the
                  * groomers & bathers." Alfie's card was too small for
                  * codes, so the one thing a bather needs before
                  * reaching into the tub was the first thing dropped.
                  * A small card shows the bite chip and nothing else.
                  *
                  * Widened 10/11/2026 from bites to every Warning: "All
                  * warnings must be noticeable on the appt and the
                  * workflow in bright red badges." Which codes those are
                  * is the catalogue's call (Pricing & Services → Pet
                  * codes), so a small card now shows its red badges and
                  * drops only the ordinary codes.
                  */}
                <PetCodeChips
                  codes={appt.petMoegoCodeLabels}
                  size="xs"
                  className="mt-1"
                  warningsOnly={!density.showCodes}
                />
                {density.showNextVisit && appt.nextAppointmentDate && (
                  <div className="truncate text-[10px] mt-0.5 font-medium" style={{ color: svc.border, opacity: 0.9 }}>
                    Next: {new Date(appt.nextAppointmentDate).toLocaleDateString("en-AU", { timeZone: getActiveTimeZone(), day: "numeric", month: "short" })}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
      <div className={`absolute top-1 rounded-full bg-card/80 p-0.5 opacity-0 group-hover:opacity-100 transition-opacity ${density.stampInline ? "right-12" : "right-1"}`}>
        <Pencil className="h-2.5 w-2.5" style={{ color: svc.border }} />
      </div>
    </div>
  );

  if (!onDragStart) return block;

  return (
    <Tooltip delayDuration={600}>
      <TooltipTrigger asChild>{block}</TooltipTrigger>
      <TooltipContent side="right" className="max-w-[260px] text-xs space-y-1 p-3">
        {/* Andy, 30/11/2026: "On hover, show the dog profile including
            profile picture." The same photo the board shows, larger. */}
        <div className="flex items-center gap-2.5">
          <PetAvatar petId={appt.petId} petName={appt.petName} className="h-14 w-14 text-base" />
          <div className="min-w-0">
            <div className="font-semibold text-sm">{sharedAppointmentLabel}</div>
            {appt.petBreed && <div className="text-muted-foreground">{appt.petBreed}</div>}
            {(() => {
              const facts = petHoverFacts({ weightKg: appt.petWeightKg, dateOfBirth: appt.petDateOfBirth, gender: appt.petGender });
              return facts.length > 0 ? <div className="text-muted-foreground">{facts.join(" · ")}</div> : null;
            })()}
          </div>
        </div>
        {/*
          * Andy, 04/11/2026: "Any important codes and notes need to show
          * on hover."
          *
          * ABOVE the client details, not below them. Alfie Goode's card
          * carried a red BITES chip and his hover listed name, phone,
          * service, status, price and last visit — everything except the
          * one line that matters before you put hands on the dog. A
          * groomer hovering is asking "what am I about to deal with",
          * and the answer should not be under the phone number.
          */}
        {(() => {
          const codes = parsePetCodes(appt.petMoegoCodeLabels);
          if (codes.length === 0) return null;
          return (
            <div className="border-t pt-1.5 mt-1">
              <PetCodeChips codes={codes} size="xs" />
            </div>
          );
        })()}
        {appt.notes?.trim() && (
          <div className="border-t pt-1.5 mt-1">
            <span className="text-muted-foreground">Notes: </span>
            {/* Wrapped, not truncated. A note saying "muzzle, owner will
                stay" is useless cut off at the width of the tooltip. */}
            <span className="whitespace-pre-wrap">{appt.notes.trim()}</span>
          </div>
        )}
          <div className="border-t pt-1 mt-1 space-y-0.5">
          <div><span className="text-muted-foreground">Client: </span>{appt.clientFirstName} {appt.clientLastName}</div>
          {appt.clientPhone && <div><span className="text-muted-foreground">Phone: </span>{appt.clientPhone}</div>}
          <div><span className="text-muted-foreground">Service: </span>{SERVICE_LABELS[appt.serviceType] ?? appt.serviceType}</div>
          <div><span className="text-muted-foreground">Status: </span>{wfLabel}</div>
          {sharedPriceBreakdown.length > 0 ? (
            <div className="border-t pt-1 mt-1 space-y-0.5">
              <div className="text-muted-foreground font-medium">Shared appointment pricing</div>
              {sharedPriceBreakdown.map((entry, index) => <div key={`${entry.petName}-${index}`} className="flex justify-between gap-4"><span>{entry.petName}</span><span className={entry.formattedAmount ? "font-medium" : retainedBookingTotal ? "text-emerald-700 dark:text-emerald-300" : "text-amber-700 dark:text-amber-300"}>{entry.formattedAmount ?? (retainedBookingTotal ? "Included in booking total" : "Price to confirm")}</span></div>)}
              <div className="flex justify-between gap-4 border-t pt-1 mt-1 font-semibold"><span>Booking total</span><span>{retainedBookingTotal ?? "Confirm each price"}</span></div>
            </div>
          ) : appt.price && <div><span className="text-muted-foreground">Price: </span>${Number(appt.price).toFixed(2)}</div>}
          {appt.lastAppointmentDate && <div><span className="text-muted-foreground">Last appt: </span>{new Date(appt.lastAppointmentDate).toLocaleDateString("en-AU", { timeZone: getActiveTimeZone(), weekday: "short", day: "numeric", month: "short", year: "numeric" })}</div>}
          {appt.nextAppointmentDate && <div><span className="text-muted-foreground">Next appt: </span>{new Date(appt.nextAppointmentDate).toLocaleDateString("en-AU", { timeZone: getActiveTimeZone(), weekday: "short", day: "numeric", month: "short", year: "numeric" })}</div>}
          {appt.reminderStatus === "delivered" && <div className="text-emerald-700 dark:text-emerald-300"><span className="text-muted-foreground">Reminder: </span>Delivered</div>}
          {appt.reminderStatus === "sent" && <div className="text-amber-700 dark:text-amber-300"><span className="text-muted-foreground">Reminder: </span>Sent; awaiting delivery update</div>}
        </div>
        <div className="text-muted-foreground text-[10px] pt-0.5">
          {fmtTime(new Date(appt.scheduledStart))} – {fmtTime(new Date(appt.scheduledEnd))}
        </div>
      </TooltipContent>
    </Tooltip>
  );
}

// ── Shared time-gutter + grid lines ──────────────────────────────────────────
function TimeGutter() {
  const HOUR_HEIGHT = useHourHeight();
  return (
    <>
      {HOURS.map(hour => (
        <div
          key={hour}
          className="absolute left-0 flex items-start justify-end pr-2"
          style={{ top: (hour - 7) * HOUR_HEIGHT, height: HOUR_HEIGHT, width: TIME_COL_W }}
        >
          <span className="text-[11px] text-muted-foreground -mt-2">
            {hour === 12 ? "12pm" : hour < 12 ? `${hour}am` : `${hour - 12}pm`}
          </span>
        </div>
      ))}
    </>
  );
}

function GridLines({ cols }: { cols: number }) {
  const HOUR_HEIGHT = useHourHeight();
  return (
    <>
      {HOURS.map(hour => (
        <div
          key={hour}
          className="absolute left-0 right-0 border-t border-border/50"
          style={{ top: (hour - 7) * HOUR_HEIGHT, gridColumn: `1 / -1` }}
        />
      ))}
    </>
  );
}

// ── Where the afternoon session starts ────────────────────────────────────────
/**
 * Lauren, 29/10/2026: "a red line at the start of the 11:30am dogs as
 * that's the start of the afternoon session. Our goal is to divide the
 * day. Today turned to shit cause too many were booked in the morning."
 *
 * Dashed and labelled, so it does not read as a second NowLine — that
 * one is solid with a dot and means "it is this time now". This one is
 * a boundary, and it has to be legible as a different kind of thing at
 * a glance from across the salon.
 */
function SessionDivider({ showLabel = false }: { showLabel?: boolean }) {
  const HOUR_HEIGHT = useHourHeight();
  const top = sessionDividerTop({
    dayStartHour: HOURS[0],
    dayEndHour: HOURS[HOURS.length - 1] + 1,
    hourHeight: HOUR_HEIGHT,
  });
  if (top === null) return null;
  return (
    <div className="absolute left-0 right-0 z-[9] pointer-events-none" style={{ top }}>
      <div className="h-0 w-full border-t-2 border-dashed border-red-500/70" />
      {/*
        * One label for the whole board, on the leftmost column only.
        *
        * Each groomer's column draws its own divider, so the label was
        * drawn once per column: Andy's phone photo of 05/11/2026 has
        * four red AFTERNOON pills in a row across a 390px screen,
        * which is louder than the boundary it marks. The dashed rule
        * still runs the full width — it is the line that carries the
        * meaning, and the word only has to be said once.
        */}
      {showLabel && (
        <span className="absolute left-1 -top-2 rounded-full bg-red-500 px-2 py-px text-[10px] font-semibold uppercase tracking-wide text-white shadow-sm">
          {AFTERNOON_SESSION_LABEL}
        </span>
      )}
    </div>
  );
}

// ── Current time indicator ────────────────────────────────────────────────────
function NowLine({ totalGridWidth, showDot = false }: { totalGridWidth: number; showDot?: boolean }) {
  const HOUR_HEIGHT = useHourHeight();
  const now = toAESTDate(new Date());
  const top = timeToTop(now, HOUR_HEIGHT);
  if (top < 0 || top > HOURS.length * HOUR_HEIGHT) return null;
  return (
    <div
      className="absolute left-0 right-0 z-10 pointer-events-none"
      style={{ top }}
    >
      <div className="h-px bg-red-500 w-full" />
      {/* Leftmost column only, for the same reason as the divider's
          label: one marker reads as "it is now this time", one per
          groomer reads as a row of dots. */}
      {showDot && <div className="absolute -left-1 -top-1.5 h-3 w-3 rounded-full bg-red-500 ring-2 ring-background" />}
    </div>
  );
}


// ── Grooming Report Panel (per pet per appointment) ────────────────────────────
const MOOD_OPTIONS = ["Happy 😊", "Well behaved 💕", "Restless 🚀", "A little shy 🐿️", "Talkative 🦜", "Anxious 😟", "Spicy 🔥", "Bitey"];
// Shared with the client portal so the card a client is emailed and the card
// they see when they log in cannot drift apart. See shared/groomingCard.ts.
const RATING_LABELS = GROOM_RATING_LABELS;
const CONDITION_LABELS = GROOM_CONDITION_LABELS;

type ReportSnapshot = {
  rating: string; moods: string[]; note: string;
  coat: string; skin: string; eyes: string; ears: string; nails: string; teeth: string;
  freqWeeks: string; groomerNotes: string;
};

function GroomingReportPanel({ appt, onCopyToAll, copyFrom, onCopyApplied }: {
  appt: Appt;
  onCopyToAll?: (snap: ReportSnapshot) => void;
  copyFrom?: ReportSnapshot | null;
  onCopyApplied?: () => void;
}) {
  // The card is the salon's, not Barkin' Beautiful's: see shared/salonBrand.ts.
  const { data: cardSalon } = trpc.settings.getTenantInfo.useQuery({});
  const utils = trpc.useUtils();
  const { data: existing } = trpc.groomingReports.getByAppointment.useQuery({ appointmentId: appt.id });
  const upsert = trpc.groomingReports.upsert.useMutation({
    onSuccess: () => { toast.success("Grooming report saved"); utils.groomingReports.getByAppointment.invalidate({ appointmentId: appt.id }); },
    onError: (e) => toast.error(e.message),
  });
  const emailReport = trpc.groomingReports.emailReport.useMutation({
    onSuccess: () => {
      toast.success(`Grooming Card sent to ${appt.clientEmail}`);
      utils.groomingReports.getByAppointment.invalidate({ appointmentId: appt.id });
    },
    onError: (e) => toast.error(e.message),
  });
  const [rating, setRating] = useState<string>("good");
  const [moods, setMoods] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [coat, setCoat] = useState("");
  const [skin, setSkin] = useState("");
  const [eyes, setEyes] = useState("");
  const [ears, setEars] = useState("");
  const [nails, setNails] = useState("");
  const [teeth, setTeeth] = useState("");
  const [freqWeeks, setFreqWeeks] = useState("");
  const [beforePhotoUrl, setBeforePhotoUrl] = useState("");
  const [beforePhotoKey, setBeforePhotoKey] = useState("");
  const [afterPhotoUrl, setAfterPhotoUrl] = useState("");
  const [afterPhotoKey, setAfterPhotoKey] = useState("");
  const [photoUploading, setPhotoUploading] = useState<"before" | "after" | null>(null);
  // Teeth, skin, anything beyond before/after (ticket 0145).
  const [extraPhotos, setExtraPhotos] = useState<GroomingExtraPhoto[]>([]);
  const [extraUploading, setExtraUploading] = useState(false);
  const [groomerNotes, setGroomerNotes] = useState("");
  const [showPreview, setShowPreview] = useState(false);

  // Apply Copy to All when a snapshot arrives from a sibling
  useEffect(() => {
    if (copyFrom) {
      setRating(copyFrom.rating);
      setMoods(copyFrom.moods);
      setNote(copyFrom.note);
      setCoat(copyFrom.coat);
      setSkin(copyFrom.skin);
      setEyes(copyFrom.eyes);
      setEars(copyFrom.ears);
      setNails(copyFrom.nails);
      setTeeth(copyFrom.teeth);
      setFreqWeeks(copyFrom.freqWeeks);
      setGroomerNotes(copyFrom.groomerNotes);
      onCopyApplied?.();
      toast.success(`Copied to ${appt.petName}`);
    }
  }, [copyFrom]);

  useEffect(() => {
    if (existing) {
      setRating(existing.overallRating ?? "good");
      setMoods(existing.mood ? existing.mood.split(",").filter(Boolean) : []);
      setNote(existing.additionalNote ?? "");
      setCoat(existing.coatCondition ?? "");
      setSkin(existing.skinCondition ?? "");
      setEyes(existing.eyeCondition ?? "");
      setEars(existing.earCondition ?? "");
      setNails(existing.nailCondition ?? "");
      setTeeth(existing.teethCondition ?? "");
      setFreqWeeks(existing.recommendedFrequencyWeeks ? String(existing.recommendedFrequencyWeeks) : "");
      setGroomerNotes((existing as any).groomerNotes ?? "");
      setBeforePhotoUrl(existing.beforePhotoUrl ?? "");
      setBeforePhotoKey(existing.beforePhotoKey ?? "");
      setAfterPhotoUrl(existing.afterPhotoUrl ?? "");
      setAfterPhotoKey(existing.afterPhotoKey ?? "");
      setExtraPhotos(existing.extraPhotos ?? []);
    }
  }, [existing]);

  const uploadPhoto = async (file: File, slot: "before" | "after") => {
    setPhotoUploading(slot);
    try {
      const resp = await fetch("/api/upload/grooming-report-photo", {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
        credentials: "include",
      });
      if (!resp.ok) throw new Error(await resp.text());
      const { url, key } = await resp.json();
      if (slot === "before") { setBeforePhotoUrl(url); setBeforePhotoKey(key); }
      else { setAfterPhotoUrl(url); setAfterPhotoKey(key); }
      toast.success(`${slot === "before" ? "Before" : "After"} photo uploaded`);
    } catch (e: any) {
      toast.error(e.message ?? "Upload failed");
    } finally {
      setPhotoUploading(null);
    }
  };

  const uploadExtraPhoto = async (file: File) => {
    setExtraUploading(true);
    try {
      const resp = await fetch("/api/upload/grooming-report-photo", {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
        credentials: "include",
      });
      if (!resp.ok) throw new Error(await resp.text());
      const { key } = await resp.json();
      setExtraPhotos(prev => [...prev, { key, caption: "" }]);
      toast.success("Photo added - save the card to keep it");
    } catch (e: any) {
      toast.error(e.message ?? "Upload failed");
    } finally {
      setExtraUploading(false);
    }
  };

  const handleSave = (status: "draft" | "sent") => {
    upsert.mutate({
      appointmentId: appt.id, petId: appt.petId, overallRating: rating as "pawfect" | "great" | "good" | "okay" | "difficult",
      mood: moods.join(","), additionalNote: note || undefined,
      groomerNotes: groomerNotes || undefined,
      coatCondition: coat as "excellent" | "good" | "fair" | "poor" | "matted" || undefined,
      skinCondition: skin as "excellent" | "good" | "fair" | "irritated" | "flaky" || undefined,
      eyeCondition: eyes as "bright_clear" | "mild_discharge" | "needs_vet" || undefined,
      earCondition: ears as "clean" | "mild_buildup" | "dirty" | "needs_vet" || undefined,
      nailCondition: nails as "trimmed" | "long" | "very_long" | "broken" || undefined,
      teethCondition: teeth as "clean" | "mild_tartar" | "heavy_tartar" | "needs_vet" || undefined,
      recommendedFrequencyWeeks: freqWeeks ? parseInt(freqWeeks) : undefined,
      beforePhotoUrl: beforePhotoUrl || undefined,
      beforePhotoKey: beforePhotoKey || undefined,
      afterPhotoUrl: afterPhotoUrl || undefined,
      afterPhotoKey: afterPhotoKey || undefined,
      extraPhotos,
      status,
    });
  };

  const reportPhotoSrc = (key: string, url: string) => key
    ? `/api/grooming-report-photo?key=${encodeURIComponent(key)}`
    : url;
  const escapeHtml = (value: string) => value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
  const buildCardMarkup = () => {
    const conditionRows = ([
      ["Coat", coat], ["Skin", skin], ["Eyes", eyes], ["Ears", ears], ["Nails", nails], ["Teeth", teeth],
    ] as [string, string][]).filter(([, v]) => v).map(([label, val]) =>
      `<tr><td style="padding:5px 0;color:#64748b;font-size:12px;width:88px">${label}</td><td style="padding:5px 0;font-size:12px;font-weight:600">${escapeHtml(CONDITION_LABELS[val] ?? val)}</td></tr>`
    ).join("");
    const toAbsUrl = (url: string) => url.startsWith("http") ? url : `${window.location.origin}${url}`;
    const photoSection = (beforePhotoUrl || afterPhotoUrl) ? `
      <div style="display:flex;gap:12px;margin:20px 0">
        ${beforePhotoUrl ? `<div style="flex:1"><div style="font-size:10px;letter-spacing:.1em;color:#64748b;font-weight:700;margin:0 0 6px">BEFORE</div><img src="${toAbsUrl(reportPhotoSrc(beforePhotoKey, beforePhotoUrl))}" style="display:block;width:100%;height:260px;border-radius:12px;object-fit:contain;background:#f1f5f9;border:1px solid #e2e8f0" /></div>` : ""}
        ${afterPhotoUrl ? `<div style="flex:1"><div style="font-size:10px;letter-spacing:.1em;color:#64748b;font-weight:700;margin:0 0 6px">AFTER</div><img src="${toAbsUrl(reportPhotoSrc(afterPhotoKey, afterPhotoUrl))}" style="display:block;width:100%;height:260px;border-radius:12px;object-fit:contain;background:#f1f5f9;border:1px solid #e2e8f0" /></div>` : ""}
      </div>` : "";
    const extraPhotoSection = extraPhotos.length ? `
      <div style="display:flex;flex-wrap:wrap;gap:12px;margin:20px 0">
        ${extraPhotos.map(photo => `<div style="flex:1 1 45%;min-width:200px">${photo.caption ? `<div style="font-size:10px;letter-spacing:.1em;color:#64748b;font-weight:700;margin:0 0 6px;text-transform:uppercase">${escapeHtml(photo.caption)}</div>` : ""}<img src="${toAbsUrl(reportPhotoSrc(photo.key, ""))}" style="display:block;width:100%;height:220px;border-radius:12px;object-fit:contain;background:#f1f5f9;border:1px solid #e2e8f0" /></div>`).join("")}
      </div>` : "";
    const serviceLabel = SERVICE_LABELS[appt.serviceType] ?? appt.serviceType.replace(/_/g, " ");
    return `<div style="font-family:Arial,sans-serif;color:#172033;max-width:600px;margin:0 auto">
      <div style="background:linear-gradient(135deg,#6d28d9,#8b5cf6);padding:24px 28px;border-radius:18px;color:#fff">
        <div style="font-size:11px;letter-spacing:.12em;font-weight:700;opacity:.82;text-transform:uppercase">${escapeHtml(salonName(cardSalon, ""))}</div>
        <div style="font-size:27px;font-weight:800;margin-top:8px">${escapeHtml(appt.petName ?? "Your pet")}'s Grooming Card</div>
        <div style="font-size:13px;opacity:.9;margin-top:5px">${escapeHtml(new Date(appt.scheduledStart).toLocaleDateString("en-AU", { timeZone: getActiveTimeZone(), weekday: "long", day: "numeric", month: "long", year: "numeric" }))} · Groomed by ${escapeHtml(appt.staffName ?? "your Groomigo groomer")}</div>
      </div>
      <div style="padding:24px 6px">
        <div style="font-size:11px;letter-spacing:.1em;color:#64748b;font-weight:700;margin-bottom:6px">TODAY'S SERVICE</div>
        <div style="font-size:17px;font-weight:800;color:#172033">${escapeHtml(serviceLabel)}</div>
        ${photoSection}
        ${extraPhotoSection}
        <div style="font-size:11px;letter-spacing:.1em;color:#64748b;font-weight:700;margin:20px 0 6px">OVERALL</div>
        <div style="font-size:18px;font-weight:800;color:#6d28d9">${escapeHtml(RATING_LABELS[rating] ?? rating)}</div>
        ${moods.length ? `<div style="font-size:11px;letter-spacing:.1em;color:#64748b;font-weight:700;margin:20px 0 6px">MOOD</div><div>${moods.map(m => `<span style="display:inline-block;background:#f5f3ff;border-radius:999px;padding:5px 10px;font-size:12px;margin:0 5px 5px 0;color:#5b21b6">${escapeHtml(m)}</span>`).join("")}</div>` : ""}
        ${note ? `<div style="font-size:11px;letter-spacing:.1em;color:#64748b;font-weight:700;margin:20px 0 6px">A NOTE FROM YOUR GROOMER</div><div style="background:#f8fafc;border-radius:12px;padding:12px 14px;font-size:13px;line-height:1.5;white-space:pre-wrap">${escapeHtml(note)}</div>` : ""}
        ${conditionRows ? `<div style="font-size:11px;letter-spacing:.1em;color:#64748b;font-weight:700;margin:20px 0 6px">WE CHECKED</div><table style="width:100%;border-collapse:collapse">${conditionRows}</table>` : ""}
        ${freqWeeks ? `<div style="background:#f5f3ff;border-radius:12px;padding:13px 14px;margin-top:20px"><div style="font-size:10px;letter-spacing:.1em;color:#6d28d9;font-weight:700">RECOMMENDED FREQUENCY</div><div style="font-size:16px;color:#5b21b6;font-weight:800;margin-top:3px">Every ${escapeHtml(freqWeeks)} weeks</div></div>` : ""}
        ${groomerNotes ? `<div style="font-size:11px;letter-spacing:.1em;color:#64748b;font-weight:700;margin:20px 0 6px">GROOMER NOTES</div><div style="font-size:13px;line-height:1.5;white-space:pre-wrap">${escapeHtml(groomerNotes)}</div>` : ""}
        <div style="border-top:1px solid #e2e8f0;margin-top:28px;padding-top:14px;font-size:10px;color:#94a3b8">This grooming card does not constitute veterinary advice. Please contact a veterinarian for professional health guidance.</div>
      </div>
    </div>`;
  };
  const buildHtml = () => {
    return `<!DOCTYPE html><html><head><title>Grooming Report — ${appt.petName}</title>
      <style>body{font-family:Arial,sans-serif;margin:28px;background:#fff}@media print{body{margin:14px}}</style>
      </head><body>${buildCardMarkup()}</body></html>`;
  };

  const handlePrint = () => {
    const w = window.open("", "_blank");
    if (w) { w.document.write(buildHtml()); w.document.close(); w.focus(); setTimeout(() => w.print(), 300); }
  };

  const handleEmailCard = () => {
    if (!appt.clientEmail) { toast.error("Add a client email address before sending this Grooming Card"); return; }
    if (!window.confirm(`Send ${appt.petName}'s reviewed Grooming Card to ${appt.clientEmail}?`)) return;
    emailReport.mutate({
      appointmentId: appt.id,
      reportHtml: buildCardMarkup(),
      petName: appt.petName ?? "your pet",
      clientEmail: appt.clientEmail,
      clientName: [appt.clientFirstName, appt.clientLastName].filter(Boolean).join(" ") || "there",
    });
  };

  return (
    <div className="border rounded-xl p-4 space-y-3 bg-card">
      {/* Header */}
      <div className="space-y-1.5">
        <div className="flex items-center gap-2">
          <div className="h-8 w-8 shrink-0 rounded-full bg-primary/10 flex items-center justify-center text-primary text-sm font-bold">{(appt.petName ?? "?")[0]}</div>
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-primary">Grooming Card</div>
            <div className="font-semibold text-sm truncate">{appt.petName}</div>
            {appt.petBreed && <div className="text-xs text-muted-foreground truncate">{appt.petBreed}</div>}
            <div className="text-xs text-muted-foreground truncate">Groomed by <span className="font-medium text-foreground">{appt.staffName ?? "Groomer to confirm"}</span></div>
          </div>
          <div className="ml-auto flex items-center gap-1 shrink-0">
            {existing?.status === "sent" && <span className="text-xs bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 rounded-full px-2 py-0.5 whitespace-nowrap">Sent</span>}
            {existing?.status === "draft" && <span className="text-xs bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 rounded-full px-2 py-0.5 whitespace-nowrap">Draft</span>}
          </div>
        </div>
        <div className="flex flex-wrap gap-1">
          {onCopyToAll && (
            <Button variant="outline" size="sm" className="h-7 gap-1 text-xs text-primary border-primary/30" onClick={() => onCopyToAll({ rating, moods, note, coat, skin, eyes, ears, nails, teeth, freqWeeks, groomerNotes })}>
              Copy to all
            </Button>
          )}
          <Button variant="outline" size="sm" className="h-7 gap-1 text-xs" onClick={() => setShowPreview(true)}>
            <Printer className="h-3 w-3" /> Preview
          </Button>
          <Button variant="outline" size="sm" className="h-7 gap-1 text-xs" onClick={handlePrint}>
            <FileDown className="h-3 w-3" /> PDF
          </Button>
          <Button variant="outline" size="sm" className="h-7 gap-1 text-xs" onClick={handleEmailCard} disabled={emailReport.isPending || !appt.clientEmail} title={appt.clientEmail ? "Review and manually send to the saved client email" : "Client email required"}>
            <Mail className="h-3 w-3" /> {emailReport.isPending ? "Sending..." : "Email card"}
          </Button>
        </div>
      </div>

      {/* Before / After photos */}
      <div className="space-y-1.5">
        <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Showcase photos</Label>
        <div className="grid grid-cols-2 gap-3">
          {(["before", "after"] as const).map(slot => {
            const url = slot === "before" ? beforePhotoUrl : afterPhotoUrl;
            return (
              <div key={slot} className="space-y-1">
                <Label className="text-xs capitalize">{slot}</Label>
                {url ? (
                  <div className="relative group">
                    <img src={reportPhotoSrc(slot === "before" ? beforePhotoKey : afterPhotoKey, url)} alt={slot} className="w-full h-20 object-cover rounded-lg border" />
                    <button
                      className="absolute top-1 right-1 bg-black/60 text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
                      onClick={() => slot === "before" ? (setBeforePhotoUrl(""), setBeforePhotoKey("")) : (setAfterPhotoUrl(""), setAfterPhotoKey(""))}
                    ><X className="h-3 w-3" /></button>
                  </div>
                ) : (
                  <label className="flex flex-col items-center justify-center h-20 border-2 border-dashed rounded-lg cursor-pointer hover:border-primary transition-colors text-muted-foreground hover:text-primary">
                    {photoUploading === slot ? (
                      <span className="text-xs">Uploading...</span>
                    ) : (
                      <><ImagePlus className="h-5 w-5 mb-1" /><span className="text-xs">Drop image here</span></>
                    )}
                    <input type="file" accept="image/*" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) uploadPhoto(f, slot); e.target.value = ""; }} />
                  </label>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Extra photos (ticket 0145) */}
      <GroomingExtraPhotosEditor
        photos={extraPhotos.map(photo => ({ src: reportPhotoSrc(photo.key, ""), caption: photo.caption }))}
        uploading={extraUploading}
        onAdd={uploadExtraPhoto}
        onCaptionChange={(index, caption) => setExtraPhotos(prev => prev.map((photo, i) => i === index ? { ...photo, caption } : photo))}
        onRemove={index => setExtraPhotos(prev => prev.filter((_, i) => i !== index))}
      />

      {/* Rating */}
      <div className="space-y-1.5">
        <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">How did it go?</Label>
        <Select value={rating} onValueChange={setRating}>
          <SelectTrigger className="text-sm"><SelectValue /></SelectTrigger>
          <SelectContent>{Object.entries(RATING_LABELS).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
        </Select>
      </div>

      {/* Mood */}
      <div className="space-y-1.5">
        <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Mood</Label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
          {MOOD_OPTIONS.map(m => (
            <button key={m} type="button"
              onClick={() => setMoods(prev => prev.includes(m) ? prev.filter(x => x !== m) : [...prev, m])}
              className={["px-2 py-1 rounded-full text-xs border transition-all text-left truncate", moods.includes(m) ? "bg-primary text-primary-foreground border-primary" : "border-border hover:border-primary"].join(" ")}>{m}</button>
          ))}
        </div>
      </div>

      {/* Note */}
      <div className="space-y-1.5">
        <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Additional note</Label>
        <Textarea rows={2} placeholder="e.g. You can tell from the wagging tail!" value={note} onChange={e => setNote(e.target.value)} className="text-sm" />
      </div>

      {/* Conditions */}
      <div className="space-y-2">
        <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Pet conditions</Label>
        <div className="grid grid-cols-1 gap-2">
          {([
            ["Coat", coat, setCoat, ["excellent","good","fair","poor","matted"]],
            ["Skin", skin, setSkin, ["excellent","good","fair","irritated","flaky"]],
            ["Eyes", eyes, setEyes, ["bright_clear","mild_discharge","needs_vet"]],
            ["Ears", ears, setEars, ["clean","mild_buildup","dirty","needs_vet"]],
            ["Nails", nails, setNails, ["trimmed","long","very_long","broken"]],
            ["Teeth", teeth, setTeeth, ["clean","mild_tartar","heavy_tartar","needs_vet"]],
          ] as [string, string, (v: string) => void, string[]][]).map(([label, val, setter, opts]) => (
            <div key={label} className="flex items-center gap-2">
              <Label className="text-xs w-10 shrink-0">{label}</Label>
              <Select value={val || "__none__"} onValueChange={v => setter(v === "__none__" ? "" : v)}>
                <SelectTrigger className="text-xs h-7 flex-1"><SelectValue placeholder="Not assessed" /></SelectTrigger>
                <SelectContent><SelectItem value="__none__">Not assessed</SelectItem>{opts.map(o => <SelectItem key={o} value={o}>{CONDITION_LABELS[o] ?? o}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          ))}
        </div>
      </div>

      {/* Frequency */}
      <div className="space-y-1.5">
        <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Recommended frequency</Label>
        <Select value={freqWeeks || "__none__"} onValueChange={v => setFreqWeeks(v === "__none__" ? "" : v)}>
          <SelectTrigger className="text-sm"><SelectValue placeholder="Select" /></SelectTrigger>
          <SelectContent><SelectItem value="__none__">Not specified</SelectItem>{[2,4,6,8,10,12].map(w => <SelectItem key={w} value={String(w)}>Every {w} weeks</SelectItem>)}</SelectContent>
        </Select>
      </div>

      {/* Groomer Notes */}
      <div className="space-y-1.5">
        <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Groomer notes</Label>
        <Textarea rows={3} placeholder="Any additional observations, special handling notes, or comments for next visit..." value={groomerNotes} onChange={e => setGroomerNotes(e.target.value)} className="text-sm" />
      </div>

      {/* Actions */}
      <div className="flex gap-2 pt-1">
        <Button variant="outline" size="sm" onClick={() => handleSave("draft")} disabled={upsert.isPending} className="flex-1">Save draft</Button>
        <Button size="sm" onClick={() => handleSave("sent")} disabled={upsert.isPending} className="flex-1">{upsert.isPending ? "Saving..." : "Mark as sent"}</Button>
      </div>

      {/* PDF Preview Modal */}
      {showPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={() => setShowPreview(false)}>
          <div className="bg-card rounded-xl shadow-2xl w-[680px] max-h-[90vh] flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between px-4 py-3 border-b">
              <span className="font-semibold text-sm">Preview — {appt.petName}'s Grooming Report</span>
              <div className="flex gap-2">
                <Button size="sm" onClick={handlePrint} className="gap-1.5"><FileDown className="h-3.5 w-3.5" /> Download PDF</Button>
                <Button variant="ghost" size="sm" onClick={() => setShowPreview(false)}><X className="h-4 w-4" /></Button>
              </div>
            </div>
            <iframe
              className="flex-1 w-full rounded-b-xl"
              srcDoc={buildHtml()}
              title="Grooming Report Preview"
            />
          </div>
        </div>
      )}
    </div>
  );
}


// ── Main Component ────────────────────────────────────────────────────────────
export default function Calendar() {
  // Identifies whose filter this is. auth.me is already fetched and cached
  // by the dashboard shell, so this costs nothing.
  const { user } = useAuth();
  const utils = trpc.useUtils();
  /* Approving a client's online booking request (shared/bookingRequests.ts). */
  const approveRequest = trpc.bookingRequests.approve.useMutation({
    onSuccess: (r) => {
      const t = approvalToast(r);
      toast.success(t.title, { description: t.description || undefined, duration: r.texted ? undefined : 15000 });
      setEditAppt((prev) => (prev && r.ids.includes(prev.id) ? { ...prev, status: "confirmed" } : prev));
      void utils.calendar.getAppointments.invalidate();
      void utils.bookingRequests.list.invalidate();
      void utils.sidebarCounts.get.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  /*
   * Whether to offer "Text the day" at all.
   *
   * The same rule Messages uses, from shared/calendarMassText.ts. The
   * server checks again on every call — this only decides whether to
   * offer a button that would be refused, because a button that errors
   * when pressed teaches staff to distrust the screen.
   *
   * `retry: false` because a groomer has no staff profile to fetch and
   * retrying a 404 three times on every calendar load is noise.
   */
  const { data: myStaffProfile } = trpc.staff.getMyProfile.useQuery(undefined, { retry: false });
  const mayMassText = canSendMassText(
    user ? { id: user.id, email: user.email } : null,
    myStaffProfile ?? null,
  );
  const [weekStart, setWeekStart]   = useState(
    () => getWeekStart(
      calendarDateFromSearch(typeof window === "undefined" ? "" : window.location.search)
        ?? getTodayAEST(),
    ),
  );
  const [showNewAppt, setShowNewAppt] = useState(false);
  const [editAppt, setEditAppt]     = useState<Appt | null>(null);
  /*
   * Which tab the appointment panel is on.
   *
   * Controlled since 09/11/2026 so the pinned "Take payment" button can
   * bring the payment panel into view from whichever tab you are
   * reading — it lives inside Details, and a button that silently does
   * nothing because you were on Grooming Report is worse than no button.
   */
  const [editTab, setEditTab] = useState("details");
  const [copySnap, setCopySnap]     = useState<ReportSnapshot | null>(null);
  const [viewMode, setViewMode]     = useState<"week" | "day" | "agenda">("day");
  /*
   * Opened from a link, the day comes from `?date=`; otherwise today.
   *
   * Set in the INITIALISER as well as the effect below, so a diary
   * opened cold on a dated link never paints today's board first and
   * then jump. The effect is what handles the far more common case —
   * somebody already on the calendar searching for another dog, where
   * only the query string changes and the component does not remount.
   */
  const [dayDate, setDayDate]       = useState(
    () => calendarDateFromSearch(typeof window === "undefined" ? "" : window.location.search)
      ?? getTodayAEST(),
  );
  // The diary opens on the grooming side; the bathing team is opt-in from the
  // staff menu. Held as an INTENT rather than a list of ids so that a groomer
  // hired next month appears without anybody reopening the filter — see
  // shared/calendarStaffSelection.ts.
  const [staffSelection, setStaffSelection] = useState<CalendarStaffSelection>(
    DEFAULT_CALENDAR_STAFF_SELECTION,
  );
  // Which storage key the current selection was restored FROM, or null
  // before anything has been read.
  //
  // A key rather than a boolean, so a user switching accounts without a
  // remount cannot have the previous person's selection written under their
  // name — which is the leak the per-user key exists to prevent.
  const restoredStaffFilterKey = useRef<string | null>(null);
  // The Unassigned column is a column but not a staff member, so it gets
  // its own tick rather than a sentinel id inside the staff selection.
  // Shown by default: it only appears on days that have a dog with nobody
  // against them, and those are exactly the ones worth seeing.
  const [showUnassignedColumn, setShowUnassignedColumn] = useState(true);
  // Daycare dogs get their own column, for the same reason Unassigned does:
  // they are on the board all day and are not being groomed, so they filled
  // a groomer's column with work that groomer is not doing.
  const [showDaycareColumn, setShowDaycareColumn] = useState(true);
  // Adding a contact from the appointment, because the client record is
  // where the "Pickup contacts" form lives and /clients/:id is not a
  // staff-reachable route — so for a groomer that form may as well not
  // exist. The moment somebody learns that the daughter collects the dog
  // is the moment they are looking at the booking.
  const [addingContact, setAddingContact] = useState(false);
  const [newContact, setNewContact] = useState({ name: "", phone: "", relationship: "" });
  const [apptSearchOpen, setApptSearchOpen] = useState(false);
  const [apptSearchTerm, setApptSearchTerm] = useState("");

  /*
   * Follow `/calendar?date=YYYY-MM-DD` when it changes under us.
   *
   * Andy, 09/11/2026: "When clicking on an appt in the global search,
   * it doesn't take the user to the correct date. Just lands on today."
   *
   * The link was always right — appointmentHref has built it since the
   * search was written — but this page never read it. The initialiser
   * alone would not have been enough either: the commonest case is
   * somebody ALREADY on the diary searching for another dog, and then
   * only the query string changes, the route does not, and wouter does
   * not remount the page. So the day is followed here too.
   *
   * ## The parameter is consumed, not kept
   *
   * `?date=` is an instruction to open on a day, not a description of
   * where the diary is sitting. Left in place it would go stale the
   * moment somebody pressed the next-day arrow, Back would re-aim the
   * board at a day they had moved on from, and clicking the same search
   * result twice would do nothing the second time because the string
   * had not changed. Replacing rather than pushing keeps Back meaning
   * "the screen I came from".
   */
  const calendarSearch = useSearch();
  const [, navigateCalendar] = useLocation();
  /* A booking a link asked to open (`&appt=`), held until that day's
     bookings have loaded — see the effect after getAppointments. */
  const [linkedApptId, setLinkedApptId] = useState<number | null>(
    () => calendarAppointmentFromSearch(typeof window === "undefined" ? "" : window.location.search),
  );
  useEffect(() => {
    const target = calendarDateFromSearch(calendarSearch);
    if (!target) return;
    setDayDate(target);
    setWeekStart(getWeekStart(target));
    setLinkedApptId(calendarAppointmentFromSearch(calendarSearch));
    navigateCalendar("/calendar", { replace: true });
  }, [calendarSearch, navigateCalendar]);

  const [collectByDraft, setCollectByDraft] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  /*
   * Which stack of overlapping cards is being chosen from, and which
   * of them was actually tapped. The tapped one is marked in the list
   * so the gesture still feels like it went somewhere.
   */
  const [stackPicker, setStackPicker] = useState<{ ids: number[]; tappedId: number } | null>(null);
  /*
   * Pinch zoom on the time axis, Andy 05/11/2026. The gesture, the
   * clamping and the scroll anchoring are in useCalendarZoom and
   * shared/calendarZoom.ts; this page only has to draw at whatever
   * height comes back and hand it down the context.
   */
  const { hourHeight: HOUR_HEIGHT, zoomIn, zoomOut, resetZoom, canZoomIn, canZoomOut, zoom } = useCalendarZoom(scrollRef);
  // The day board's own width, so the staff columns can be sized to fit it
  // instead of always taking 320px each and pushing the salon off-screen.
  // Measured rather than guessed from the viewport: the sidebar, the padding
  // and the week/day toggle all eat into it, and a guess is wrong on every
  // screen but the one it was tuned on.
  const boardRef = useRef<HTMLDivElement>(null);
  const [boardWidth, setBoardWidth] = useState<number | undefined>(undefined);
  useEffect(() => {
    const el = boardRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(entries => {
      const width = entries[0]?.contentRect.width;
      // Zero means the board is hidden (another view is showing). Keeping
      // the last real measurement stops the columns collapsing to their
      // minimum and then visibly snapping back when the day view returns.
      if (width && width > 0) setBoardWidth(width);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showBlockoutDialog, setShowBlockoutDialog] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<{
    type: "blockout" | "styleNote" | "appointment";
    id: number;
    label: string;
    /* For a booking: the dog it was opened on and the others on it, so
       Delete can ask which (shared/deleteBookingPrompt.ts). */
    petName?: string | null;
    otherDogs?: (string | null)[];
  } | null>(null);
  /**
   * One dog of a family booking, about to be marked as not coming.
   *
   * Confirmed rather than done on the click, because the thing staff
   * reasonably fear here is that it touches the whole booking — so the
   * sentence says what happens to the other dogs before anything moves.
   */
  const [confirmNotComing, setConfirmNotComing] = useState<{ id: number; name: string; message: string; scheduledStart?: Date | string } | null>(null);
  /* Ticket 0109: the late-cancellation fee tick in the two cancel dialogs. */
  const [chargeLateFee, setChargeLateFee] = useState(true);
  const lateFee = useLateCancelFee();
  /** The whole booking, about to be cancelled in one action. */
  const [confirmWholeCancel, setConfirmWholeCancel] = useState<{ id: number; message: string; scheduledStart?: Date | string } | null>(null);
  /** The blockout being edited, or null when creating a new one. */
  const [blockoutEditing, setBlockoutEditing] = useState<BlockoutEditing | null>(null);
  const [blockoutDefaultDate, setBlockoutDefaultDate] = useState("");

  // Drag-and-drop state
  const dragApptRef = useRef<Appt | null>(null);
  const dragOffsetY  = useRef<number>(0); // px offset within the block where drag started
  const [dragTarget, setDragTarget] = useState<{ staffId: number | null; startMinutes: number; durationMinutes: number } | null>(null);

  const handleDragStart = useCallback((e: React.DragEvent, appt: Appt) => {
    dragApptRef.current = appt;
    setDragTarget(null);
    // Calculate offset: how far down in the block the user grabbed
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    dragOffsetY.current = e.clientY - rect.top;
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", String(appt.id));
  }, []);

  // Scroll to 7am on mount
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [viewMode, dayDate, weekStart]);

  /* How the new booking is paid (Andy, 01/12/2026): on the day, or from
     the client's store credit. Reset whenever the client changes. */
  const [payByCredit, setPayByCredit] = useState(false);
  const [newAppt, setNewAppt] = useState({
    clientId: "", petIds: [] as string[], staffId: "", staffByPetId: {} as Record<string, string>, serviceType: "classic_groom",
    scheduledStart: "", scheduledEnd: "", notes: "", price: "",
    /* Ticked when copying a booking in from MoeGo, so the client is not
       texted a confirmation for an appointment they made weeks ago. */
    alreadyArranged: false,
    // A figure per dog. The single `price` above stays for the recurring
    // path, which books one service for the whole family.
    priceByPetId: {} as Record<string, string>,
    addOnsByPetId: {} as Record<string, StagedAddOn[]>,
    // "Must be finished by". Empty means no deadline, which is most
    // bookings — this is for the client who says "I need him by twelve".
    collectByTime: "",
  });
  const [repeatForm, setRepeatForm] = useState<{
    enabled: boolean; frequencyWeeks: string;
    endKind: RecurrenceEnd["kind"]; sessions: string; untilDate: string;
  }>({ enabled: false, frequencyWeeks: "6", endKind: "ongoing", sessions: "6", untilDate: "" });
  /**
   * Repeating a booking that ALREADY exists, from the edit dialog.
   *
   * Separate from repeatForm above, which belongs to the new-booking
   * dialog. The two are never open together, but sharing one piece of
   * state would mean a half-filled series on a new booking reappearing
   * inside somebody else's edit — the class of bug the comment on
   * closeEditDialog is about.
   */
  const [editRepeat, setEditRepeat] = useState<{
    enabled: boolean; frequencyWeeks: string;
    endKind: RecurrenceEnd["kind"]; sessions: string; untilDate: string;
  }>({ enabled: false, frequencyWeeks: "4", endKind: "count", sessions: "6", untilDate: "" });
  /** The "+ New client" form, open inside the client picker. */
  const [addingClient, setAddingClient] = useState(false);

  /**
   * A booking handed over from Add Client.
   *
   * Adding a client and booking their first groom is one job for the
   * person at the desk, but the booking form lives here because it owns
   * the conflict and capacity checks. Add Client stages what it collected
   * and this opens the dialog already filled in, leaving only the date,
   * time and groomer.
   *
   * Runs once on mount and consumes the entry, so revisiting the diary
   * later never re-opens a dialog for a client booked half an hour ago.
   */
  useEffect(() => {
    const pending = takePendingBooking();
    if (!pending) return;
    setNewAppt(current => ({
      ...current,
      clientId: String(pending.clientId),
      petIds: pending.petIds.map(String),
      serviceType: pending.serviceType,
      addOnsByPetId: pending.addOnsByPetId,
      priceByPetId: {},
    }));
    setShowNewAppt(true);
    if (pending.clientName) toast.success(`Booking ${pending.clientName}'s first groom`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [showWaitlist, setShowWaitlist] = useState(false);
  // Polled with everything else on this page, so a claim that arrives
  // while the calendar is open shows on the button without a reload.
  const waitlistClaims = trpc.waitlist.listClaims.useQuery({});
  const waitlistClaimCount = waitlistClaims.data?.length ?? 0;
  const [editForm, setEditForm] = useState({
    staffId: "", serviceType: "", scheduledStart: "", scheduledEnd: "",
    notes: "", price: "", workflowState: "",
    // Who to ring about this booking. null is the client themselves.
    contactId: null as number | null,
  });
  // Who else has this appointment open. The key is null while the dialog
  // is closed, which is how usePresence knows to leave.
  const editPresenceKey = presenceKey("appointment", editAppt?.id ?? null);
  const editViewers = usePresence(editPresenceKey);

  const preservesCancelledSchedule = preservesOriginalSchedule(editAppt, editForm.workflowState);
  // Per-pet groomer overrides for multi-pet sessions: { [appointmentId]: staffId }
  const [siblingGroomers, setSiblingGroomers] = useState<Record<number, string>>({});
  /* Whether changing the day or time takes the other dogs on the booking
     along. On by default: Lauren, 18/11/2026, "it just moves one dog". */
  const [moveWholeBooking, setMoveWholeBooking] = useState(true);
  // Off until ticked: moving the rest of a repeat is never assumed (fix desk 0169).
  const [moveLaterVisits, setMoveLaterVisits] = useState(false);
  // "Part of a repeat" in place of an unticked Recurring appt (fix desk 0170).
  const editInSeriesId = editAppt && (editAppt as { recurringGroupId?: string | null }).recurringGroupId ? editAppt.id : null;
  const editRepeatSummary = trpc.calendar.repeatSummary.useQuery(
    { appointmentId: editInSeriesId ?? 0 },
    { enabled: editInSeriesId !== null },
  );
  // Per-pet price overrides for multi-pet sessions: { [appointmentId]: price string }
  const [siblingPrices, setSiblingPrices] = useState<Record<number, string>>({});
  // Per-pet service overrides for multi-pet sessions: { [appointmentId]: serviceType }
  // One dog in a family can have a classic groom while the other has a styled
  // cut; the service is not a property of the booking.
  const [siblingServices, setSiblingServices] = useState<Record<number, string>>({});
  const [styleNoteForm, setStyleNoteForm] = useState<StyleNoteDraft>({ ...EMPTY_STYLE_NOTE_DRAFT });
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [selectedStylePetId, setSelectedStylePetId] = useState<number | null>(null);
  /** The saved style card being corrected, if the form is editing one (0173). */
  const [editingStyleNote, setEditingStyleNote] = useState<{ id: number; label: string } | null>(null);
  /**
   * The dog the style draft is for. A draft belongs to exactly one dog, so
   * it is dropped the moment this changes — closing the dialog, or switching
   * dogs inside it. Without this, Lauren opened Maisie's box and found
   * Teddy's blade sizes and Teddy's photo under Maisie's name, and saving
   * there would have written them to Maisie. See shared/styleNoteDraft.
   */
  const styleTargetPetId = activeStylePetId({
    selectedStylePetId,
    appointmentPetId: editAppt?.petId ?? null,
  });
  useEffect(() => {
    setStyleNoteForm({ ...EMPTY_STYLE_NOTE_DRAFT });
    setPhotoPreview(null);
    setEditingStyleNote(null);
  }, [styleTargetPetId]);
  const [additionalFamilyPetIds, setAdditionalFamilyPetIds] = useState<number[]>([]);

  const weekEnd = useMemo(() => {
    const d = new Date(weekStart); d.setDate(d.getDate() + 6); d.setHours(23,59,59,999); return d;
  }, [weekStart]);
  const dayFrom = useMemo(() => { const d = new Date(dayDate); d.setHours(0,0,0,0); return d; }, [dayDate]);
  const dayTo   = useMemo(() => { const d = new Date(dayDate); d.setHours(23,59,59,999); return d; }, [dayDate]);

  const queryFrom = useMemo(() => {
    const d = new Date(viewMode === "week" ? weekStart : dayFrom);
    d.setDate(d.getDate() - 1); return d;
  }, [viewMode, weekStart, dayFrom]);
  const queryTo = useMemo(() => {
    const d = new Date(viewMode === "week" ? weekEnd : dayTo);
    d.setDate(d.getDate() + 1); return d;
  }, [viewMode, weekEnd, dayTo]);

  const { data: blockouts, refetch: refetchBlockouts } = trpc.staff.listBlockouts.useQuery({
    dateFrom: queryFrom.toISOString(),
    dateTo: queryTo.toISOString(),
  });
  /**
   * Turn a clicked blockout into something the dialog can edit.
   *
   * A range is stored as one row per day sharing a group id, so the first
   * and last day have to be found across its siblings — clicking the
   * middle of someone's leave must still open the whole run, not the one
   * day that happened to be under the pointer.
   */
  const openBlockout = (b: { id: number; staffId: number; blockoutDate: Date; isFullDay: boolean; startTime: string | null; endTime: string | null; reason: string | null; groupId?: string | null }) => {
    const siblings = (blockouts ?? []).filter(o =>
      b.groupId ? (o as { groupId?: string | null }).groupId === b.groupId : o.id === b.id);
    const keys = siblings.map(o => blockoutDateKey(o.blockoutDate)).sort();
    setBlockoutEditing({
      id: b.id,
      staffId: b.staffId,
      startDate: keys[0] ?? blockoutDateKey(b.blockoutDate),
      endDate: keys[keys.length - 1] ?? blockoutDateKey(b.blockoutDate),
      isFullDay: b.isFullDay,
      startTime: b.startTime,
      endTime: b.endTime,
      reason: b.reason,
      groupId: (b as { groupId?: string | null }).groupId ?? null,
    });
    setShowBlockoutDialog(true);
  };

  const deleteBlockoutMutation = trpc.staff.deleteBlockout.useMutation({
    onSuccess: () => { toast.success("Blockout removed"); refetchBlockouts(); },
    onError: (e) => toast.error(e.message),
  });

  // Who may be rung about the client whose dialog is open. operational, so
  // a groomer sees it too — they are the ones deciding who to call.
  const editContacts = trpc.clients.listContacts.useQuery(
    { clientId: editAppt?.clientId ?? 0 },
    { enabled: !!editAppt?.clientId },
  );
  const editContactOptions = useMemo(
    () => contactOptions(
      {
        firstName: editAppt?.clientFirstName,
        lastName: editAppt?.clientLastName,
        phone: editAppt?.clientPhone,
      },
      editContacts.data ?? [],
    ),
    [editAppt, editContacts.data],
  );

  /* Fixing a number that is already on file, which was impossible until
     30/10/2026: there was addContact and removeContact and nothing in
     between, and clients.phone had no update path at all. Lauren: "It
     won't let me edit the phone number."

     Which of the two it saves to depends on who is selected. The first
     option IS the client, whose number lives on clients.phone; everyone
     else is a row in client_contacts. */
  const [editingContactPhone, setEditingContactPhone] = useState<string | null>(null);
  const selectedContact = editContactOptions.find(
    (o) => (o.id ?? null) === (editForm.contactId ?? null),
  );
  const savedContactPhone = () => {
    toast.success("Phone number updated");
    setEditingContactPhone(null);
    editContacts.refetch();
    utils.calendar.getAppointments.invalidate();
  };
  const updateClientPhone = trpc.clients.updateDetails.useMutation({
    onSuccess: savedContactPhone,
    onError: (e) => toast.error(e.message),
  });
  const updateContactPhone = trpc.clients.updateContact.useMutation({
    onSuccess: savedContactPhone,
    onError: (e) => toast.error(e.message),
  });
  const savingContactPhone = updateClientPhone.isPending || updateContactPhone.isPending;

  const addClientContact = trpc.clients.addContact.useMutation({
    onSuccess: (created) => {
      toast.success("Contact added");
      setAddingContact(false);
      setNewContact({ name: "", phone: "", relationship: "" });
      // Select the person who was just added — that is why they were added.
      setEditForm((prev) => ({ ...prev, contactId: created.id }));
      editContacts.refetch();
    },
    onError: (e) => toast.error(e.message),
  });

  const styleNotes = trpc.groomNotes.listByPet.useQuery(
    { petId: styleTargetPetId ?? 0 },
    { enabled: styleTargetPetId !== null }
  );
  const lastCompletedStyle = trpc.groomNotes.getLastCompletedStyle.useQuery(
    { petId: styleTargetPetId ?? 0 },
    { enabled: styleTargetPetId !== null }
  );
  const sessionReports = trpc.groomingReports.getSessionReports.useQuery(
    { sessionId: editAppt?.sessionId ?? "" },
    { enabled: !!editAppt?.sessionId }
  );
  // Map appointmentId -> report status for quick lookup
  const reportStatusMap = useMemo(() => {
    const map: Record<number, "draft" | "sent" | null> = {};
    for (const r of sessionReports.data ?? []) {
      if (r.appointmentId) map[r.appointmentId] = r.status as "draft" | "sent" | null;
    }
    return map;
  }, [sessionReports.data]);
  const createStyleNote = trpc.groomNotes.create.useMutation({
    onSuccess: () => {
      toast.success("Style note saved");
      setStyleNoteForm({ ...EMPTY_STYLE_NOTE_DRAFT });
      setPhotoPreview(null);
      styleNotes.refetch();
    },
    onError: (e) => toast.error(e.message),
  });
  const deleteStyleNote = trpc.groomNotes.delete.useMutation({
    onSuccess: (_data, vars) => {
      if (editingStyleNote?.id === vars.id) {
        setEditingStyleNote(null);
        setStyleNoteForm({ ...EMPTY_STYLE_NOTE_DRAFT });
        setPhotoPreview(null);
      }
      styleNotes.refetch();
      lastCompletedStyle.refetch();
    },
    onError: (e) => toast.error(e.message),
  });
  const updateStyleNote = trpc.groomNotes.update.useMutation({
    onSuccess: () => {
      toast.success("Style card updated");
      setEditingStyleNote(null);
      setStyleNoteForm({ ...EMPTY_STYLE_NOTE_DRAFT });
      setPhotoPreview(null);
      styleNotes.refetch();
      lastCompletedStyle.refetch();
    },
    onError: (e) => toast.error(e.message),
  });
  const cancelStyleNoteEdit = () => {
    setEditingStyleNote(null);
    setStyleNoteForm({ ...EMPTY_STYLE_NOTE_DRAFT });
    setPhotoPreview(null);
  };
  const loadLastCompletedStyle = () => {
    const last = lastCompletedStyle.data;
    if (!last) { toast.error("No completed groom style found"); return; }
    setEditingStyleNote(null);
    setStyleNoteForm(styleDraftFromNote(last));
    setPhotoPreview(last.photoUrl ?? null);
    toast.success("Last completed style loaded. Review and save as a new style when ready.");
  };

  const { data: weekAppts, refetch, isFetching: weekApptsFetching } = trpc.calendar.getAppointments.useQuery({
    dateFrom: queryFrom.toISOString(),
    dateTo:   queryTo.toISOString(),
  });
  /* Open the linked booking once it is on screen. From the whole day's
     list, not the staff-filtered one, so a booking in a column that is
     switched off still opens. A link to a booking not on that day just
     lands on the day. */
  useEffect(() => {
    // Wait out a fetch: on a jump from another week the previous week's
    // list is still here for a moment, and giving up on it would drop
    // the link before the right day arrives.
    if (linkedApptId === null || !weekAppts || weekApptsFetching) return;
    const found = (weekAppts as unknown as Appt[]).find(a => a.id === linkedApptId);
    if (found) openEdit(found);
    setLinkedApptId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkedApptId, weekAppts, weekApptsFetching]);

  const { data: apptSearchResults, isFetching: isApptSearchFetching } = trpc.calendar.searchAppointments.useQuery(
    { query: apptSearchTerm },
    { enabled: apptSearchTerm.trim().length >= 2 },
  );

  // Clicking a search result opens this client's whole appointment list.
  // Jumping straight to a date was the old behaviour and looked like nothing
  // happened whenever the match was on the day already shown.
  const [apptListClient, setApptListClient] = useState<{ clientId: number; name: string } | null>(null);
  // Whether the booking dialog is showing a groomer per dog. Collapsed by
  // default: most family bookings go to one person.
  const [splitGroomers, setSplitGroomers] = useState(false);

  // Only the dogs actually being booked, as numbers, and only where a
  // specific groomer was chosen. Undefined when nothing is split, so the
  // common booking sends exactly what it always did.
  const perPetGroomers = useMemo(() => {
    const entries = newAppt.petIds
      .filter(petId => newAppt.staffByPetId[petId])
      .map(petId => [petId, Number(newAppt.staffByPetId[petId])] as const);
    return entries.length > 0 ? Object.fromEntries(entries) : undefined;
  }, [newAppt.petIds, newAppt.staffByPetId]);

  const splitGroomerCount = perPetGroomers ? Object.keys(perPetGroomers).length : 0;

  /*
   * A service per dog. Lauren, 18/11/2026, booking three dogs from one
   * household: "wont let me edit the service per dog, 1 style, 1 classic,
   * 1 bath". Kept beside the form rather than in it, and read through
   * perPetServices, which only ever names dogs that are on the booking
   * and whose service differs from the booking's own. Undefined when
   * nothing differs, so the common booking sends exactly what it did.
   */
  const [serviceByPetId, setServiceByPetId] = useState<Record<string, string>>({});
  const [splitServices, setSplitServices] = useState(false);
  const perPetServices = useMemo(() => {
    const entries = newAppt.petIds
      .filter(petId => serviceByPetId[petId] && serviceByPetId[petId] !== newAppt.serviceType)
      .map(petId => [petId, serviceByPetId[petId]] as const);
    return entries.length > 0 ? Object.fromEntries(entries) : undefined;
  }, [newAppt.petIds, newAppt.serviceType, serviceByPetId]);
  const splitServiceCount = perPetServices ? Object.keys(perPetServices).length : 0;
  const serviceOfPet = (petId: number | string) => serviceForPet(petId, newAppt.serviceType, perPetServices);
  // A different client, or the form closed: nobody's dogs carry over.
  useEffect(() => { setServiceByPetId({}); setSplitServices(false); }, [newAppt.clientId, showNewAppt]);
  // A dog taken off the booking, or a dog whose own service is now the
  // booking's, forgets its choice. Otherwise ticking the dog again, or
  // changing the booking's service back, would bring an old pick back
  // that nobody can see.
  useEffect(() => {
    setServiceByPetId(prev => {
      const kept = Object.entries(prev).filter(([petId, service]) => newAppt.petIds.includes(petId) && service !== newAppt.serviceType);
      return kept.length === Object.keys(prev).length ? prev : Object.fromEntries(kept);
    });
  }, [newAppt.petIds, newAppt.serviceType]);
  const [showPastAppts, setShowPastAppts] = useState(false);
  const { data: clientAppts, isFetching: isClientApptsFetching } = trpc.calendar.appointmentsForClient.useQuery(
    { clientId: apptListClient?.clientId ?? 0 },
    { enabled: !!apptListClient },
  );
  const clientApptSplit = useMemo(
    () => splitAppointmentsByTime(clientAppts ?? [], new Date()),
    [clientAppts],
  );

  const jumpToAppointment = (scheduledStart: string | Date) => {
    // Don't use setHours(0,0,0,0) here — that computes midnight in whatever
    // timezone the browser's system clock happens to be set to, which can
    // silently land on the wrong calendar day if it isn't set to Brisbane.
    // Instead, work out the correct Brisbane calendar date first (the same
    // safe conversion used everywhere else in this file), then build a
    // plain local midnight Date from those exact year/month/day numbers.
    const aest = toAESTDate(new Date(scheduledStart));
    const target = new Date(aest.getUTCFullYear(), aest.getUTCMonth(), aest.getUTCDate());
    setDayDate(target);
    setViewMode("day");
    setWeekStart(getWeekStart(target));
    setApptSearchOpen(false);
    setApptSearchTerm("");
  };

  const { data: staffList }  = trpc.staff.listOperational.useQuery({});
  const editableAppointmentPets = trpc.pets.listByClient.useQuery(
    { clientId: editAppt?.clientId ?? 0 },
    { enabled: !!editAppt?.clientId },
  );
  const [clientSearch, setClientSearch] = useState("");
  const [clientSearchOpen, setClientSearchOpen] = useState(false);
  // The client just added from inside this dialog, so the picker can show
  // their name before the search query has caught up.
  const [justAddedClient, setJustAddedClient] = useState<{ clientId: number; firstName: string; lastName: string } | null>(null);
  const {
    data: clientSearchResults,
    isFetching: isClientSearchFetching,
    isError: isClientSearchError,
  } = trpc.memberships.searchClients.useQuery(
    { search: clientSearch },
    // The last results stay while the next search loads, so the list
    // does not blank under the pointer (Lauren, 24/11/2026).
    { enabled: clientSearch.length >= 1, placeholderData: (previous) => previous }
  );
  type ClientOption = {
    clientId: number;
    firstName: string | null;
    lastName: string | null;
    phone: string | null;
    /** active | inactive | lapsed | blocked. Only "blocked" warns. */
    clientStatus: string | null;
    /** On an active plan — the VIP badge (server/vipMembers.ts). */
    clientIsVip: boolean;
    pets: Array<{ petId: number | null; petName: string | null; petBreed: string | null; petIsVip: boolean }>;
  };
  // Group search results by client, collecting all pets per client
  const clientSearchOptions = useMemo((): ClientOption[] => {
    if (!clientSearchResults) return [];
    const map = new Map<number, ClientOption>();
    for (const r of clientSearchResults) {
      if (!map.has(r.clientId)) {
        map.set(r.clientId, {
          clientId: r.clientId,
          firstName: r.firstName,
          lastName: r.lastName,
          phone: r.phone,
          clientStatus: r.clientStatus,
          clientIsVip: Boolean(r.clientIsVip),
          pets: [],
        });
      }
      if (r.petId) {
        const entry = map.get(r.clientId)!;
        if (!entry.pets.find((p: ClientOption['pets'][0]) => p.petId === r.petId)) {
          entry.pets.push({ petId: r.petId, petName: r.petName, petBreed: r.petBreed, petIsVip: Boolean(r.petIsVip) });
        }
      }
    }
    return Array.from(map.values());
  }, [clientSearchResults]);
  /*
   * The client half of the New Appointment warning panel. It comes off the
   * picker, which now carries status, so it costs no extra round trip. The
   * dogs half is further down, where selectedClientPets exists.
   */
  const newApptClientOption = useMemo(
    () => clientSearchOptions.find((c) => String(c.clientId) === newAppt.clientId) ?? null,
    [clientSearchOptions, newAppt.clientId],
  );

  const { data: tenantInfo } = trpc.settings.getTenantInfo.useQuery({});

  const createMutation = trpc.calendar.createAppointment.useMutation({
    onSuccess: (r) => {
      toast.success("Appointment created");
      toastBookingConfirmation(r.confirmationSms);
      setShowNewAppt(false);
      setNewAppt({ clientId: "", petIds: [], staffId: "", staffByPetId: {}, serviceType: "classic_groom", scheduledStart: "", scheduledEnd: "", notes: "", price: "", alreadyArranged: false, priceByPetId: {}, addOnsByPetId: {}, collectByTime: "" });
      setClientSearch("");
      refetch();
    },
    onError: (e) => toast.error(e.message),
  });
  /*
   * "Text the client about the new day?" Asked before any move to another
   * day, from the drag and from Save (Lauren, 19/11/2026). The promise
   * settles with true (text), false (no text) or null (do not move).
   */
  const [textQuestion, setTextQuestion] = useState<{ answer: (value: boolean | null) => void } | null>(null);
  const askAboutText = useCallback(
    () => new Promise<boolean | null>((resolve) => setTextQuestion({ answer: resolve })),
    [],
  );
  const rescheduleMutation = trpc.calendar.reschedule.useMutation({
    onSuccess: (result) => {
      const later = (result as { movedLater?: number }).movedLater ?? 0;
      toast.success(later > 0 ? `Appointment updated, and ${later} later visit${later === 1 ? "" : "s"} in the repeat moved` : "Appointment updated");
      closeEditDialog();
      refetch();
    },
    onError: (e) => toast.error(e.message),
  });
  const updateDetailsMutation = trpc.calendar.updateDetails.useMutation({
    onError: (e) => toast.error(e.message),
  });
  const combinedBillMutation = trpc.calendar.createCombinedSessionBill.useMutation({
    onSuccess: (r) => {
      if (!r.created) {
        toast.info("Nothing to bill — every groom on this booking is covered by a membership");
        return;
      }
      toast.success(`Invoice ${r.created.invoiceNumber} created`, {
        description: `${r.created.who} — $${r.created.total}`,
      });
      utils.calendar.getAppointments.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  const createSessionBillsMutation = trpc.calendar.createSessionBills.useMutation({
    onSuccess: (data) => {
      const lines = data.created.map(b => `${b.petName}: $${b.total} (${b.invoiceNumber})`).join("\n");
      toast.success(`${data.created.length} draft invoice${data.created.length !== 1 ? "s" : ""} created:\n${lines}`);
      refetch();
    },
    onError: (e) => toast.error(e.message),
  });
  const addPetsToSharedAppointmentMutation = trpc.calendar.addPetsToSharedAppointment.useMutation({
    onSuccess: ({ added }) => {
      toast.success(added > 0 ? `${added} family ${added === 1 ? "dog" : "dogs"} added to this booking` : "Those dogs are already in this booking");
      setAdditionalFamilyPetIds([]);
      refetch();
    },
    onError: (e) => toast.error(e.message),
  });
  const collectByMutation = trpc.workflow.setCollectBy.useMutation({
    onSuccess: () => {
      toast.success("Collection time saved");
      refetch();
      utils.workflow.getBoard.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  /*
   * One press, one text. The procedure cancels every dog BEFORE the
   * notice runs, which is what makes it a single message naming all of
   * them rather than one per dog.
   */
  const cancelWholeBookingMutation = trpc.calendar.cancelWholeBooking.useMutation({
    onSuccess: (r) => {
      const left = r.blocked.length > 0
        ? ` ${r.blocked.join(", ")} left alone — already at the salon or groomed.`
        : "";
      toast.success(`${r.cancelled} dog${r.cancelled === 1 ? "" : "s"} cancelled.${left}`);
      setConfirmWholeCancel(null);
      closeEditDialog();
      refetch();
      utils.workflow.getBoard.invalidate();
      utils.workflow.getTodayBoard.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const workflowMutation = trpc.calendar.updateWorkflowState.useMutation({
    // The board is a different query, and it was never told. It polls every
    // five seconds so it caught up on its own, but "I set it to bathing and
    // the workflow did not change" is what that looks like to somebody who
    // walks straight over and looks. StaffPortal already did this; the
    // calendar did not.
    onSuccess: () => {
      toast.success("Status updated");
      refetch();
      utils.workflow.getBoard.invalidate();
      utils.workflow.getTodayBoard.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  const undoDeleteAppointmentMutation = trpc.calendar.undoDeleteAppointment.useMutation({
    onSuccess: ({ restored }) => {
      toast.success(`${restored} appointment${restored === 1 ? "" : "s"} restored`);
      refetch();
    },
    onError: (e) => toast.error(e.message),
  });
  const deleteAppointmentMutation = trpc.calendar.deleteAppointment.useMutation({
    onSuccess: ({ deleted, undoToken }) => {
      toast.success(`${deleted} appointment${deleted === 1 ? "" : "s"} deleted`, {
        duration: 30_000,
        action: {
          label: "Undo",
          onClick: () => undoDeleteAppointmentMutation.mutate({ undoToken }),
        },
      });
      setConfirmDelete(null);
      closeEditDialog();
      refetch();
    },
    onError: (e) => toast.error(e.message),
  });

  const resolveDragTarget = useCallback((e: React.DragEvent, targetStaffId: number | null) => {
    const appt = dragApptRef.current;
    if (!appt) return null;
    const colEl = e.currentTarget as HTMLElement;
    const rect = colEl.getBoundingClientRect();
    const scrollTop = scrollRef.current?.scrollTop ?? 0;
    const startMinutes = buildCalendarDragTargetMinutes({
      clientY: e.clientY,
      columnTop: rect.top,
      scrollTop,
      grabOffsetY: dragOffsetY.current,
      hourHeight: HOUR_HEIGHT,
      latestStartMinutes: (HOURS.length - 1) * 60,
    });
    const durationMinutes = Math.max(15, Math.round((new Date(appt.scheduledEnd).getTime() - new Date(appt.scheduledStart).getTime()) / 60_000));
    return { staffId: targetStaffId, startMinutes, durationMinutes };
  }, [HOUR_HEIGHT]);

  const handleDragOverColumn = useCallback((e: React.DragEvent, targetStaffId: number | null) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    const next = resolveDragTarget(e, targetStaffId);
    if (!next) return;
    setDragTarget(current => current && current.staffId === next.staffId && current.startMinutes === next.startMinutes && current.durationMinutes === next.durationMinutes ? current : next);
  }, [resolveDragTarget]);

  const handleDragEnd = useCallback(() => {
    dragApptRef.current = null;
    setDragTarget(null);
  }, []);

  const handleDropOnColumn = useCallback((e: React.DragEvent, targetStaffId: number | null) => {
    e.preventDefault();
    const appt = dragApptRef.current;
    const target = resolveDragTarget(e, targetStaffId);
    dragApptRef.current = null;
    setDragTarget(null);
    if (!appt || !target) return;

    const durationMs = new Date(appt.scheduledEnd).getTime() - new Date(appt.scheduledStart).getTime();
    const dragSchedule = buildAestDragSchedule({
      sourceStart: new Date(appt.scheduledStart),
      durationMs,
      minutesFromSeven: target.startMinutes,
    });

    /**
     * The Daycare column is not a person, so dropping into it must not
     * write its sentinel id to staff_id. Dropping a dog there means
     * "move it to this time" and leaves whoever is against it alone.
     */
    const droppedOnDaycare = targetStaffId === DAYCARE_COLUMN.id;
    const nextStaffId = droppedOnDaycare
      ? (appt.staffId === null || appt.staffId === undefined ? null : Number(appt.staffId))
      : targetStaffId;

    const move = async () => {
      let textClient: boolean | undefined;
      if (moveAsksAboutText({ previousStart: appt.scheduledStart, newStartLocal: dragSchedule.scheduledStartIso })) {
        const answer = await askAboutText();
        if (answer === null) return;
        textClient = answer;
      }
      rescheduleMutation.mutate({
      appointmentId:  appt.id,
      scheduledStart: dragSchedule.scheduledStartIso,
      scheduledEnd:   dragSchedule.scheduledEndIso,
      staffId: nextStaffId,
      textClient,
      // A dragged dog takes the rest of its booking with it. The server
      // only moves dogs still at the same start, so dropping into another
      // groomer's column at the same time moves nobody else.
      withBooking: getSiblings(appt).length > 0,
    }, {
      onSuccess: (result) => {
        // Only say the others moved when the time really changed: a drop
        // into another groomer's column at the same time moves nobody.
        const timeChanged = new Date(appt.scheduledStart).getTime() !== parseBrisbaneLocalDateTime(dragSchedule.scheduledStartIso).getTime();
        toast.success(timeChanged && result.movedWith > 0
          ? `Appointment moved, with ${result.movedWith} other dog${result.movedWith === 1 ? "" : "s"} on the booking`
          : "Appointment moved");
        refetch();
      },
      onError: (err) => toast.error(err.message),
    });
    };

    // A dog dragged off its usual groomer gets the same question as one
    // changed in the form. Asked last, after any clash warning, and only
    // when the drop really changes who the dog is with.
    const groomerQuestion = usualGroomerChangeQuestion([{
      petName: appt.petName,
      serviceType: appt.serviceType,
      usualGroomerId: appt.petPreferredGroomerId,
      currentGroomerId: appt.staffId === null || appt.staffId === undefined ? null : Number(appt.staffId),
      newGroomerId: nextStaffId,
    }], id => staffList?.find(member => member.id === id && member.isActive)?.name);
    const go = groomerQuestion
      ? () => setUsualGroomerConfirm({ message: groomerQuestion, proceed: move })
      : move;

    // Dropping a dog on top of another is the easiest way to double-book
    // there is — it takes one imprecise gesture and gives no feedback.
    //
    // Checked against the appointments and blockouts the calendar has
    // ALREADY loaded rather than asking the server: a drop should land
    // instantly, and a round trip mid-gesture would either stall it or
    // race it. The drop is always on the day being viewed, which is
    // exactly the day in memory.
    if (targetStaffId !== null) {
      const dropStart = new Date(dragSchedule.scheduledStartIso);
      const dayKey = aestDateKey(dropStart);
      const startMinutes = aestMinutesInDay(dropStart);
      const endMinutes = startMinutes + Math.round(durationMs / 60_000);

      const busy = busyFromRows({
        excludeId: appt.id,
        rows: [
          ...(weekAppts ?? [])
            .filter(other => other.staffId === targetStaffId
              && aestDateKey(new Date(other.scheduledStart)) === dayKey)
            .map(other => ({
              id: other.id,
              startMinutes: aestMinutesInDay(new Date(other.scheduledStart)),
              endMinutes: aestMinutesInDay(new Date(other.scheduledEnd)),
              label: other.petName
                ? `${other.petName}${other.clientLastName ? ` (${other.clientLastName})` : ""}`
                : "Booked",
              cancelled: isCancelledAppointment(other),
            })),
          ...(blockouts ?? [])
            .filter(b => b.staffId === targetStaffId
              && aestDateKey(new Date(b.blockoutDate)) === dayKey)
            // Negative ids cannot collide with an appointment id, so a
            // blockout is never mistaken for the row being excluded.
            .map((b, idx) => ({
              id: -1 - idx,
              startMinutes: b.isFullDay ? 0 : (timeValueToMinutes(b.startTime) ?? 0),
              endMinutes: b.isFullDay ? 24 * 60 : (timeValueToMinutes(b.endTime) ?? 24 * 60),
              label: b.reason?.trim() || "Not working",
              kind: "blockout" as const,
            })),
        ],
      });

      const leave = blockingClashes(clashesFor(startMinutes, endMinutes, busy));

      // The groomer's DAY is the real limit, not the clock. Counted from
      // the rows already on screen, excluding the dog being dragged.
      const groomer = staffList?.find(member => member.id === targetStaffId);
      // That weekday's own limit where one is set (fix desk 0179).
      const capacity = groomer ? clipCapacityOn(groomer as ClipCapacityStaff, dayKey) : null;
      const adding = clipLoadFor(appt.serviceType);
      const booked = clipLoadOf((weekAppts ?? [])
        .filter(other => other.staffId === targetStaffId
          && other.id !== appt.id
          && !isCancelledAppointment(other)
          && aestDateKey(new Date(other.scheduledStart)) === dayKey)
        .map(other => other.serviceType));
      // Dragging a dog to another time in its own groomer's day adds
      // nothing to that day, so there is nothing to warn about.
      const arrives = addsToGroomerDay({
        from: {
          staffId: appt.staffId === null || appt.staffId === undefined ? null : Number(appt.staffId),
          dateKey: aestDateKey(new Date(appt.scheduledStart)),
          serviceType: appt.serviceType,
          cancelled: isCancelledAppointment(appt),
        },
        to: { staffId: targetStaffId, dateKey: dayKey, serviceType: appt.serviceType },
      });
      const capacityWarning = groomer && capacity && adding > 0 && arrives
        ? overbookingWarning(groomerDayLoad(booked, capacity), groomer.name, adding)
        : null;

      if (leave.length > 0 || capacityWarning) {
        setMoveConfirm({ groomerId: targetStaffId, clashes: leave, capacityWarning, proceed: go });
        return;
      }
    }

    go();
  }, [rescheduleMutation, refetch, resolveDragTarget, weekAppts, blockouts, staffList, askAboutText]);

  // Prefer the team directory but retain a safe calendar fallback for migrated
  // appointments: their joined staff data is sufficient to render assigned
  // columns and filter options even if a staff-list request is unavailable.
  // The user's own left-to-right order, from their profile rather than
  // this browser. The column FILTER beside it is localStorage and so is
  // per-device; the ORDER follows the person between iPad and desktop.
  const { data: savedStaffOrder } = trpc.auth.getStaffColumnOrder.useQuery(undefined, { enabled: !!user });
  const activeStaff = useMemo(
    // applyStaffOrder reconciles a stale list on every read: anyone who
    // has left drops out, anyone hired since lands after the ordered
    // ones. A new groomer missing from the board is a dog nobody can book.
    () => applyStaffOrder(resolveCalendarStaffColumns(staffList, weekAppts), savedStaffOrder?.staffIds),
    [staffList, weekAppts, savedStaffOrder],
  );
  const [arrangingOrder, setArrangingOrder] = useState(false);
  const [draftOrder, setDraftOrder] = useState<typeof activeStaff | null>(null);
  const utilsForOrder = trpc.useUtils();
  const saveStaffOrder = trpc.auth.setStaffColumnOrder.useMutation({
    onSuccess: () => {
      utilsForOrder.auth.getStaffColumnOrder.invalidate();
      setArrangingOrder(false);
      setDraftOrder(null);
      toast.success("Saved as your default column order");
    },
    onError: (error) => toast.error(error.message),
  });
  const activeStaffIds = useMemo(() => activeStaff.map((member) => member.id), [activeStaff]);

  // Bring back the staff columns this user last chose.
  //
  // Waits for the staff list, because a stored list is a snapshot of a
  // roster that has since changed and has to be reconciled against who
  // works here now — see parseCalendarStaffSelection. Runs once: after that
  // the user's own clicks are the source of truth.
  const staffFilterKey = calendarStaffFilterKey(user?.id);

  useEffect(() => {
    if (restoredStaffFilterKey.current === staffFilterKey) return;
    // Wait for the signed-in user, so the choice is never read from or
    // written to the "anon" key on the way through.
    if (!user) return;
    // Wait for the staff LIST, not just the derived columns. The columns
    // resolve from appointments too, so if those land first the roster is
    // briefly partial — and reconciling against a partial roster reads as
    // "this selection covers everyone" and quietly wipes the filter.
    if (!staffList || activeStaffIds.length === 0) return;
    try {
      setStaffSelection(
        parseCalendarStaffSelection(window.localStorage.getItem(staffFilterKey), activeStaff),
      );
      setShowDaycareColumn(
        parseShowDaycareColumn(window.localStorage.getItem(calendarDaycareColumnKey(user.id))),
      );
      setShowUnassignedColumn(
        parseShowUnassignedColumn(window.localStorage.getItem(calendarUnassignedColumnKey(user.id))),
      );
    } catch {
      // Private browsing, or storage disabled. A remembered filter is a
      // convenience; losing it must never stop the calendar loading.
      setStaffSelection(DEFAULT_CALENDAR_STAFF_SELECTION);
    }
    restoredStaffFilterKey.current = staffFilterKey;
  }, [activeStaff, activeStaffIds, staffFilterKey, staffList, user]);

  useEffect(() => {
    // Only write back to the key the current selection actually came from.
    if (restoredStaffFilterKey.current !== staffFilterKey) return;
    try {
      window.localStorage.setItem(staffFilterKey, serialiseCalendarStaffSelection(staffSelection));
      window.localStorage.setItem(
        calendarUnassignedColumnKey(user?.id),
        serialiseShowUnassignedColumn(showUnassignedColumn),
      );
      window.localStorage.setItem(
        calendarDaycareColumnKey(user?.id),
        serialiseShowDaycareColumn(showDaycareColumn),
      );
    } catch {
      // As above — a filter that cannot be saved is not worth an error.
    }
  }, [staffSelection, staffFilterKey, showUnassignedColumn, showDaycareColumn, user]);

  // One source for the grooming/bathing line, shared with the default above:
  // inlined twice before this, which is how a default and the menu grouping
  // it is supposed to match drift apart.
  const { groomers: calendarGroomers, bathers: calendarBathers } = useMemo(
    () => splitCalendarStaff(activeStaff),
    [activeStaff],
  );
  const visibleStaffIds = useMemo(
    () => resolveVisibleStaffIds(staffSelection, activeStaff),
    [staffSelection, activeStaff],
  );
  const weekDays    = useMemo(() => getWeekDays(weekStart), [weekStart]);

  const filteredAppts = useMemo(() => {
    if (!weekAppts) return [];
    const visible = new Set(visibleStaffIds);
    // A dog with nobody assigned belongs to no column, so a staff filter has
    // no opinion on it: it stays in the Unassigned strip under the board and
    // in the day's count. Dropping it here is how 104 unassigned bookings
    // would have silently left the diary the moment the default stopped
    // being "all staff".
    return weekAppts.filter(
      (appointment) => appointment.staffId === null || visible.has(appointment.staffId),
    );
  }, [weekAppts, visibleStaffIds]);

  // Build a map of sessionId -> all appointments in that session (from ALL weekAppts, not filtered)
  // so sibling cards can reference each other even across groomer filters
  const sessionMap = useMemo(() => {
    if (!weekAppts) return new Map<string, Appt[]>();
    const map = new Map<string, Appt[]>();
    for (const a of weekAppts) {
      if (a.sessionId) {
        const arr = map.get(a.sessionId) ?? [];
        arr.push(a as Appt);
        map.set(a.sessionId, arr);
      }
    }
    return map;
  }, [weekAppts]);

  /**
   * The other pets sharing this booking — live ones only.
   *
   * A session keeps holding a dog after it is cancelled, which is right for
   * history and wrong for the block on the calendar: the card builds its
   * name and its price from the siblings, so one cancelled dog made a
   * one-dog booking read "Murphy & Eddie smithson · 2 DOGS".
   *
   * Seen on 09/10/2026, where it looked like a duplicate booking. The two
   * smithson dogs were in DIFFERENT sessions, each session also holding the
   * other dog cancelled, so the calendar drew two two-dog blocks for what
   * was one two-dog booking.
   *
   * A cancelled dog is also shown on its own rather than borrowing the
   * names of the dogs still coming in.
   */
  const getSiblings = (appt: Appt): Appt[] => {
    if (!appt.sessionId) return [];
    return liveSiblings(appt, sessionMap.get(appt.sessionId) ?? []);
  };

  /**
   * Re-pricing when somebody changes the service in this dialog.
   *
   * Lauren, 22/10/2026: she changed Miller to a tidy, saved, and the
   * price was still the groom's. The new-booking form has always
   * re-priced on a service change; this dialog never did.
   *
   * Driven from the dropdown's own change handler rather than an effect
   * watching the service, so it cannot fire on open and overwrite a
   * figure somebody set by hand last week.
   */
  const editPetIds = editAppt ? [editAppt, ...getSiblings(editAppt)].map((p) => p.petId) : [];
  const repriceCatalogue = trpc.bookingPricing.catalogue.useQuery(undefined, { enabled: !!editAppt });
  const repriceContext = trpc.bookingPricing.context.useQuery(
    { clientId: editAppt?.clientId ?? 0, petIds: editPetIds },
    { enabled: !!editAppt && !!editAppt.clientId && editPetIds.length > 0 },
  );
  // Which dogs a membership covers, from the procedure the new-booking
  // form uses, for each service a plan can cover. That procedure refuses
  // any request naming an archived or passed-away dog, and a refusal is a
  // red error toast, so those dogs are left out of it (they are never
  // covered). Until the answer is in, a groom is not re-priced at all.
  const editClientPets = trpc.pets.listByClient.useQuery(
    { clientId: editAppt?.clientId ?? 0 },
    { enabled: !!editAppt && !!editAppt.clientId },
  );
  const coveragePetIds = bookablePetIdsForCoverage(editPetIds, editClientPets.data);
  const coverageEnabled = !!editAppt && !!editAppt.clientId && !!coveragePetIds && coveragePetIds.length > 0;
  const editClassicCoverage = trpc.calendar.getMembershipCoverage.useQuery(
    { clientId: editAppt?.clientId ?? 0, petIds: coveragePetIds ?? [], serviceType: "classic_groom" },
    { enabled: coverageEnabled, retry: false },
  );
  const editStyledCoverage = trpc.calendar.getMembershipCoverage.useQuery(
    { clientId: editAppt?.clientId ?? 0, petIds: coveragePetIds ?? [], serviceType: "styled_groom" },
    { enabled: coverageEnabled, retry: false },
  );
  const repriceFor = (petId: number, serviceType: string, currentPrice: string | null | undefined) => {
    const pet = repriceContext.data?.pets?.find((row: { petId: number }) => row.petId === petId);
    const catalogue = repriceCatalogue.data ?? [];
    const coverageQuery =
      serviceType === "classic_groom" ? editClassicCoverage
      : serviceType === "styled_groom" ? editStyledCoverage
      : null;
    return priceAfterServiceChange({
      serviceType,
      pricingLoaded: !!pet && catalogue.length > 0,
      sizeBand: (pet?.sizeBand ?? null) as DogSizeBand | null,
      tier: pet?.tier ?? "new",
      catalogue,
      currentPrice,
      coverage: coverageForServiceChange({
        serviceType,
        petId,
        bookablePetIds: coveragePetIds,
        fullyCovered: coverageQuery?.data?.fullyCovered,
      }),
    });
  };
  /** Says what a service change did to the price; returns the new figure, if any. */
  const announceReprice = (
    outcome: ReturnType<typeof repriceFor>,
    serviceType: string,
    currentPrice: string | null | undefined,
    petName?: string | null,
  ): string | null => {
    if (!outcome || outcome.kind === "unchanged") return null;
    const serviceLabel = SERVICE_LABELS[serviceType] ?? serviceType;
    const lead = petName ? `${petName}: price` : "Price";
    if (outcome.kind === "not-repriced") {
      toast.warning(notRepricedMessage({ reason: outcome.reason, serviceLabel, petName, currentPrice }), { duration: 10000 });
      return null;
    }
    if (outcome.kind === "covered") {
      toast.success(`${lead} set to $0.00, the membership covers this ${serviceLabel}`);
    } else {
      toast.success(`${lead} updated to $${outcome.price} for ${serviceLabel}`);
    }
    return outcome.price;
  };

  const selectedClientPets = trpc.pets.listByClient.useQuery(
    { clientId: parseInt(newAppt.clientId) },
    { enabled: !!newAppt.clientId && !isNaN(parseInt(newAppt.clientId)) }
  );
  /*
   * The dogs half of the New Appointment warning panel — whichever are
   * ticked right now, so the warnings follow the selection. listByClient is
   * a bare select, so alertLevel and warnings were already on the wire and
   * simply never shown.
   */
  const newApptWarningPets = useMemo(() => {
    const chosen = new Set(newAppt.petIds);
    return (selectedClientPets.data ?? []).filter((p) => chosen.has(String(p.id)));
  }, [selectedClientPets.data, newAppt.petIds]);

  // Drop a dog that has passed away from the selection as soon as the
  // list says so. Tyson was sitting selected and priced in a booking
  // five days after he was recorded, carried in from a prefilled form —
  // and the chip being unclickable does nothing about a selection that
  // was already made.
  useEffect(() => {
    const gone = (selectedClientPets.data ?? [])
      .filter(petHasPassedAway)
      .map((pet: any) => String(pet.id));
    if (gone.length === 0) return;
    setNewAppt(prev => {
      if (!prev.petIds.some(id => gone.includes(id))) return prev;
      const staffByPetId = { ...prev.staffByPetId };
      gone.forEach(id => { delete staffByPetId[id]; });
      return { ...prev, staffByPetId, petIds: prev.petIds.filter(id => !gone.includes(id)) };
    });
  }, [selectedClientPets.data]);
  /** How long the new booking runs; daycare by the hour is priced from it. */
  const newApptDurationMinutes = useMemo(() => {
    if (!newAppt.scheduledStart || !newAppt.scheduledEnd) return null;
    const minutes = (parseBrisbaneLocalDateTime(newAppt.scheduledEnd).getTime() - parseBrisbaneLocalDateTime(newAppt.scheduledStart).getTime()) / 60000;
    return Number.isFinite(minutes) && minutes > 0 ? Math.round(minutes) : null;
  }, [newAppt.scheduledStart, newAppt.scheduledEnd]);
  const selectedAppointmentPetIds = useMemo(
    () => newAppt.petIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0),
    [newAppt.petIds],
  );
  // Store credit as a way to pay (Andy, 01/12/2026). Restricted groomers
  // neither see a client's credit nor choose how a booking is paid.
  const canHandleMoney = user?.role !== "staff";
  const newClientCreditQuery = trpc.storeCredit.getBalance.useQuery(
    { clientId: Number(newAppt.clientId) },
    { enabled: canHandleMoney && Number(newAppt.clientId) > 0 },
  );
  const newClientCredit = Number(newClientCreditQuery.data?.balance ?? 0);
  useEffect(() => { setPayByCredit(false); }, [newAppt.clientId]);
  // The open booking's client is prepaid and under one groom cycle of
  // credit (Andy, 04/12/2026). Same audience as the balance above.
  const editPrepaidCredit = trpc.prepaidCredit.status.useQuery(
    { clientId: editAppt?.clientId ?? 0 },
    { enabled: canHandleMoney && !!editAppt?.clientId },
  );
  // Ticket 0167: the client's pinned notes, bold under their name.
  // forClient is owner/admin only, so the same audience as the money.
  const editClientNotes = trpc.clientNotes.forClient.useQuery(
    { clientId: editAppt?.clientId ?? 0 },
    { enabled: canHandleMoney && !!editAppt?.clientId },
  );
  // Ticket 0164: a prepaid booking's groom is $0 here because completing
  // the dog takes it from credit. Say so under the price.
  const editPrepaidGroom = trpc.prepaidCredit.groomForAppointment.useQuery(
    { appointmentId: editAppt?.id ?? 0 },
    { enabled: canHandleMoney && !!editAppt?.id && editAppt?.membershipId != null },
  );
  const membershipCoverage = trpc.calendar.getMembershipCoverage.useQuery(
    {
      clientId: Number(newAppt.clientId),
      petIds: selectedAppointmentPetIds,
      serviceType: newAppt.serviceType as "classic_groom" | "styled_groom" | "bath_only" | "fft" | "nail_trim" | "daycare" | "deshed" | "other",
      serviceByPetId: perPetServices as Record<string, "classic_groom"> | undefined,
    },
    { enabled: !!newAppt.clientId && selectedAppointmentPetIds.length > 0 },
  );
  const clientMembershipSummary = trpc.calendar.getClientMembershipSummary.useQuery(
    { clientId: Number(newAppt.clientId) },
    { enabled: !!newAppt.clientId },
  );
  useEffect(() => {
    if (membershipCoverage.data?.fullyCovered) {
      setNewAppt((current) => current.price === "0.00" ? current : { ...current, price: "0.00" });
    }
  }, [membershipCoverage.data?.fullyCovered]);
  // Suggest an end time from the selected dogs' recorded weight (full
  // grooms and FFT only) \u2014 60/90/120/180 min by size band. Purely a
  // starting point: staff can freely edit the end time afterward, e.g. for
  // a known-easy job on a large dog, or to overlap a booking on purpose.
  useEffect(() => {
    if (!newAppt.scheduledStart || selectedAppointmentPetIds.length === 0) return;
    /*
     * Band as well as weight. 4,478 active dogs have a size band and no
     * weight on file, and one unknown dog abandons the whole total — so
     * a family with a weighed dog and an unweighed one left the end
     * time empty, and the booking then refused to save with only a
     * toast to say why. Andy hit exactly that on 04/11/2026.
     */
    const dogs = selectedAppointmentPetIds.map(id => {
      const pet = selectedClientPets.data?.find(p => p.id === id);
      return { weightKg: pet?.weightKg ?? null, sizeBand: (pet as { sizeBand?: string | null } | undefined)?.sizeBand ?? null, serviceType: serviceOfPet(id) };
    });
    // Each dog's time for its own service, added up.
    const suggestedMinutes = getAutoDurationMinutesForPetServices(dogs);
    if (suggestedMinutes === null) return;
    const start = new Date(newAppt.scheduledStart);
    if (Number.isNaN(start.getTime())) return;
    const end = new Date(start.getTime() + suggestedMinutes * 60000);
    const pad = (n: number) => String(n).padStart(2, "0");
    const endStr = `${end.getFullYear()}-${pad(end.getMonth() + 1)}-${pad(end.getDate())}T${pad(end.getHours())}:${pad(end.getMinutes())}`;
    setNewAppt(current => current.scheduledEnd === endStr ? current : { ...current, scheduledEnd: endStr });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newAppt.scheduledStart, newAppt.serviceType, JSON.stringify(perPetServices ?? {}), selectedAppointmentPetIds.join(","), selectedClientPets.data]);

  /**
   * The selected groomer's day, so the time dropdown can say what is
   * already there.
   *
   * Only asked for once a groomer AND a date are chosen — before that
   * there is no day to describe. The booking being edited is excluded so
   * an appointment never clashes with itself.
   */
  const bookingDateKey = splitLocalDateTime(newAppt.scheduledStart).date;

  /**
   * Every groomer this booking needs: the dialog's default, plus any dog
   * sent to someone else. A two-dog family routinely spans two people
   * because each dog defaults to its own usual groomer.
   */
  const bookingStaffIds = useMemo(() => {
    const ids = new Set<number>();
    if (newAppt.staffId) ids.add(Number(newAppt.staffId));
    for (const value of Object.values(newAppt.staffByPetId)) {
      if (value) ids.add(Number(value));
    }
    return Array.from(ids).filter((id) => Number.isInteger(id) && id > 0);
  }, [newAppt.staffId, newAppt.staffByPetId]);

  const groomerDay = trpc.calendar.groomerDay.useQuery(
    { staffIds: bookingStaffIds, date: bookingDateKey },
    { enabled: bookingStaffIds.length > 0 && !!bookingDateKey },
  );

  /**
   * Everyone's commitments in one list. With two groomers the label says
   * whose, because "already has Buddy booked" is useless when it is the
   * other groomer who is busy.
   */
  const groomerBusy = useMemo(() => {
    const groups = groomerDay.data?.busyByStaff ?? [];
    if (groups.length <= 1) return groups[0]?.busy ?? [];
    return groups.flatMap(group =>
      group.busy.map(item => ({
        ...item,
        label: group.staffName ? `${group.staffName}: ${item.label}` : item.label,
      })),
    );
  }, [groomerDay.data]);

  /**
   * How long this booking runs, in minutes, from the two form fields.
   *
   * String arithmetic on the "YYYY-MM-DDTHH:mm" the form already holds —
   * a Date built here reads in the browser's zone, which is the `e6a4662`
   * trap. An end before the start means it runs past midnight.
   */
  const bookingDurationMinutes = useMemo(() => {
    const from = splitLocalDateTime(newAppt.scheduledStart);
    const to = splitLocalDateTime(newAppt.scheduledEnd);
    const startMinutes = timeValueToMinutes(from.time);
    const endMinutes = timeValueToMinutes(to.time);
    if (startMinutes === null || endMinutes === null) return 0;
    const sameDay = !from.date || !to.date || from.date === to.date;
    const span = sameDay ? endMinutes - startMinutes : endMinutes + 24 * 60 - startMinutes;
    return span > 0 ? span : 0;
  }, [newAppt.scheduledStart, newAppt.scheduledEnd]);

  /** Every offered slot, marked with what a booking there would run into. */
  const newApptMonthKey = (() => {
    const { date } = splitLocalDateTime(newAppt.scheduledStart);
    return date ? date.slice(0, 7) : null;
  })();
  const { data: newApptMonthCapacity } = trpc.calendar.monthCapacity.useQuery(
    { month: newApptMonthKey ?? "2026-01" },
    { enabled: Boolean(newApptMonthKey) },
  );

  const timeSlotsWithAvailability = useMemo(
    () => annotateSlots(
      buildTimeSlots({ include: splitLocalDateTime(newAppt.scheduledStart).time }),
      groomerBusy,
      bookingDurationMinutes,
      timeValueToMinutes,
    ),
    [newAppt.scheduledStart, groomerBusy, bookingDurationMinutes],
  );

  /**
   * "Next available" — the first slot this booking actually fits in.
   *
   * Andy, 30/10/2026: smart scheduling, like MoeGo. The dropdown lists
   * every half hour whether or not anyone is free, so finding a gap
   * meant opening days one at a time.
   *
   * Asked for on demand rather than watched: it reads up to 60 days of
   * diary, and nobody wants that running on every keystroke in the
   * price box.
   */
  const [nextSlotNote, setNextSlotNote] = useState<string | null>(null);
  const [findingSlot, setFindingSlot] = useState(false);
  const findNextSlot = useCallback(async () => {
    const { date } = splitLocalDateTime(newAppt.scheduledStart);
    // No date typed yet: start from the day on screen if it is ahead of
    // today (Lauren, 11/11/2026 — on January, shown November).
    const todayKey = new Date().toLocaleDateString("en-CA", { timeZone: getActiveTimeZone() });
    const from = date || nextAvailableFrom(dayDateKey(viewMode === "week" ? weekStart : dayDate), todayKey);
    setFindingSlot(true);
    setNextSlotNote(null);
    try {
      const result = await utils.calendar.nextAvailable.fetch({
        staffIds: bookingStaffIds,
        durationMinutes: bookingDurationMinutes,
        fromDate: from,
      });
      if (!result.found) { setNextSlotNote(result.message || "Nothing free."); return; }
      setNewAppt(p => ({ ...p, scheduledStart: joinLocalDateTime(result.found!.date, result.found!.time) }));
      toast.success(result.found.daysAhead === 0
        ? "Found a slot that day"
        : `Found a slot ${result.found.daysAhead} day${result.found.daysAhead === 1 ? "" : "s"} later`);
    } catch (e) {
      setNextSlotNote((e as Error).message);
    } finally {
      setFindingSlot(false);
    }
  }, [newAppt.scheduledStart, bookingStaffIds, bookingDurationMinutes, utils, viewMode, weekStart, dayDate]);

  /**
   * How full the chosen groomer's chosen day already is.
   *
   * Clashes were already shown; capacity was not, and it is the half
   * that cannot be seen by looking at the grid — a groomer at eight of
   * eight clips has no room at 2pm however empty 2pm looks.
   */
  const bookingDayCapacity = useMemo(() => {
    const { date } = splitLocalDateTime(newAppt.scheduledStart);
    if (!date || !newApptMonthCapacity) return null;
    const day = newApptMonthCapacity.days.find((d: any) => d.date === date);
    if (!day) return null;
    const mine = newAppt.staffId
      ? day.perGroomer.find((g: any) => String(g.staffId) === newAppt.staffId)
      : null;
    return { day, mine };
  }, [newAppt.scheduledStart, newAppt.staffId, newApptMonthCapacity]);

  /** What the time currently chosen runs into. Empty means it is free. */
  const bookingClashes = useMemo(() => {
    const startMinutes = timeValueToMinutes(splitLocalDateTime(newAppt.scheduledStart).time);
    if (startMinutes === null || bookingDurationMinutes <= 0) return [];
    return clashesFor(startMinutes, startMinutes + bookingDurationMinutes, groomerBusy);
  }, [newAppt.scheduledStart, bookingDurationMinutes, groomerBusy]);

  const bookingGroomerName = useMemo(() => {
    const groups = groomerDay.data?.busyByStaff ?? [];
    // With the dogs split between two people the warning must not name
    // one of them, because the clash may belong to the other.
    if (groups.length > 1) return "This booking's groomers";
    return activeStaff.find(member => String(member.id) === newAppt.staffId)?.name ?? "";
  }, [activeStaff, newAppt.staffId, groomerDay.data]);

  /** Set when Create is pressed on a clashing slot; cleared by the dialog. */
  const [clashConfirm, setClashConfirm] = useState<null | { message: string }>(null);

  /**
   * The same availability check for MOVING an appointment.
   *
   * `excludeAppointmentId` is the whole difference: without it the
   * booking clashes with itself and every reschedule warns, including
   * nudging one fifteen minutes — which teaches staff to click through
   * the warning, making it worse than not having one.
   *
   * Server-side rather than from the loaded calendar, because the edit
   * dialog can move an appointment to any date, not just the one on
   * screen.
   */
  const editDateKey = splitLocalDateTime(editForm.scheduledStart).date;
  const editStaffId = editForm.staffId && editForm.staffId !== "__unassigned__"
    ? Number(editForm.staffId) : null;
  const editGroomerDay = trpc.calendar.groomerDay.useQuery(
    {
      staffIds: editStaffId ? [editStaffId] : [],
      date: editDateKey,
      excludeAppointmentId: editAppt?.id,
    },
    { enabled: !!editAppt && !!editStaffId && !!editDateKey && !preservesCancelledSchedule },
  );

  const editClashes = useMemo(() => {
    const busy = editGroomerDay.data?.busyByStaff?.[0]?.busy ?? [];
    const from = splitLocalDateTime(editForm.scheduledStart);
    const to = splitLocalDateTime(editForm.scheduledEnd);
    const startMinutes = timeValueToMinutes(from.time);
    const endMinutes = timeValueToMinutes(to.time);
    if (startMinutes === null || endMinutes === null) return [];
    const sameDay = !from.date || !to.date || from.date === to.date;
    const span = sameDay ? endMinutes - startMinutes : endMinutes + 24 * 60 - startMinutes;
    if (span <= 0) return [];
    return clashesFor(startMinutes, startMinutes + span, busy);
  }, [editGroomerDay.data, editForm.scheduledStart, editForm.scheduledEnd]);

  const editGroomerName = useMemo(
    () => activeStaff.find(member => String(member.id) === editForm.staffId)?.name ?? "",
    [activeStaff, editForm.staffId],
  );

  /**
   * Would this move put the groomer over their day?
   *
   * This is the limit that actually binds — Lauren's figures, 8 clips for
   * Charlotte and Megs down to 5 for Ashleigh, with two tidies to a clip.
   * Counted from `groomerDay`, which excludes the appointment being moved,
   * so moving one within the same day does not count it twice.
   */
  const editMoveCapacityWarning = useMemo(() => {
    if (!editAppt || !editStaffId) return null;
    const groomer = activeStaff.find(member => member.id === editStaffId);
    const capacity = groomer && editDateKey ? clipCapacityOn(groomer as ClipCapacityStaff, editDateKey) : null;
    if (!groomer || !capacity) return null;
    const adding = clipLoadFor(editForm.serviceType ?? editAppt.serviceType);
    if (adding <= 0) return null;
    // Only a change that makes this groomer's day heavier is a "move" to
    // warn about. Saving a note on a dog already on an over-full day is not.
    if (!addsToGroomerDay({
      from: {
        staffId: editAppt.staffId === null || editAppt.staffId === undefined ? null : Number(editAppt.staffId),
        dateKey: aestDateKey(new Date(editAppt.scheduledStart)),
        serviceType: editAppt.serviceType,
        cancelled: isCancelledAppointment(editAppt),
      },
      to: { staffId: editStaffId, dateKey: editDateKey, serviceType: editForm.serviceType ?? editAppt.serviceType },
    })) return null;
    // The day's load comes from the calendar rows, which carry a service
    // type; groomerDay returns time intervals and cannot say what each
    // booking is. The appointment being moved is excluded so moving it
    // within its own day does not count it twice.
    const booked = clipLoadOf((weekAppts ?? [])
      .filter(a => a.staffId === editStaffId
        && a.id !== editAppt.id
        && !isCancelledAppointment(a)
        && aestDateKey(new Date(a.scheduledStart)) === editDateKey)
      .map(a => a.serviceType));
    return overbookingWarning(groomerDayLoad(booked, capacity), groomer.name, adding);
  }, [editAppt, editStaffId, editForm.serviceType, editDateKey, weekAppts, activeStaff]);

  /**
   * A move that needs confirming. Carries the action rather than a flag,
   * because the same dialog serves the edit form and a drag-and-drop,
   * and each resumes differently.
   */
  /**
   * "Bella is usually groomed by Charlie. Change the groomer anyway?"
   * One dialog for a new booking, the edit form and a drag-and-drop;
   * `proceed` carries on with whichever of them asked.
   */
  const [usualGroomerConfirm, setUsualGroomerConfirm] = useState<
    null | { message: string; proceed: () => void }
  >(null);
  const [moveConfirm, setMoveConfirm] = useState<
    null | {
      groomerId: number | null;
      clashes: BusyInterval[];
      capacityWarning: string | null;
      proceed: () => void;
    }
  >(null);
  // A client with exactly one dog has already told us which dog. The chip
  // is a toggle and an untapped one looks like a label, so a groomer
  // reasonably read "Quinnie (Cavoodle)" as chosen, hit Create, and got
  // told to select a pet she thought she had.
  //
  // Only when nothing is chosen yet — never overriding a deliberate
  // deselection, and never guessing between two dogs.
  useEffect(() => {
    const pets = selectedClientPets.data;
    if (!newAppt.clientId || !pets) return;
    setNewAppt(current => {
      if (current.petIds.length > 0) return current;
      const auto = autoSelectedPetIds(pets.map(pet => pet.id));
      return auto.length === 0 ? current : { ...current, petIds: auto };
    });
  }, [newAppt.clientId, selectedClientPets.data]);

  // The dog's file says who usually grooms it, so the booking opens with
  // that already chosen — the red "Char" on the whiteboard, applied. It
  // only ever fills a gap: a groomer picked by hand wins, a split already
  // started wins, a preference naming somebody who has left is ignored,
  // and one dog's preference is never spread onto a dog that has none.
  // See shared/preferredGroomerDefaults.
  useEffect(() => {
    const clientPets = selectedClientPets.data;
    if (!clientPets) return;
    setNewAppt(current => {
      const next = preferredGroomerDefaults({
        petIds: current.petIds,
        draft: { staffId: current.staffId, staffByPetId: current.staffByPetId },
        pets: clientPets,
        rosterIds: activeStaffIds,
      });
      // null means nothing to fill; returning `current` lets React bail out
      // rather than re-rendering on every pass.
      return next ? { ...current, ...next } : current;
    });
  }, [selectedClientPets.data, activeStaffIds, newAppt.petIds]);

  const familyBookingCompanions = useMemo(() => {
    const selectedIds = new Set(newAppt.petIds);
    const selectedFamilyGroups = new Set((selectedClientPets.data ?? [])
      .filter(pet => selectedIds.has(String(pet.id)) && pet.familyGroupId)
      .map(pet => pet.familyGroupId));
    if (selectedFamilyGroups.size === 0) return [];
    return (selectedClientPets.data ?? []).filter(pet => !selectedIds.has(String(pet.id)) && pet.familyGroupId && selectedFamilyGroups.has(pet.familyGroupId));
  }, [newAppt.petIds, selectedClientPets.data]);

  // ── Handlers ──────────────────────────────────────────────────────────────
  const navigateWeek = (dir: number) =>
    setWeekStart(w => { const n = new Date(w); n.setDate(n.getDate() + dir * 7); return n; });
  const navigateDay = (dir: number) =>
    setDayDate(d => { const n = new Date(d); n.setDate(n.getDate() + dir); return n; });
  const goToToday = () => {
    const today = getTodayAEST();
    setWeekStart(getWeekStart(today));
    setDayDate(today);
  };

  const multiPetCreateMutation = trpc.calendar.createMultiPetAppointment.useMutation({
    onSuccess: (r) => {
      toast.success(`${r.created} appointment${r.created !== 1 ? "s" : ""} created`);
      toastBookingConfirmation(r.confirmationSms);
      setShowNewAppt(false);
      setNewAppt({ clientId: "", petIds: [], staffId: "", staffByPetId: {}, serviceType: "classic_groom", scheduledStart: "", scheduledEnd: "", notes: "", price: "", alreadyArranged: false, priceByPetId: {}, addOnsByPetId: {}, collectByTime: "" });
      setClientSearch("");
      refetch();
    },
    onError: (e) => toast.error(e.message),
  });

  const createRecurringMutation = trpc.calendar.createRecurringAppointments.useMutation({
    onSuccess: (r) => {
      toast.success(`${r.createdCount} recurring appointment${r.createdCount !== 1 ? "s" : ""} created`);
      /*
       * The skipped dates by NAME, as their own message that stays up.
       *
       * This used to be "(1 skipped due to a groomer clash)" tacked onto
       * the success toast. A count is not actionable: Lauren set a
       * 4-weekly series from 15 January, the first occurrence clashed
       * with two dogs already booked on that groomer at 8am, it was
       * dropped, and the series began on 12 February. She had no way to
       * know WHICH one was missing and asked why it said 12 February.
       *
       * Separate toast rather than appended, because a skipped booking
       * is not part of a success — somebody has to go and rebook it.
       */
      /* The server's own reason for each date. This toast used to say
         "the groomer is already busy" whatever the reason was, which sent
         Lauren looking at the groomer when the dogs were simply already
         booked on those days (19/11/2026). */
      for (const message of skippedOccurrenceMessages(r.skipped, fmtSkippedDay)) {
        toast.warning(message, { duration: 15000 });
      }
      setShowNewAppt(false);
      setNewAppt({ clientId: "", petIds: [], staffId: "", staffByPetId: {}, serviceType: "classic_groom", scheduledStart: "", scheduledEnd: "", notes: "", price: "", alreadyArranged: false, priceByPetId: {}, addOnsByPetId: {}, collectByTime: "" });
      setRepeatForm({ enabled: false, frequencyWeeks: "6", endKind: "ongoing", sessions: "6", untilDate: "" });
      setClientSearch("");
      refetch();
    },
    onError: (e) => toast.error(e.message),
  });

  /**
   * The series a person is about to create, worked out before anything
   * is written.
   *
   * recurrenceStarts is the SAME function the server runs, so the count
   * and the dates on screen are the ones that will be booked rather than
   * an estimate of them. Lauren's "why does it say 12 February?" was
   * exactly this gap: the series was decided server-side and the first
   * she saw of it was a count.
   */
  const editRecurrenceRequest = useMemo(() => {
    const end: RecurrenceEnd =
      editRepeat.endKind === "count"
        ? { kind: "count", sessions: Number(editRepeat.sessions) }
        : editRepeat.endKind === "date"
          ? { kind: "date", untilDate: editRepeat.untilDate }
          : { kind: "ongoing" };
    return {
      /*
       * The SAVED start, not the Start field.
       *
       * The server repeats the booking as it is stored, so anchoring the
       * preview on an edited-but-unsaved Start showed dates it would
       * never create: change Fri 15 Jan to 22 Jan, tick the box, and the
       * screen promised 19 Feb and 19 Mar while the server would make 12
       * Feb and 12 Mar. The whole point of listing the dates is that they
       * are the ones that will be booked.
       *
       * Editing the time is still fine — it is the preview that has to
       * wait, and editRepeatStartDirty below says so on screen.
       */
      firstStart: editAppt ? brisbaneLocalInputValue(new Date(editAppt.scheduledStart)) : "",
      frequencyWeeks: Number(editRepeat.frequencyWeeks),
      end,
    };
  }, [editAppt, editRepeat]);

  /* Start has been changed and not saved, so the preview and the server
     disagree about where the series begins. */
  const editRepeatStartDirty = Boolean(
    editAppt && editForm.scheduledStart
    && editForm.scheduledStart !== brisbaneLocalInputValue(new Date(editAppt.scheduledStart)),
  );

  const editRecurrencePlan = useMemo(
    () => (editRepeat.enabled ? recurrenceStarts(editRecurrenceRequest) : null),
    [editRepeat.enabled, editRecurrenceRequest],
  );

  /*
   * Dates a repeat skipped, kept on screen to be sorted out with the
   * client — another groomer, or another day (Andy, 12/11/2026). A toast
   * listing them disappeared and left staff retyping each one.
   */
  type SkippedRepeatDate = { key: string; reason: string; date: string; time: string; staffId: string; booked?: string; error?: string };
  const [skippedRepeat, setSkippedRepeat] = useState<SkippedRepeatDate[]>([]);
  const bookSkippedMutation = trpc.calendar.addRecurrenceOccurrence.useMutation();
  const bookSkippedDate = async (row: SkippedRepeatDate) => {
    if (!editAppt) return;
    setSkippedRepeat(rows => rows.map(r => r.key === row.key ? { ...r, error: undefined } : r));
    try {
      await bookSkippedMutation.mutateAsync({
        appointmentId: editAppt.id,
        scheduledStart: `${row.date}T${row.time}`,
        staffId: row.staffId ? Number(row.staffId) : undefined,
      });
      const who = activeStaff.find(st => String(st.id) === row.staffId)?.name;
      const label = `${formatAestDate(parseBrisbaneLocalDateTime(`${row.date}T${row.time}`), { weekday: "short", day: "numeric", month: "short" })}${who ? ` with ${who}` : ""}`;
      setSkippedRepeat(rows => rows.map(r => r.key === row.key ? { ...r, booked: label } : r));
      toast.success(`Booked ${label}`);
      refetch();
    } catch (e) {
      const message = e instanceof Error ? e.message : "That date could not be booked";
      setSkippedRepeat(rows => rows.map(r => r.key === row.key ? { ...r, error: message } : r));
    }
  };
  const addRecurrenceMutation = trpc.calendar.addRecurrenceToAppointment.useMutation({
    onSuccess: (r) => {
      /* Nothing created is not a success. Every date can be skipped —
         a groomer on leave for the whole run, or a dog already booked
         on every one of them — and a green "0 more bookings added"
         reads like it worked. */
      if (r.createdCount === 0) {
        toast.warning("Nothing was added — every date was skipped. The reasons are below.", { duration: 15000 });
      } else {
        toast.success(
          `${r.createdCount} more booking${r.createdCount === 1 ? "" : "s"} added`
          + (r.petsPerOccurrence > 1 ? ` for all ${r.petsPerOccurrence} dogs` : ""),
        );
      }
      /*
       * The skipped dates BY NAME, same as the new-booking path. A count
       * is not actionable — somebody has to go and rebook each one.
       */
      if (r.skipped.length > 0) {
        // Kept in the dialog with a groomer and a day to change, as well as named below.
        setSkippedRepeat(r.skipped
          .filter(x => x.reason !== "That date has already passed")
          .map((x, i) => {
            const local = brisbaneLocalInputValue(new Date(x.scheduledStart));
            return {
              key: `${local}-${i}`,
              reason: x.reason,
              date: local.slice(0, 10),
              time: local.slice(11, 16),
              staffId: editAppt?.staffId ? String(editAppt.staffId) : "",
            };
          }));
        /* Grouped by the server's OWN reason. There are four now — the
           groomer is booked, the groomer is away or the salon is shut,
           the dog is already in that day, or the date has passed — and
           printing "the groomer is already busy" over all of them sends
           somebody looking at the wrong thing. */
        for (const message of skippedOccurrenceMessages(r.skipped, fmtSkippedDay)) {
          toast.warning(message, { duration: 15000 });
        }
      }
      if (r.truncated) {
        toast.warning(
          "That is as many as one go will create. Repeat it again from the last booking to carry on.",
          { duration: 15000 },
        );
      }
      setEditRepeat({ enabled: false, frequencyWeeks: "4", endKind: "count", sessions: "6", untilDate: "" });
      refetch();
    },
    onError: (e) => toast.error(e.message, { duration: 10000 }),
  });

  /**
   * `force` skips the double-booking confirmation, and is only ever true
   * when it came from the confirmation itself.
   */
  const handleCreate = (force = false, groomerConfirmed = false) => {
    const missing = newAppointmentError(newAppt);
    if (missing) { toast.error(missing); return; }

    // The booking opens on each dog's usual groomer, so arriving here with
    // somebody else means it was changed. Check that was meant.
    if (!groomerConfirmed) {
      const question = usualGroomerChangeQuestion(
        (selectedClientPets.data ?? [])
          .filter(pet => newAppt.petIds.includes(String(pet.id)))
          .map(pet => ({
          petName: pet.name,
          serviceType: serviceOfPet(pet.id),
          usualGroomerId: pet.preferredGroomerId,
          newGroomerId: perPetGroomers?.[String(pet.id)]
            ?? bookingStaffId(newAppt.staffId) ?? null,
        })),
        id => activeStaff.find(member => member.id === id)?.name,
      );
      if (question) {
        setUsualGroomerConfirm({ message: question, proceed: () => handleCreate(force, true) });
        return;
      }
    }

    // Booking over another dog is allowed and sometimes right. It just
    // must not happen by accident, which is what it did while the time
    // dropdown offered every half hour regardless of who was selected.
    if (!force) {
      const clashMessage = unavailableWarning(bookingClashes, bookingGroomerName);
      if (clashMessage) { setClashConfirm({ message: clashMessage }); return; }
    }

    // Warn, never block. The salon squeezes dogs in for good reasons, and a
    // system that refused would simply be worked around — but nobody should
    // go over a groomer's day without noticing they have.
    const bookingGroomer = activeStaff.find(member => String(member.id) === newAppt.staffId);
    const capacity = bookingGroomer && newAppt.scheduledStart
      ? clipCapacityOn(bookingGroomer as ClipCapacityStaff, newAppt.scheduledStart.slice(0, 10))
      : null;
    // clipLoadFor, not isClip: a tidy is half a clip (Lauren, 08/10/2026),
    // so booking one can tip a groomer over and a day of them adds up.
    // Each dog's own service: a bath beside two clips adds two clips, not three.
    const addingLoad = newAppt.petIds.length > 0
      ? newAppt.petIds.reduce((sum, petId) => sum + clipLoadFor(serviceOfPet(petId)), 0)
      : clipLoadFor(newAppt.serviceType);
    if (bookingGroomer && capacity && addingLoad > 0 && newAppt.scheduledStart) {
      const dayKey = newAppt.scheduledStart.slice(0, 10);
      // The booked day as the server has it (groomerDay is fetched for the
      // dialog's own date and groomer), not just what the diary happens to
      // have loaded on screen — booking January from November used to count
      // nothing and never warn. The on-screen count is only the fallback
      // while that is still loading.
      const fromServer = groomerDay.data?.busyByStaff?.find(g => g.staffId === bookingGroomer.id);
      const alreadyBooked = fromServer
        ? fromServer.clipLoad
        : clipLoadOf(filteredAppts
          .filter(a => a.staffId === bookingGroomer.id
            && aestDateKey(new Date(a.scheduledStart)) === dayKey)
          .map(a => a.serviceType));
      const warning = overbookingWarning(
        groomerDayLoad(alreadyBooked, capacity),
        bookingGroomer.name,
        addingLoad,
      );
      if (warning) toast.warning(warning, { duration: 6000 });
    }
    if (repeatForm.enabled) {
      // A repeating booking is made with one service for every dog. Say
      // so, rather than quietly booking the bath dog in for a clip.
      if (perPetServices) {
        toast.error("A repeating booking uses one service for all the dogs. Set every dog to the same service, or book the dogs with a different service separately.");
        return;
      }
      if (repeatForm.endKind === "date" && !repeatForm.untilDate) {
        toast.error("Please choose a date to repeat until"); return;
      }
      if (repeatForm.endKind === "count" && !(Number(repeatForm.sessions) >= 1)) {
        toast.error("Choose how many bookings to make"); return;
      }
      const repeatEnd: RecurrenceEnd =
        repeatForm.endKind === "count"
          ? { kind: "count", sessions: Number(repeatForm.sessions) }
          : repeatForm.endKind === "date"
            ? { kind: "date", untilDate: repeatForm.untilDate }
            : { kind: "ongoing" };
      createRecurringMutation.mutate({
        clientId: parseInt(newAppt.clientId),
        petIds: newAppt.petIds.map(id => parseInt(id)),
        staffId: bookingStaffId(newAppt.staffId),
        staffByPetId: perPetGroomers,
        serviceType: newAppt.serviceType as "classic_groom",
        scheduledStart: newAppt.scheduledStart,
        scheduledEnd: newAppt.scheduledEnd,
        frequencyWeeks: parseInt(repeatForm.frequencyWeeks),
        end: repeatEnd,
        notes: newAppt.notes || undefined,
        price: membershipCoverage.data?.fullyCovered ? "0.00" : newAppt.price || undefined,
        // Each dog's price, as the one-off booking sends it; without it every
        // repeat was booked with no price (Lauren, 24/11/2026).
        priceByPetId: membershipCoverage.data?.fullyCovered ? undefined : newAppt.priceByPetId,
        payWithStoreCredit: payByCredit || undefined,
        // Not passed: createRecurringAppointments never sends a
        // confirmation, so there is nothing for the flag to suppress.
      });
      return;
    }
    multiPetCreateMutation.mutate({
      clientId: parseInt(newAppt.clientId),
      petIds:   newAppt.petIds.map(id => parseInt(id)),
      staffId:  bookingStaffId(newAppt.staffId),
      staffByPetId: perPetGroomers,
      serviceType: newAppt.serviceType as "classic_groom",
      serviceByPetId: perPetServices as Record<string, "classic_groom"> | undefined,
      scheduledStart: newAppt.scheduledStart,
      scheduledEnd:   newAppt.scheduledEnd,
      notes: newAppt.notes || undefined,
      alreadyArranged: newAppt.alreadyArranged,
      price: membershipCoverage.data?.fullyCovered ? "0.00" : newAppt.price || undefined,
      priceByPetId: membershipCoverage.data?.fullyCovered ? undefined : newAppt.priceByPetId,
      collectByTime: newAppt.collectByTime || null,
      payWithStoreCredit: payByCredit || undefined,
      // The staged add-ons carry a name and a display price so the dialog
      // can show the line before the appointment exists. The server takes
      // the price from the catalogue, so only the ids travel.
      addOnsByPetId: Object.fromEntries(
        Object.entries(newAppt.addOnsByPetId)
          .filter(([, addOns]) => addOns.length > 0)
          .map(([petId, addOns]) => [petId, addOns.map(addOn => ({
            pricingServiceId: addOn.pricingServiceId,
            quantity: addOn.quantity,
            ...(addOn.unitPrice !== undefined ? { unitPrice: addOn.unitPrice } : {}),
          }))]),
      ),
    });
  };

  const openEdit = (appt: Appt) => {
    setEditAppt(appt);
    setAdditionalFamilyPetIds([]);
    const fmt = (d: Date) => {
      const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
      return local.toISOString().slice(0, 16);
    };
    setEditForm({
      staffId:        appt.staffId ? String(appt.staffId) : "",
      serviceType:    appt.serviceType,
      scheduledStart: fmt(new Date(appt.scheduledStart)),
      scheduledEnd:   fmt(new Date(appt.scheduledEnd)),
      notes:          appt.notes ?? "",
      price:          appt.price ?? "",
      workflowState:  appt.workflowState,
      contactId:      appt.contactId ?? null,
    });
    setCollectByDraft(formatCollectBy(appt.collectBy) ?? "");
  };

  /**
   * Everything the appointment dialog holds that belongs to ONE appointment.
   *
   * It all lives in this page component, which never unmounts, so nothing
   * clears it on its own. The Grooming Report panels get away without a list
   * like this because their state sits inside DialogContent, which Radix
   * destroys on close — that difference is the whole reason a style draft
   * once followed Teddy into Maisie's box.
   *
   * The style draft is not here on purpose: it is owned by the effect keyed
   * on styleTargetPetId, which fires when editAppt goes null. Anything else
   * per-appointment added to this component belongs in this list.
   */
  const closeEditDialog = () => {
    setEditAppt(null);
    // Back to Details, so the next dog opens where staff expect rather
    // than on whichever tab the last one was left on.
    setEditTab("details");
    setEditRepeat({ enabled: false, frequencyWeeks: "4", endKind: "count", sessions: "6", untilDate: "" });
    setSelectedStylePetId(null);
    setSiblingGroomers({});
    setMoveWholeBooking(true);
    setMoveLaterVisits(false);
    setSiblingPrices({});
    setSiblingServices({});
    setSkippedRepeat([]);
    setAdditionalFamilyPetIds([]);
    // Drives "Copy to all", which overwrites every field of a grooming report,
    // before and after photos included. Left set, it would apply itself to the
    // next dog opened.
    setCopySnap(null);
    // Half-typed contact details belong to the client whose dialog was
    // open, exactly like the style draft. Left behind they would appear
    // under the next client's name — the bug Lauren reported on 13/10.
    setAddingContact(false);
    setNewContact({ name: "", phone: "", relationship: "" });
  };

  /** `force` is only ever true when it came from the move confirmation. */
  /** What the add-on and shop boxes are holding unadded (shared/pendingExtras.ts). */
  const pendingExtras = useRef(new PendingExtras()).current;

  const handleSaveEdit = async (force = false, groomerConfirmed = false) => {
    if (!editAppt) return;

    const keepOriginalCancelledSchedule = preservesOriginalSchedule(editAppt, editForm.workflowState);
    const siblings = getSiblings(editAppt);
    // Every dog's groomer, the first dog's included — on a family booking
    // its choice is the per-dog dropdown, not the hidden single-dog field
    // (shared/familyGroomerSave.ts). Worked out once, here, so the
    // question below is about exactly what the save then writes. A
    // cancelled booking moves nobody.
    const rescheduleCalls = keepOriginalCancelledSchedule ? [] : familyRescheduleCalls({
      primary: editAppt,
      siblings,
      pickedGroomers: siblingGroomers,
      form: { staffId: editForm.staffId, scheduledStart: editForm.scheduledStart, scheduledEnd: editForm.scheduledEnd },
      moveWholeBooking,
    });

    // Asked before the clash and long-day warnings.
    if (!groomerConfirmed) {
      const dogs = [editAppt, ...siblings];
      const question = usualGroomerChangeQuestion(
        rescheduleCalls.map(call => {
          const dog = dogs.find(candidate => candidate.id === call.appointmentId);
          return {
            petName: dog?.petName,
            // The service as this save leaves it, so a booking being
            // changed to day care is not asked about.
            serviceType: siblings.length > 0
              ? (dog ? siblingServices[dog.id] ?? dog.serviceType : undefined)
              : editForm.serviceType,
            usualGroomerId: dog?.petPreferredGroomerId,
            currentGroomerId: dog?.staffId === null || dog?.staffId === undefined ? null : Number(dog.staffId),
            newGroomerId: call.staffId,
          };
        }),
        id => activeStaff.find(member => member.id === id)?.name,
      );
      if (question) {
        setUsualGroomerConfirm({ message: question, proceed: () => { void handleSaveEdit(force, true); } });
        return;
      }
    }

    // Moving one dog on top of another is allowed and sometimes right, but
    // it must not happen silently. Same reasoning as creating a booking:
    // warn, never block.
    if (!force) {
      // Two different questions. Leave means the groomer is not there;
      // capacity means they are, but their day is full. Overlapping
      // another dog is neither — it is how the salon runs.
      const notWorking = unavailableWarning(editClashes, editGroomerName);
      const overCapacity = editMoveCapacityWarning;
      if (notWorking || overCapacity) {
        setMoveConfirm({
          groomerId: editStaffId,
          clashes: blockingClashes(editClashes),
          capacityWarning: overCapacity,
          proceed: () => { void handleSaveEdit(true, true); },
        });
        return;
      }
    }

    // Asked last, once every other question has been answered: a move to
    // another day texts the client unless staff say not to. One answer
    // covers every dog on the booking.
    const allDogs = [editAppt, ...siblings];
    const movesDay = rescheduleCalls.some(call => {
      const dog = allDogs.find(candidate => candidate.id === call.appointmentId);
      return dog ? moveAsksAboutText({ previousStart: dog.scheduledStart, newStartLocal: call.scheduledStart }) : false;
    });
    if (movesDay) {
      const answer = await askAboutText();
      if (answer === null) return;
      for (const call of rescheduleCalls) (call as { textClient?: boolean }).textClient = answer;
    }

    if (moveLaterVisits && rescheduleCalls[0] && (editAppt as { recurringGroupId?: string | null }).recurringGroupId) {
      rescheduleCalls[0].withLaterInSeries = true;
    }

    // A product or extra picked in its box but not added with that box's
    // own Add button: Save adds it, rather than closing the panel and
    // dropping it (fix desk 0151). If one cannot be added the panel stays
    // open; the box has already said why.
    if (!(await pendingExtras.flushAll())) return;

    const promises: Promise<unknown>[] = [];
    // The first dog's call goes alone and is waited for when it takes the
    // booking with it: the server works out the one text for the family
    // from where every dog is AFTER the move, and a sibling's own call
    // landing in the middle could be told about the same day twice.
    const [firstCall, ...laterCalls] = rescheduleCalls;
    if (firstCall?.withBooking) {
      try {
        await rescheduleMutation.mutateAsync(firstCall);
      } catch {
        return; // the mutation's own onError has already said why
      }
    } else if (firstCall) {
      promises.push(rescheduleMutation.mutateAsync(firstCall));
    }
    for (const call of laterCalls) {
      promises.push(rescheduleMutation.mutateAsync(call));
    }
    // For multi-pet sessions, per-dog price and service come from the sibling
    // maps; a single-pet booking uses editForm.
    const effectivePrimaryPrice = (siblings.length > 0 && siblingPrices[editAppt.id] !== undefined)
      ? siblingPrices[editAppt.id]
      : editForm.price;
    const effectivePrimaryService = siblings.length > 0
      ? (siblingServices[editAppt.id] ?? editAppt.serviceType)
      : editForm.serviceType;
    // Send only what changed. The server clears the discount whenever a price
    // arrives, so re-sending an unchanged price silently wipes a discount
    // somebody applied on purpose — editing only the notes used to be enough.
    const primaryChanges = appointmentDetailChanges(editAppt, {
      serviceType: effectivePrimaryService,
      notes: editForm.notes,
      price: effectivePrimaryPrice,
      contactId: editForm.contactId,
    });
    if (hasAppointmentDetailChanges(primaryChanges)) {
      promises.push(updateDetailsMutation.mutateAsync({
        appointmentId: editAppt.id,
        ...primaryChanges,
        serviceType: primaryChanges.serviceType as "classic_groom" | undefined,
      }));
    }
    // One person collects the whole family, so the siblings follow the
    // primary dog's contact — but ONLY when the contact was actually
    // changed in this save. Gated on that rather than on "something
    // changed": inside the block above, editing just a note on one dog
    // silently rewrote every sibling's contact to match this one's.
    if ("contactId" in primaryChanges) {
      for (const sib of getSiblings(editAppt)) {
        if ((sib.contactId ?? null) !== (editForm.contactId ?? null)) {
          promises.push(updateDetailsMutation.mutateAsync({
            appointmentId: sib.id,
            contactId: editForm.contactId,
          }));
        }
      }
    }
    // Per-dog price and service overrides for the other dogs in the family.
    for (const sib of siblings) {
      const sibChanges = appointmentDetailChanges(sib, {
        serviceType: siblingServices[sib.id],
        price: siblingPrices[sib.id],
      });
      if (hasAppointmentDetailChanges(sibChanges)) {
        promises.push(updateDetailsMutation.mutateAsync({
          appointmentId: sib.id,
          ...sibChanges,
          serviceType: sibChanges.serviceType as "classic_groom" | undefined,
        }));
      }
    }
    // One status for the whole family booking (Andy, 24/11/2026): every dog
    // not already at the chosen stage moves to it (shared/familyStatus.ts).
    // Only when the box was changed, so saving a price never moves a dog.
    if (editForm.workflowState !== editAppt.workflowState) {
      for (const appointmentId of familyStatusChanges([editAppt, ...siblings], editForm.workflowState)) {
        promises.push(workflowMutation.mutateAsync({
          appointmentId,
          newState: editForm.workflowState as "scheduled",
        }));
      }
    }
    try {
      await Promise.all(promises);
      toast.success("Appointment updated");
      /*
       * "Recurring appt" is ticked and nobody pressed Add.
       *
       * Save Changes is the familiar button, so ticking the box and
       * pressing it is the obvious thing to do — and it created nothing
       * and said "Appointment updated", which reads like success.
       * Nobody would find out for four weeks.
       *
       * Said after the save rather than blocking it: the edit itself is
       * valid and has just been written. This is the series that has
       * not been.
       */
      if (editRepeat.enabled) {
        toast.warning(
          "The repeat was NOT created — reopen the booking, tick Recurring appt and press Add bookings.",
          { duration: 15000 },
        );
      }
      closeEditDialog();
      refetch();
      // A changed price changes the total the panel footer shows
      // (fix desk 0182); it reads payments.forBooking, not the calendar.
      void utils.payments.forBooking.invalidate();
    } catch { /* individual errors already toasted */ }
  };

  // ── Grid height ────────────────────────────────────────────────────────────
  const GRID_HEIGHT = HOURS.length * HOUR_HEIGHT; // total px height of the time grid

  // ── Week view (agenda/list — one card per appt, full column width) ──────────
  /**
   * The day as a list, for the counter.
   *
   * Andy, 04/11/2026, on why Brooklyn still invoices in MoeGo: "it's
   * too hard to see the dogs' names quickly with the customers there it
   * invoices, so she goes to agenda in moego cause she panics."
   *
   * The grid is laid out by time ACROSS groomers, so finding one dog
   * means scanning seven columns while its owner waits. This is the
   * same appointments in one time-ordered column with the dog's name
   * first, and a row opens the same booking dialog the grid does —
   * which is where the price, the payment panel and now the visit
   * rhythm live.
   */
  const renderAgendaView = () => {
    /*
     * Lauren, 04/11/2026: "just need that link dog's to show in agenda
     * / also red line if possible - Albert & Eddy are together."
     *
     * Rows stay one-per-dog, which is the point of this view, and the
     * dogs of one booking are bracketed by a red line down the left.
     * The sort moved into shared/agendaGrouping.ts with it: on time
     * alone, two families booked at 12:30 could interleave and the
     * bracket would be drawn around the wrong rows.
     */
    const rows = agendaRows(dayViewAppts);
    return (
      <div className="min-h-0 flex-1 overflow-auto rounded-xl border bg-card">
        {rows.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">Nothing booked this day.</p>
        ) : (
          <ul>
            {rows.map(({ appointment: appt, groupSize, position }, rowIndex) => {
              const grouped = groupSize > 1;
              // The divider is drawn per row rather than by divide-y on
              // the list, so it can be left OFF inside a booking — a
              // line through the middle of the bracket would undo it.
              const startsBooking = position === "only" || position === "first";
              /*
               * Every colour here is side-scoped on purpose. A plain
               * `border-red-500` sets ALL four sides, so the divider
               * below came out red on a bracketed row — the group read
               * as a red BOX rather than a line down its left — while a
               * `border-transparent` row lost its divider altogether,
               * and the rule between two ordinary bookings disappeared.
               */
              const groupLine = grouped
                ? `border-l-[3px] border-l-red-500 ${position === "first" ? "rounded-tl-md" : ""} ${position === "last" ? "rounded-bl-md" : ""}`
                : "border-l-[3px] border-l-transparent";
              const svc = SERVICE_COLOURS[appt.serviceType] ?? SERVICE_COLOURS.other;
              const isCancelled = isCancelledAppointment(appt);
              const pay = appointmentPaymentDisplay((appt as any).paymentStatus, { isCancelled });
              const isVip = showsMembershipMark({ membershipId: appt.membershipId, isCancelled });
              const owner = `${appt.clientFirstName ?? ""} ${appt.clientLastName ?? ""}`.trim();
              return (
                <li key={appt.id} className={`${groupLine} ${startsBooking && rowIndex > 0 ? "border-t border-t-border" : ""}`}>
                  <button
                    type="button"
                    onClick={() => openEdit(appt as Appt)}
                    className={`flex w-full items-start gap-3 px-3 py-2.5 text-left transition-colors hover:bg-accent ${isCancelled ? "opacity-50" : ""}`}
                  >
                    {/* The service colour, as a spine, so the list can
                        still be read by service the way the grid is. */}
                    <span className="mt-0.5 h-9 w-1 shrink-0 rounded-full" style={{ background: isCancelled ? "#cbd5e1" : svc.border }} />
                    <span className="w-[72px] shrink-0 pt-0.5 text-xs font-semibold tabular-nums text-muted-foreground">
                      {fmtTime(new Date(appt.scheduledStart))}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-1.5">
                        {hasArrivedOnSite(appt.workflowState, appt.status) && <ArrivedTick workflowState={appt.workflowState} />}
                        {/* Name first and never truncated — the whole
                            reason this view exists. */}
                        <span className={`text-sm font-bold ${isCancelled ? "line-through decoration-slate-400" : ""}`} style={{ color: isCancelled ? "#991b1b" : svc.border }}>
                          {appt.petName}
                        </span>
                        {isVip && <VipMark />}
                        <PaymentStamp pay={pay} />
                        {isCancelled && <span className="rounded-sm border bg-card/70 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Cancelled</span>}
                      </span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                        {owner && <span className="font-medium text-foreground">{owner}</span>}
                        {/* On the first row only — the red line carries
                            it down the rest, and a chip on every row of
                            a three-dog booking is noise. */}
                        {position === "first" && (
                          <span className="rounded-sm bg-red-500 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.08em] text-white">
                            {describeGroup(groupSize)}
                          </span>
                        )}
                        {appt.petBreed && <span>{appt.petBreed}</span>}
                        <span className="font-semibold" style={{ color: isCancelled ? "#991b1b" : svc.text }}>
                          {SERVICE_LABELS[appt.serviceType] ?? appt.serviceType}
                        </span>
                      </span>
                      {appt.petMoegoCodeLabels && (
                        <span className="mt-1 block"><PetCodeChips codes={appt.petMoegoCodeLabels} size="xs" /></span>
                      )}
                    </span>
                    <span className="hidden shrink-0 pt-0.5 text-xs text-muted-foreground sm:block">
                      {appt.staffName ?? "Unassigned"}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  };

  const renderWeekView = () => (
    /* min-h-0 and flex-1 are what make `overflow-auto` mean anything. Without
       a bounded height this div simply grew to fit a whole week and spilled
       past the page, so the scroll container never scrolled and the grid was
       drawn over whatever came after it. */
    <div className="min-h-0 flex-1 bg-card rounded-xl border overflow-auto">
      <div className="min-w-[700px]">
        {/* Day header row */}
        <div
          className="grid border-b sticky top-0 bg-card z-10"
          style={{ gridTemplateColumns: `repeat(7, 1fr)` }}
        >
          {weekDays.map((day, i) => {
            const isToday = day.toDateString() === getTodayAEST().toDateString();
            const dayAppts = filteredAppts.filter(a => aestDateKey(new Date(a.scheduledStart)) === dayDateKey(day));
            return (
              <div
                key={i}
                className={`p-2 border-r last:border-r-0 text-center cursor-pointer hover:bg-muted/40 transition-colors ${isToday ? "bg-primary/5" : ""}`}
                onClick={() => { setDayDate(day); setViewMode("day"); }}
              >
                <div className={`text-[11px] font-semibold uppercase tracking-wide ${isToday ? "text-primary" : "text-muted-foreground"}`}>
                  {day.toLocaleDateString("en-AU", { timeZone: getActiveTimeZone(), weekday: "short" })}
                </div>
                <div className={`text-xl font-bold leading-tight ${isToday ? "text-primary" : ""}`}>
                  {day.getDate()}
                </div>
                <Badge variant="secondary" className="text-[10px] px-1.5 py-0 mt-0.5">
                  {dayAppts.length} appts
                </Badge>
              </div>
            );
          })}
        </div>

        {/* Agenda rows — one scrollable list per day column */}
        <div className="grid" style={{ gridTemplateColumns: `repeat(7, 1fr)` }}>
          {weekDays.map((day, di) => {
            const isToday = day.toDateString() === getTodayAEST().toDateString();
            const dayAppts = filteredAppts
              .filter(a => aestDateKey(new Date(a.scheduledStart)) === dayDateKey(day))
              .sort((a, b) => new Date(a.scheduledStart).getTime() - new Date(b.scheduledStart).getTime());
            return (
              <div
                key={di}
                className={`border-r last:border-r-0 min-h-[400px] p-1.5 space-y-1 ${isToday ? "bg-primary/[0.02]" : ""}`}
                onClick={() => {
                  const y = day.getFullYear();
                  const mo = String(day.getMonth() + 1).padStart(2, "0");
                  const d = String(day.getDate()).padStart(2, "0");
                  setNewAppt(p => ({ ...p, scheduledStart: `${y}-${mo}-${d}T09:00`, scheduledEnd: `${y}-${mo}-${d}T10:00` }));
                  setShowNewAppt(true);
                }}
              >
                {dayAppts.length === 0 ? (
                  <div className="flex items-center justify-center h-20 text-xs text-muted-foreground/50">
                    No appointments
                  </div>
                ) : (
                  dayAppts.map(appt => {
                    const svc = SERVICE_COLOURS[appt.serviceType] ?? SERVICE_COLOURS.other;
                    const isCancelled = isCancelledAppointment(appt);
                    /* Andy, 04/11/2026: "Add the stamps to week view too."
                       Same rules, same treatment as the day grid — a dog
                       that reads as settled on Tuesday must not read as
                       owing when the same board is viewed by week. */
                    const pay = appointmentPaymentDisplay((appt as any).paymentStatus, { isCancelled });
                    const isVip = showsMembershipMark({ membershipId: appt.membershipId, isCancelled });
                    /*
                     * A row per DOG, because this list never collapses —
                     * so a row names its own dog and carries the booking's
                     * count beside the time.
                     *
                     * Naming the whole booking on every row drew the same
                     * pair of names twice: 134 upcoming rows were identical
                     * twins on 09/11/2026. Same complaint as the day board's
                     * "duplicates for Nov 11 for Benji & Sweety Graham", one
                     * level in — there the two rows were in two columns, here
                     * they are in the same one.
                     */
                    const bookingPets = [appt, ...getSiblings(appt as Appt)];
                    const sharedAppointmentLabel = formatSharedAppointmentName({
                      petNames: [appt.petName],
                      surname: appt.clientLastName,
                    });
                    return (
                      <div
                        key={appt.id}
                        className={`rounded-[8px] px-2 py-1.5 cursor-pointer text-[11px] leading-tight transition-shadow hover:shadow-md ${isCancelled ? "bg-red-50 dark:bg-red-950/40" : ""}`}
                        style={{ opacity: isCancelled ? 0.45 : 1, background: isCancelled ? "#f8fafc" : pay.accent ? `color-mix(in oklch, ${pay.accent} 13%, white)` : `color-mix(in oklch, ${svc.border} 15%, white)`, borderLeft: isCancelled ? "3px solid #dc2626" : pay.accent ? `3px solid ${svc.border}` : undefined }}
                        onClick={(e) => { e.stopPropagation(); openEdit(appt as Appt); }}
                      >
                        {isCancelled && <div className="mb-1 inline-flex rounded-sm border border-border bg-card/70 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Cancelled</div>}
                        {(pay.label || isVip) && (
                          <div className="mb-1 flex flex-wrap items-center gap-1">
                            <PaymentStamp pay={pay} />
                            {isVip && <VipMark />}
                          </div>
                        )}
                        <div className={`font-semibold truncate ${isCancelled ? "line-through decoration-1 decoration-slate-400" : ""}`} style={{ color: isCancelled ? "#991b1b" : svc.text }}>
                          {hasArrivedOnSite(appt.workflowState, appt.status) && <ArrivedTick workflowState={appt.workflowState} />}
                          {sharedAppointmentLabel}
                          {appt.reminderStatus === "delivered" && <CheckCircle2 aria-label="Reminder delivered" className="inline ml-1 h-3 w-3 text-emerald-600 dark:text-emerald-400" />}
                        </div>
                        <div className="truncate mt-0.5 font-medium" style={{ color: isCancelled ? "#991b1b" : svc.text }}>
                          {fmtTime(new Date(appt.scheduledStart))}
                          {appt.staffName ? ` · ${appt.staffName.split(" ")[0]}` : ""}
                          {bookingPets.length > 1 ? ` · ${formatFamilyBookingCount({ onThisCard: 1, inBooking: bookingPets.length })}` : ""}
                        </div>
                        <span className="mt-1 block truncate text-[10.5px] font-medium" style={{ color: isCancelled ? "#991b1b" : svc.text, opacity: 0.85 }}>{SERVICE_LABELS[appt.serviceType] ?? appt.serviceType}</span>
                      </div>
                    );
                  })
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );

  // ── Day view ──────────────────────────────────────────────────────────────
  const renderDayView = () => {
    // A dog with nobody against it matches no staff column, so the day grid
    // never drew it at all — it existed on the board only as a chip in the
    // strip underneath. It gets a column of its own on the days that need
    // one, so the dog sits at its booked time like every other dog. Dropping
    // onto that column unassigns, which handleDropOnColumn already does with
    // a null staff id.
    // A daycare dog with nobody against it is drawn in the Daycare column,
    // so it must not also keep an otherwise-empty Unassigned column alive.
    // Willow Blair on 28/10/2026 was the only unassigned dog that day and
    // is daycare, which left a blank grey column reading "0 appts".
    const hasUnassignedToday = filteredAppts.some(
      (a) => !a.staffId
        && !(a.serviceType === "daycare" && showDaycareColumn)
        && aestDateKey(new Date(a.scheduledStart)) === dayDateKey(dayDate),
    );
    const hasDaycareToday = filteredAppts.some(
      (a) => a.serviceType === "daycare" && aestDateKey(new Date(a.scheduledStart)) === dayDateKey(dayDate),
    );
    const daycareColumnShown = hasDaycareToday && showDaycareColumn;
    const allCols = withDaycareColumn(
      withUnassignedColumn(activeStaff, hasUnassignedToday && showUnassignedColumn),
      daycareColumnShown,
    );
    // Neither Unassigned nor Daycare is a staff member, so the staff filter
    // has no opinion on them and they always survive.
    const cols = allCols.filter(
      (staffMember) =>
        staffMember.id === null
        || isDaycareColumn(staffMember)
        || visibleStaffIds.includes(staffMember.id),
    );
    const {
      groomers: groomerCount,
      bathers: batherCount,
      unassigned: unassignedCount,
      daycare: daycareCount,
    } = calendarColumnGroups(cols);

    return (
      <div className="min-h-[500px] flex-1 bg-card rounded-[var(--radius-group)] border flex flex-col overflow-hidden lg:min-h-0">
        <div ref={boardRef} className="overflow-x-auto overscroll-x-contain flex-1 flex flex-col" aria-label="Scrollable staff calendar columns">
          {/* Columns fit the measured board width, down to a readable floor;
              only below that floor does the board scroll sideways. */}
          {(() => {
            const { totalWidth, gridTemplateColumns: colTemplate, staffColumnWidth } =
              getDayCalendarGridSizing(
                cols.length,
                TIME_COL_W,
                { availableWidth: boardWidth },
              );
            // A flex COLUMN that may shrink vertically. This used to be a plain
            // block with shrink-0, which broke the day view's vertical scroll two
            // ways: a block gives no flex context, so flex-1 on the grid body
            // below did nothing and it sized to its content (936px) rather than
            // the 622px available; and shrink-0 stopped this wrapper shrinking
            // inside its column parent. The horizontal scroller above then
            // absorbed the overflow, so the whole grid moved together and the
            // headers scrolled away. The explicit width still drives horizontal
            // scrolling.
            return (
              <div className="flex min-h-0 flex-1 flex-col" style={{ width: totalWidth, minWidth: totalWidth }}>
                {(groomerCount > 0 || batherCount > 0 || unassignedCount > 0 || daycareCount > 0) && (
                  <div className="grid border-b bg-muted/80 shrink-0" style={{ gridTemplateColumns: colTemplate }}>
                    <div className="border-r" />
                    {groomerCount > 0 && <div className="px-3 py-2 border-r text-[10px] font-bold uppercase tracking-[0.16em] text-violet-800 dark:text-violet-300 bg-gradient-to-r from-violet-100/90 dark:from-violet-950/90 to-violet-50/50 dark:to-violet-950/50" style={{ gridColumn: `span ${groomerCount}` }}>Groomers</div>}
                    {batherCount > 0 && <div className={`px-3 py-2 text-[10px] font-bold uppercase tracking-[0.16em] text-blue-800 dark:text-blue-300 bg-gradient-to-r from-blue-100/90 dark:from-blue-950/90 to-blue-50/50 dark:to-blue-950/50 ${unassignedCount > 0 ? "border-r" : ""}`} style={{ gridColumn: `span ${batherCount}` }}>Bathing Team</div>}
                    {unassignedCount > 0 && <div className={`px-3 py-2 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-700 dark:text-slate-300 bg-gradient-to-r from-slate-200/90 dark:from-slate-800/90 to-slate-100/50 dark:to-slate-800/50 ${daycareCount > 0 ? "border-r" : ""}`} style={{ gridColumn: `span ${unassignedCount}` }}>Nobody assigned</div>}
                    {daycareCount > 0 && <div className="px-3 py-2 text-[10px] font-bold uppercase tracking-[0.16em] text-amber-800 dark:text-amber-300 bg-gradient-to-r from-amber-100/90 dark:from-amber-950/90 to-amber-50/50 dark:to-amber-950/50" style={{ gridColumn: `span ${daycareCount}` }}>Daycare</div>}
                  </div>
                )}
                {/* Sticky header */}
                <div
                  className="grid border-b sticky top-0 bg-card/95 backdrop-blur z-20 shrink-0"
                  style={{ gridTemplateColumns: colTemplate }}
                >
                  <div className="border-r p-2 text-[11px] text-muted-foreground text-center leading-tight">
                    {dayDate.toLocaleDateString("en-AU", { timeZone: getActiveTimeZone(), day: "numeric", month: "short" })}
                  </div>
                  {cols.map((s, i) => (
                    <div key={i} className="p-2.5 border-r last:border-r-0 text-center transition-colors hover:bg-muted/80" style={{ boxShadow: `inset 0 2px 0 ${s.colourHex ?? "#6366f1"}` }}>
                      <div className="flex items-center justify-center gap-1.5">
                        <StaffAvatar photoUrl={(s as { photoUrl?: string | null }).photoUrl} name={s.name} colourHex={s.colourHex} className="h-7 w-7" />
                        <span className="text-xs font-semibold truncate">{s.name.split(" ")[0]}</span>
                      </div>
                      {(() => {
                        // Same ownership test the column body uses, or the
                        // count in the header disagrees with the dogs
                        // underneath it — the Daycare column read "0 appts"
                        // above two dogs.
                        // Cancelled and no-show dogs still sit in the column
                        // (faded) but are not coming, so they are not counted
                        // (ticket 0116, Lauren 01/12/2026: "showing meg's dog
                        // count as 8 but some are cancelled so its only 5").
                        const mine = filteredAppts.filter(a =>
                          columnOwnsAppointment(s, a, { daycareColumnShown })
                          && !isNotComing(a)
                          && aestDateKey(new Date(a.scheduledStart)) === dayDateKey(dayDate));
                        // Clips against what this groomer said they can do.
                        // Shown here because this is the column somebody is
                        // looking at when they decide where to put a dog —
                        // four future days were already over before anyone
                        // had a way to see it.
                        const load = groomerDayLoad(
                          clipLoadOf(mine.map(a => a.serviceType)),
                          clipCapacityOn(s as ClipCapacityStaff, dayDateKey(dayDate)),
                        );
                        const tone =
                          load.state === "over" ? "bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300"
                          : load.state === "full" ? "bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300"
                          : "bg-muted text-muted-foreground";
                        const title =
                          load.state === "unknown" ? `${mine.length} appointments. No clip capacity set for ${s.name}.`
                          : load.state === "over" ? `${load.label} clips — ${Math.abs(load.remaining ?? 0)} over a ${load.capacity}-dog day`
                          : load.state === "full" ? `${load.label} clips — full`
                          : `${load.label} clips — room for ${load.remaining} more`;
                        /* A fill bar for clips against capacity (30/11/2026,
                           look "B"): green with room, amber full, red over. */
                        if (load.state !== "unknown" && load.capacity) {
                          const used = Math.max(0, load.capacity - (load.remaining ?? 0));
                          const pct = Math.min(100, Math.round((used / load.capacity) * 100));
                          const barColour = load.state === "over" ? "#E24B4A" : load.state === "full" ? "#EF9F27" : "#1D9E75";
                          return (
                            <div className="mt-1.5 w-full px-2" title={title}>
                              <div className="flex justify-between text-[10px] tabular-nums text-muted-foreground"><span>clips</span><span className={load.state === "over" ? "font-semibold text-red-700 dark:text-red-300" : undefined}>{load.label}</span></div>
                              <div className="mt-0.5 h-1 w-full rounded-full bg-muted"><div className="h-1 rounded-full" style={{ width: `${pct}%`, background: barColour }} /></div>
                            </div>
                          );
                        }
                        return (
                          <div className={`mt-1 inline-flex rounded-[6px] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${tone}`} title={title}>
                            {load.state === "unknown"
                              ? `${mine.length} appts`
                              : `${load.label} clips`}
                          </div>
                        );
                      })()}
                    </div>
                  ))}
                </div>

                {/* Scrollable grid body. min-h-0 is what lets a flex child
                    shrink below its content and actually scroll. */}
                <div className="overflow-y-auto min-h-0 flex-1" style={{ touchAction: "pan-x pan-y" }} ref={scrollRef}>
                  <div
                    className="relative"
                    style={{
                      height: GRID_HEIGHT,
                      display: "grid",
                      gridTemplateColumns: colTemplate,
                    }}
                  >
            {/* Time gutter */}
            <div className="relative border-r" style={{ height: GRID_HEIGHT }}>
              <TimeGutter />
            </div>

            {/* Groomer columns */}
            {cols.map((s, ci) => {
              const colAppts = filteredAppts.filter(a => {
                const aest = toAESTDate(new Date(a.scheduledStart));
                return columnOwnsAppointment(s, a, { daycareColumnShown }) &&
                  aestDateKey(new Date(a.scheduledStart)) === dayDateKey(dayDate) &&
                  aest.getUTCHours() >= 7 && aest.getUTCHours() < 20;
              }) as Appt[];

              return (
                <div
                  key={ci}
                  className="relative border-r last:border-r-0 transition-colors hover:bg-muted/35"
                  style={{ height: GRID_HEIGHT, backgroundImage: "linear-gradient(to bottom, rgba(255,255,255,0.52), rgba(255,255,255,0.18))" }}
                  onDragOver={(e) => handleDragOverColumn(e, s.id)}
                  onDrop={(e) => handleDropOnColumn(e, s.id)}
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const offsetY = e.clientY - rect.top;
                    let hourFraction = 7 + offsetY / HOUR_HEIGHT;
                    hourFraction = Math.max(7, Math.min(19.75, hourFraction));
                    const snappedMinutes = Math.round((hourFraction * 60) / 15) * 15;
                    const startH = Math.floor(snappedMinutes / 60);
                    const startM = snappedMinutes % 60;
                    const endTotal = snappedMinutes + 60;
                    const endH = Math.floor(endTotal / 60);
                    const endM = endTotal % 60;
                    const y = dayDate.getFullYear();
                    const mo = String(dayDate.getMonth() + 1).padStart(2, "0");
                    const d = String(dayDate.getDate()).padStart(2, "0");
                    const pad = (n: number) => String(n).padStart(2, "0");
                    setNewAppt(p => ({
                      ...p,
                      // Daycare is a column, not a groomer: a new booking
                      // started there opens with nobody against it rather
                      // than with the sentinel id.
                      staffId: isDaycareColumn(s) ? "__unassigned__" : String(s.id),
                      serviceType: isDaycareColumn(s) ? "daycare" : p.serviceType,
                      scheduledStart: `${y}-${mo}-${d}T${pad(startH)}:${pad(startM)}`,
                      scheduledEnd: `${y}-${mo}-${d}T${pad(endH)}:${pad(endM)}`,
                    }));
                    setShowNewAppt(true);
                  }}
                >
                  {/* Hour lines */}
                  {HOURS.map(hour => (
                    <div
                      key={hour}
                      className="absolute left-0 right-0 border-t border-border/40"
                      style={{ top: (hour - 7) * HOUR_HEIGHT }}
                    />
                  ))}
                  {/* Half-hour lines */}
                  {HOURS.map(hour => (
                    <div
                      key={`h${hour}`}
                      className="absolute left-0 right-0 border-t border-border/20"
                      style={{ top: (hour - 7) * HOUR_HEIGHT + HOUR_HEIGHT / 2 }}
                    />
                  ))}
                  {dragTarget?.staffId === s.id && (
                    <div
                      className="pointer-events-none absolute left-1 right-1 z-30 rounded-md border-2 border-primary bg-primary/15 shadow-lg shadow-primary/15"
                      style={{ top: (dragTarget.startMinutes / 60) * HOUR_HEIGHT, height: Math.max(26, (dragTarget.durationMinutes / 60) * HOUR_HEIGHT) }}
                      data-testid="calendar-drag-target"
                    >
                      <span className="absolute left-1.5 top-1 rounded bg-primary px-1.5 py-0.5 text-[10px] font-bold text-primary-foreground">
                        {s.name.split(" ")[0]} · {formatCalendarDragTargetTime(dragTarget.startMinutes)}
                      </span>
                    </div>
                  )}
                  {/* Now line */}
                  <SessionDivider showLabel={ci === 0} />
                  <NowLine totalGridWidth={0} showDot={ci === 0} />
                  {/* Blockout banners */}
                  {(blockouts ?? []).filter(b => {
                    const bd = new Date(b.blockoutDate);
                    const bdKey = `${bd.getUTCFullYear()}-${String(bd.getUTCMonth()+1).padStart(2,'0')}-${String(bd.getUTCDate()).padStart(2,'0')}`;
                    return b.staffId === s.id && bdKey === dayDateKey(dayDate);
                  }).map(b => {
                    if (b.isFullDay) {
                      return (
                        <div key={b.id} className="absolute inset-0 z-10 pointer-events-none" style={{ background: "repeating-linear-gradient(45deg, rgba(239,68,68,0.07), rgba(239,68,68,0.07) 6px, transparent 6px, transparent 12px)" }}>
                          {/* The bar is the blockout you can click; the hatching
                              behind it stays transparent to clicks so appointments
                              on the day are still reachable and a dog can still be
                              dragged onto it. */}
                          <div className="pointer-events-auto absolute top-2 left-1 right-1 flex items-center justify-between gap-1 rounded border border-red-200 bg-red-50 px-1.5 py-0.5 dark:border-red-900/50 dark:bg-red-950/40">
                            <button
                              className="flex min-w-0 flex-1 items-center gap-1 text-left text-[10px] font-semibold text-red-600 hover:underline dark:text-red-400"
                              title="Edit this blocked-out time"
                              onClick={(e) => { e.stopPropagation(); openBlockout(b); }}
                            >
                              <Ban className="h-2.5 w-2.5 shrink-0" />
                              <span className="truncate">{b.reason || "Day Off"}</span>
                            </button>
                            <button
                              className="shrink-0 text-red-400 hover:text-red-600 dark:hover:text-red-400"
                              title="Remove"
                              onClick={(e) => { e.stopPropagation(); setConfirmDelete({ type: "blockout", id: b.id, label: b.reason || "Day Off" }); }}
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      );
                    }
                    // Partial blockout
                    const [sh, sm] = (b.startTime ?? "09:00").split(":").map(Number);
                    const [eh, em] = (b.endTime ?? "17:00").split(":").map(Number);
                    const topPx = ((sh - 7) + sm / 60) * HOUR_HEIGHT;
                    const heightPx = ((eh - sh) + (em - sm) / 60) * HOUR_HEIGHT;
                    return (
                      <div key={b.id} className="absolute left-0 right-0 z-10 pointer-events-none" style={{ top: topPx, height: Math.max(heightPx, 24), background: "repeating-linear-gradient(45deg, rgba(239,68,68,0.1), rgba(239,68,68,0.1) 6px, transparent 6px, transparent 12px)" }}>
                        <div className="pointer-events-auto absolute top-1 left-1 right-1 flex items-center justify-between gap-1 rounded border border-red-200 bg-red-50 px-1.5 py-0.5 dark:border-red-900/50 dark:bg-red-950/40">
                          <button
                            className="flex min-w-0 flex-1 items-center gap-1 text-left text-[10px] font-semibold text-red-600 hover:underline dark:text-red-400"
                            title="Edit this blocked-out time"
                            onClick={(e) => { e.stopPropagation(); openBlockout(b); }}
                          >
                            <Ban className="h-2.5 w-2.5 shrink-0" />
                            <span className="truncate">{b.startTime}–{b.endTime} {b.reason || "Blocked"}</span>
                          </button>
                          <button
                            className="shrink-0 text-red-400 hover:text-red-600 dark:hover:text-red-400"
                            title="Remove"
                            onClick={(e) => { e.stopPropagation(); setConfirmDelete({ type: "blockout", id: b.id, label: `${b.startTime}–${b.endTime} ${b.reason || "Blocked"}` }); }}
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  {/* Appointments — the dogs of one booking sharing one
                      start time draw a single card (lowest id) with the
                      others named inside.

                      Keyed on bookingCardKey, which is the session AND the
                      start, not the session alone. Andy, 09/11/2026: "I did
                      move both appointments last week to 12pm... Don't know
                      why it's saying 8am & 12pm." Only one of Kate Condon's
                      two dogs had actually moved; the session collapsed to
                      the lowest id, which was the 12:00 row, and the dog
                      still at 08:00 was filtered out of the board
                      completely. She was due at the salon and on nobody's
                      column.

                      The key has to match the one liveSiblings uses, or a
                      row is drawn twice or not at all. */}
                  {(() => {
                    /*
                     * Which cards this column draws and which dogs each
                     * one names, from one rule rather than two. Built
                     * from colAppts rather than from staffId, because the
                     * column is not always the staff member: the Daycare
                     * pseudo-column owns a dog by its SERVICE
                     * (columnOwnsAppointment), so a daycare dog and its
                     * groomed sibling split into two cards even with the
                     * same person against both.
                     */
                    const cardMembers = columnCardMembers(colAppts);
                    const displayAppts = colAppts.filter(a => !a.sessionId || cardMembers.has(a.id));
                    /*
                     * Andy, 05/11/2026: "Need to find a way to be able to
                     * see the appts behind the ones over the top. Perhaps
                     * when clicking on the top one, it gives the option of
                     * the multiple ones that are sitting behind."
                     *
                     * Only where the cards CASCADE. Where the column is
                     * wide enough to split them they sit side by side,
                     * fully readable and each with its own tap target, so
                     * a chooser there would cost the desktop a tap and buy
                     * nothing. That is the same width test
                     * overlapPlacement already makes for the layout.
                     */
                    const stackable = displayAppts.map(a => ({
                      id: a.id,
                      startMs: new Date(a.scheduledStart).getTime(),
                      endMs: new Date(a.scheduledEnd).getTime(),
                      // Left out of the picker and its count (shared/appointmentStack.ts).
                      notComing: isNotComing(a),
                    }));
                    return computeColumns(displayAppts).map(({ appt, col, totalCols }) => {
                      const cascaded = overlapPlacement({
                        col,
                        totalCols,
                        columnWidthPx: staffColumnWidth ?? READABLE_COLUMN_FALLBACK,
                      }).cascaded;
                      const stack = cascaded ? appointmentStack(stackable, appt.id) : [];
                      return (
                      <ApptBlock
                        key={appt.id}
                        appt={appt as Appt}
                        col={col}
                        totalCols={totalCols}
                        containerHeight={GRID_HEIGHT}
                        columnWidth={staffColumnWidth}
                        stackCount={stack.length}
                        onClick={() => {
                          if (stack.length > 1) {
                            setStackPicker({ ids: stack.map(s => s.id), tappedId: appt.id });
                            return;
                          }
                          openEdit(appt as Appt);
                        }}
                        onDragStart={handleDragStart}
                        onDragEnd={handleDragEnd}
                        siblings={getSiblings(appt as Appt)}
                        columnSiblings={cardMembers.get(appt.id) ?? []}
                      />
                      );
                    });
                  })()}
                </div>
              );
            })}
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      </div>
    );
  };

  // ── Toolbar ────────────────────────────────────────────────────────────────
  // In day view, filteredAppts spans ±1 day for the query buffer.
  // Narrow to just the viewed day for the count badge and unassigned strip.
  const dayViewAppts = useMemo(() => {
    // Agenda is the same day as the grid, just laid out as a list.
    if (viewMode === "week") return filteredAppts;
    const key = dayDateKey(dayDate);
    return filteredAppts.filter(a => aestDateKey(new Date(a.scheduledStart)) === key);
  }, [viewMode, filteredAppts, dayDate]);

  /* Deliberately NOT a second count of the same list. This used to be
     `dayViewAppts.length`, which included cancelled dogs, so the header
     said 38 while the sidebar two inches away said 36 and the morning
     and afternoon figures agreed with neither. It now reads the same
     number the sidebar prints, so they cannot drift apart again. */
  // Figures for the sidebar, over whichever period is on screen. The maths
  // lives in shared/ because the distinctions - appointments vs dogs, earned
  // vs expected, and excluding cancellations from both - are easy to fudge
  // into a number that looks right and is not.
  const sidebarSummary = useMemo(
    () => summariseCalendar(viewMode === "week" ? filteredAppts : dayViewAppts),
    [viewMode, dayViewAppts, filteredAppts],
  );
  /* The dots on the rail. Keyed to the month the rail is SHOWING, which
     is the selected date's month — the rail is a controlled month, so a
     jump to March fetches March. */
  const railMonth = `${(viewMode !== "week" ? dayDate : weekStart).getFullYear()}-${String((viewMode !== "week" ? dayDate : weekStart).getMonth() + 1).padStart(2, "0")}`;
  const { data: monthCapacity } = trpc.calendar.monthCapacity.useQuery({ month: railMonth });
  const capacityByDate = useMemo(() => {
    if (!monthCapacity) return undefined;
    const out: Record<string, { state: any; summary: string }> = {};
    for (const d of monthCapacity.days) out[d.date] = { state: d.state, summary: d.summary };
    return out;
  }, [monthCapacity]);

  const weekLabel = viewMode === "week"
    ? `${weekDays[0].toLocaleDateString("en-AU", { timeZone: getActiveTimeZone(), day: "numeric", month: "short" })} – ${weekDays[6].toLocaleDateString("en-AU", { timeZone: getActiveTimeZone(), day: "numeric", month: "short", year: "numeric" })}`
    : fmtDateShort(dayDate);

  /**
   * The day-navigation cluster: bigger, round and coloured, on purpose.
   *
   * Andy, 09/11/2026: "I think we centralise these buttons and have the
   * 'Today' and side scrolling buttons bigger and coloured so that's
   * the main feature."
   *
   * It was the quietest thing on a toolbar of nine pills, while being
   * the control used most often — every other button on this bar acts
   * on whichever day these three choose, so they are what the toolbar
   * is for. 44px square, which is also the smallest comfortable touch
   * target on a phone; they were 36, and the board is used on one.
   */
  const navButtonClass = DAY_STEP_BUTTON;

  return (
    <HourHeightContext.Provider value={HOUR_HEIGHT}>
    <DashboardLayout>
      <div className="flex min-h-0 flex-col gap-4 lg:h-[calc(100dvh-6.5rem)]">
        {/* Toolbar */}
        {/* Centred and stacked below lg, because that is where it is
            read: a phone wrapped these into seven ragged left-aligned
            rows. At lg the left/right split still fits on one line and
            is kept. Andy, 09/11/2026: "I think we centralise these
            buttons". */}
        <div className="flex flex-col items-center justify-center gap-2.5 rounded-[var(--radius-group)] border bg-card px-3 py-2.5 lg:flex-row lg:flex-wrap lg:justify-between">
          <div className="flex w-full min-w-0 flex-col items-center gap-2 lg:w-auto lg:flex-row lg:flex-wrap">
            {/* The three that matter — see navButtonClass. The arrows
                also gain a name here: they had none, so a screen reader
                read the whole cluster as "button, Today, button". */}
            <div className="flex shrink-0 items-center justify-center gap-2">
              <Button variant="outline" size="icon" className={navButtonClass}
                aria-label={viewMode === "week" ? "Previous week" : "Previous day"}
                onClick={() => viewMode === "week" ? navigateWeek(-1) : navigateDay(-1)}>
                <ChevronLeft className="h-5 w-5" />
              </Button>
              <Button size="sm" className={DAY_TODAY_BUTTON} onClick={goToToday}>
                Today
              </Button>
              <Button variant="outline" size="icon" className={navButtonClass}
                aria-label={viewMode === "week" ? "Next week" : "Next day"}
                onClick={() => viewMode === "week" ? navigateWeek(1) : navigateDay(1)}>
                <ChevronRight className="h-5 w-5" />
              </Button>
            </div>
            {/* The day being looked at, and how full it is, on their own
                centred line beneath the controls that change them.

                flex-wrap and min-w-0 stay: this is about 500px of label
                in 340px of phone, and without wrapping the date and the
                appointment-count pill drew on top of each other.
                Reported from a photo of the board, 03/11/2026. */}
            <div className="flex min-w-0 flex-wrap items-center justify-center gap-2">
              <Popover open={showDatePicker} onOpenChange={setShowDatePicker}>
                <PopoverTrigger asChild>
                  {/* Only below lg. At lg and up the sidebar carries a permanent
                      month, and a second one floating on top of it overlaps the
                      rail and reads as two calendars disagreeing. */}
                  <button className="brand-lift flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-2 py-1.5 text-base font-bold transition-colors hover:bg-primary/10 hover:text-primary lg:hidden">
                    <span className="rounded-md bg-primary/10 p-1 text-primary"><CalendarIcon className="h-4 w-4" /></span>
                    {weekLabel}
                  </button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start" collisionPadding={8}>
                  <CalendarPicker
                    mode="single"
                    selected={viewMode !== "week" ? dayDate : weekStart}
                    onSelect={(d) => {
                      if (!d) return;
                      if (viewMode !== "week") {
                        const nd = new Date(d); nd.setHours(0,0,0,0); setDayDate(nd);
                      } else {
                        setWeekStart(getWeekStart(d));
                      }
                      setShowDatePicker(false);
                    }}
                    initialFocus
                  />
                </PopoverContent>
              </Popover>
              <span className="ml-1 hidden items-center gap-2 px-2 py-1.5 text-base font-bold lg:flex">
                <span className="rounded-md bg-primary/10 p-1 text-primary"><CalendarIcon className="h-4 w-4" /></span>
                {weekLabel}
              </span>
              <span className="shrink-0 whitespace-nowrap rounded-full bg-primary/10 px-2 py-1 text-[11px] font-semibold text-primary">
                {sidebarSummary.totalAppointments} appointment{sidebarSummary.totalAppointments === 1 ? "" : "s"}
                {/* Named rather than silently subtracted. A cancelled dog
                    is still drawn on the board, so a count that quietly
                    skipped it would look wrong to anyone counting blocks. */}
                {sidebarSummary.cancelledCount > 0 && (
                  <span className="ml-1 font-normal text-muted-foreground">
                    · {sidebarSummary.cancelledCount} cancelled
                  </span>
                )}
              </span>
            </div>
          </div>
          {/* Centred below lg to match; right-aligned at lg where the
              date cluster holds the left. */}
          <div className="flex flex-wrap items-center justify-center gap-2 lg:justify-end">
            <Popover open={apptSearchOpen} onOpenChange={(open) => { setApptSearchOpen(open); if (!open) setApptSearchTerm(""); }}>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" className="brand-lift h-9 gap-1.5 bg-card/80 text-xs shadow-sm" title="Find any appointment by dog or client name">
                  <Search className="h-3.5 w-3.5 text-muted-foreground" />
                  Find appointment
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-full max-w-[calc(100vw-2rem)] p-0" align="start" style={{ width: "360px" }}>
                <div className="p-2 border-b">
                  <div className="relative">
                    <Input
                      autoFocus
                      placeholder="Dog name or client name…"
                      value={apptSearchTerm}
                      onChange={e => setApptSearchTerm(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key !== "Enter") return;
                        e.preventDefault();
                        // Only when every match is the same client — see
                        // soleClientOf. With several clients the list stays
                        // up to be picked from rather than guessing one.
                        const sole = soleClientOf(apptSearchResults ?? []);
                        if (!sole) return;
                        setApptSearchOpen(false);
                        // Previous appointments expanded: Enter is the
                        // "show me everything for this client" gesture.
                        setShowPastAppts(true);
                        setApptListClient(sole);
                      }}
                      className="h-8 pr-9 text-sm"
                    />
                    {apptSearchTerm && (
                      <button
                        type="button"
                        className="absolute right-1 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        onClick={() => setApptSearchTerm("")}
                        aria-label="Clear appointment search"
                        title="Clear search"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
                <div
                  className="max-h-[min(52dvh,20rem)] overflow-y-auto overscroll-contain touch-pan-y pb-2 [-webkit-overflow-scrolling:touch]"
                  style={{ WebkitOverflowScrolling: "touch" }}
                  role="listbox"
                  aria-label="Matching appointments"
                >
                  {apptSearchTerm.trim().length < 2 ? (
                    <p className="text-xs text-muted-foreground text-center py-4" aria-live="polite">Type at least 2 characters</p>
                  ) : isApptSearchFetching ? (
                    <p className="text-xs text-muted-foreground text-center py-4" aria-live="polite">Searching…</p>
                  ) : !apptSearchResults || apptSearchResults.length === 0 ? (
                    <p className="text-xs text-muted-foreground text-center py-4" aria-live="polite">No appointments found</p>
                  ) : (<>
                    <p className="border-b bg-muted/40 px-3 py-1.5 text-[11px] text-muted-foreground" aria-live="polite">
                      {soleClientOf(apptSearchResults)
                        ? <>Press <kbd className="rounded border bg-card px-1 font-sans">Enter</kbd> for everything {soleClientOf(apptSearchResults)!.name} has booked</>
                        : `${distinctClientCount(apptSearchResults)} clients match — pick one to see their appointments`}
                    </p>
                    {apptSearchResults.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        role="option"
                        className="w-full text-left px-3 py-2 text-sm hover:bg-accent transition-colors flex items-center justify-between gap-2"
                        onClick={() => {
                          setApptSearchOpen(false);
                          setShowPastAppts(false);
                          setApptListClient({
                            clientId: r.clientId,
                            name: [r.clientFirstName, r.clientLastName].filter(Boolean).join(" ") || "This client",
                          });
                        }}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="font-semibold block truncate">{r.petName ?? "Unnamed pet"}</span>
                          <span className="text-xs text-muted-foreground block truncate">{[r.clientFirstName, r.clientLastName].filter(Boolean).join(" ") || "Unknown client"} · {SERVICE_LABELS[r.serviceType] ?? r.serviceType}</span>
                        </span>
                        <span className="text-xs text-muted-foreground shrink-0 text-right whitespace-nowrap">
                          {new Date(r.scheduledStart).toLocaleDateString("en-AU", { day: "2-digit", month: "short", year: "numeric", timeZone: getActiveTimeZone() })}
                          <br />
                          {new Date(r.scheduledStart).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: getActiveTimeZone() })}
                        </span>
                      </button>
                    ))}
                  </>)}
                </div>
              </PopoverContent>
            </Popover>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" className="brand-lift h-9 min-w-40 justify-start gap-1.5 bg-card/80 text-xs shadow-sm" title="Choose the staff columns shown on this calendar">
                  <Filter className="h-3.5 w-3.5 text-muted-foreground" />
                  {describeCalendarStaffSelection(staffSelection, activeStaff)}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-56 p-2" align="end">
                {arrangingOrder ? (
                  <div>
                    <p className="px-2 pb-2 text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
                      Column order
                    </p>
                    {(draftOrder ?? activeStaff).map((member, index, list) => (
                      <div key={member.id} className="flex items-center gap-1 rounded-md px-2 py-1 text-sm">
                        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: member.colourHex ?? "#6366f1" }} />
                        <span className="flex-1 truncate">{member.name.split(" ")[0]}</span>
                        <button
                          type="button" aria-label={`Move ${member.name} left`}
                          disabled={index === 0}
                          className="rounded border px-1.5 py-0.5 text-xs disabled:opacity-30"
                          onClick={() => setDraftOrder(moveStaff(list, member.id, "up"))}
                        >↑</button>
                        <button
                          type="button" aria-label={`Move ${member.name} right`}
                          disabled={index === list.length - 1}
                          className="rounded border px-1.5 py-0.5 text-xs disabled:opacity-30"
                          onClick={() => setDraftOrder(moveStaff(list, member.id, "down"))}
                        >↓</button>
                      </div>
                    ))}
                    <div className="mt-2 flex gap-1.5 border-t pt-2">
                      <button
                        type="button"
                        disabled={saveStaffOrder.isPending}
                        className="flex-1 rounded bg-violet-600 px-2 py-1 text-xs font-semibold text-white disabled:opacity-50"
                        onClick={() => saveStaffOrder.mutate({
                          staffIds: (draftOrder ?? activeStaff).map((m) => m.id),
                        })}
                      >{saveStaffOrder.isPending ? "Saving…" : "Save as my default"}</button>
                      <button
                        type="button"
                        className="rounded border px-2 py-1 text-xs"
                        onClick={() => { setArrangingOrder(false); setDraftOrder(null); }}
                      >Cancel</button>
                    </div>
                    {/* Clearing is separate from cancelling: one abandons an
                        edit, the other throws away a saved preference. */}
                    <button
                      type="button"
                      className="mt-1 w-full rounded px-2 py-1 text-[11px] text-muted-foreground hover:bg-accent"
                      onClick={() => saveStaffOrder.mutate({ staffIds: null })}
                    >Reset to groomers, then bathers</button>
                  </div>
                ) : (
                <div>
                <p className="px-2 pb-2 text-[10px] font-bold uppercase tracking-wide text-muted-foreground">Visible staff columns</p>
                <button type="button" className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent" onClick={() => setStaffSelection({ kind: "all" })}>
                  <span className={`flex h-4 w-4 items-center justify-center rounded border ${coversAllStaff(staffSelection, activeStaff) ? "border-primary bg-primary text-primary-foreground" : "border-input"}`}>{coversAllStaff(staffSelection, activeStaff) && <Check className="h-3 w-3" />}</span>
                  All staff
                </button>
                {/* Only worth offering when there is a bathing team to leave
                    out; without one it is the same board as "All staff". */}
                {calendarBathers.length > 0 && (
                  <button type="button" className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent" onClick={() => setStaffSelection(DEFAULT_CALENDAR_STAFF_SELECTION)}>
                    <span className={`flex h-4 w-4 items-center justify-center rounded border ${staffSelection.kind === "groomers" ? "border-primary bg-primary text-primary-foreground" : "border-input"}`}>{staffSelection.kind === "groomers" && <Check className="h-3 w-3" />}</span>
                    Groomers only
                  </button>
                )}
                {calendarGroomers.length > 0 && <p className="px-2 pb-1 pt-3 text-[10px] font-bold uppercase tracking-wide text-violet-700 dark:text-violet-300">Groomers</p>}
                {calendarGroomers.map((member) => {
                  const checked = visibleStaffIds.includes(member.id);
                  return <button key={member.id} type="button" className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent" onClick={() => setStaffSelection(toggleCalendarStaff(staffSelection, activeStaff, member.id))}>
                    <span className={`flex h-4 w-4 items-center justify-center rounded border ${checked ? "border-primary bg-primary text-primary-foreground" : "border-input"}`}>{checked && <Check className="h-3 w-3" />}</span>
                    <span className="h-2 w-2 rounded-full" style={{ background: member.colourHex ?? "#6366f1" }} />{member.name.split(" ")[0]}
                  </button>;
                })}
                {calendarBathers.length > 0 && <p className="px-2 pb-1 pt-3 text-[10px] font-bold uppercase tracking-wide text-blue-700 dark:text-blue-300">Bathing team</p>}
                {calendarBathers.map((member) => {
                  const checked = visibleStaffIds.includes(member.id);
                  return <button key={member.id} type="button" className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent" onClick={() => setStaffSelection(toggleCalendarStaff(staffSelection, activeStaff, member.id))}>
                    <span className={`flex h-4 w-4 items-center justify-center rounded border ${checked ? "border-primary bg-primary text-primary-foreground" : "border-input"}`}>{checked && <Check className="h-3 w-3" />}</span>
                    <span className="h-2 w-2 rounded-full" style={{ background: member.colourHex ?? "#6366f1" }} />{member.name.split(" ")[0]}
                  </button>;
                })}
                {/* Not a staff member, so it sits apart from the two teams.
                    The column still only appears on days that actually have
                    a dog with nobody against them — this hides it on the
                    days it would otherwise show. */}
                <p className="px-2 pb-1 pt-3 text-[10px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-400">Other</p>
                <button
                  type="button"
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent"
                  onClick={() => setShowUnassignedColumn((shown) => !shown)}
                >
                  <span className={`flex h-4 w-4 items-center justify-center rounded border ${showUnassignedColumn ? "border-primary bg-primary text-primary-foreground" : "border-input"}`}>{showUnassignedColumn && <Check className="h-3 w-3" />}</span>
                  <span className="h-2 w-2 rounded-full" style={{ background: "#94a3b8" }} />Unassigned
                </button>
                {/* Daycare dogs are on the board all day and are not being
                    groomed, so they are drawn here rather than filling a
                    groomer's column with work that groomer is not doing.
                    Unticking returns them to whoever is against them. */}
                <button
                  type="button"
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent"
                  onClick={() => setShowDaycareColumn((shown) => !shown)}
                >
                  <span className={`flex h-4 w-4 items-center justify-center rounded border ${showDaycareColumn ? "border-primary bg-primary text-primary-foreground" : "border-input"}`}>{showDaycareColumn && <Check className="h-3 w-3" />}</span>
                  <span className="h-2 w-2 rounded-full" style={{ background: DAYCARE_COLUMN.colourHex ?? "#f59e0b" }} />Daycare
                </button>
                {/* Separate from the checkboxes above: those choose WHICH
                    columns show on this device, this chooses what ORDER
                    they come in and follows the person to any device. */}
                <button
                  type="button"
                  className="mt-2 w-full rounded-md border px-2 py-1.5 text-xs font-medium hover:bg-accent"
                  onClick={() => { setDraftOrder(activeStaff); setArrangingOrder(true); }}
                >Arrange column order…</button>
                </div>
                )}
              </PopoverContent>
            </Popover>
            {/* View toggle */}
            <div className="flex rounded-xl border border-primary/15 bg-card/80 p-1 shadow-sm">
              <button
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${viewMode === "week" ? "bg-primary text-primary-foreground shadow-sm" : "hover:bg-primary/10 hover:text-primary"}`}
                onClick={() => setViewMode("week")}
              >Week</button>
              <button
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${viewMode === "day" ? "bg-primary text-primary-foreground shadow-sm" : "hover:bg-primary/10 hover:text-primary"}`}
                onClick={() => setViewMode("day")}
              >Day</button>
              {/*
                * Andy, 04/11/2026, on why Brooklyn still invoices in
                * MoeGo: "it's too hard to see the dogs' names quickly
                * with the customers there it invoices, so she goes to
                * agenda in moego cause she panics."
                *
                * The day grid is laid out by TIME and by groomer, which
                * is right for running the floor and wrong for finding
                * one dog while its owner waits. This is the same day as
                * a list, in time order, with the name first.
                */}
              <button
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${viewMode === "agenda" ? "bg-primary text-primary-foreground shadow-sm" : "hover:bg-primary/10 hover:text-primary"}`}
                onClick={() => setViewMode("agenda")}
              >Agenda</button>
            </div>
            {/*
              * Andy, 05/11/2026: "a zoom in and out function on mobile
              * which (like Google or Apple calendar works)". Pinch is
              * the gesture and needs no chrome; these are for a mouse,
              * and they are the only way to discover the feature
              * exists. Hidden in agenda view, which has no time axis.
              */}
            {viewMode !== "agenda" && (
              <div className="flex items-center gap-0.5 rounded-[var(--radius-control)] bg-[color-mix(in_oklch,var(--foreground)_6%,var(--muted))] p-0.5" role="group" aria-label="Calendar zoom">
                <button
                  type="button"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-[calc(var(--radius-control)-2px)] text-muted-foreground transition-colors hover:bg-background hover:text-foreground disabled:opacity-40 disabled:hover:bg-transparent"
                  onClick={zoomOut}
                  disabled={!canZoomOut}
                  aria-label="Zoom out"
                  title="Zoom out — or pinch the grid"
                >
                  <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="min-w-[2.75rem] rounded-[calc(var(--radius-control)-2px)] px-1 text-[11px] font-bold tabular-nums text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
                  onClick={resetZoom}
                  aria-label={`Zoom ${Math.round(zoom * 100)} per cent. Reset to 100 per cent`}
                  title="Reset zoom"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  type="button"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-[calc(var(--radius-control)-2px)] text-muted-foreground transition-colors hover:bg-background hover:text-foreground disabled:opacity-40 disabled:hover:bg-transparent"
                  onClick={zoomIn}
                  disabled={!canZoomIn}
                  aria-label="Zoom in"
                  title="Zoom in — or pinch the grid"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}
            <Button
              variant="outline"
              onClick={() => {
                setBlockoutEditing(null);
                setBlockoutDefaultDate(dayDateKey(viewMode !== "week" ? dayDate : weekStart));
                setShowBlockoutDialog(true);
              }}
              size="sm" className="brand-lift gap-1.5 bg-card/80 text-red-600 dark:text-red-400 border-red-200 dark:border-red-900/50 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-700 dark:hover:text-red-300">
              <Ban className="h-4 w-4" /> Block Out
            </Button>
            {/* Beside Block Out and New Appointment because it belongs to
                the same moment: a booking is cancelled here, and the
                waitlist is who else wanted that time. A dialog rather
                than a panel — this page is a fixed-height flex column
                and anything inserted into it fights the calendar. */}
            <Button variant="outline" size="sm" className="brand-lift gap-1.5 bg-card/80"
              onClick={() => setShowWaitlist(true)}>
              <Clock3 className="h-4 w-4" /> Waitlist
              {waitlistClaimCount > 0 && (
                <span className="ml-1 rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground">
                  {waitlistClaimCount}
                </span>
              )}
            </Button>
            {/* Lauren, 09/11/2026, with the diary on Friday 13 November:
                "Is there a way to text this days clients to let them
                know we are closing at 12:30pm early that day... or do I
                need to do it manually to each one?" And: "would be
                handy - I had to do this when we had the cyclone.. bulk
                text for random days."

                She could already, from Messages — booked_between with
                one day in both boxes. Four steps away from the day she
                was standing on is the same as not having it, which is
                why she was asking whether to text 24 people by hand.

                Beside Block Out and Waitlist because it belongs to the
                same moment: something has changed about THIS day and
                the people booked on it need to know. */}
            {mayMassText && (() => {
              const range = calendarTextRange({
                viewMode,
                dayKey: dayDateKey(dayDate),
                weekStartKey: dayDateKey(weekStart),
              });
              return (
                <MassTextDialog
                  defaultRange={range}
                  triggerLabel={calendarTextLabel(viewMode)}
                  triggerIcon={<Megaphone className="h-4 w-4" />}
                  triggerClassName="brand-lift gap-1.5 bg-card/80"
                />
              );
            })()}
            {/* Lauren, 06/11/2026: "if someone rang up and asks when's
                your next available booking... I have no fucking idea off
                the top of my head unless I go through manually and
                check."

                Here, next to New Appointment, rather than inside it. The
                same search has existed for a while as a button within
                that dialog, which means starting a booking and picking a
                client and a dog before seeing a date — not something
                anyone does with a client on the phone. Picking a slot
                here opens the booking dialog on it, so the answer can
                still become a booking in one more press. */}
            <NextAvailablePanel
              viewingDate={dayDateKey(viewMode === "week" ? weekStart : dayDate)}
              onPick={(date, time, staffId) => {
                /* The groomer too when only one is free then, so the
                   booking lands where the panel said (03/12/2026). */
                setNewAppt(p => ({ ...p, scheduledStart: joinLocalDateTime(date, time), ...(staffId ? { staffId: String(staffId) } : {}) }));
                setShowNewAppt(true);
              }}
            />
            {/* Andy, 06/11/2026: a walk-in nail clip or quick bath, "as
                these appts are usually done in 10-15 mins". Beside New
                Appointment because it is the same moment — somebody has
                walked in with a dog — and because the full booking
                dialog is far too much form for a ten-minute job. */}
            <QuickAppointmentDialog onCreated={() => refetch()} />
            <Button onClick={() => setShowNewAppt(true)} size="sm" className="gap-1.5">
              <Plus className="h-4 w-4" /> New Appointment
            </Button>
          </div>
        </div>

        {/* How the day divides, as a number.

            Andy, 29/10/2026: "Show the total number of dogs for the
            morning and afternoon sessions as a noticeable number."
            Day view only — the split is a property of one day, and a
            week's worth summed together would answer nothing.

            It reads the same rule that positions the red line below,
            so the figure and the line cannot disagree. */}
        {viewMode !== "week" && <SessionDogCounts rows={dayViewAppts} />}

        {/* Calendar, with the persistent left rail beside it.
            The month only existed inside a popover, so picking a date meant
            open-choose-close, and there was no way to see next week's shape
            while looking at today. The rail is lg-and-up; on a phone the
            toolbar's date picker stays the way in. */}
        {/* flex-1 and min-h-0 for EVERY view, week included.

            Week view used to leave flex-1 off. The page column above has a
            fixed height (lg:h-[calc(100dvh-6.5rem)]), so somebody has to
            absorb a week that is taller than the screen — and with
            `flex: 0 1 auto` and a content-sized basis, this row would not.
            Flex took the space out of the TOOLBAR instead, squeezing it to
            59px when its two rows need about 100, so the search and filter
            row spilled out of its own box and landed on top of the mini
            calendar. The grid overflowed the bottom the same way and drew
            over the Unassigned panel.

            Both symptoms were one missing flex-1. */}
        <div className="flex min-h-0 flex-1 gap-4">
          <CalendarSidebar
            selected={viewMode !== "week" ? dayDate : weekStart}
            onSelectDate={(d) => {
              // Move BOTH. Setting only the one the current view reads left
              // the other stale, so a quick jump moved the grid and then
              // switching day/week put you back where you started.
              // jumpToAppointment already does this; the rail did not.
              setDayDate(d);
              setWeekStart(getWeekStart(d));
            }}
            summary={sidebarSummary}
            summaryLabel={viewMode !== "week" ? fmtDateShort(dayDate) : `Week of ${weekLabel}`}
            capacityByDate={capacityByDate}
          />
          <div className="flex min-h-0 flex-1 flex-col">
            {viewMode === "week" ? renderWeekView() : viewMode === "agenda" ? renderAgendaView() : renderDayView()}
          </div>
        </div>

        {/* Unassigned row */}
        {(() => {
          const unassigned = (viewMode === "week" ? filteredAppts : dayViewAppts).filter(a => !a.staffId);
          if (!unassigned.length) return null;
          return (
          <div className="bg-card rounded-xl border p-4">
            <h3 className="text-xs font-semibold mb-3 text-muted-foreground uppercase tracking-wide">
              Unassigned ({unassigned.length})
            </h3>
            <div className="flex flex-wrap gap-2">
              {unassigned.map(appt => {
                /*
                 * One chip per dog, named after that dog. This strip does not
                 * collapse either: Benji Graham sat here while his sister
                 * Sweety was already Stephanie's and both read "Benji & Sweety
                 * Graham", and a pair of loose siblings gave two chips with
                 * one name between them.
                 *
                 * The count stays, because it is the reason to put this dog
                 * with the same groomer as the rest of its booking.
                 */
                const chipBookingPets = [appt, ...getSiblings(appt as Appt)];
                const sharedAppointmentLabel = formatSharedAppointmentName({
                  petNames: [appt.petName],
                  surname: appt.clientLastName,
                });
                // A cancelled dog used to look exactly like a live one here,
                // so the slot read as still needing somebody. It is marked the
                // same way the cards are — faded, dashed spine, the same
                // neutral badge — because cancelled bookings are meant to
                // recede, not shout. In week view the chip also carried a time
                // and no day, so a week of these could not be read at all.
                const cancelled = isCancelledAppointment(appt);
                return (
                  <div
                    key={appt.id}
                    className={`rounded-lg px-2.5 py-1.5 text-xs cursor-pointer transition-colors ${cancelled
                      ? "bg-muted/50 opacity-60 hover:opacity-100 hover:bg-muted/70"
                      : "bg-muted hover:bg-muted/80"}`}
                    style={cancelled ? { borderLeft: "4px dashed #cbd5e1" } : undefined}
                    onClick={() => openEdit(appt as Appt)}
                  >
                    {cancelled && <span className="mr-1.5 inline-flex rounded-sm border border-border bg-card/70 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Cancelled</span>}
                    <span className={`font-medium ${cancelled ? "line-through text-muted-foreground" : ""}`}>{sharedAppointmentLabel}</span>
                    <span className="text-muted-foreground ml-1">
                      · {appt.clientFirstName} {appt.clientLastName}
                      · {viewMode === "week" ? `${fmtDateShort(new Date(appt.scheduledStart))}, ` : ""}{fmtTime(new Date(appt.scheduledStart))}
                      {chipBookingPets.length > 1 ? ` · ${formatFamilyBookingCount({ onThisCard: 1, inBooking: chipBookingPets.length })}` : ""}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
          );
        })()}
      </div>

      {/* ── New Appointment Dialog ── */}
      {/* A client's appointments, opened from the calendar search. Upcoming
          first because that is the question being asked ("when are they next
          in?"); history collapses because it rarely is. */}
      <Dialog open={!!apptListClient} onOpenChange={(v) => { if (!v) { setApptListClient(null); setShowPastAppts(false); } }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CalendarDays className="h-5 w-5 text-primary" />
              {apptListClient?.name}
            </DialogTitle>
          </DialogHeader>

          {isClientApptsFetching ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Loading appointments…</p>
          ) : (
            <div className="max-h-[60vh] space-y-4 overflow-y-auto">
              <section>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Upcoming ({clientApptSplit.upcoming.length})
                </h4>
                {clientApptSplit.upcoming.length === 0 ? (
                  <p className="rounded-lg border border-dashed px-3 py-4 text-center text-sm text-muted-foreground">
                    Nothing booked. Use New Appointment to book them in.
                  </p>
                ) : (
                  <ul className="space-y-1">
                    {clientApptSplit.upcoming.map((a) => (
                      <li key={a.id}>
                        <button
                          type="button"
                          className="flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left text-sm transition-colors hover:bg-accent"
                          onClick={() => { setApptListClient(null); jumpToAppointment(a.scheduledStart); }}
                        >
                          <span className="min-w-0">
                            <span className="block truncate font-medium">{a.petName ?? "Unnamed pet"}</span>
                            <span className="block truncate text-xs text-muted-foreground">
                              {SERVICE_LABELS[a.serviceType] ?? a.serviceType}
                              {a.staffName ? ` · ${a.staffName}` : ""}
                            </span>
                          </span>
                          <span className="shrink-0 whitespace-nowrap text-right text-xs text-muted-foreground">
                            {formatAestDate(a.scheduledStart)}
                            <br />
                            {new Date(a.scheduledStart).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: getActiveTimeZone() })}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {clientApptSplit.past.length > 0 && (
                <section>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between rounded-lg bg-muted/50 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground transition-colors hover:bg-muted"
                    onClick={() => setShowPastAppts((open) => !open)}
                    aria-expanded={showPastAppts}
                  >
                    <span className="flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5" />
                      Previous appointments ({clientApptSplit.past.length})
                    </span>
                    {showPastAppts ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </button>
                  {showPastAppts && (
                    <ul className="mt-1 space-y-1">
                      {clientApptSplit.past.map((a) => (
                        <li key={a.id}>
                          <button
                            type="button"
                            className="flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left text-sm transition-colors hover:bg-accent"
                            onClick={() => { setApptListClient(null); jumpToAppointment(a.scheduledStart); }}
                          >
                            <span className="min-w-0">
                              <span className="block truncate font-medium">{a.petName ?? "Unnamed pet"}</span>
                              <span className="block truncate text-xs text-muted-foreground">
                                {SERVICE_LABELS[a.serviceType] ?? a.serviceType}
                                {["cancelled", "no_show"].includes((a.status ?? "").toLowerCase()) ? ` · ${a.status}` : ""}
                              </span>
                            </span>
                            <span className="shrink-0 whitespace-nowrap text-right text-xs text-muted-foreground">
                              {formatAestDate(a.scheduledStart)}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setApptListClient(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showWaitlist} onOpenChange={setShowWaitlist}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Waitlist</DialogTitle>
          </DialogHeader>
          <WaitlistPanel />
        </DialogContent>
      </Dialog>

      <Dialog open={showNewAppt} onOpenChange={(v) => { setShowNewAppt(v); if (!v) { setClientSearch(""); setAddingClient(false); setNewAppt({ clientId: "", petIds: [], staffId: "", staffByPetId: {}, serviceType: "classic_groom", scheduledStart: "", scheduledEnd: "", notes: "", price: "", alreadyArranged: false, priceByPetId: {}, addOnsByPetId: {}, collectByTime: "" }); setRepeatForm({ enabled: false, frequencyWeeks: "6", endKind: "ongoing", sessions: "6", untilDate: "" }); } }}>
        <DialogContent className="max-w-md sheet-grouped">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CalendarDays className="h-5 w-5 text-primary" /> New Appointment
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {/* Above the pickers, same reasoning as the client page: the
                thing that should stop a booking cannot sit below the thing
                that completes it. */}
            <BookingWarnings
              client={
                newApptClientOption
                  ? {
                      name: `${newApptClientOption.firstName ?? ""} ${newApptClientOption.lastName ?? ""}`.trim(),
                      status: newApptClientOption.clientStatus,
                    }
                  : null
              }
              pets={newApptWarningPets}
            />
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5 col-span-2">
                <Label>Client *</Label>
                <Popover open={clientSearchOpen} onOpenChange={setClientSearchOpen}>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      className="w-full flex items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm hover:bg-accent/30 transition-colors"
                    >
                      {(() => {
                        const sel = clientSearchOptions.find((c: typeof clientSearchOptions[0]) => String(c.clientId) === newAppt.clientId);
                        if (sel) return `${sel.firstName ?? ''} ${sel.lastName ?? ''}`.trim();
                        // A client added from this dialog a moment ago is
                        // not in the search results yet.
                        if (justAddedClient && String(justAddedClient.clientId) === newAppt.clientId) {
                          return `${justAddedClient.firstName} ${justAddedClient.lastName}`.trim();
                        }
                        if (newAppt.clientId) return `Client #${newAppt.clientId}`;
                        return <span className="text-muted-foreground">Search by name, pet or phone…</span>;
                      })()}
                      <Search className="h-3.5 w-3.5 text-muted-foreground ml-2 shrink-0" />
                    </button>
                  </PopoverTrigger>
                  {/* portal={false}: this popover lives inside the New Appointment
                      Dialog, whose scroll lock cancels wheel events outside its own
                      subtree - a portalled list here cannot be scrolled with the mouse. */}
                  <PopoverContent portal={false} className="w-full max-w-[calc(100vw-2rem)] p-0" align="start" style={{ width: "var(--radix-popover-trigger-width, 360px)" }}>
                    <div className="p-2 border-b">
                      <div className="relative">
                        <Input
                          autoFocus
                          placeholder="Name, pet name or phone…"
                          value={clientSearch}
                          onChange={e => setClientSearch(e.target.value)}
                          /* No spelling correction. Lauren, 24/11/2026, had
                             to click a client twice: the Mac offered
                             "McLucas" for "mclucas", applied it when the
                             click took focus off the box, the changed text
                             started a new search, and the row she was
                             clicking vanished under the pointer. */
                          autoCorrect="off"
                          autoCapitalize="off"
                          autoComplete="off"
                          spellCheck={false}
                          className="h-8 pr-9 text-sm"
                        />
                        {clientSearch && (
                          <button
                            type="button"
                            className="absolute right-1 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            onClick={() => setClientSearch("")}
                            aria-label="Clear customer search"
                            title="Clear search"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                    {/* Andy, 13/10: "Need a 'New Client' button featured when
                        booking a new appointment." Above the results, as MoeGo
                        has it — the moment you discover somebody is new is
                        while you are looking at an empty result list. */}
                    {addingClient ? (
                      <NewClientQuickAdd
                        onCancel={() => setAddingClient(false)}
                        onCreated={({ clientId, firstName, lastName, petIds }) => {
                          setAddingClient(false);
                          setClientSearch("");
                          // Remember the name. The picker's options come
                          // from a SEARCH query and a client created a
                          // second ago is not in those results, so the
                          // trigger used to read "Client #420002".
                          setJustAddedClient({ clientId, firstName, lastName });
                          setNewAppt(p => ({
                            ...p,
                            clientId: String(clientId),
                            // Every dog is selected, because somebody who
                            // just entered two of them is booking two.
                            petIds: petIds.map(String),
                            priceByPetId: {},
                            addOnsByPetId: {},
                          }));
                        }}
                      />
                    ) : (
                    <>
                    <button
                      type="button"
                      className="flex w-full items-center gap-2 border-b px-3 py-2 text-left text-xs font-semibold text-primary hover:bg-muted"
                      onClick={() => setAddingClient(true)}
                    >
                      <Plus className="h-3.5 w-3.5" /> New client
                    </button>
                    <div
                      className="max-h-[min(52dvh,20rem)] overflow-y-auto overscroll-contain touch-pan-y pb-2 [-webkit-overflow-scrolling:touch]"
                      style={{ WebkitOverflowScrolling: "touch" }}
                      role="listbox"
                      aria-label="Matching clients"
                      data-testid="mobile-client-search-results"
                    >
                      {clientSearch.length < 1 ? (
                        <p className="text-xs text-muted-foreground text-center py-4" aria-live="polite">Type a name, pet name or phone number</p>
                      ) : isClientSearchFetching && clientSearchOptions.length === 0 ? (
                        /* Only when there is nothing to show yet. While a
                           search refreshes, the last results stay on screen,
                           so a row cannot disappear mid-click. */
                        <p className="text-xs text-muted-foreground text-center py-4" aria-live="polite">Searching clients…</p>
                      ) : isClientSearchError ? (
                        <p className="text-xs text-destructive text-center py-4" role="alert">Client search is temporarily unavailable. Please try again.</p>
                      ) : clientSearchOptions.length === 0 ? (
                        <p className="text-xs text-muted-foreground text-center py-4" aria-live="polite">No clients found</p>
                      ) : (
                        clientSearchOptions.map((c: typeof clientSearchOptions[0]) => (
                          <button
                            key={c.clientId}
                            type="button"
                            role="option"
                            className="w-full text-left px-3 py-2 text-sm hover:bg-accent transition-colors"
                            /* Chosen as the button goes DOWN, before the
                               search box loses focus, so nothing the blur
                               sets off (a spelling fix, a refreshed search)
                               can move the row first. preventDefault keeps
                               focus in the box. onClick stays for the
                               keyboard, where Enter fires a click only. */
                            onMouseDown={(e) => {
                              if (e.button !== 0) return;
                              e.preventDefault();
                              setNewAppt(p => ({ ...p, clientId: String(c.clientId), petIds: [], staffByPetId: {} }));
                              setClientSearchOpen(false);
                            }}
                            onClick={() => {
                              setNewAppt(p => p.clientId === String(c.clientId) ? p : ({ ...p, clientId: String(c.clientId), petIds: [], staffByPetId: {} }));
                              setClientSearchOpen(false);
                            }}
                          >
                            <div className="flex items-center justify-between">
                              <span className="flex items-center gap-1.5 font-medium">
                                {c.firstName} {c.lastName}
                                {/* VIP on every member (Andy, 12/11/2026). */}
                                {c.clientIsVip && <VipMark />}
                              </span>
                              {c.phone && <span className="text-xs text-muted-foreground">{c.phone}</span>}
                            </div>
                            {c.pets.length > 0 && (
                              <div className="flex flex-wrap gap-1 mt-0.5">
                                {c.pets.map((p: typeof c.pets[0]) => (
                                  <span key={p.petId} className="inline-flex items-center gap-1 text-[11px] bg-primary/10 text-primary rounded px-1.5 py-0.5">
                                    {p.petName}{p.petBreed ? ` · ${p.petBreed}` : ""}
                                    {p.petIsVip && <VipMark className="scale-75" />}
                                  </span>
                                ))}
                              </div>
                            )}
                          </button>
                        ))
                      )}
                    </div>
                    </>
                    )}
                  </PopoverContent>
                </Popover>
              </div>
              <div className="space-y-1.5 col-span-2">
                <Label>Pets * <span className="text-xs text-muted-foreground font-normal">(select one or more)</span></Label>
                {newAppt.clientId && clientMembershipSummary.data && clientMembershipSummary.data.suspendedPetIds.length > 0 && (
                  <p className="text-xs font-medium text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 rounded-lg p-2">A membership needs attention before it can cover a booking.</p>
                )}
                {!newAppt.clientId ? (
                  <p className="text-xs text-muted-foreground py-2">Select a client first</p>
                ) : selectedClientPets.isLoading ? (
                  <p className="text-xs text-muted-foreground py-2">Loading pets…</p>
                ) : (selectedClientPets.data?.length ?? 0) === 0 ? (
                  <p className="text-xs text-muted-foreground py-2">No pets found for this client</p>
                ) : (
                  <>
                  <div className="flex flex-wrap gap-2">
                    {selectedClientPets.data?.map(pet => {
                      const selected = newAppt.petIds.includes(String(pet.id));
                      // Still listed, never bookable. Removing a dog that
                      // has died reads as a mistake to whoever is looking
                      // for it; striking it through says what happened.
                      const passedAway = petHasPassedAway(pet);
                      return (
                        <button
                          key={pet.id}
                          type="button"
                          aria-disabled={passedAway}
                          title={passedAway ? PET_CANNOT_BE_SELECTED : undefined}
                          onClick={() => passedAway
                            ? toast.error(PET_CANNOT_BE_SELECTED, {
                                description: `${pet.name} has been recorded as passed away.`,
                              })
                            : setNewAppt(prev => {
                            // Drop the dog's groomer when it is deselected:
                            // a stale entry would otherwise travel with the
                            // booking for a dog nobody is bringing.
                            const nextStaff = { ...prev.staffByPetId };
                            if (selected) delete nextStaff[String(pet.id)];
                            return {
                              ...prev,
                              staffByPetId: nextStaff,
                              petIds: selected
                                ? prev.petIds.filter(id => id !== String(pet.id))
                                : [...prev.petIds, String(pet.id)],
                            };
                          })}
                          className={[
                            "min-h-9 px-3.5 py-1.5 rounded-full text-sm border transition-colors",
                            passedAway
                              // Not dashed: dashed means "tap me". This is
                              // solid, still, and the colour of the
                              // memorial badge on the client page.
                              ? "cursor-not-allowed border-amber-300 bg-amber-50/70 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-300"
                              : selected
                                ? "bg-primary text-primary-foreground border-primary font-medium"
                                // Dashed and muted, so an unchosen dog looks
                                // like something waiting to be tapped rather
                                // than a label stating a fact.
                                : "border-dashed bg-background text-muted-foreground border-muted-foreground/40 hover:border-primary hover:text-primary",
                          ].join(" ")}
                        >
                          <span className={passedAway ? "line-through decoration-amber-700/60" : undefined}>
                            {pet.name}{pet.breed ? ` (${pet.breed})` : ""}
                          </span>
                          {/* On a plan — a profile fact, not "this booking is covered"; the coverage panel below says that. */}
                          {pet.isVip && !passedAway && <VipMark className="ml-1.5" />}
                          {passedAway
                            ? <AngelWings className="ml-1.5 inline-block h-3.5 w-3.5 align-[-2px]" />
                            : <span className="ml-1.5 opacity-70">{selected ? "✓" : "+"}</span>}
                        </button>
                      );
                    })}
                  </div>
                  {familyBookingCompanions.length > 0 && <div className="mt-3 rounded-lg border border-violet-200 dark:border-violet-900/50 bg-violet-50/70 dark:bg-violet-950/70 p-3"><p className="text-sm font-semibold text-violet-950">Include linked family dogs?</p><p className="mt-0.5 text-xs text-violet-800 dark:text-violet-300">These dogs are remembered as family-linked. Select any that should share this appointment.</p><div className="mt-2 flex flex-wrap gap-2">{familyBookingCompanions.map(pet => <Button key={pet.id} type="button" size="sm" variant="outline" className="border-violet-300 dark:border-violet-800 bg-card text-violet-900 dark:text-violet-200 hover:bg-violet-100 dark:hover:bg-violet-950/50" onClick={() => setNewAppt(prev => ({ ...prev, petIds: [...prev.petIds, String(pet.id)] }))}>+ {pet.name}</Button>)}</div></div>}
                  {membershipCoverage.isFetching ? <p className="mt-3 text-xs text-muted-foreground">Checking membership coverage…</p> : membershipCoverage.data?.fullyCovered ? <div className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-emerald-950"><div><div className="flex flex-wrap items-center gap-2"><Badge className="bg-emerald-600 text-white">Weekly membership active</Badge>{membershipCoverage.data.memberships.map(membership => <span key={membership.id} className="text-xs font-medium">{membership.name} · {membership.tier}</span>)}</div><p className="mt-1 text-xs text-emerald-800 dark:text-emerald-300">Every selected dog is covered for this service. Appointment price is $0.00 because payment is managed through the weekly membership.</p></div></div> : membershipCoverage.data && membershipCoverage.data.coveredPetIds.length > 0 ? <div className="mt-3 rounded-lg border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/40 p-3 text-amber-950"><Badge variant="outline" className="border-amber-300 dark:border-amber-800 bg-card text-amber-800 dark:text-amber-300">Partial membership coverage</Badge><p className="mt-1 text-xs text-amber-800 dark:text-amber-300">Only some selected dogs are covered for this service, so the appointment price remains available for review.</p></div> : null}
                  </>
                )}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>{newAppt.petIds.length > 1 ? "Groomer (all dogs)" : "Groomer"}</Label>
                <Select value={newAppt.staffId} onValueChange={v => setNewAppt(p => ({ ...p, staffId: v }))}>
                  <SelectTrigger><SelectValue placeholder="Assign groomer" /></SelectTrigger>
                  <SelectContent>
                    {activeStaff.map(s => <SelectItem key={s.id} value={String(s.id)}>{s.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Service</Label>
                <Select value={newAppt.serviceType} onValueChange={v => setNewAppt(p => ({ ...p, serviceType: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(SERVICE_LABELS).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {/* One groomer per dog. Only once there is more than one dog —
                a single-dog booking has nothing to split, and the salon
                usually puts the whole family with one person anyway, so this
                stays out of the way until it is wanted. */}
            {newAppt.petIds.length > 1 && (
              <div className="sheet-group rounded-lg border bg-muted/30 p-3">
                <button
                  type="button"
                  onClick={() => setSplitGroomers(v => !v)}
                  className="flex w-full items-center justify-between gap-2 text-left"
                >
                  <span className="text-sm font-medium">
                    Different groomer per dog
                    {splitGroomerCount > 0 && (
                      <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                        · {splitGroomerCount} set
                      </span>
                    )}
                  </span>
                  {splitGroomers ? <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />}
                </button>
                {splitGroomers && (
                  <div className="mt-3 space-y-2">
                    {newAppt.petIds.map(petId => {
                      const pet = selectedClientPets.data?.find(candidate => String(candidate.id) === petId);
                      return (
                        <div key={petId} className="flex items-center gap-2">
                          <span className="w-28 shrink-0 truncate text-sm font-medium">{pet?.name ?? `Pet ${petId}`}</span>
                          <Select
                            value={newAppt.staffByPetId[petId] ?? ""}
                            onValueChange={v => setNewAppt(prev => ({
                              ...prev,
                              staffByPetId: v === "__same"
                                ? Object.fromEntries(Object.entries(prev.staffByPetId).filter(([key]) => key !== petId))
                                : { ...prev.staffByPetId, [petId]: v },
                            }))}
                          >
                            <SelectTrigger className="h-9">
                              <SelectValue placeholder={newAppt.staffId ? `Same as booking` : "Assign groomer"} />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="__same">Same as booking</SelectItem>
                              {activeStaff.map(member => <SelectItem key={member.id} value={String(member.id)}>{member.name}</SelectItem>)}
                            </SelectContent>
                          </Select>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
            {/* One service per dog, the same way. Lauren, 18/11/2026: one
                styled, one classic, one bath, in one household. */}
            {newAppt.petIds.length > 1 && (
              <div className="sheet-group rounded-lg border bg-muted/30 p-3">
                <button
                  type="button"
                  onClick={() => setSplitServices(v => !v)}
                  aria-expanded={splitServices}
                  className="flex w-full items-center justify-between gap-2 text-left"
                >
                  <span className="text-sm font-medium">
                    Different service per dog
                    {splitServiceCount > 0 && (
                      <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                        · {splitServiceCount} set
                      </span>
                    )}
                  </span>
                  {splitServices ? <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />}
                </button>
                {splitServices && (
                  <div className="mt-3 space-y-2">
                    {newAppt.petIds.map(petId => {
                      const pet = selectedClientPets.data?.find(candidate => String(candidate.id) === petId);
                      return (
                        <div key={petId} className="flex items-center gap-2">
                          <span className="w-28 shrink-0 truncate text-sm font-medium">{pet?.name ?? `Pet ${petId}`}</span>
                          <Select
                            value={perPetServices?.[petId] ?? "__same"}
                            onValueChange={v => setServiceByPetId(prev => v === "__same"
                              ? Object.fromEntries(Object.entries(prev).filter(([key]) => key !== petId))
                              : { ...prev, [petId]: v })}
                          >
                            <SelectTrigger className="h-9" aria-label={`Service for ${pet?.name ?? `pet ${petId}`}`}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="__same">Same as booking ({SERVICE_LABELS[newAppt.serviceType] ?? newAppt.serviceType})</SelectItem>
                              {Object.entries(SERVICE_LABELS)
                                .filter(([value]) => value !== newAppt.serviceType)
                                .map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                            </SelectContent>
                          </Select>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
            {/* A date and a half-hour slot, rather than one datetime-local
                whose time half is a spinner you scroll to the minute.
                Lauren, booking all day: "the time clock is set to time
                slots - not having to scroll to a time... at least make it
                half hour blocks." The end time still follows automatically
                from the dogs' size, so this is usually the only field
                touched. */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Date *</Label>
                <DateField value={splitLocalDateTime(newAppt.scheduledStart).date}
                  onChange={next => setNewAppt(p => ({
                    ...p,
                    scheduledStart: joinLocalDateTime(next, splitLocalDateTime(p.scheduledStart).time || "09:00"),
                  }))} />
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label>Start time *</Label>
                  {/* Andy, 30/10/2026: smart scheduling, like MoeGo. It
                      searches forward from the chosen date — or today —
                      for the first slot every groomer on this booking is
                      free for AND has clips left on. */}
                  <button
                    type="button"
                    data-testid="next-available"
                    onClick={findNextSlot}
                    disabled={findingSlot || bookingDurationMinutes <= 0}
                    className="flex items-center gap-1 rounded-md border border-primary/30 bg-primary/5 px-2 py-0.5 text-[11px] font-semibold text-primary transition-colors hover:bg-primary/10 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Search className="h-3 w-3" />
                    {findingSlot ? "Looking…" : "Next available"}
                  </button>
                </div>
                <Select
                  value={splitLocalDateTime(newAppt.scheduledStart).time}
                  onValueChange={v => setNewAppt(p => {
                    const { date } = splitLocalDateTime(p.scheduledStart);
                    // Picking a time before a date is a reasonable order to
                    // work in; default to today rather than dropping it.
                    const day = date || new Date().toLocaleDateString("en-CA", { timeZone: getActiveTimeZone() });
                    return { ...p, scheduledStart: joinLocalDateTime(day, v) };
                  })}
                >
                  <SelectTrigger><SelectValue placeholder="Pick a time" /></SelectTrigger>
                  <SelectContent>
                    {timeSlotsWithAvailability.map(slot => (
                      // Busy slots stay selectable. The salon squeezes dogs
                      // in for real reasons and a dropdown that hid them
                      // would just send staff back to guessing — this says
                      // what is there and lets them decide.
                      <SelectItem key={slot.value} value={slot.value}>
                        <span className="flex w-full items-center justify-between gap-3">
                          <span>{slot.label}</span>
                          {/* Leave is a problem and reads as one. Other dogs
                              are just context: overlapping is how the salon
                              runs, so a count informs without crying wolf. */}
                          {blockingClashes(slot.clashes).length > 0 ? (
                            <span className="truncate text-[11px] text-amber-600 dark:text-amber-500">
                              {blockingClashes(slot.clashes).map(c => c.label).join(", ")}
                            </span>
                          ) : concurrentDogs(slot.clashes) > 0 ? (
                            <span className="truncate text-[11px] text-muted-foreground">
                              {concurrentDogs(slot.clashes)} dog{concurrentDogs(slot.clashes) === 1 ? "" : "s"} on
                            </span>
                          ) : null}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {nextSlotNote && (
                  <p data-testid="next-available-note" className="text-[11px] text-amber-700 dark:text-amber-400">{nextSlotNote}</p>
                )}

                {/* The half the grid cannot show. A groomer at eight of
                    eight clips has no room at 2pm however empty 2pm looks. */}
                {bookingDayCapacity?.mine && (
                  <p
                    data-testid="booking-day-capacity"
                    className={`text-[11px] ${bookingDayCapacity.mine.remaining === 0 ? "font-medium text-amber-700 dark:text-amber-400" : "text-muted-foreground"}`}
                  >
                    {bookingDayCapacity.mine.name}: {bookingDayCapacity.mine.booked} of {bookingDayCapacity.mine.capacity} clips that day
                    {bookingDayCapacity.mine.remaining === 0
                      ? bookingDayCapacity.mine.over > 0 ? ` — ${bookingDayCapacity.mine.over} over` : " — full"
                      : ` · ${bookingDayCapacity.mine.remaining} left`}
                  </p>
                )}
              </div>
            </div>
            <div className="space-y-1.5">
              <div>
                {/* fallbackDate, so the day is already there and only a time
                    has to be typed. Five of eight service types get no
                    suggested duration, and for those both halves were blank
                    and the picker opened on today — a January booking meant
                    paging forward three months to re-enter a date that was
                    never going to differ from the start.

                    Two columns, under Date and Start time above (Andy,
                    24/11/2026: start and end "in line with each other"). */}
                <DateTimeField
                  aria-label="Ends"
                  columns={{ dateLabel: "End date", timeLabel: "End time" }}
                  value={newAppt.scheduledEnd}
                  fallbackDate={newAppt.scheduledStart.slice(0, 10)}
                  onChange={next => setNewAppt(p => ({ ...p, scheduledEnd: next }))}
                />
                <p className="text-[11px] text-muted-foreground">
                  {(newAppt.petIds.length > 0
                    ? newAppt.petIds.every(petId => AUTO_DURATION_SERVICES.has(serviceOfPet(petId)))
                    : AUTO_DURATION_SERVICES.has(newAppt.serviceType))
                    ? "Suggested from the dogs' size — change it for a known-quick or a difficult groom."
                    /* Honest for the other five. Claiming a suggestion that
                       never comes is what made the empty field puzzling as
                       well as tedious. */
                    : "No suggested length for this service — set the finish time."}
                </p>
              </div>
            </div>
            {blockingClashes(bookingClashes).length > 0 && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                <p className="font-medium">{unavailableWarning(bookingClashes, bookingGroomerName)}</p>
                <p className="mt-0.5 opacity-80">You can still book it — you'll be asked to confirm.</p>
              </div>
            )}
            {(() => {
              if (!newAppt.scheduledStart) return null;
              const d = new Date(newAppt.scheduledStart);
              // Convert to AEST day-of-week: 0=Sun,1=Mon,6=Sat
              const aestDate = new Date(d.getTime() + 10 * 60 * 60 * 1000);
              const dow = aestDate.getUTCDay();
              if (dow === 0 || dow === 1 || dow === 6) {
                const dayName = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][dow];
                return (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-3">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                    <div>
                      <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">This date falls on a {dayName}</p>
                      <p className="mt-0.5 text-xs text-amber-800 dark:text-amber-300">The salon is closed Saturday, Sunday &amp; Monday. Please confirm this date is correct before saving.</p>
                    </div>
                  </div>
                );
              }
              return null;
            })()}
            {membershipCoverage.data?.fullyCovered && (
              <p className="text-xs text-emerald-700 dark:text-emerald-300">
                Set to $0.00 because the selected dogs are covered by active weekly memberships.
              </p>
            )}
            {/*
              * Above the pricing panel, not below it.
              *
              * Lauren, 03/11/2026: "I don't know how to make it repeat."
              * It was there and it worked - she simply never got to it. The
              * per-dog pricing panel grows with every dog on the booking, and
              * measured on a two-dog family this control sat 972px down an
              * 1155px dialog: you had to scroll past prices and extras to
              * find out a booking could repeat at all.
              *
              * It belongs with the scheduling anyway. Whether this is one
              * visit or twelve is a question about WHEN, and it is decided
              * before anybody thinks about what to charge.
              */}
            {/* Payment: on the day or from store credit (Andy, 01/12/2026).
                Front desk only, like the credit itself. */}
            {canHandleMoney && newAppt.clientId && (newClientCredit > 0 || payByCredit) && (
              <div className="sheet-group rounded-lg border p-3 space-y-1.5 bg-muted/20" data-testid="new-appt-payment">
                <Label>Payment</Label>
                <Select value={payByCredit ? "credit" : "day"} onValueChange={v => setPayByCredit(v === "credit")}>
                  <SelectTrigger aria-label="Payment"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="day">Pay on the day</SelectItem>
                    <SelectItem value="credit">Store credit (${newClientCredit.toFixed(2)} available)</SelectItem>
                  </SelectContent>
                </Select>
                {payByCredit && (
                  <p className="text-xs text-muted-foreground">
                    Each visit{repeatForm.enabled ? " in the series" : ""} is paid from the client's store credit when it is marked complete.
                  </p>
                )}
              </div>
            )}
            {newAppt.petIds.length >= 1 && (
              <div className="sheet-group rounded-lg border p-3 space-y-3 bg-muted/20">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={repeatForm.enabled}
                    onChange={e => setRepeatForm(f => ({ ...f, enabled: e.target.checked }))}
                    className="h-4 w-4 accent-primary"
                  />
                  <span className="text-sm font-medium">Repeat this booking</span>
                </label>
                {repeatForm.enabled && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label>Every</Label>
                      <Select value={repeatForm.frequencyWeeks} onValueChange={v => setRepeatForm(f => ({ ...f, frequencyWeeks: v }))}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {[1, 2, 3, 4, 5, 6, 7, 8, 10, 12].map(w => (
                            <SelectItem key={w} value={String(w)}>{w === 1 ? "1 week" : `${w} weeks`}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    {/* Andy, 10/11/2026: "Don't add mandatory end date -
                        choose option for 'no end date' 'after xx weeks' or
                        'choose end date'." The same three the edit dialog
                        has always had, through the same shared rule. It
                        opens on Ongoing, so the common case needs nothing
                        typed — which was the complaint. */}
                    <div className="space-y-1.5">
                      <Label>Ends</Label>
                      <Select
                        value={repeatForm.endKind}
                        onValueChange={v => setRepeatForm(f => ({ ...f, endKind: v as RecurrenceEnd["kind"] }))}
                      >
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="ongoing">No end date</SelectItem>
                          <SelectItem value="count">After a number of bookings</SelectItem>
                          <SelectItem value="date">On a date</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    {repeatForm.endKind === "count" && (
                      <div className="space-y-1.5">
                        <Label htmlFor="repeat-new-sessions">How many</Label>
                        <Input
                          id="repeat-new-sessions"
                          type="number" min={1} max={60} inputMode="numeric"
                          value={repeatForm.sessions}
                          /* Whole numbers only, capped where the server
                             caps — the edit dialog does the same, for the
                             same reason: "2.5" enabled the button and then
                             failed on the server's zod. */
                          onChange={e => setRepeatForm(f => ({
                            ...f,
                            sessions: e.target.value.replace(/[^0-9]/g, "").slice(0, 2),
                          }))}
                        />
                      </div>
                    )}
                    {repeatForm.endKind === "date" && (
                      <div className="space-y-1.5">
                        <Label>Up to</Label>
                        <DateField value={repeatForm.untilDate} onChange={next => setRepeatForm(f => ({ ...f, untilDate: next }))} />
                      </div>
                    )}
                    <p className="sm:col-span-2 text-xs text-muted-foreground">
                      Creates a booking every {repeatForm.frequencyWeeks} week{repeatForm.frequencyWeeks === "1" ? "" : "s"} at the same time
                      {newAppt.petIds.length > 1 ? ` for all ${newAppt.petIds.length} selected dogs together` : ""}, starting from the date above
                      {repeatForm.endKind === "count"
                        ? `, ${repeatForm.sessions || "0"} time${repeatForm.sessions === "1" ? "" : "s"} in all.`
                        : repeatForm.endKind === "date"
                          ? ', up to and including the "Up to" date.'
                          : `, for the next ${ONGOING_MONTHS} months. Extend it any time from the booking itself.`}
                      {/* What actually skips an occurrence. This used to say
                          "if the groomer is already booked" — which stopped
                          being true on 10/11/2026, when having another dog
                          stopped counting as a clash. Saying it still would
                          send staff looking for a conflict that is not
                          there. */}
                      {newAppt.petIds.length > 1
                        ? " A date where a groomer is away, or where one of these dogs is already booked, is skipped and the rest of the series still gets created."
                        : " A date where the groomer is away, or where this dog is already booked, is skipped and the rest still get created."}
                    </p>
                  </div>
                )}
              </div>
            )}
            {newAppt.clientId && selectedAppointmentPetIds.length > 0 && (
              <BookingPetPricing
                clientId={Number(newAppt.clientId)}
                petIds={selectedAppointmentPetIds}
                serviceType={newAppt.serviceType}
                serviceByPetId={perPetServices}
                durationMinutes={newApptDurationMinutes}
                membershipCovered={Boolean(membershipCoverage.data?.fullyCovered)}
                coveredPetIds={membershipCoverage.data?.coveredPetIds}
                priceByPetId={newAppt.priceByPetId}
                onPricesChange={next => setNewAppt(p => ({ ...p, priceByPetId: next }))}
                addOnsByPetId={newAppt.addOnsByPetId}
                onAddOnsChange={next => setNewAppt(p => ({ ...p, addOnsByPetId: next }))}
                onServiceTypeChange={v => setNewAppt(p => ({ ...p, serviceType: v }))}
                onRepeatLast={last => setNewAppt(p => {
                  const next = { ...p };
                  // Only fill a groomer nobody has chosen yet — repeating
                  // last time must not undo a deliberate pick.
                  if (last.staffId && !p.staffId) next.staffId = String(last.staffId);
                  if (last.durationMinutes && p.scheduledStart) {
                    const start = new Date(p.scheduledStart);
                    if (!Number.isNaN(start.getTime())) {
                      const end = new Date(start.getTime() + last.durationMinutes * 60000);
                      const pad = (n: number) => String(n).padStart(2, "0");
                      next.scheduledEnd = `${end.getFullYear()}-${pad(end.getMonth() + 1)}-${pad(end.getDate())}T${pad(end.getHours())}:${pad(end.getMinutes())}`;
                    }
                  }
                  return next;
                })}
              />
            )}
            {/* Lauren, 13/10: "if a client has to be finished by a certain
                time it's BOLD and near the groomers box so its clear to
                everyone including bathers". The board badge, the risk model
                and the column all already existed — but the only way to set
                one was buried in the edit dialog, so in 15,643 appointments
                not a single deadline had ever been recorded. This is the
                moment the client actually says it. */}
            <div className="space-y-1.5">
              <Label>Must be finished by</Label>
              <Select
                value={newAppt.collectByTime === "" ? "__none__" : newAppt.collectByTime}
                onValueChange={v => setNewAppt(p => ({ ...p, collectByTime: v === "__none__" ? "" : v }))}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">No deadline</SelectItem>
                  {buildTimeSlots({ include: newAppt.collectByTime || null }).map(slot => (
                    <SelectItem key={slot.value} value={slot.value}>{slot.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {newAppt.collectByTime && (
                <p className="text-[11px] text-muted-foreground">
                  Shows in bold on the workflow board, and warns the bathers while there is still time to reorder the queue.
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label>Notes</Label>
              <Textarea rows={2} placeholder="Any special instructions..." value={newAppt.notes} onChange={e => setNewAppt(p => ({ ...p, notes: e.target.value }))} />
              {/*
                * Lauren, 28/10/2026: "Kevin was in moego but not synced
                * over to Groomigo so put it in manually. It sent her a
                * text."
                *
                * The client record's booking form has had this since
                * then; the CALENDAR did not — and the calendar is where
                * a MoeGo booking actually gets back-filled. A typed-in
                * row carries no moego_appointment_id, so the import
                * guard cannot see it and only the person typing knows.
                * With 164 December bookings to re-enter by hand, that
                * was 164 texts waiting to happen.
                */}
              <label className="sheet-group mt-2 flex items-start gap-2 rounded-lg border bg-muted/40 p-3 text-xs">
                <input
                  type="checkbox"
                  className="mt-0.5 accent-primary"
                  checked={newAppt.alreadyArranged}
                  onChange={e => setNewAppt(p => ({ ...p, alreadyArranged: e.target.checked }))}
                />
                <span>
                  <span className="font-medium">Already booked elsewhere &mdash; don&rsquo;t text the client</span>
                  <span className="block text-muted-foreground">
                    Tick when copying a booking in from MoeGo. They have already been told.
                  </span>
                </span>
              </label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowNewAppt(false)}>Cancel</Button>
            <Button onClick={() => handleCreate()} disabled={multiPetCreateMutation.isPending || createRecurringMutation.isPending}>
              {multiPetCreateMutation.isPending || createRecurringMutation.isPending
                ? "Creating..."
                : repeatForm.enabled ? "Create Recurring Bookings" : "Create Appointment"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Move confirmation, shared by the edit form and drag-and-drop ──
          A drop is one imprecise gesture with no feedback, which makes it
          the easiest way to double-book there is. Same rule as creating:
          warn, never block. */}
      <Dialog open={!!moveConfirm} onOpenChange={open => { if (!open) setMoveConfirm(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {(moveConfirm?.clashes.length ?? 0) > 0 ? "That groomer is not working then" : "That would be a long day"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            {(moveConfirm?.clashes.length ?? 0) > 0 && (
              <p>
                {unavailableWarning(
                  moveConfirm?.clashes ?? [],
                  activeStaff.find(member => member.id === moveConfirm?.groomerId)?.name ?? "",
                )}
              </p>
            )}
            {moveConfirm?.capacityWarning && (
              <p>{moveConfirm.capacityWarning}</p>
            )}
            <p className="text-muted-foreground">Move it there anyway?</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMoveConfirm(null)}>Leave it where it is</Button>
            <Button
              onClick={() => { const go = moveConfirm?.proceed; setMoveConfirm(null); go?.(); }}
              disabled={rescheduleMutation.isPending}
            >
              Move anyway
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Changing a dog away from its usual groomer ──
          Asks, never blocks (shared/usualGroomerChange.ts). */}
      <Dialog open={!!usualGroomerConfirm} onOpenChange={open => { if (!open) setUsualGroomerConfirm(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Change the groomer?</DialogTitle>
          </DialogHeader>
          <p className="text-sm">{usualGroomerConfirm?.message}</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setUsualGroomerConfirm(null)}>Go back</Button>
            <Button onClick={() => { const go = usualGroomerConfirm?.proceed; setUsualGroomerConfirm(null); go?.(); }}>
              Change anyway
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Double-booking confirmation ──
          Warn, never block: the salon squeezes dogs in for good reasons and
          a system that refused would simply be worked around. The cost of
          going ahead is one click; the cost of not noticing was a groomer
          with two dogs in one slot. */}
      <Dialog open={!!clashConfirm} onOpenChange={open => { if (!open) setClashConfirm(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>That groomer is not working then</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <p>{clashConfirm?.message}</p>
            <div className="rounded-lg border bg-muted/40 p-2.5 text-xs">
              {blockingClashes(bookingClashes).map((clash, idx) => (
                <p key={idx} className="flex items-center justify-between gap-3">
                  <span className="font-medium">{describeClash(clash)}</span>
                  <span className="text-muted-foreground">Not working</span>
                </p>
              ))}
            </div>
            <p className="text-muted-foreground">Book it anyway?</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setClashConfirm(null)}>Pick another time</Button>
            <Button
              onClick={() => { setClashConfirm(null); handleCreate(true, true); }}
              disabled={multiPetCreateMutation.isPending || createRecurringMutation.isPending}
            >
              Book anyway
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <MoveTextQuestion
        open={textQuestion !== null}
        onAnswer={(value) => { const pending = textQuestion; setTextQuestion(null); pending?.answer(value); }}
      />
      {/* ── Edit Appointment Dialog ── */}
      <Dialog open={!!editAppt} onOpenChange={open => { if (!open) closeEditDialog(); }}>
        {/* Slides in from the right rather than opening centred. Andy,
            08/11/2026, with MoeGo's booking panel open: "can we have an
            option like this where the details for the appointment scroll
            in from the side".

            No width class here on purpose: the variant is full-width on a
            phone and 512px from sm up, which is what this content was laid
            out for. Passing max-w-lg would win on mobile too and leave a
            narrow strip with the calendar showing beside it. */}
        {/*
            A column, not a scrolling block.

            Andy, 09/11/2026: "The total and take payment button should
            be a seperate element down the bottom so it doesn't cause any
            overlap."

            It did overlap, and `sticky bottom-0` is why. DialogContent
            is itself the scroll container, so a sticky child pins to the
            bottom of the viewport and every row of the panel slides
            UNDER it on the way past — the Payments card, the card-on-file
            box, the second Take payment button. A translucent background
            made it worse: you could read the content through it.

            Sticky cannot be fixed by nudging it. Anything pinned inside
            a scroll container has content pass beneath it by definition.
            So the panel is now header / scrolling body / bottom bar, and
            the bar is outside the scroll entirely — which is also how
            MoeGo's panel is built, the thing this was copied from.

            `overflow-y-hidden` rather than the shorthand so the x axis
            keeps whatever the base gives it. Either spelling clears the
            base `overflow-y-auto` — checked in dialog.test.tsx, because
            the first version of this note asserted the opposite and was
            wrong.
        */}
        {/* Wider from sm up (Andy, 09/12/2026: the status picker read
            "Reac" on a four-dog booking). sm:/lg: only, so a phone keeps
            the full-width panel described above. */}
        <DialogContent side="right" className="flex flex-col overflow-y-hidden sm:max-w-xl lg:max-w-2xl">
          <DialogHeader>
            {/* The dog and the owner carry the heading. "Edit appointment"
                is the one thing on this screen a groomer already knows, and
                it was taking the bold while the name sat in small grey text
                beside it. */}
            <DialogTitle className="flex items-start gap-2">
              <Pencil className="mt-1 h-4 w-4 shrink-0 text-primary" />
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-normal uppercase tracking-wide text-muted-foreground">
                  Edit appointment
                </span>
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-base font-semibold leading-tight">
                  {/* Wraps rather than truncates: on a phone the owner's
                      surname is exactly what gets cut off, and it is half
                      the reason the name is here at all. */}
                  {editAppt
                    ? formatAppointmentHeading({
                        petNames: [editAppt, ...getSiblings(editAppt)].map(p => p.petName),
                        clientFirstName: getSiblings(editAppt).length > 0 ? null : editAppt.clientFirstName,
                        clientLastName: editAppt.clientLastName,
                      })
                    : "Appointment"}
                  {editAppt && getSiblings(editAppt).length > 0 && (
                    <span className="rounded bg-primary/10 px-1.5 py-0.5 text-xs font-medium text-primary">
                      {1 + getSiblings(editAppt).length} pets
                    </span>
                  )}
                </span>
              </span>
            </DialogTitle>
          </DialogHeader>
          <PresenceIndicator viewers={editViewers} />
          {editAppt && (() => {
            const editSiblings = getSiblings(editAppt);
            return (
            <>
            {/* The body, and the only thing that scrolls. `min-h-0` is
                load-bearing: a flex child defaults to min-height:auto
                and would grow to its content instead of scrolling,
                pushing the bar off the bottom of the screen. */}
            <div className="-mx-6 min-h-0 flex-1 overflow-y-auto px-6">
            {/* A booking the client made online, not yet approved (Andy,
                27/11/2026). Staff check the details here, then approve. */}
            {isOpenBookingRequest({ ...editAppt, bookedOnline: editAppt.bookedOnline ?? null }) && (
              <div role="note" data-testid="booking-request-banner" className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-violet-300 bg-violet-50 p-3 text-sm text-violet-900 dark:border-violet-800 dark:bg-violet-950/50 dark:text-violet-100">
                <div>
                  <p className="font-semibold">Online booking request</p>
                  <p className="text-xs opacity-80">Tentative until approved. Check the details, add anything missing, then approve.</p>
                </div>
                <Button size="sm" disabled={approveRequest.isPending} onClick={() => approveRequest.mutate({ appointmentId: editAppt.id })}>
                  Approve booking
                </Button>
              </div>
            )}
            {/* A dog that belongs to this booking but is due at another
                time (one of a pair was moved and the other left behind).
                Lauren, 19/11/2026: "Its saying its there.. but sonny isnt
                there". Said here, with where the dog is, so nobody tries
                to add it a second time. */}
            {(() => {
              const strayed = editAppt.sessionId
                ? strayedSessionMembers(editAppt, sessionMap.get(editAppt.sessionId) ?? [])
                : [];
              if (strayed.length === 0) return null;
              return (
                <div role="note" className="mb-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
                  <p className="font-semibold">
                    {strayed.length === 1 ? "Another dog on this booking is at a different time" : "Other dogs on this booking are at a different time"}
                  </p>
                  <ul className="mt-1 space-y-0.5">
                    {strayed.map((dog) => (
                      <li key={dog.id}>
                        {dog.petName}: {fmtDateShort(new Date(dog.scheduledStart))}, {fmtTime(new Date(dog.scheduledStart))}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-1 text-xs">If the dogs should be together, move that booking to this time. Adding the dog again would book it twice.</p>
                </div>
              );
            })()}
            {/* The same red panel New Appointment has, on the booking
                itself: the dog's alert and its warning codes, for every
                dog on the visit. Above the tabs so it is read whichever
                tab is open. */}
            <BookingWarnings
              pets={[editAppt, ...editSiblings].map((a) => ({
                name: a.petName,
                alertLevel: a.petAlertLevel,
                warnings: a.petWarnings,
                moegoCodeLabels: a.petMoegoCodeLabels,
              }))}
              className="mb-3"
            />
            <Tabs value={editTab} onValueChange={setEditTab}>
              <TabsList className="w-full">
                <TabsTrigger value="details" className="flex-1">Details</TabsTrigger>
                <TabsTrigger value="codes" className="flex-1">Pet Codes</TabsTrigger>
                <TabsTrigger value="report" className="flex-1">Grooming Report</TabsTrigger>
                <TabsTrigger value="style" className="flex-1">Style Notes</TabsTrigger>
              </TabsList>

              <TabsContent value="details" className="space-y-4 pt-2">
                <div className="rounded-lg bg-muted/50 px-3 py-3 text-[15px] space-y-2">
                  {/*
                    One row per dog, each one a link to its own record.

                    Andy, 09/11/2026, with MoeGo's panel beside this one:
                    "the pets are not very noticeable as you can see the
                    MoeGo card has more details of the pets and they are
                    clickable." MoeGo gives every dog a card of its own;
                    this was a run-on line of small grey text with a
                    40px photo, and on a two-dog booking the two ran
                    together.

                    The codes are the part that was actually WRONG, not
                    just small. petMoegoCodeLabels is per dog and this
                    panel rendered editAppt's — the lead dog's — once,
                    under the client. On the booking Andy was looking at,
                    Mickey carries DONT PLUCK EARS and Tilly does not, so
                    the panel either showed Mickey's warning against the
                    pair or dropped it, depending which dog led. Now each
                    dog carries its own.

                    Not shown, because the data is not there: MoeGo
                    prints a sex symbol and "Entire" per dog. Groomigo
                    has the columns and they are empty — gender is
                    "unknown" on 12,555 of 12,556 dogs and desexed is
                    false on every one. The import never brought them
                    across. Printing them would invent a fact about
                    somebody's dog, so this prints what is known and the
                    gap is a job for the importer.
                  */}
                  <div className="space-y-2">
                    {bookingPetRows(editAppt, editSiblings).map((p) => {
                      const rStatus = reportStatusMap[p.appointmentId];
                      return (
                        <div key={p.appointmentId} className="flex items-start gap-3">
                          <PetPhotoQuickAdd petId={p.petId} petName={p.name} appointmentId={p.appointmentId} className="h-14 w-14 shrink-0" />
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              {/* The dog's own record, which is where the
                                  paperwork, the weight and the history
                                  live. ClientDetail already reads ?pet=
                                  and opens on that dog scrolled to. */}
                              <Link
                                href={p.href}
                                className="inline-flex items-center gap-1 text-lg font-semibold leading-tight text-primary hover:underline"
                                title={`Open ${p.name}'s record`}
                              >
                                {p.name}
                                <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                              </Link>
                              {/* The dog is on an active plan (Andy, 12/11/2026). */}
                              {[editAppt, ...editSiblings].find(a => a.id === p.appointmentId)?.petIsVip && <VipMark />}
                              {rStatus === "sent" && <CheckCircle2 className="h-4 w-4 text-emerald-500" />}
                              {rStatus === "draft" && (
                                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                                  Report draft
                                </span>
                              )}
                            </div>
                            <div className="text-sm text-muted-foreground">
                              {p.breed ?? "Breed not recorded"}
                              {p.lastVisit && (
                                <> · Last: {p.lastVisit.toLocaleDateString("en-AU", { timeZone: getActiveTimeZone(), day: "numeric", month: "short", year: "numeric" })}</>
                              )}
                            </div>
                            {/* THIS dog's codes, not the booking's. */}
                            <PetCodeChips codes={p.codes} />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t pt-2">
                    <span className="text-muted-foreground">Client:</span>
                    {/* Straight through to the client record - the groomers were
                        going out to Clients and searching by name to get here. */}
                    <Link
                      href={`/clients/${editAppt.clientId}`}
                      className="inline-flex items-center gap-1 text-base font-semibold text-primary hover:underline"
                      title="Open this client's record"
                    >
                      {editAppt.clientFirstName} {editAppt.clientLastName}
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Link>
                    {Boolean(Number(editAppt.clientHasMembership)) && <VipMark />}
                    {canHandleMoney && <PrepaidCreditBadge position={editPrepaidCredit.data} />}
                    {editAppt.clientPhone
                      ? <a href={`tel:${editAppt.clientPhone}`} className="text-muted-foreground hover:underline">
                          · {editAppt.clientPhone}
                        </a>
                      : null}
                  </div>
                  {canHandleMoney && <PinnedClientNotes notes={editClientNotes.data?.notes} />}
                  {/* The booking's own notes, straight under the client's name
                      and in bold (ticket 0167, Lauren 14/12/2026: "It's still
                      down near the total at the bottom of page"). It sat
                      above the payment panel, where nobody saw it first. */}
                  <div className="space-y-1.5" data-testid="appt-notes">
                    <Label htmlFor="appt-notes-box" className="text-base font-semibold">Notes</Label>
                    <Textarea id="appt-notes-box" rows={2} className="font-bold" value={editForm.notes} onChange={e => setEditForm(p => ({ ...p, notes: e.target.value }))} />
                  </div>
                  {/* Who to ring about THIS booking. The salon was writing
                      "Tx + Rochelle" on the whiteboard in green marker
                      because there was nowhere in here to put it, so the
                      fact died when the board was wiped. The client is
                      always the first option and the default. */}
                  {editContactOptions.length > 0 && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-muted-foreground shrink-0">Contact:</span>
                      <Select
                        value={editForm.contactId === null ? "__primary__" : String(editForm.contactId)}
                        onValueChange={(v) => {
                          if (v === "__add__") { setAddingContact(true); return; }
                          setEditForm(prev => ({ ...prev, contactId: v === "__primary__" ? null : Number(v) }));
                        }}
                      >
                        <SelectTrigger className="h-7 text-xs flex-1" aria-label="Who to contact about this appointment">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {editContactOptions.map((option) => (
                            <SelectItem
                              key={option.id ?? "primary"}
                              value={option.id === null ? "__primary__" : String(option.id)}
                            >
                              {option.name}
                              <span className="text-muted-foreground">
                                {" · "}{option.relationship}
                                {option.phone ? ` · ${option.phone}` : " · no number"}
                              </span>
                            </SelectItem>
                          ))}
                          <SelectItem value="__add__">➕ Add someone else…</SelectItem>
                        </SelectContent>
                      </Select>
                      {/* Fix a number without leaving the booking. Lauren,
                          30/10/2026: "It won't let me edit the phone
                          number." It could not — not here and not on the
                          client record, which a restricted groomer cannot
                          open anyway. */}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 shrink-0"
                        title={`Edit ${selectedContact?.name ?? "this contact"}'s phone number`}
                        aria-label="Edit this contact's phone number"
                        onClick={() => setEditingContactPhone(selectedContact?.phone ?? "")}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  )}
                  {editingContactPhone !== null && (
                    <div className="rounded-md border bg-card p-2 space-y-2">
                      <p className="text-xs text-muted-foreground">
                        Phone number for <strong>{selectedContact?.name ?? "this contact"}</strong>
                        {selectedContact?.id === null || selectedContact?.id === undefined
                          ? " — this is the client's own number, so it changes everywhere."
                          : " — used for this booking."}
                      </p>
                      <div className="flex items-center gap-2">
                        <Input
                          className="h-7 text-xs flex-1"
                          inputMode="tel"
                          autoFocus
                          placeholder="0431 322 218"
                          aria-label="Phone number"
                          value={editingContactPhone}
                          onChange={(e) => setEditingContactPhone(e.target.value)}
                          onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setEditingContactPhone(null); } }}
                        />
                        <Button
                          type="button"
                          size="sm"
                          className="h-7 text-xs"
                          disabled={savingContactPhone || editingContactPhone.trim().length < 6}
                          onClick={() => {
                            const phone = editingContactPhone.trim();
                            const id = selectedContact?.id ?? null;
                            if (id === null) {
                              if (editAppt) updateClientPhone.mutate({ clientId: editAppt.clientId, phone });
                            } else {
                              updateContactPhone.mutate({ contactId: id, phone });
                            }
                          }}
                        >
                          {savingContactPhone ? "Saving…" : "Save"}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 text-xs"
                          onClick={() => setEditingContactPhone(null)}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  )}
                  {/* Inline, because the "Pickup contacts" form lives on the
                      client record and /clients/:id is not open to a
                      restricted staff account — so for a groomer that form
                      does not exist. This is where they already are. */}
                  {addingContact && (
                    <div className="rounded-md border bg-card p-2 space-y-2">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <Input
                          className="h-7 text-xs"
                          placeholder="Name"
                          aria-label="New contact name"
                          value={newContact.name}
                          onChange={(e) => setNewContact(c => ({ ...c, name: e.target.value }))}
                        />
                        <Input
                          className="h-7 text-xs"
                          placeholder="Mobile"
                          aria-label="New contact mobile"
                          value={newContact.phone}
                          onChange={(e) => setNewContact(c => ({ ...c, phone: e.target.value }))}
                        />
                      </div>
                      <Input
                        className="h-7 text-xs"
                        placeholder="How the salon knows them — daughter, neighbour…"
                        aria-label="New contact relationship"
                        value={newContact.relationship}
                        onChange={(e) => setNewContact(c => ({ ...c, relationship: e.target.value }))}
                      />
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          className="h-7 text-xs"
                          disabled={
                            addClientContact.isPending
                            || newContact.name.trim().length < 1
                            || newContact.phone.trim().length < 6
                          }
                          onClick={() => addClientContact.mutate({
                            clientId: editAppt.clientId,
                            name: newContact.name.trim(),
                            phone: newContact.phone.trim(),
                            relationship: newContact.relationship.trim() || undefined,
                          })}
                        >
                          {addClientContact.isPending ? "Saving…" : "Save contact"}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 text-xs"
                          onClick={() => { setAddingContact(false); setNewContact({ name: "", phone: "", relationship: "" }); }}
                        >
                          Cancel
                        </Button>
                        {/* Matches the server's own minimum, so the reason
                            the button is dead is visible rather than guessed. */}
                        {newContact.phone.trim().length > 0 && newContact.phone.trim().length < 6 && (
                          <span className="text-[11px] text-muted-foreground">Mobile looks too short</span>
                        )}
                      </div>
                    </div>
                  )}
                  {/* The booking points at somebody who is no longer on the
                      client's record. Said out loud rather than silently
                      falling back, so it gets fixed. */}
                  {editContacts.data && contactChoiceIsStale(editContactOptions, editForm.contactId) && (
                    <p className="text-xs text-amber-700 dark:text-amber-300">
                      The contact saved on this booking is no longer on the client’s record. It will fall back to {editAppt.clientFirstName} {editAppt.clientLastName}.
                    </p>
                  )}
                  {/* The codes moved up to sit under the dog they
                      belong to. They used to render here, once, from
                      editAppt — the lead dog — which on a two-dog
                      booking attributed one dog's warnings to both.
                      Charlie asked for the catalogue colours; they are
                      no use on the wrong animal. */}
                  {editAppt.lastAppointmentDate && <div><span className="text-muted-foreground">Last appointment:</span> {new Date(editAppt.lastAppointmentDate).toLocaleDateString("en-AU", { timeZone: getActiveTimeZone(), weekday: "long", day: "numeric", month: "long", year: "numeric" })}</div>}
                </div>
                {/* Moved up from below the Notes field.

                    Lauren, 06/11/2026: "maybe place it where the 'last
                    appointment section' is further up on that page". It
                    sat between Notes and Payments, so when the dog is
                    next back — the thing you answer at the counter — was
                    the last thing on the screen. It is context about the
                    client rather than a form field, so it belongs above
                    the form rather than buried in it. */}
                {(() => {
                  const rhythm = visitRhythm({
                    last: editAppt.lastAppointmentDate ?? null,
                    current: editAppt.scheduledStart,
                    next: editAppt.nextAppointmentDate ?? null,
                  });
                  const when = (d: Date | string) => new Date(d).toLocaleDateString("en-AU", {
                    timeZone: getActiveTimeZone(), weekday: "short", day: "numeric", month: "short", year: "numeric",
                  });
                  /*
                   * Only call it a LAST visit if it is actually before
                   * this one. `lastAppointmentDate` is the pet's newest
                   * appointment already in the past, and for a dog in
                   * the salon right now that is THIS booking — Oakley's
                   * card read "Last visit: Wed, 4 Nov 2026" while she
                   * was on the table. The rule above already returns
                   * null for it; the display has to agree.
                   */
                  const showLast = rhythm.sinceLastWeeks !== null;
                  if (!showLast && !editAppt.nextAppointmentDate) return null;
                  return (
                    <div className="rounded-xl border bg-muted/20 p-3">
                      <p className="flex items-center gap-1.5 text-sm font-semibold">
                        <CalendarDays className="h-4 w-4 text-muted-foreground" /> Visits
                        {rhythm.settled && (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                            every {describeWeeks(rhythm.untilNextWeeks)}
                          </span>
                        )}
                      </p>
                      {/*
                        Lauren, 06/11/2026: "the next appointment section can
                        it be bold and easy to read."

                        The two used to sit side by side at text-xs, equally
                        weighted — so the one thing somebody opening a booking
                        actually needs, when this dog is back, read exactly
                        like the history beside it. The next booking is the
                        headline now and the last visit is context under it.
                      */}
                      <p className="mt-2 text-base font-bold leading-tight">
                        {editAppt.nextAppointmentDate ? (
                          <>
                            {/* With the time (ticket 0134, Lauren 03/12/2026: "Can we
                                add the next appointment time in that next visit box too"). */}
                            Next: {when(editAppt.nextAppointmentDate)} at{" "}
                            {new Date(editAppt.nextAppointmentDate).toLocaleTimeString("en-AU", { timeZone: getActiveTimeZone(), hour: "numeric", minute: "2-digit", hour12: true })}
                            {describeWeeks(rhythm.untilNextWeeks) && (
                              <span className="font-medium text-muted-foreground"> · in {describeWeeks(rhythm.untilNextWeeks)}</span>
                            )}
                          </>
                        ) : (
                          /* Bold too. "Nothing booked" is the one that needs
                             acting on before the dog leaves, so it must not
                             read quieter than a date. */
                          <span className="text-amber-700 dark:text-amber-400">Nothing booked yet</span>
                        )}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {showLast && editAppt.lastAppointmentDate ? (
                          <>
                            Last visit: {when(editAppt.lastAppointmentDate)}
                            {describeWeeks(rhythm.sinceLastWeeks) && (() => {
                              /* The gap is measured from THIS booking, not
                                 from today. Andy, 11/11/2026: a 6 January
                                 booking read "Last visit: 29 Oct · 10 weeks
                                 ago" on 11 November. "Ago" only on today's
                                 booking, where the two are the same day. */
                              const dayOf = (d: Date | string) => new Date(d).toLocaleDateString("en-CA", { timeZone: getActiveTimeZone() });
                              const isToday = dayOf(editAppt.scheduledStart) === dayOf(new Date());
                              return <> · {describeWeeks(rhythm.sinceLastWeeks)} {isToday ? "ago" : "before this booking"}</>;
                            })()}
                          </>
                        ) : "First visit on record"}
                      </p>
                    </div>
                  );
                })()}
                {/*
                  * Where the dog is — checked in, bathing, ready — first, and
                  * loud. Lauren, 12/11/2026: "on the appointment page can the
                  * check in status area be closer to the top and bolder." It
                  * sat under the times and the repeat box, a plain dropdown
                  * among a dozen others, on the dialog staff open to check a
                  * dog in. On a family booking it names every dog and sets
                  * them together (Andy, 24/11/2026).
                  */}
                <div className={`flex flex-wrap items-center gap-3 rounded-xl border-2 p-3 ${WORKFLOW_COLOURS[editForm.workflowState] ?? "bg-muted/40"}`}>
                  {/* Every dog on a family booking, set together (Andy,
                      24/11/2026; shared/familyStatus.ts). */}
                  {/* The name list can be as long as four dogs, so on a
                      family booking the picker gets a line of its own
                      rather than being squeezed to "Reac" beside it. */}
                  <Label htmlFor={`status-${editAppt.id}`} className={`text-lg font-bold ${editSiblings.length > 0 ? "w-full" : ""}`}>
                    Status{editSiblings.length > 0 ? ` · ${familyStatusLabel([editAppt, ...editSiblings])}` : ""}
                  </Label>
                  <Select value={editForm.workflowState} onValueChange={v => setEditForm(p => ({ ...p, workflowState: v }))}>
                    <SelectTrigger id={`status-${editAppt.id}`} className="h-11 w-full min-w-[12rem] flex-1 bg-background text-base font-bold text-foreground sm:w-auto">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.keys(WORKFLOW_COLOURS).map(s => (
                        <SelectItem key={s} value={s} className="text-base">{workflowStateLabel(s)}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {editSiblings.length > 0 && familyStatusesDiffer([editAppt, ...editSiblings]) && (
                    <p className="w-full text-sm">
                      Right now: {[editAppt, ...editSiblings].map((d) => `${d.petName} ${workflowStateLabel(d.workflowState)}`).join(", ")}.
                      {" "}Changing this sets them all.
                    </p>
                  )}
                  {editForm.workflowState !== editAppt.workflowState && (
                    <p className="w-full text-sm font-semibold">
                      Press Save Changes to set it{editSiblings.length > 0 ? " for every dog" : ""}.
                    </p>
                  )}
                </div>
                {/* Lauren, 12/11/2026, circling them on a screenshot: "Move
                    this section to the top." Go-home time, discount and the
                    per-dog prices, straight under the status, so checking a
                    dog in and confirming what it costs needs no scrolling.
                    The total is already pinned to the panel's footer. */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    {/* A deadline the client gave us — "she has to be home
                        by twelve". It shows on the workflow board so the
                        bathers can order the queue around it, which is no
                        use once the dog is already late. */}
                    <Label htmlFor={`collect-by-${editAppt.id}`} className="text-base font-semibold">
                      Must go home by
                    </Label>
                    <div className="flex items-center gap-2">
                      <Input
                        id={`collect-by-${editAppt.id}`}
                        type="time"
                        className="h-8 w-28 text-sm"
                        value={collectByDraft}
                        onChange={e => setCollectByDraft(e.target.value)}
                      />
                      <Button
                        type="button" size="sm" variant="outline" className="h-8 text-xs"
                        disabled={collectByMutation.isPending}
                        onClick={() => collectByMutation.mutate({
                          appointmentId: editAppt.id,
                          time: collectByDraft === "" ? null : collectByDraft,
                        })}
                      >
                        {collectByDraft === "" ? "Clear" : "Save"}
                      </Button>
                    </div>
                  </div>
                  {/* A discount decided at booking time, not only at the
                      counter. price becomes the net figure, so the family
                      breakdown and the split bill both follow. */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3 py-2">
                    <span className="text-xs text-muted-foreground">
                      {describeDiscount(editAppt.discountPercent, editAppt.discountReason) ?? "No discount applied"}
                    </span>
                    <ApplyDiscountDialog
                      appointmentId={editAppt.id}
                      grossPrice={editAppt.preDiscountPrice ?? editAppt.price}
                      currentPercent={editAppt.discountPercent}
                      currentReason={editAppt.discountReason}
                      sessionHasOtherPets={editSiblings.length > 0}
                      onApplied={() => { closeEditDialog(); refetch(); }}
                    />
                  </div>

                  {/* Ticket 0124: a member's imported booking can be made a
                      membership groom, extras kept. */}
                  {canHandleMoney && editAppt.membershipId === null && editSiblings.length === 0 && (
                    <MembershipGroomLink
                      appointmentId={editAppt.id}
                      petName={editAppt.petName ?? "This dog"}
                      onChanged={() => { closeEditDialog(); void refetch(); }}
                    />
                  )}

                  {canHandleMoney && (
                    <PaymentPlanControl
                      appointmentId={editAppt.id}
                      payWithStoreCredit={(editAppt as { payWithStoreCredit?: boolean | number | null }).payWithStoreCredit}
                      inSeries={Boolean((editAppt as { recurringGroupId?: string | null }).recurringGroupId)}
                      onChanged={() => { void refetch(); }}
                    />
                  )}

                  <div className="space-y-1.5">
                    <Label className="flex items-center gap-1.5 text-base font-semibold">
                      Price ($)
                      <MoegoBadge moegoAppointmentId={editAppt.moegoAppointmentId} />
                    </Label>
                    {editSiblings.length > 0 ? (
                      <div className="space-y-2">
                        {[editAppt, ...editSiblings].map(pet => (
                          <div key={pet.id} className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="text-xs text-muted-foreground w-16 shrink-0 truncate">{pet.petName}:</span>
                              <Input
                                className="h-8 text-xs flex-1"
                                placeholder="0.00"
                                value={siblingPrices[pet.id] !== undefined ? siblingPrices[pet.id] : (pet.price ?? "")}
                                onChange={e => setSiblingPrices(prev => ({ ...prev, [pet.id]: e.target.value }))}
                              />
                            </div>
                            {/* Ticket 0138: each dog's own 6-weekly / 8-weekly / casual rate. Not for a membership groom. */}
                            {pet.membershipId == null && editAppt.clientId && (
                              <EditPriceTiers
                                clientId={editAppt.clientId}
                                petId={pet.petId}
                                serviceType={siblingServices[pet.id] ?? pet.serviceType}
                                price={siblingPrices[pet.id] !== undefined ? siblingPrices[pet.id] : pet.price}
                                onPick={v => setSiblingPrices(prev => ({ ...prev, [pet.id]: v }))}
                                label={`Rate for ${pet.petName ?? "dog"}`}
                              />
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <Input placeholder="0.00" value={editForm.price} onChange={e => setEditForm(p => ({ ...p, price: e.target.value }))} />
                        {canHandleMoney && editPrepaidGroom.data?.line && (
                          <p className="flex items-start gap-1.5 rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-medium text-sky-900 dark:border-sky-900/50 dark:bg-sky-950/40 dark:text-sky-200">
                            <Wallet className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            {editPrepaidGroom.data.line}
                          </p>
                        )}
                        {/* Ticket 0138 (Lauren, 04/12/2026): pick the 6-weekly,
                            8-weekly or casual rate for the dog's weight group.
                            Fills the box; Save Changes stores it. Not for a
                            membership groom, which carries no price. */}
                        {editAppt.membershipId == null && editAppt.clientId && (
                          <EditPriceTiers
                            clientId={editAppt.clientId}
                            petId={editAppt.petId}
                            serviceType={editForm.serviceType ?? editAppt.serviceType}
                            price={editForm.price}
                            onPick={v => setEditForm(p => ({ ...p, price: v }))}
                          />
                        )}
                      </div>
                    )}
                  </div>
                </div>
                {(() => {
                  const bookedPetIds = new Set([editAppt, ...editSiblings].map((appointment) => appointment.petId));
                  const availablePets = (editableAppointmentPets.data ?? []).filter((pet) => pet.status === "active" && !bookedPetIds.has(pet.id));
                  if (availablePets.length === 0) return null;
                  return (
                    <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 space-y-2">
                      <div>
                        <Label className="text-xs font-bold">Add family dogs to this booking</Label>
                        <p className="mt-0.5 text-xs text-muted-foreground">Select only the dogs actually booked at this time. Existing total pricing is retained once, so no charge is copied or invented.</p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {availablePets.map((pet) => {
                          const selected = additionalFamilyPetIds.includes(pet.id);
                          return <button key={pet.id} type="button" onClick={() => setAdditionalFamilyPetIds((current) => selected ? current.filter((id) => id !== pet.id) : [...current, pet.id])} className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${selected ? "border-primary bg-primary text-primary-foreground" : "border-primary/30 bg-background text-primary hover:bg-primary/10"}`}>{pet.name}</button>;
                        })}
                      </div>
                      <Button type="button" size="sm" className="w-full" disabled={additionalFamilyPetIds.length === 0 || addPetsToSharedAppointmentMutation.isPending} onClick={() => addPetsToSharedAppointmentMutation.mutate({ appointmentId: editAppt.id, petIds: additionalFamilyPetIds })}>
                        {addPetsToSharedAppointmentMutation.isPending ? "Adding family dogs..." : "Add selected dogs to this booking"}
                      </Button>
                    </div>
                  );
                })()}
                {/*
                  * The other half of "Add family dogs" — taking one off.
                  *
                  * Lauren, 04/11/2026, on a three-dog booking: "how do I
                  * delete 1 dog from this booking. Teddy isn't coming this
                  * time." She could not. The calendar draws ONE card per
                  * session, so only the lowest-id dog has anything to
                  * click, and the Status dropdown above applies to that
                  * dog alone. The one button that looked right does the
                  * opposite: Delete takes every dog in the session, and
                  * its own confirm says so.
                  *
                  * Built from the WHOLE session rather than editSiblings,
                  * which is liveSiblings and so has already dropped the
                  * cancelled dogs — the ones needing "Put back on".
                  */}
                {/* Ticket 0109: a cancelled or no-show booking can be charged the late-cancellation fee. */}
                {isNotComing(editAppt) && (
                  <LateFeePanel appointmentId={editAppt.id} />
                )}
                {(() => {
                  const sessionDogs = editAppt.sessionId ? (sessionMap.get(editAppt.sessionId) ?? []) : [];
                  if (sessionDogs.length < 2) return null;
                  const ordered = [...sessionDogs].sort((a, b) => a.id - b.id);
                  const rows = bookingAttendance(ordered.map(d => ({
                    id: d.id, petName: d.petName, status: d.status, workflowState: d.workflowState,
                  })));

                  return (
                    <div className="rounded-lg border bg-muted/40 p-3 space-y-2">
                      <div>
                        {/* Andy, 09/11/2026: "the card needs to have
                            larger text and buttons more noticeable and
                            prominent." These were 12px bold — a caption
                            on a block that decides whether a dog is
                            coming. */}
                        <Label className="text-base font-bold">Dogs on this booking</Label>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                          {describeAttendance(rows)}
                        </p>
                      </div>
                      <div className="space-y-1.5">
                      {/*
                        * Andy, 04/11/2026: "Build the cancel whole
                        * booking action."
                        *
                        * One press, one text. Cancelling the dogs one
                        * at a time sends a text EACH — each press is a
                        * separate request minutes apart and nothing
                        * batches them — which is the rule he states
                        * most plainly: "Do not ever send 2 or 3."
                        *
                        * Only shown when there is more than one dog
                        * left to cancel; with one it is the same action
                        * as the row button beside it.
                        */}
                      {(() => {
                        const plan = wholeBookingCancellation(ordered.map(d => ({
                          id: d.id, petName: d.petName, status: d.status, workflowState: d.workflowState,
                        })));
                        if (plan.cancel.length < 2) return null;
                        return (
                          <Button
                            type="button" variant="outline"
                            className="h-10 w-full border-red-200 text-sm font-semibold text-red-600 hover:bg-red-50 hover:text-red-700 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-950/40 dark:hover:text-red-300"
                            disabled={cancelWholeBookingMutation.isPending}
                            onClick={() => { setChargeLateFee(true); setConfirmWholeCancel({
                              id: editAppt.id,
                              message: describeWholeBookingCancellation(plan),
                              scheduledStart: editAppt.scheduledStart,
                            }); }}
                          >
                            Cancel the whole booking ({plan.cancel.length} dogs)
                          </Button>
                        );
                      })()}
                        {rows.map(row => (
                          <div key={row.id} className="flex items-center gap-2">
                            <span className={`flex-1 truncate text-base font-medium ${row.coming ? "" : "text-muted-foreground line-through"}`}>
                              {row.name}
                            </span>
                            {row.action === "blocked" ? (
                              <span className="shrink-0 text-sm text-muted-foreground" title={row.reason}>{row.label}</span>
                            ) : (
                              <Button
                                type="button"
                                variant={row.action === "remove" ? "outline" : "secondary"}
                                className="h-10 shrink-0 px-4 text-sm font-semibold"
                                disabled={workflowMutation.isPending}
                                onClick={() => {
                                  if (row.action === "remove") {
                                    setChargeLateFee(true);
                                    setConfirmNotComing({
                                      id: row.id,
                                      name: row.name,
                                      scheduledStart: editAppt.scheduledStart,
                                      message: describeRemoval(
                                        row.name,
                                        rows.filter(r => r.coming && r.id !== row.id).map(r => r.name),
                                        row.checkedIn === true,
                                      ),
                                    });
                                  } else {
                                    // Closes for the same reason the removal does.
                                    workflowMutation.mutate(
                                      { appointmentId: row.id, newState: "scheduled" },
                                      { onSuccess: () => closeEditDialog() },
                                    );
                                  }
                                }}
                              >
                                {row.label}
                              </Button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-base font-semibold">Groomer</Label>
                    {editSiblings.length > 0 ? (
                      <div className="space-y-2">
                        {[editAppt, ...editSiblings].map(pet => (
                          <div key={pet.id} className="flex items-center gap-2">
                            <span className="text-xs text-muted-foreground w-16 shrink-0 truncate">{pet.petName}:</span>
                            <Select
                              value={siblingGroomers[pet.id] !== undefined ? (siblingGroomers[pet.id] || "__unassigned__") : (String(pet.staffId ?? "") || "__unassigned__")}
                              disabled={preservesCancelledSchedule}
                              onValueChange={v => {
                                const picked = v === "__unassigned__" ? "" : v;
                                setSiblingGroomers(prev => ({ ...prev, [pet.id]: picked }));
                                // The first dog's groomer is also the one the
                                // leave and capacity warnings check.
                                if (pet.id === editAppt.id) setEditForm(p => ({ ...p, staffId: picked }));
                              }}
                            >
                              <SelectTrigger className="h-8 text-xs flex-1"><SelectValue placeholder="Unassigned" /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="__unassigned__">Unassigned</SelectItem>
                                {activeStaff.map(s => <SelectItem key={s.id} value={String(s.id)}>{s.name}</SelectItem>)}
                              </SelectContent>
                            </Select>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <Select value={editForm.staffId || "__unassigned__"} disabled={preservesCancelledSchedule} onValueChange={v => setEditForm(p => ({ ...p, staffId: v === "__unassigned__" ? "" : v }))}>
                        <SelectTrigger><SelectValue placeholder="Unassigned" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__unassigned__">Unassigned</SelectItem>
                          {activeStaff.map(s => <SelectItem key={s.id} value={String(s.id)}>{s.name}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-base font-semibold">Service</Label>
                    {editSiblings.length > 0 ? (
                      <div className="space-y-2">
                        {[editAppt, ...editSiblings].map(pet => (
                          <div key={pet.id} className="flex items-center gap-2">
                            <span className="text-xs text-muted-foreground w-16 shrink-0 truncate">{pet.petName}:</span>
                            <Select
                              value={siblingServices[pet.id] ?? pet.serviceType}
                              onValueChange={v => {
                                setSiblingServices(prev => ({ ...prev, [pet.id]: v }));
                                const current = siblingPrices[pet.id] ?? pet.price;
                                const price = announceReprice(repriceFor(pet.petId, v, current), v, current, pet.petName);
                                if (price !== null) setSiblingPrices(prev => ({ ...prev, [pet.id]: price }));
                              }}
                            >
                              <SelectTrigger className="h-8 text-xs flex-1"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                {Object.entries(SERVICE_LABELS).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
                              </SelectContent>
                            </Select>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <Select
                        value={editForm.serviceType}
                        onValueChange={v => {
                          // Not inside the updater: React may run that twice.
                          const current = editForm.price;
                          const price = editAppt ? announceReprice(repriceFor(editAppt.petId, v, current), v, current) : null;
                          setEditForm(p => (price !== null ? { ...p, serviceType: v, price } : { ...p, serviceType: v }));
                        }}
                      >
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {Object.entries(SERVICE_LABELS).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                </div>
                {/* Extras done on the day. Each one becomes its own line on
                    the invoice rather than disappearing into the price. Sits
                    with the service it belongs to, above the times.

                    One box per dog, like Groomer and Service above. It used
                    to be a single box bound to whichever dog's row was
                    opened, so on a two-dog booking an extra silently went on
                    one of them — Lauren, 29/10/2026: "I still need to put in
                    2 x ultra teeth service instead of allocating to each
                    dog... I separated the dogs to groomer and then went into
                    each groomers box to add it separately." */}
                {editAppt && (editSiblings.length > 0
                  ? <div className="space-y-2">
                      {[editAppt, ...editSiblings].map(pet => (
                        <AppointmentAddOns
                          key={pet.id}
                          appointmentId={pet.id}
                          pending={pendingExtras}
                          petName={pet.petName ?? "Unnamed dog"}
                          siblings={[editAppt, ...editSiblings]
                            .filter(other => other.id !== pet.id)
                            .map(other => ({ appointmentId: other.id, petName: other.petName ?? "Unnamed dog" }))}
                        />
                      ))}
                    </div>
                  : <AppointmentAddOns appointmentId={editAppt.id} pending={pendingExtras} />)}

                {/* Andy, 09/11/2026: "Add retail items into the
                    appointment card so these can be added to the cart
                    for checkout."

                    Below the add-ons and OUTSIDE the per-dog loop: a
                    teeth clean belongs to the animal that had it, a bag
                    of treats belongs to the person. Splitting a purchase
                    across two dogs would make one family's bill read as
                    two half-purchases.

                    The line goes on the appointment this panel was
                    opened from. payments.forBooking sums every dog on
                    the session, so it reaches the same total and the
                    same Take payment either way. */}
                {editAppt && (
                  <AppointmentRetail
                    appointmentId={editAppt.id}
                    pending={pendingExtras}
                    onChanged={() => {
                      void utils.payments.forBooking.invalidate({ appointmentId: editAppt.id });
                    }}
                  />
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-base font-semibold">Start</Label>
                    <DateTimeField aria-label="Starts" value={editForm.scheduledStart} disabled={preservesCancelledSchedule} onChange={next => setEditForm(p => ({ ...p, scheduledStart: next }))} />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-base font-semibold">End</Label>
                    <DateTimeField aria-label="Ends" value={editForm.scheduledEnd} fallbackDate={editForm.scheduledStart?.slice(0, 10)} disabled={preservesCancelledSchedule} onChange={next => setEditForm(p => ({ ...p, scheduledEnd: next }))} />
                  </div>
                </div>
                {(() => {
                  // Only dogs the server will actually move: still to
                  // arrive. One already checked in stays where it is.
                  const movable = getSiblings(editAppt).filter(pet => pet.workflowState === "scheduled");
                  if (!editRepeatStartDirty || preservesCancelledSchedule || movable.length === 0) return null;
                  const names = movable.map(pet => pet.petName).join(", ");
                  return (
                    <label className="flex items-start gap-2 rounded-lg border bg-muted/40 p-2.5 text-sm">
                      <input
                        type="checkbox"
                        className="mt-0.5 h-4 w-4 rounded accent-primary"
                        checked={moveWholeBooking}
                        onChange={(event) => setMoveWholeBooking(event.target.checked)}
                      />
                      <span>
                        <span className="font-medium">Move all {1 + movable.length} dogs on this booking</span>
                        <span className="block text-xs text-muted-foreground">
                          {moveWholeBooking
                            ? `${names} will move too.`
                            : `Only ${editAppt.petName} will move. ${names} will stay where they are.`}
                        </span>
                      </span>
                    </label>
                  );
                })()}
                {(() => {
                  // In a repeat and the start has changed: offer to move
                  // the later visits by the same amount (fix desk 0169).
                  if (!editRepeatStartDirty || preservesCancelledSchedule) return null;
                  if (!(editAppt as { recurringGroupId?: string | null }).recurringGroupId) return null;
                  const hint = repeatShiftHint(repeatShiftMs(editAppt.scheduledStart, editForm.scheduledStart));
                  if (!hint) return null;
                  return (
                    <label className="flex items-start gap-2 rounded-lg border bg-muted/40 p-2.5 text-sm">
                      <input
                        type="checkbox"
                        className="mt-0.5 h-4 w-4 rounded accent-primary"
                        data-testid="move-later-visits"
                        checked={moveLaterVisits}
                        onChange={(event) => setMoveLaterVisits(event.target.checked)}
                      />
                      <span>
                        <span className="font-medium">Also move the later visits in this repeat</span>
                        <span className="block text-xs text-muted-foreground">{hint}</span>
                      </span>
                    </label>
                  );
                })()}
                {(blockingClashes(editClashes).length > 0 || editMoveCapacityWarning) && (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                    {blockingClashes(editClashes).length > 0 && (
                      <p className="font-medium">{unavailableWarning(editClashes, editGroomerName)}</p>
                    )}
                    {editMoveCapacityWarning && <p className="font-medium">{editMoveCapacityWarning}</p>}
                    <p className="mt-0.5 opacity-80">You can still move it — you'll be asked to confirm.</p>
                  </div>
                )}
                {preservesCancelledSchedule && (
                  <p className="rounded-md border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs font-medium text-red-800 dark:text-red-300">Cancelled appointments stay at their original booked time for historical tracking. Create a new appointment if the client needs to be rebooked.</p>
                )}
                {/*
                  * Turning THIS booking into a series.
                  *
                  * Andy, 06/11/2026, about Bronwyn Waegh: she has a booking
                  * in January 2027 and wants the rest of the year. The only
                  * recurring path builds a series from scratch, so the
                  * alternative was deleting hers and rebooking it.
                  *
                  * It sits with the Start and End fields because whether
                  * this is one visit or twelve is a question about WHEN —
                  * the same reason the new-booking control was moved up
                  * here on 03/11/2026 after Lauren never found it.
                  *
                  * Hidden on a cancelled booking: the server refuses one,
                  * and a control that is going to be refused is worse than
                  * no control.
                  */}
                {!preservesCancelledSchedule && !isCancelledAppointment(editAppt) && (
                  <div className="space-y-3 rounded-lg border bg-muted/20 p-3">
                    {editInSeriesId !== null && !editRepeat.enabled ? (
                      <div className="flex flex-wrap items-start justify-between gap-2" data-testid="part-of-a-repeat">
                        <div className="flex items-start gap-2">
                          <input type="checkbox" checked readOnly disabled aria-label="Part of a repeat" className="mt-0.5 h-4 w-4 accent-primary" />
                          <span>
                            <span className="block text-sm font-medium">Part of a repeat</span>
                            {editRepeatSummary.data && (
                              <span className="block text-xs text-muted-foreground">{repeatSummaryLine(editRepeatSummary.data)}</span>
                            )}
                          </span>
                        </div>
                        <Button type="button" variant="outline" size="sm" className="h-7"
                          onClick={() => setEditRepeat(f => ({ ...f, enabled: true }))}>
                          Add more visits
                        </Button>
                      </div>
                    ) : (
                    <label className="flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={editRepeat.enabled}
                        onChange={e => setEditRepeat(f => ({ ...f, enabled: e.target.checked }))}
                        className="h-4 w-4 accent-primary"
                      />
                      <span className="text-sm font-medium">Recurring appt</span>
                    </label>
                    )}
                    {editRepeat.enabled && (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div className="space-y-1.5">
                            <Label>Every</Label>
                            <Select
                              value={editRepeat.frequencyWeeks}
                              onValueChange={v => setEditRepeat(f => ({ ...f, frequencyWeeks: v }))}
                            >
                              <SelectTrigger><SelectValue /></SelectTrigger>
                              <SelectContent>
                                {Array.from(
                                  { length: MAX_FREQUENCY_WEEKS - MIN_FREQUENCY_WEEKS + 1 },
                                  (_, i) => i + MIN_FREQUENCY_WEEKS,
                                ).map(w => (
                                  <SelectItem key={w} value={String(w)}>
                                    {w === 1 ? "1 week" : `${w} weeks`}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-1.5">
                            <Label>Ends</Label>
                            <Select
                              value={editRepeat.endKind}
                              onValueChange={v => setEditRepeat(f => ({ ...f, endKind: v as RecurrenceEnd["kind"] }))}
                            >
                              <SelectTrigger><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="count">After a number of sessions</SelectItem>
                                <SelectItem value="date">On a date</SelectItem>
                                <SelectItem value="ongoing">Ongoing</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          {editRepeat.endKind === "count" && (
                            <div className="space-y-1.5">
                              <Label htmlFor={`repeat-sessions-${editAppt.id}`}>How many more</Label>
                              <Input
                                id={`repeat-sessions-${editAppt.id}`}
                                type="number" min={1} max={60} inputMode="numeric"
                                value={editRepeat.sessions}
                                /* Whole numbers only, and capped where the
                                   server caps. "2.5 sessions" enabled the
                                   button and then failed on the server's own
                                   zod, which is a worse way to find out. */
                                onChange={e => setEditRepeat(f => ({
                                  ...f,
                                  sessions: e.target.value.replace(/[^0-9]/g, "").slice(0, 2),
                                }))}
                              />
                            </div>
                          )}
                          {editRepeat.endKind === "date" && (
                            <div className="space-y-1.5">
                              <Label>Up to</Label>
                              <DateField
                                value={editRepeat.untilDate}
                                onChange={next => setEditRepeat(f => ({ ...f, untilDate: next }))}
                              />
                            </div>
                          )}
                        </div>

                        {/* The dates themselves, not a count. This is the
                            whole fix for "can you see why it's saying the
                            12 Feb?" — the answer is on screen before the
                            button is pressed. */}
                        {editRepeatStartDirty && (
                          <p className="rounded-md border border-amber-300 bg-amber-50 px-2.5 py-2 text-xs font-medium text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                            Save the new start time first. The repeat is built from the booking as it
                            is saved, so these dates would not be the ones created.
                          </p>
                        )}
                        {editRecurrencePlan?.ok === false && (
                          <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
                            {editRecurrencePlan.reason}
                          </p>
                        )}
                        {editRecurrencePlan?.ok && (
                          <div className="space-y-1.5">
                            <p className="text-xs font-medium">
                              {describeRecurrence(editRecurrenceRequest, editRecurrencePlan.starts.length)}
                            </p>
                            <p className="max-h-24 overflow-y-auto text-xs leading-5 text-muted-foreground">
                              {editRecurrencePlan.starts
                                .map(start => formatAestDate(
                                  parseBrisbaneLocalDateTime(start),
                                  { weekday: "short", day: "numeric", month: "short" },
                                ))
                                .join(" · ")}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              This booking stays as it is — these are added after it, at the same
                              time, with the same {editSiblings.length > 0 ? "dogs and groomers" : "groomer"}.
                              If the groomer is away, the salon is closed or the dog is already in
                              that day, that date is held back and listed below to rebook with
                              another groomer or on another day; the rest are still created.
                            </p>
                          </div>
                        )}

                        <Button
                          type="button" size="sm" variant="outline"
                          disabled={!editRecurrencePlan?.ok || editRepeatStartDirty || addRecurrenceMutation.isPending}
                          onClick={() => addRecurrenceMutation.mutate({
                            appointmentId: editAppt.id,
                            frequencyWeeks: Number(editRepeat.frequencyWeeks),
                            end: editRecurrenceRequest.end,
                          })}
                        >
                          {addRecurrenceMutation.isPending
                            ? "Adding…"
                            : editRecurrencePlan?.ok
                              ? `Add ${editRecurrencePlan.starts.length} booking${editRecurrencePlan.starts.length === 1 ? "" : "s"}`
                              : "Add bookings"}
                        </Button>
                      </div>
                    )}
                  </div>
                )}
                {skippedRepeat.length > 0 && (
                  <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/40">
                    <div>
                      <p className="text-sm font-semibold text-amber-950 dark:text-amber-100">
                        {skippedRepeat.filter(r => !r.booked).length === 0
                          ? "Every skipped date is now booked"
                          : `${skippedRepeat.filter(r => !r.booked).length} date${skippedRepeat.filter(r => !r.booked).length === 1 ? "" : "s"} still to sort out`}
                      </p>
                      <p className="text-xs text-amber-900 dark:text-amber-200">
                        Change the groomer or the day with the client, then book each one. The rest of the series is already in.
                      </p>
                    </div>
                    {skippedRepeat.map(row => (
                      <div key={row.key} className="space-y-1.5 rounded-md border border-amber-200 bg-background p-2 dark:border-amber-900/60">
                        {row.booked ? (
                          <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">✓ Booked {row.booked}</p>
                        ) : (
                          <>
                            <p className="text-xs text-muted-foreground">{row.reason}</p>
                            <div className="flex flex-wrap items-center gap-2">
                              <DateField
                                value={row.date}
                                aria-label="New date"
                                wrapperClassName="w-[9.5rem]"
                                className="h-8 text-xs"
                                onChange={v => setSkippedRepeat(rows => rows.map(r => r.key === row.key ? { ...r, date: v, error: undefined } : r))}
                              />
                              <Input type="time" step={900} className="h-8 w-[7rem] text-xs" value={row.time}
                                onChange={e => setSkippedRepeat(rows => rows.map(r => r.key === row.key ? { ...r, time: e.target.value, error: undefined } : r))} />
                              <Select value={row.staffId || "__keep__"} onValueChange={v => setSkippedRepeat(rows => rows.map(r => r.key === row.key ? { ...r, staffId: v === "__keep__" ? "" : v, error: undefined } : r))}>
                                <SelectTrigger className="h-8 w-[10rem] text-xs"><SelectValue placeholder="Same groomer" /></SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="__keep__">Same groomer{editSiblings.length > 0 ? "s" : ""}</SelectItem>
                                  {activeStaff.map(st => <SelectItem key={st.id} value={String(st.id)}>{st.name}</SelectItem>)}
                                </SelectContent>
                              </Select>
                              <Button type="button" size="sm" className="h-8" disabled={bookSkippedMutation.isPending || !row.date || !row.time}
                                onClick={() => void bookSkippedDate(row)}>
                                Book
                              </Button>
                              <Button type="button" size="sm" variant="ghost" className="h-8 text-xs"
                                onClick={() => setSkippedRepeat(rows => rows.filter(r => r.key !== row.key))}>
                                Skip it
                              </Button>
                            </div>
                            {row.error && <p className="text-xs font-medium text-destructive">{row.error}</p>}
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                {(() => {
                  if (!editForm.scheduledStart) return null;
                  const d = new Date(editForm.scheduledStart);
                  const aestDate = new Date(d.getTime() + 10 * 60 * 60 * 1000);
                  const dow = aestDate.getUTCDay();
                  if (dow === 0 || dow === 1 || dow === 6) {
                    const dayName = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][dow];
                    return (
                      <div className="flex items-start gap-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-3">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                        <div>
                          <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">This date falls on a {dayName}</p>
                          <p className="mt-0.5 text-xs text-amber-800 dark:text-amber-300">The salon is closed Saturday, Sunday &amp; Monday. Please confirm this date is correct before saving.</p>
                        </div>
                      </div>
                    );
                  }
                  return null;
                })()}

                {/*
                  * When they were last in, when they are back, and the
                  * gap either side.
                  *
                  * Andy, 04/11/2026: "I want to include that it shows
                  * the next booking date on there and also their last
                  * date (how many weeks between would be a bonus so we
                  * can see their average time between)."
                  *
                  * Above the payment panel on purpose: it is what the
                  * counter asks the client about while the card is out
                  * — "same again in six weeks?" — so it belongs before
                  * the money, not under it.
                  */}

                {/* Money taken, as many transactions as it takes: part cash
                    part card, a deposit and a balance, or one dog each. */}
                <div id="appt-payment-panel">
                  <SplitPaymentPanel appointmentId={editAppt.id} />
                </div>
                <DialogFooter className="flex flex-wrap items-center gap-2 sm:justify-end">
                  <Button
                    variant="outline"
                    className="mr-auto shrink-0 gap-1.5 border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-700 dark:hover:text-red-300"
                    onClick={() => setConfirmDelete({
                      type: "appointment",
                      id: editAppt.id,
                      label: editSiblings.length > 0
                        ? `${[editAppt, ...editSiblings].map((pet) => pet.petName).filter(Boolean).join(" & ")}'s booking`
                        : `${editAppt.petName}'s appointment`,
                      petName: editAppt.petName,
                      // Every other row on the booking, not only the dogs at
                      // the same time: "all" on the server means the whole
                      // booking, and the count shown has to be that count.
                      otherDogs: (editAppt.sessionId ? (sessionMap.get(editAppt.sessionId) ?? []) : [])
                        .filter((row) => row.id !== editAppt.id)
                        .map((row) => row.petName ?? null),
                    })}
                  >
                    <Trash2 className="h-4 w-4" /> Delete booking
                  </Button>
                  {/* Lauren, 03/11/2026: book the next visit from the one
                      in front of you, rather than looking the client up
                      again. Beside the other booking-level actions, not
                      in the payment row — it is about the diary, not the
                      till. */}
                  <RebookButton appointmentId={editAppt.id} />
                  {/* Lauren, 11/11/2026: send the client this booking by
                      hand — after a text held back before 9am, or to tell
                      them about a rebook. */}
                  <TextBookingButton appointmentId={editAppt.id} />
                  {editSiblings.length > 0 && (() => {
                    const allPets = [editAppt, ...editSiblings];
                    const allHavePrices = allPets.every(p => {
                      const price = siblingPrices[p.id] !== undefined ? siblingPrices[p.id] : (p.price ?? "");
                      return price !== "" && parseFloat(price) > 0;
                    });
                    return (
                      <>
                      {/* One bill for the household. Lauren, 23/10/2026:
                          "how do I invoice a total double dog invoice?"
                          Offered first on a multi-dog booking, because
                          one family paying once is the common case. */}
                      {allPets.length > 1 && (
                        <Button
                          variant="outline"
                          className="gap-1.5 border-emerald-200 dark:border-emerald-900/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 hover:text-emerald-800 dark:hover:text-emerald-300"
                          disabled={!allHavePrices || combinedBillMutation.isPending}
                          title={!allHavePrices ? "Set a price for each dog before generating a bill" : "One draft invoice covering every dog on this booking"}
                          onClick={() => combinedBillMutation.mutate({ appointmentIds: allPets.map(p => p.id) })}
                        >
                          {combinedBillMutation.isPending ? "Creating..." : "One Bill for All"}
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        className="gap-1.5 border-emerald-200 dark:border-emerald-900/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 hover:text-emerald-800 dark:hover:text-emerald-300"
                        disabled={!allHavePrices || createSessionBillsMutation.isPending}
                        title={!allHavePrices ? "Set a price for each dog before generating bills" : "A separate draft invoice for each dog"}
                        onClick={() => createSessionBillsMutation.mutate({
                          appointmentIds: allPets.map(p => p.id),
                        })}
                      >
                        {createSessionBillsMutation.isPending
                          ? "Creating..."
                          : allPets.length > 1 ? "Separate Bills" : "Create Bill"}
                      </Button>
                      {/* Delivery, next to the buttons that raise the bill.
                          It does not raise one itself — those two run a
                          duplicate-bill guard this would go round. */}
                      {editAppt && <EmailInvoiceButton appointmentId={editAppt.id} />}
                      </>
                    );
                  })()}
                  <Button variant="outline" onClick={closeEditDialog}>Cancel</Button>
                  <Button onClick={() => handleSaveEdit()} disabled={rescheduleMutation.isPending || workflowMutation.isPending}>
                    {rescheduleMutation.isPending ? "Saving..." : "Save Changes"}
                  </Button>
                </DialogFooter>
              </TabsContent>

              {/* Lauren, 03/11/2026: a shortcut to a dog's codes from the
                  booking, instead of client -> pet -> codes. Same per-dog
                  sub-tab shape as Grooming Report, so a four-dog booking
                  behaves the way staff already expect. */}
              <TabsContent value="codes" className="pt-2">
                {(() => {
                  const allPets = [editAppt, ...editSiblings];
                  if (allPets.length <= 1) {
                    return (
                      <div className="max-h-[70vh] overflow-y-auto pr-1">
                        <PetCodesPanel
                          petId={editAppt.petId}
                          petName={editAppt.petName}
                          codes={editAppt.petMoegoCodeLabels}
                        />
                      </div>
                    );
                  }
                  return (
                    <Tabs defaultValue={String(allPets[0].petId)}>
                      <TabsList className="w-full mb-3">
                        {allPets.map((pet) => (
                          <TabsTrigger key={pet.petId} value={String(pet.petId)} className="flex-1 gap-1.5">
                            <span className="h-5 w-5 rounded-full bg-primary/10 text-primary text-[10px] font-bold flex items-center justify-center shrink-0">
                              {(pet.petName ?? "?")[0]}
                            </span>
                            {pet.petName}
                          </TabsTrigger>
                        ))}
                      </TabsList>
                      {allPets.map((pet) => (
                        <TabsContent key={pet.petId} value={String(pet.petId)} className="mt-0">
                          <div className="max-h-[65vh] overflow-y-auto pr-1">
                            <PetCodesPanel
                              petId={pet.petId}
                              petName={pet.petName}
                              codes={pet.petMoegoCodeLabels}
                            />
                          </div>
                        </TabsContent>
                      ))}
                    </Tabs>
                  );
                })()}
              </TabsContent>

              <TabsContent value="style" className="pt-2">
                {/* Pet tab switcher for multi-pet sessions */}
                {editSiblings.length > 0 && (() => {
                  const allPets = [editAppt, ...editSiblings];
                  return (
                    <div className="flex gap-1 mb-3">
                      {allPets.map(pet => (
                        <button
                          key={pet.id}
                          onClick={() => setSelectedStylePetId(pet.petId)}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                            styleTargetPetId === pet.petId
                              ? "bg-primary text-primary-foreground"
                              : "bg-muted text-muted-foreground hover:bg-muted/80"
                          }`}
                        >
                          <span className="h-4 w-4 rounded-full bg-white/20 flex items-center justify-center text-[9px] font-bold">{(pet.petName ?? "?")[0]}</span>
                          {pet.petName}
                        </button>
                      ))}
                    </div>
                  );
                })()}
                <div className="space-y-3 max-h-[65vh] overflow-y-auto pr-1">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">New Groom Style</p>
                </div>
                <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wide text-primary">Last completed groom</p>
                      {lastCompletedStyle.isLoading ? (
                        <p className="text-xs text-muted-foreground mt-1">Loading the last completed style…</p>
                      ) : lastCompletedStyle.data ? (
                        <>
                          <p className="text-xs text-foreground mt-1">
                            {new Date((lastCompletedStyle.data.completedAt ?? lastCompletedStyle.data.scheduledStart ?? lastCompletedStyle.data.createdAt) as Date).toLocaleDateString("en-AU", { timeZone: getActiveTimeZone(), day: "numeric", month: "short", year: "numeric" })}
                            {lastCompletedStyle.data.staffName ? ` · ${lastCompletedStyle.data.staffName}` : ""}
                          </p>
                          <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{lastCompletedStyle.data.note}</p>
                        </>
                      ) : (
                        <p className="text-xs text-muted-foreground mt-1">No completed groom style has been recorded for this pet yet.</p>
                      )}
                    </div>
                    <Button type="button" variant="outline" size="sm" className="h-7 shrink-0 text-xs" onClick={loadLastCompletedStyle} disabled={!lastCompletedStyle.data}>
                      Use last style
                    </Button>
                  </div>
                  {lastCompletedStyle.data && (
                    <div className="flex flex-wrap gap-1">
                      {lastCompletedStyle.data.bladeSize && <span className="bg-background rounded px-1.5 py-0.5 text-[10px]">Blade: {lastCompletedStyle.data.bladeSize}</span>}
                      {lastCompletedStyle.data.combSize && <span className="bg-background rounded px-1.5 py-0.5 text-[10px]">Comb: {lastCompletedStyle.data.combSize}</span>}
                      {lastCompletedStyle.data.bodyLength && <span className="bg-background rounded px-1.5 py-0.5 text-[10px]">Body: {lastCompletedStyle.data.bodyLength}</span>}
                      {lastCompletedStyle.data.headStyle && <span className="bg-background rounded px-1.5 py-0.5 text-[10px]">Head: {lastCompletedStyle.data.headStyle}</span>}
                      {lastCompletedStyle.data.faceStyle && <span className="bg-background rounded px-1.5 py-0.5 text-[10px]">Face: {lastCompletedStyle.data.faceStyle}</span>}
                      {lastCompletedStyle.data.earStyle && <span className="bg-background rounded px-1.5 py-0.5 text-[10px]">Ears: {lastCompletedStyle.data.earStyle}</span>}
                      {lastCompletedStyle.data.legStyle && <span className="bg-background rounded px-1.5 py-0.5 text-[10px]">Legs: {lastCompletedStyle.data.legStyle}</span>}
                      {lastCompletedStyle.data.tailStyle && <span className="bg-background rounded px-1.5 py-0.5 text-[10px]">Tail: {lastCompletedStyle.data.tailStyle}</span>}
                    </div>
                  )}
                </div>
                {/* History first, the form for a new card below it. Lauren,
                    19/11/2026: "can I move the last groom history up the top then
                    the new area down below.. cause I'm finding the groomers keep
                    putting in the notes (or slack and dont) when It could display
                    their last groom notes more clearly being up the top." The form
                    used to come first, so the last groom's notes sat below a
                    screen of blank boxes. */}
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide pt-1">Full style history</p>
                  {styleNotes.isLoading && <p className="text-xs text-muted-foreground">Loading…</p>}
                  {(styleNotes.data ?? []).length === 0 && !styleNotes.isLoading && <p className="text-xs text-muted-foreground text-center py-4">No style cards yet</p>}
                  {(styleNotes.data ?? []).map(n => (
                    <div key={n.id} className={`rounded-lg border bg-card p-3 text-xs space-y-2 ${(n as any).alertLevel === "danger" ? "border-red-400" : (n as any).alertLevel === "caution" ? "border-amber-400" : ""}`}>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-muted-foreground">{new Date(n.createdAt).toLocaleDateString("en-AU", { timeZone: getActiveTimeZone(), day: "numeric", month: "short", year: "numeric" })}{n.staffName ? ` · ${n.staffName}` : ""}</span>
                          {(n as any).serviceType && <span className="bg-primary/10 text-primary rounded px-1.5 py-0.5 capitalize">{(n as any).serviceType.replace("_"," ")}</span>}
                          {(n as any).alertLevel === "danger" && <span className="bg-red-100 dark:bg-red-950/50 text-red-600 dark:text-red-400 rounded px-1.5 py-0.5 font-semibold">🔴 Danger</span>}
                          {(n as any).alertLevel === "caution" && <span className="bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 rounded px-1.5 py-0.5 font-semibold">⚠ Caution</span>}
                        </div>
                        <div className="flex items-center gap-1">
                          <button className="text-xs text-primary hover:underline" onClick={() => { setEditingStyleNote(null); setStyleNoteForm(styleDraftFromNote(n)); setPhotoPreview(n.photoUrl ?? null); toast.success("Style loaded — edit and save as new"); }}>↩ Use</button>
                          <button className="text-xs text-primary hover:underline ml-1" data-testid="edit-style-card" onClick={() => { setEditingStyleNote({ id: n.id, label: new Date(n.createdAt).toLocaleDateString("en-AU", { timeZone: getActiveTimeZone(), day: "numeric", month: "short", year: "numeric" }) }); setStyleNoteForm(styleDraftFromNote(n)); setPhotoPreview(n.photoUrl ?? null); }}><Pencil className="inline h-3 w-3 mr-0.5" />Edit</button>
                          <button className="text-muted-foreground hover:text-red-500 ml-1" onClick={() => setConfirmDelete({ type: "styleNote", id: n.id, label: new Date(n.createdAt).toLocaleDateString("en-AU", { timeZone: getActiveTimeZone(), day: "numeric", month: "short", year: "numeric" }) })}><Trash2 className="h-3.5 w-3.5" /></button>
                        </div>
                      </div>
                      {(n as any).warnings && <div className={`rounded px-2 py-1 text-xs ${(n as any).alertLevel === "danger" ? "bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300" : "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300"}`}><span className="font-semibold">⚠ </span>{(n as any).warnings}</div>}
                      <div className="flex flex-wrap gap-1">
                        {n.bladeSize && <span className="bg-muted rounded px-1.5 py-0.5">Blade: {n.bladeSize}</span>}
                        {(n as any).combSize && <span className="bg-muted rounded px-1.5 py-0.5">Comb: {(n as any).combSize}</span>}
                        {n.bodyLength && <span className="bg-muted rounded px-1.5 py-0.5">Body: {n.bodyLength}</span>}
                        {(n as any).headStyle && <span className="bg-muted rounded px-1.5 py-0.5">Head: {(n as any).headStyle}</span>}
                        {n.faceStyle && <span className="bg-muted rounded px-1.5 py-0.5">Face: {n.faceStyle}</span>}
                        {n.earStyle && <span className="bg-muted rounded px-1.5 py-0.5">Ears: {n.earStyle}</span>}
                        {(n as any).legStyle && <span className="bg-muted rounded px-1.5 py-0.5">Legs: {(n as any).legStyle}</span>}
                        {n.tailStyle && <span className="bg-muted rounded px-1.5 py-0.5">Tail: {n.tailStyle}</span>}
                      </div>
                      <p className="text-foreground">{n.note}</p>
                      {n.photoUrl && <a href={n.photoUrl} target="_blank" rel="noopener noreferrer"><img src={n.photoUrl} alt="style ref" className="mt-1.5 h-20 w-20 rounded-lg object-cover border hover:opacity-80 transition-opacity" /></a>}
                    </div>
                  ))}
                </div>
                {(styleNotes.data ?? []).length > 0 && (
                  <div className="flex justify-end pt-1">
                    <Button size="sm" variant="outline" className="gap-1.5 text-xs h-7" onClick={() => {
                      const notes = styleNotes.data ?? [];
                      const activePetId = styleTargetPetId ?? editAppt.petId;
                      const allPets = [editAppt, ...editSiblings];
                      const activePet = allPets.find(p => p.petId === activePetId);
                      const petName = activePet?.petName ?? editAppt.petName ?? "Pet";
                      const clientName = [editAppt?.clientFirstName, editAppt?.clientLastName].filter(Boolean).join(" ");
                      const biz = tenantInfo;
                      const logoAbsUrl = biz?.logoUrl ? (biz.logoUrl.startsWith("/") ? `${window.location.origin}${biz.logoUrl}` : biz.logoUrl) : null;
                      const html = `<!DOCTYPE html><html><head><title>Groom Style — ${petName}</title><style>body{font-family:Arial,sans-serif;margin:32px;color:#111}.header{display:flex;align-items:flex-start;justify-content:space-between;border-bottom:2px solid #e5e7eb;padding-bottom:16px;margin-bottom:20px}.header-left{display:flex;align-items:center;gap:14px}.header-logo{height:52px;width:auto;object-fit:contain}.biz-name{font-size:16px;font-weight:700;margin:0 0 3px}.biz-contact{font-size:11px;color:#666;line-height:1.6}.header-right{text-align:right;font-size:11px;color:#888}.header-right strong{display:block;font-size:14px;color:#111;font-weight:600}.card{border:1px solid #ddd;border-radius:6px;padding:12px 16px;margin-bottom:12px;page-break-inside:avoid}.card.danger{border-color:#f87171}.card.caution{border-color:#fbbf24}.meta{font-size:11px;color:#888;margin-bottom:8px;display:flex;gap:8px;flex-wrap:wrap}.badge{background:#f0f0f0;border-radius:4px;padding:2px 8px;font-size:11px}.badge.alert-danger{background:#fee2e2;color:#b91c1c}.badge.alert-caution{background:#fef3c7;color:#92400e}.warning-box{background:#fef3c7;border-radius:4px;padding:6px 10px;margin-bottom:8px;font-size:12px;color:#92400e}.tags{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px}.tag{background:#f0f0f0;border-radius:4px;padding:2px 8px;font-size:11px}.body{font-size:13px}@media print{body{margin:16px}}</style></head><body><div class="header"><div class="header-left">${logoAbsUrl ? `<img src="${logoAbsUrl}" class="header-logo" alt="logo" />` : ""}<div><p class="biz-name">${biz?.name ?? "Grooming Salon"}</p><div class="biz-contact">${biz?.phone ? `<span>${biz.phone}</span><br/>` : ""}${biz?.email ? `<span>${biz.email}</span><br/>` : ""}${biz?.address ? `<span>${biz.address}</span>` : ""}</div></div></div><div class="header-right"><strong>Groom Style History</strong>${clientName}<br/>${petName}<br/>Printed ${new Date().toLocaleDateString("en-AU",{ timeZone: getActiveTimeZone(),day:"numeric",month:"long",year:"numeric"})}</div></div>${notes.map(n=>`<div class="card${(n as any).alertLevel==="danger"?" danger":(n as any).alertLevel==="caution"?" caution":""}"><div class="meta"><span>${new Date(n.createdAt).toLocaleDateString("en-AU",{ timeZone: getActiveTimeZone(),day:"numeric",month:"short",year:"numeric"})}${n.staffName?` · ${n.staffName}`:""}</span>${(n as any).serviceType?`<span class="badge">${(n as any).serviceType.replace("_"," ")}</span>`:""} ${(n as any).alertLevel==="danger"?`<span class="badge alert-danger">🔴 Danger</span>`:(n as any).alertLevel==="caution"?`<span class="badge alert-caution">⚠ Caution</span>`:""}</div>${(n as any).warnings?`<div class="warning-box">⚠ ${(n as any).warnings}</div>`:""}<div class="tags">${[n.bladeSize&&`<span class="tag">Blade: ${n.bladeSize}</span>`,(n as any).combSize&&`<span class="tag">Comb: ${(n as any).combSize}</span>`,n.bodyLength&&`<span class="tag">Body: ${n.bodyLength}</span>`,(n as any).headStyle&&`<span class="tag">Head: ${(n as any).headStyle}</span>`,n.faceStyle&&`<span class="tag">Face: ${n.faceStyle}</span>`,n.earStyle&&`<span class="tag">Ears: ${n.earStyle}</span>`,(n as any).legStyle&&`<span class="tag">Legs: ${(n as any).legStyle}</span>`,n.tailStyle&&`<span class="tag">Tail: ${n.tailStyle}</span>`].filter(Boolean).join("")}</div><div class="body">${n.note}</div></div>`).join("")}</body></html>`;
                      const w = window.open("","_blank","width=800,height=600");
                      if (w){w.document.write(html);w.document.close();w.focus();setTimeout(()=>w.print(),400);}
                      else toast.error("Pop-up blocked.");
                    }}><Printer className="h-3 w-3" /> Print / Save as PDF</Button>
                  </div>
                )}
                </div>
                {editingStyleNote ? (
                  <div className="flex items-center justify-between pt-3">
                    <p className="text-xs font-semibold text-primary uppercase tracking-wide">Editing the card from {editingStyleNote.label}</p>
                    <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={cancelStyleNoteEdit}>Cancel</Button>
                  </div>
                ) : (
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide pt-3">New style card</p>
                )}
                <div className={`rounded-lg border p-3 space-y-3 ${editingStyleNote ? "border-primary/40 bg-primary/5" : "bg-muted/30"}`}>
                  <div className="space-y-1">
                    <Label className="text-xs">Service Type</Label>
                    <Select value={styleNoteForm.serviceType || ""} onValueChange={v => setStyleNoteForm(f => ({ ...f, serviceType: v }))}>
                      <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Select service…" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="full_groom">Full Groom</SelectItem>
                        <SelectItem value="bath_tidy">Bath &amp; Tidy</SelectItem>
                        <SelectItem value="puppy_intro">Puppy Intro</SelectItem>
                        <SelectItem value="deshed">De-shed</SelectItem>
                        <SelectItem value="summer_groom">Summer Groom</SelectItem>
                        <SelectItem value="winter_groom">Winter Groom</SelectItem>
                        <SelectItem value="strip_out">Strip Out</SelectItem>
                        <SelectItem value="other">Other</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="space-y-1"><Label className="text-xs">Blade Size</Label><Input className="h-8 text-xs" placeholder="e.g. #7F, #5" value={styleNoteForm.bladeSize} onChange={e => setStyleNoteForm(f => ({ ...f, bladeSize: e.target.value }))} /></div>
                    <div className="space-y-1"><Label className="text-xs">Comb / Guard</Label><Input className="h-8 text-xs" placeholder="e.g. 16mm" value={styleNoteForm.combSize} onChange={e => setStyleNoteForm(f => ({ ...f, combSize: e.target.value }))} /></div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="space-y-1"><Label className="text-xs">Body Length</Label><Input className="h-8 text-xs" placeholder="e.g. 1cm, short" value={styleNoteForm.bodyLength} onChange={e => setStyleNoteForm(f => ({ ...f, bodyLength: e.target.value }))} /></div>
                    <div className="space-y-1"><Label className="text-xs">Head Style</Label><Input className="h-8 text-xs" placeholder="e.g. Round, flat top" value={styleNoteForm.headStyle} onChange={e => setStyleNoteForm(f => ({ ...f, headStyle: e.target.value }))} /></div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="space-y-1"><Label className="text-xs">Face Style</Label><Input className="h-8 text-xs" placeholder="e.g. Teddy bear" value={styleNoteForm.faceStyle} onChange={e => setStyleNoteForm(f => ({ ...f, faceStyle: e.target.value }))} /></div>
                    <div className="space-y-1"><Label className="text-xs">Ear Style</Label><Input className="h-8 text-xs" placeholder="e.g. Rounded, long" value={styleNoteForm.earStyle} onChange={e => setStyleNoteForm(f => ({ ...f, earStyle: e.target.value }))} /></div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="space-y-1"><Label className="text-xs">Leg Style</Label><Input className="h-8 text-xs" placeholder="e.g. Fluffy, scissored" value={styleNoteForm.legStyle} onChange={e => setStyleNoteForm(f => ({ ...f, legStyle: e.target.value }))} /></div>
                    <TailStylePicker value={styleNoteForm.tailStyle} onChange={tailStyle => setStyleNoteForm(f => ({ ...f, tailStyle }))} />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs flex items-center gap-1"><span className="text-amber-500">⚠</span> Warnings / Alerts</Label>
                    <div className="flex gap-2">
                      <Textarea rows={2} className="text-xs flex-1" placeholder="e.g. Bites left side, warts on back, anxious…" value={styleNoteForm.warnings} onChange={e => setStyleNoteForm(f => ({ ...f, warnings: e.target.value }))} />
                      <div className="flex flex-col gap-1">
                        {(["none","caution","danger"] as const).map(lvl => (
                          <button key={lvl} type="button" onClick={() => setStyleNoteForm(f => ({ ...f, alertLevel: f.alertLevel === lvl ? "" : lvl }))}
                            className={`px-2 py-1 rounded text-[10px] font-semibold border transition-colors ${styleNoteForm.alertLevel === lvl ? lvl === "danger" ? "bg-red-500 text-white border-red-500" : lvl === "caution" ? "bg-amber-400 text-white border-amber-400" : "bg-emerald-500 text-white border-emerald-500" : "bg-transparent text-muted-foreground border-muted"}`}>
                            {lvl === "none" ? "✓ OK" : lvl === "caution" ? "⚠ Caution" : "🔴 Danger"}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Additional Notes</Label>
                    <Textarea rows={2} className="text-xs" placeholder="Any other style instructions, client preferences…" value={styleNoteForm.note} onChange={e => setStyleNoteForm(f => ({ ...f, note: e.target.value }))} />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Reference Photo (optional)</Label>
                    {photoPreview ? (
                      <div className="relative inline-block">
                        <img src={photoPreview} alt="preview" className="h-24 w-24 rounded-lg object-cover border" />
                        <button className="absolute -top-1.5 -right-1.5 bg-background border rounded-full p-0.5 text-muted-foreground hover:text-red-500" onClick={() => { setPhotoPreview(null); setStyleNoteForm(f => ({ ...f, photoUrl: "", photoKey: "" })); }}><X className="h-3 w-3" /></button>
                      </div>
                    ) : (
                      <label className="flex items-center gap-2 cursor-pointer w-fit">
                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground border rounded-md px-2 py-1.5 hover:bg-muted/50"><Camera className="h-3.5 w-3.5" />{photoUploading ? "Uploading..." : "Attach Photo"}</div>
                        <input type="file" accept="image/*" className="hidden" disabled={photoUploading} onChange={async (e) => {
                          const file = e.target.files?.[0]; if (!file) return;
                          setPhotoUploading(true);
                          try {
                            const res = await fetch("/api/upload/style-note-photo", { method: "POST", headers: { "Content-Type": file.type }, body: file });
                            if (!res.ok) throw new Error(await res.text());
                            const { url, key } = await res.json();
                            setStyleNoteForm(f => ({ ...f, photoUrl: url, photoKey: key }));
                            setPhotoPreview(url);
                          } catch (err: any) { toast.error("Photo upload failed: " + (err.message ?? "Unknown error")); }
                          finally { setPhotoUploading(false); e.target.value = ""; }
                        }} />
                      </label>
                    )}
                  </div>
                  {editingStyleNote ? (
                  <Button size="sm" className="w-full" disabled={updateStyleNote.isPending || photoUploading}
                    onClick={() => updateStyleNote.mutate({ id: editingStyleNote.id, ...styleNoteEditFromDraft(styleNoteForm) })}>
                    {updateStyleNote.isPending ? "Saving..." : "Save changes"}
                  </Button>
                  ) : (
                  <Button size="sm" className="w-full" disabled={createStyleNote.isPending || photoUploading}
                    onClick={() => createStyleNote.mutate({
                      petId: styleTargetPetId ?? editAppt.petId,
                      appointmentId: (() => { if (!selectedStylePetId || selectedStylePetId === editAppt.petId) return editAppt.id; const sib = editSiblings.find(s => s.petId === selectedStylePetId); return sib?.id ?? editAppt.id; })(),
                      note: styleNoteForm.note,
                      serviceType: styleNoteForm.serviceType || undefined,
                      bladeSize: styleNoteForm.bladeSize || undefined,
                      combSize: styleNoteForm.combSize || undefined,
                      bodyLength: styleNoteForm.bodyLength || undefined,
                      headStyle: styleNoteForm.headStyle || undefined,
                      faceStyle: styleNoteForm.faceStyle || undefined,
                      earStyle: styleNoteForm.earStyle || undefined,
                      legStyle: styleNoteForm.legStyle || undefined,
                      tailStyle: styleNoteForm.tailStyle || undefined,
                      warnings: styleNoteForm.warnings || undefined,
                      alertLevel: styleNoteForm.alertLevel || undefined,
                      photoUrl: styleNoteForm.photoUrl || undefined,
                      photoKey: styleNoteForm.photoKey || undefined,
                    })}>
                    {createStyleNote.isPending ? "Saving..." : "Save Style Card"}
                  </Button>
                  )}
                </div>
              </TabsContent>

              {/* ── Grooming Report Tab ── */}
              <TabsContent value="report" className="pt-2">
                {(() => {
                  const allPets = [editAppt, ...editSiblings];
                  if (allPets.length <= 1) {
                    return (
                      <div className="max-h-[70vh] overflow-y-auto pr-1">
                        <GroomingReportPanel
                          appt={editAppt}
                          copyFrom={copySnap}
                          onCopyApplied={() => setCopySnap(null)}
                        />
                      </div>
                    );
                  }
                  return (
                    <Tabs defaultValue={String(allPets[0].id)}>
                      <TabsList className="w-full mb-3">
                        {allPets.map(pet => (
                          <TabsTrigger key={pet.id} value={String(pet.id)} className="flex-1 gap-1.5">
                            <span className="h-5 w-5 rounded-full bg-primary/10 text-primary text-[10px] font-bold flex items-center justify-center shrink-0">{(pet.petName ?? "?")[0]}</span>
                            {pet.petName}
                            {reportStatusMap[pet.id] === "sent" && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />}
                            {reportStatusMap[pet.id] === "draft" && <span className="text-[9px] bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 rounded px-1">Draft</span>}
                          </TabsTrigger>
                        ))}
                      </TabsList>
                      {allPets.map(pet => (
                        <TabsContent key={pet.id} value={String(pet.id)} className="mt-0">
                          <div className="max-h-[65vh] overflow-y-auto pr-1">
                            <GroomingReportPanel
                              appt={pet}
                              onCopyToAll={(snap) => setCopySnap(snap)}
                              copyFrom={copySnap}
                              onCopyApplied={() => setCopySnap(null)}
                            />
                          </div>
                        </TabsContent>
                      ))}
                    </Tabs>
                  );
                })()}
              </TabsContent>

            </Tabs>

            </div>

            {/*
              The two things staff need on every tab, in a bar of their
              own below the scroll.

              Andy, 09/11/2026, with MoeGo's panel open: "Show the total
              'estimated price' in Groomigo when an appt is clicked on and
              also the option to be able to 'Take Payment' as the two
              default buttons." Then, seeing the first attempt: "The total
              and take payment button should be a seperate element down
              the bottom so it doesn't cause any overlap."

              Both already existed — SplitPaymentPanel carries the totals
              and the button — but they sit at the BOTTOM of the Details
              tab, so taking a payment meant scrolling past the groomer,
              the times, the discount and the notes, and from the other
              three tabs they were not visible at all.

              The first version was `sticky bottom-0`, which overlapped:
              a sticky child of a scroll container has the content pass
              underneath it, which is what it is for. It is now a sibling
              of the scrolling body rather than a child of it, so there
              is nothing it can overlap.

              It reads payments.forBooking — the same query the panel
              above uses, so TanStack serves both from one fetch and the
              two cannot disagree about the number.
            */}
            <ApptPanelFooter
              appointmentId={editAppt.id}
              unsavedPriceChange={editSiblings.length > 0
                ? draftPriceDelta([editAppt, ...editSiblings].map((pet) => ({ saved: pet.price, draft: siblingPrices[pet.id] })))
                : draftPriceDelta([{ saved: editAppt.price, draft: editForm.price }])}
              onTakePayment={() => {
                setEditTab("details");
                // After the tab has rendered: the payment panel is not in
                // the DOM while another tab is showing.
                requestAnimationFrame(() => {
                  document.getElementById("appt-payment-panel")
                    ?.scrollIntoView({ behavior: "smooth", block: "center" });
                });
              }}
            />
            </>
            );
          })()}
        </DialogContent>
      </Dialog>
      {/* ── Block Out Dialog ── */}
      <BlockoutDialog
        open={showBlockoutDialog}
        onOpenChange={(open) => { setShowBlockoutDialog(open); if (!open) setBlockoutEditing(null); }}
        staff={activeStaff.map(st => ({ id: st.id, name: st.name, colourHex: st.colourHex, photoUrl: (st as { photoUrl?: string | null }).photoUrl }))}
        editing={blockoutEditing}
        defaultStartDate={blockoutDefaultDate}
        onSaved={() => { void refetchBlockouts(); }}
        allowCloseSalon={user?.role === "admin"}
      />
      {/* ── Confirm Delete Dialog ── */}
      <Dialog open={!!confirmDelete} onOpenChange={open => { if (!open) setConfirmDelete(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-600 dark:text-red-400">
              <AlertTriangle className="h-4 w-4" />
              Confirm Deletion
            </DialogTitle>
          </DialogHeader>
          {(() => {
            const sharedPrompt = confirmDelete?.type === "appointment"
              ? deleteBookingPrompt({ petName: confirmDelete.petName, otherDogs: confirmDelete.otherDogs ?? [] })
              : ({ shared: false } as const);
            const busy = deleteBlockoutMutation.isPending || deleteStyleNote.isPending || deleteAppointmentMutation.isPending;
            return (
              <>
                <p className="text-sm text-muted-foreground">
                  {confirmDelete?.type === "blockout"
                    ? <span>Are you sure you want to remove the block-out period <strong className="text-foreground">&ldquo;{confirmDelete.label}&rdquo;</strong>? This cannot be undone.</span>
                    : confirmDelete?.type === "appointment"
                      ? sharedPrompt.shared
                        ? <span><strong className="text-foreground">{sharedPrompt.question}</strong> Financial records are retained without the appointment link. You can undo for 30 seconds afterwards.</span>
                        : <span>Are you sure you want to delete <strong className="text-foreground">{confirmDelete.label}</strong>? Financial records are retained without the appointment link. You can undo for 30 seconds afterwards.</span>
                      : <span>Are you sure you want to delete the style note from <strong className="text-foreground">{confirmDelete?.label}</strong>? This cannot be undone.</span>
                  }
                </p>
                <DialogFooter className="gap-2">
                  <Button variant="outline" onClick={() => setConfirmDelete(null)}>Cancel</Button>
                  {confirmDelete?.type === "appointment" && sharedPrompt.shared ? (
                    <>
                      {/* Two buttons, each saying what it removes. Neither is
                          a plain "Delete": that word is what took both dogs. */}
                      <Button
                        variant="outline"
                        className="border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-950/40"
                        disabled={busy}
                        onClick={() => deleteAppointmentMutation.mutate({ appointmentId: confirmDelete.id, onlyThisDog: true })}
                      >
                        {busy ? "Deleting..." : sharedPrompt.onlyLabel}
                      </Button>
                      <Button
                        variant="destructive"
                        disabled={busy}
                        onClick={() => deleteAppointmentMutation.mutate({ appointmentId: confirmDelete.id })}
                      >
                        {busy ? "Deleting..." : sharedPrompt.allLabel}
                      </Button>
                    </>
                  ) : (
                    <Button
                      variant="destructive"
                      disabled={busy}
                      onClick={() => {
                        if (!confirmDelete) return;
                        if (confirmDelete.type === "blockout") {
                          deleteBlockoutMutation.mutate({ id: confirmDelete.id, wholeGroup: true }, { onSuccess: () => setConfirmDelete(null) });
                        } else if (confirmDelete.type === "appointment") {
                          // No other dog was on screen for this booking, so
                          // only this dog goes. The calendar loads a few days
                          // at a time; a dog on the same booking but another
                          // day is not loaded, and a plain delete would take
                          // it too, unseen. For a dog truly on its own this
                          // is exactly the same delete.
                          deleteAppointmentMutation.mutate({ appointmentId: confirmDelete.id, onlyThisDog: true });
                        } else {
                          deleteStyleNote.mutate({ id: confirmDelete.id }, { onSuccess: () => setConfirmDelete(null) });
                        }
                      }}
                    >
                      {busy ? "Deleting..." : "Delete"}
                    </Button>
                  )}
                </DialogFooter>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>
      {/* ── The whole booking off, in one action and one text ── */}
      <Dialog open={!!confirmWholeCancel} onOpenChange={open => { if (!open) setConfirmWholeCancel(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Cancel the whole booking?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">{confirmWholeCancel?.message}</p>
          <p className="text-xs text-muted-foreground">
            Each is recorded as a cancellation, so it stays on the dogs&rsquo; history and can be
            undone one at a time from here.
          </p>
          <LateFeeOption scheduledStart={confirmWholeCancel?.scheduledStart} checked={chargeLateFee} onChange={setChargeLateFee} />
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setConfirmWholeCancel(null)}>Keep booked</Button>
            <Button
              disabled={cancelWholeBookingMutation.isPending}
              onClick={() => {
                if (!confirmWholeCancel) return;
                const target = confirmWholeCancel;
                const withFee = chargeLateFee && !!target.scheduledStart && isLateCancellation({ scheduledStart: target.scheduledStart });
                cancelWholeBookingMutation.mutate({ appointmentId: target.id }, {
                  onSuccess: () => { if (withFee) lateFee.charge(target.id); },
                });
              }}
            >
              {cancelWholeBookingMutation.isPending ? "Cancelling..." : "Cancel the booking"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── One dog off a family booking ── */}
      <Dialog open={!!confirmNotComing} onOpenChange={open => { if (!open) setConfirmNotComing(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{confirmNotComing?.name} isn&rsquo;t coming?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">{confirmNotComing?.message}</p>
          {/* Said out loud because it is the reason this cancels rather
              than deletes, and the reason it is safe to press. */}
          <p className="text-xs text-muted-foreground">
            It is recorded as a cancellation, so it stays on {confirmNotComing?.name}&rsquo;s history and can be undone from here.
          </p>
          <LateFeeOption scheduledStart={confirmNotComing?.scheduledStart} checked={chargeLateFee} onChange={setChargeLateFee} />
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setConfirmNotComing(null)}>Keep booked</Button>
            <Button
              disabled={workflowMutation.isPending}
              onClick={() => {
                if (!confirmNotComing) return;
                const notComing = confirmNotComing;
                const withFee = chargeLateFee && !!notComing.scheduledStart && isLateCancellation({ scheduledStart: notComing.scheduledStart });
                workflowMutation.mutate(
                  { appointmentId: notComing.id, newState: "cancelled" },
                  {
                    onSuccess: () => {
                      if (withFee) lateFee.charge(notComing.id);
                      setConfirmNotComing(null);
                      /*
                       * The dialog closes rather than staying open on a
                       * stale editAppt. It is loaded into state when the
                       * card is clicked, so after cancelling the PRIMARY
                       * dog it still reads `scheduled` — and
                       * preservesOriginalSchedule would then let a Save
                       * reschedule a cancelled dog, which is the one
                       * thing shared/cancelledAppointment.ts exists to
                       * stop. The card behind now reads one dog fewer.
                       */
                      closeEditDialog();
                    },
                  },
                );
              }}
            >
              {workflowMutation.isPending ? "Saving..." : "Not coming"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/*
        * The stack picker. Opened only where the cards CASCADE — see
        * the day grid — so the desktop, where overlaps split side by
        * side and every card already has its own tap target, is
        * untouched. The component itself takes plain props so it can
        * be rendered in a test; this just turns appointments into
        * them.
        */}
      <AppointmentStackPicker
        open={stackPicker !== null}
        onOpenChange={(open) => { if (!open) setStackPicker(null); }}
        tappedId={stackPicker?.tappedId ?? null}
        onPick={(id) => {
          const appt = filteredAppts.find((a) => a.id === id) as Appt | undefined;
          setStackPicker(null);
          if (appt) openEdit(appt);
        }}
        appointments={(stackPicker?.ids ?? []).flatMap((id) => {
          const appt = filteredAppts.find((a) => a.id === id) as Appt | undefined;
          if (!appt) return [];
          const isCancelled = isCancelledAppointment(appt);
          const svc = SERVICE_COLOURS[appt.serviceType] ?? SERVICE_COLOURS.other;
          return [{
            id,
            /* A raw instant, like every other fmtTime call site. */
            time: fmtTime(new Date(appt.scheduledStart)),
            /* The picker lists the CARDS stacked in one column, so each
               entry names the same dogs its card does. */
            label: formatSharedAppointmentName({
              petNames: [appt, ...sameColumnSiblings(appt, getSiblings(appt))].map((pet) => pet.petName),
              surname: appt.clientLastName,
            }) || (appt.petName ?? "Unnamed"),
            service: SERVICE_LABELS[appt.serviceType] ?? appt.serviceType,
            isCancelled,
            accent: isCancelled ? "#cbd5e1" : svc.border,
          }];
        })}
      />
    </DashboardLayout>
    </HourHeightContext.Provider>
  );
}
