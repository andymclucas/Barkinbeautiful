import DashboardLayout from "@/components/DashboardLayout";
import { SalonLogo } from "@/components/SalonLogo";
import { clientSalonName } from "@shared/salonBrand";
import { VipMark } from "@/components/VipMark";
import { PetCodeWarningBox } from "@/components/PetCodeWarningBox";
import { pickupPrompt, joinPetNames } from "@shared/pickupGroup";
import { cascadeEligible, describeCascadePrompt, shouldAskAboutLinkedCheckIn, inSameParty } from "@shared/linkedWorkflowCascade";
import { stagePressLocked, STAGE_PRESS_MAX_HOLD_MS, STAGE_PRESS_SETTLE_MS } from "@shared/stagePressGuard";
import { trpc } from "@/lib/trpc";
import { splitDaycare } from "@shared/daycareBoard";
import { useBuildVersionReload, buildReloadMode } from "@/hooks/useBuildVersionReload";
import { useBoardFitScale } from "@/hooks/useBoardFitScale";
import { useTvMode } from "@/lib/tvMode";
import { DaycareBoardSection } from "@/components/DaycareBoardSection";
import { useTimezone } from "@/lib/timezone";
import { dayInZone } from "@shared/calendarDay";
import { useFollowSalonDay } from "@/lib/followSalonDay";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Calendar as CalendarPicker } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DAY_STEP_BUTTON, DAY_TODAY_BUTTON } from "@/lib/dayNavigation";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { GroomQuotePanel } from "@/components/GroomQuotePanel";
import { Textarea } from "@/components/ui/textarea";
import { GroomingNoteTab } from "@/components/GroomingNoteTab";
import { PetAvatar } from "@/components/PetAvatar";
import { shiftDateKey } from "@/lib/workflowDates";
import { formatLiveStageElapsed, getLiveStageElapsedSeconds } from "@/lib/workflowStageTimer";
import { useLiveBoard, useReloadBoardOnChange, workflowBoardRefreshOptions, workflowBoardVersionOptions } from "@/lib/workflowBoardRefresh";
import { shouldShowWorkflowRow } from "@/lib/workflowTerminalStates";
import { resolveTimingReviewThreshold } from "@shared/workflowTimingReviewThresholds";
import { groupFamilyWorkflowRows } from "@shared/familyWorkflowGrouping";
import { SessionDogCounts } from "@/components/SessionDogCounts";
import { BATH_PRIORITY_META, BATH_PRIORITY_VALUES, bathQueuePositionMeta, buildBathPriorityQueue, canChangeBathOrder, dogsOnTheSameBathNumber, isBathPriorityMutable } from "@shared/bathPriorityQueue";
import { formatAestTime, formatAestDate } from "@shared/auditTimestamp";
import { AlertTriangle, ArrowDown, ArrowUp, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Clock, Columns3, Dog, ExternalLink, FileText, Filter, GripVertical, Link2, Moon, Plus, RefreshCw, Rows3, Save, Star, Sun, Tv2, Unlink, UserPlus, Users, X } from "lucide-react";
import { WorkflowKanban } from "@/components/WorkflowKanban";
import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useLocation } from "wouter";
import { toast } from "sonner";
import { StaffAvatar } from "@/components/StaffAvatar";
import { useDisplayTheme } from "@/lib/displayTheme";
import { useTheme } from "@/contexts/ThemeContext";
import { QuickAppointmentDialog } from "@/components/QuickAppointmentDialog";
import { MarkOutDialog } from "@/components/MarkOutDialog";
import { dogBoardSummary } from "@shared/dogBoardSummary";
import { collectByTone } from "@shared/collectBy";
import {
  WorkflowBoardTable, formatDuration, fmtTime, stageColour,
  STAGES, TERMINAL_STAGES, ALL_STAGE_OPTIONS, NEXT_STAGE, PREV_STAGE,
  SERVICE_COLOUR, SERVICE_LABEL, type StageKey,
} from "@/components/WorkflowBoardTable";
import { SERVICE_TYPES } from "@shared/serviceTypes";


// ─── Main component ───────────────────────────────────────────────────────────
/**
 * The board toolbar, built to hold its own above the table.
 *
 * The outline button is deliberately soft — `border-border/80` over
 * `bg-card/60` — which is right for a button sitting in a form and wrong
 * for one sitting above 34 rows of coloured stage chips, where it simply
 * disappears. Andy, 05/11/2026: "Make the header slightly larger with the
 * buttons also larger & more prominent in all theme modes."
 *
 * Drawn from --foreground and --card rather than a light rule plus a dark
 * override, so ONE definition stays true in both themes instead of two
 * that drift apart. Same reasoning as .surface-raised in index.css, and
 * the reason this is a constant rather than eight copies of a class list:
 * the next person to add a control to this toolbar gets it for free.
 *
 * The `data-[size=default]` height is for SelectTrigger, which sets its
 * own height through that attribute and would otherwise out-specify a
 * plain h-10.
 */
const BOARD_CONTROL =
  "h-10 data-[size=default]:h-10 text-[0.9375rem] bg-card border-foreground/25 " +
  "shadow-sm hover:border-primary/50 hover:bg-primary/5 " +
  // The dark: duplicates are load-bearing, not belt-and-braces. Both Button
  // and SelectTrigger carry their own `dark:bg-input/20` and
  // `dark:hover:bg-input/40`, and tailwind-merge does NOT treat a
  // dark:-prefixed utility as conflicting with an unprefixed one — so a
  // plain `bg-card` is simply outranked in dark mode and the control stays
  // as washed out as before. Naming the dark variants here is what makes
  // twMerge drop theirs. Checked against the merged class list, not assumed.
  "dark:bg-card dark:hover:bg-primary/10";

export default function WorkflowBoard() {
  /**
   * The board is left open all day and cast to a screen in the salon,
   * so it goes just as stale as the wall display did — but staff type
   * into it, so it says so rather than reloading under them.
   */
  /*
   * Per device, not per page load. The board reloads itself in TV mode when
   * a new build ships, and a plain useState meant that reload dropped the
   * wall screen back to the staff board — see client/src/lib/tvMode.ts.
   */
  const { tvMode, setTvMode } = useTvMode();
  // TV mode returns before DashboardLayout mounts, so it asks for the
  // salon's name and logo itself.
  const { data: salonBrand } = trpc.settings.getTenantInfo.useQuery({});
  const [newBuildAvailable, setNewBuildAvailable] = useState(false);
  /**
   * TV mode reloads itself; the staff board asks first.
   *
   * It used to ask in both. But TV mode is an early return with its
   * own JSX and the "running an old version" banner lives in the other
   * branch, so the wall screen was notified into a void — it never
   * reloaded and nothing ever said so. Andy, 30/10/2026, sent a photo
   * of the TV showing a collect-by badge in a format this codebase no
   * longer produces.
   *
   * Safe because TV mode renders the table readOnly: nobody is typing
   * into it, which is the whole reason the staff board only notifies.
   */
  useBuildVersionReload({
    mode: buildReloadMode(tvMode),
    onNewBuild: useCallback(() => setNewBuildAvailable(true), []),
  });
  const [location, navigate] = useLocation();
  const reviewParams = new URLSearchParams(location.split("?")[1] ?? "");
  const reviewDate = reviewParams.get("date");
  const reviewAppointmentId = Number(reviewParams.get("reviewAppointment"));
  const hasReviewAppointmentFocus = Number.isInteger(reviewAppointmentId) && reviewAppointmentId > 0;
  /**
   * The salon's clock, not the viewer's and not a hardcoded offset.
   *
   * This was `Date.now() + 10 * 3600000`, which is Brisbane's +10 written
   * as arithmetic. Correct in Queensland, an hour out in any zone that
   * observes daylight saving, and enough to name the wrong day near
   * midnight. "Which dogs are in today" has to be the salon's answer or
   * two staff on different clocks see different boards — the same rule
   * lib/timezone.ts states.
   */
  const { salonTimezone } = useTimezone();
  const [boardDatePickerOpen, setBoardDatePickerOpen] = useState(false);
  const [boardDate, setBoardDate] = useState(() => {
    if (reviewDate && /^\d{4}-\d{2}-\d{2}$/.test(reviewDate)) return reviewDate;
    return dayInZone(Date.now(), salonTimezone) ?? new Date().toISOString().slice(0, 10);
  });

  // Shared with the standalone TV display page, so a device keeps one choice
  // across both. Light by default — staff asked for the white background.
  const { theme: tvTheme, toggle: toggleTvTheme, isDark: tvIsDark } = useDisplayTheme();
  const { setDarkSurface } = useTheme();
  // Only while the TV overlay is up; the board itself follows the app theme.
  // Claimed through the theme context rather than written here: this used to
  // set the class on <html> directly and remove it on unmount, which turned
  // the whole app light the moment anyone opened the board.
  const tvWantsDark = tvMode && tvTheme === "dark";
  useEffect(() => {
    if (!tvWantsDark) return;
    setDarkSurface(true);
    return () => setDarkSurface(false);
  }, [tvWantsDark, setDarkSurface]);
  const [showCompleted, setShowCompleted] = useState(false);
  /* Simple mode (Andy, 23/11/2026): the day as columns with one simple card
     per dog. Remembered per device, because the front desk and a groomer's
     tablet may want different views; browser storage can be missing or
     refuse, and then it simply starts in the full board. */
  const [simpleMode, setSimpleModeState] = useState<boolean>(() => {
    try { return window.localStorage.getItem("groomigo.workflow.simpleMode") === "1"; } catch { return false; }
  });
  const setSimpleMode = (on: boolean) => {
    setSimpleModeState(on);
    try { window.localStorage.setItem("groomigo.workflow.simpleMode", on ? "1" : "0"); } catch { /* not remembered, still switched */ }
  };
  const [stageFilter, setStageFilter] = useState<string>("__all__");
  const [groomerFilter, setGroomerFilter] = useState<string>("__all__");
  const [familyFilter, setFamilyFilter] = useState<number | null>(null);
  const [bathGroupPopup, setBathGroupPopup] = useState<{ appointmentId: number; petName: string; bathPriority: number | null } | null>(null);
  /**
   * Two dogs have just landed on the same bath number. Ask.
   *
   * Andy, 10/11/2026: "Some dogs can be bathed together - so if they are
   * assigned the same priority number give the option to say 'bath these
   * dogs together?' and tick yes or no."
   *
   * Same shape as the family check-in prompt, and the same reason: two
   * dogs sharing a number is not the same as two dogs sharing a bath,
   * and the board must not decide which. Saying no leaves them exactly
   * as they are — two items on one number, which already works.
   *
   * It fires on the ACTION, not on the state, so it cannot nag: setting
   * a number asks once, and nothing asks again until somebody sets one.
   */
  const [bathTogetherPrompt, setBathTogetherPrompt] = useState<{
    appointmentId: number;
    petName: string;
    priorityLabel: string;
    others: { id: number; petName: string }[];
  } | null>(null);
  const [bathGroupSelectedIds, setBathGroupSelectedIds] = useState<number[]>([]);
  const [bathGroupPriority, setBathGroupPriority] = useState<string>("__keep__");
  const [bathQueueDragId, setBathQueueDragId] = useState<number | null>(null);
  const [petPopup, setPetPopup] = useState<null | {
    /** The APPOINTMENT id. `petId` below is the dog. */
    id: number; petId: number | null; petName: string; petBreed: string | null; petAlertLevel: string | null;
    petWarnings: string | null; staffName: string | null; notes: string | null;
    workflowState: string; checkedInAt: number | null; stageStartedAt: number | null;
    bathingStartedAt: number | null; bathingCompletedAt: number | null;
    dryingStartedAt: number | null; dryingCompletedAt: number | null;
    groomingStartedAt: number | null; groomingCompletedAt: number | null;
    readyAt: number | null; completedAt: number | null; scheduledStart: Date | string | number;
    /** Latest grooming note already recorded against this appointment. */
    groomStyleNote?: string | null;
    /** The dog's codes as stored, for the red Warnings box. */
    petMoegoCodeLabels?: string | null;
    /** On an active plan — the VIP badge beside the name. */
    isVipMember?: boolean;
  }>(null);
  const [editingNotes, setEditingNotes] = useState<string>("");
  const [savingNotes, setSavingNotes] = useState(false);
  /*
   * Lauren via Andy, 04/11/2026: "on the workflow can we add the
   * grooming notes tab to the dogs card to easily update the days
   * grooming notes and save from there?"
   *
   * Two notes live on this card and they are NOT the same thing.
   * Appointment notes are about today's visit — "SORE BACK - #7" — and
   * live on the appointment. Grooming notes are the dog's styling
   * record, kept per pet in groom_style_notes, and are what the next
   * groomer reads before picking up the clippers. Tabs rather than one
   * box, so neither is typed into the other.
   */
  const [notesTab, setNotesTab] = useState<"appointment" | "grooming">("appointment");
  const [now, setNow] = useState(Date.now());

  /*
   * Follow the salon into the new day. See client/src/lib/followSalonDay.ts
   * — shared with WorkflowDisplay precisely because this bug was fixed
   * there and not here, and "Open TV Screen" drives THIS page, so the
   * salon's wall screen went on showing yesterday every morning.
   */
  const salonToday = dayInZone(now, salonTimezone) ?? "";
  useFollowSalonDay(salonToday, setBoardDate);
  const dragApptId = useRef<number | null>(null);
  const [checkInFamilyPrompt, setCheckInFamilyPrompt] = useState<{
    appointmentId: number;
    fields: Record<string, unknown>;
    petName: string;
    linked: { id: number; petName: string }[];
  } | null>(null);
  const [outConfirm, setOutConfirm] = useState<{ id: number; petName: string } | null>(null);
  const [pickupMessageAppointment, setPickupMessageAppointment] = useState<{ id: number; petName: string } | null>(null);
  const [selectedPickupRecipientId, setSelectedPickupRecipientId] = useState<string>("");
  // Family link state
  const [familyLinkPopup, setFamilyLinkPopup] = useState<{ apptId: number; petId: number; petName: string; petFamilyGroupId: number | null } | null>(null);
  const [familySearch, setFamilySearch] = useState("");
  const { data: familySearchResults } = trpc.family.searchPets.useQuery(
    { query: familySearch, excludePetId: familyLinkPopup?.petId },
    { enabled: !!familyLinkPopup && familySearch.length >= 2 }
  );
  const linkPetsMutation = trpc.family.linkPets.useMutation({
    onSuccess: () => { toast.success("Dogs linked as family!"); setFamilyLinkPopup(null); setFamilySearch(""); refetch(); },
    onError: (e) => toast.error(e.message),
  });
  const unlinkPetMutation = trpc.family.unlinkPet.useMutation({
    onSuccess: () => { toast.success("Family link removed"); setFamilyLinkPopup(null); refetch(); },
    onError: (e) => toast.error(e.message),
  });

  // Tick each second so every active stage tracker is visibly live.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (reviewDate && /^\d{4}-\d{2}-\d{2}$/.test(reviewDate) && reviewDate !== boardDate) setBoardDate(reviewDate);
  }, [boardDate, reviewDate]);

  const { data: boardData, refetch, isLoading } = trpc.workflow.getBoard.useQuery(
    { date: boardDate },
    workflowBoardRefreshOptions,
  );
  const liveBoardConnected = useLiveBoard(boardDate, refetch);
  const { data: boardVersion } = trpc.workflow.getBoardVersion.useQuery({ date: boardDate }, { ...workflowBoardVersionOptions, enabled: !liveBoardConnected });
  useReloadBoardOnChange(boardVersion, refetch);
  const { data: staffList } = trpc.workflow.getStaff.useQuery({});
  const { data: timingReviewThresholds } = trpc.workflowReview.getBoardThresholds.useQuery({});
  const { data: pickupRecipients, isLoading: pickupRecipientsLoading, error: pickupRecipientsError } = trpc.sms.getPickupRecipients.useQuery(
    { appointmentId: pickupMessageAppointment?.id ?? 0 },
    { enabled: Boolean(pickupMessageAppointment), retry: false },
  );

  useEffect(() => {
    if (!pickupRecipients?.recipients.length) return;
    if (!pickupRecipients.recipients.some(recipient => String(recipient.id) === selectedPickupRecipientId)) {
      // Default to whoever the appointment card says to ring, falling back
      // to the owner. Without this, picking Rochelle on the booking changed
      // nothing at the moment it mattered.
      const preferred = pickupRecipients.chosenRecipientId;
      setSelectedPickupRecipientId(String(preferred ?? pickupRecipients.recipients[0]!.id));
    }
  }, [pickupRecipients, selectedPickupRecipientId]);

  useEffect(() => {
    if (!hasReviewAppointmentFocus || !boardData?.some(appointment => appointment.id === reviewAppointmentId)) return;
    const timer = window.setTimeout(() => document.getElementById(`workflow-appointment-${reviewAppointmentId}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 100);
    return () => window.clearTimeout(timer);
  }, [boardData, hasReviewAppointmentFocus, reviewAppointmentId]);

  /*
   * Each dog's stage buttons are held from a press until the board has
   * redrawn, and a moment longer, so the second tap of an impatient
   * double-press cannot land on the NEXT stage's button. Keyed by
   * appointment; the value is when the hold ends. shared/stagePressGuard.ts.
   */
  const stageHoldUntil = useRef(new Map<number, number>());
  const updateStage = trpc.workflow.updateStage.useMutation({
    onError: (e) => {
      // A press from a screen that was behind: not an error to shout about.
      if (e.data?.code === "CONFLICT") toast.info(e.message, { duration: 8000 });
      else toast.error(e.message);
    },
    // Hook-level, not per-call: per-call callbacks only fire for the most
    // recent press, and a hold that is never released is a dog nobody can move.
    onSettled: (_data, _error, variables) => {
      const release = () => {
        if (variables?.workflowState !== undefined) {
          stageHoldUntil.current.set(variables.appointmentId, Date.now() + STAGE_PRESS_SETTLE_MS);
        }
      };
      Promise.resolve(refetch()).then(release, release);
    },
  });
  /**
   * Ticking an extra off from the board.
   *
   * Lauren, 27/10/2026: bathers need to mark a teeth clean or a de-matt
   * done so nobody has to walk out the back and ask. The board refetches
   * so every screen in the salon shows the tick, not just this one.
   */
  const toggleAddOn = trpc.appointmentAddOns.setDone.useMutation({
    onSuccess: () => refetch(),
    onError: (e) => toast.error(e.message),
  });

  const setBathPriority = trpc.workflow.setBathPriority.useMutation({
    onSuccess: ({ updated }, variables) => {
      toast.success(updated > 1 ? `Bath priority updated for ${updated} linked dogs` : "Bath priority updated");
      /*
       * Worked out from the rows already in hand with the new number
       * applied locally, because refetch has not landed yet and reading
       * boardData here would ask about the number this dog had a moment
       * ago. The same trick the pickup prompt uses two screens down.
       */
      const priority = (variables as { bathPriority?: number | null } | undefined)?.bathPriority ?? null;
      const appointmentId = (variables as { appointmentId?: number } | undefined)?.appointmentId;
      if (priority !== null && typeof appointmentId === "number") {
        const rows = (boardData ?? []).map((row) =>
          row.id === appointmentId ? { ...row, bathPriority: priority } : row);
        const others = dogsOnTheSameBathNumber(appointmentId, rows as never);
        if (others.length > 0) {
          const self = rows.find((row) => row.id === appointmentId);
          setBathTogetherPrompt({
            appointmentId,
            petName: self?.petName?.trim() || "this dog",
            priorityLabel: BATH_PRIORITY_META[priority as typeof BATH_PRIORITY_VALUES[number]]?.label ?? String(priority),
            others: (others as { id: number; petName?: string | null }[])
              .map((row) => ({ id: row.id, petName: row.petName?.trim() || "a dog" })),
          });
        }
      }
      refetch();
    },
    onError: (error) => toast.error(error.message),
  });
  const setBathGroup = trpc.workflow.setBathGroup.useMutation({
    onSuccess: ({ updated, groupId }) => {
      toast.success(groupId ? `${updated} dogs will share the same bath priority` : "Bath coordination removed");
      setBathGroupPopup(null);
      setBathGroupSelectedIds([]);
      refetch();
    },
    onError: (error) => toast.error(error.message),
  });
  /*
   * The bath team sees the bath order and cannot change it (Lauren,
   * 13/11/2026). Decided by the salon role on the caller's own staff
   * record; the server enforces the same rule on every bath-order write.
   * Until the role has loaded nothing is locked, which only matters for
   * the half-second before it arrives, and the server still refuses.
   */
  const { data: myStaffProfile } = trpc.staff.getMyProfile.useQuery(undefined, { retry: false });
  const bathOrderLocked = !canChangeBathOrder(myStaffProfile?.role);
  const reorderBathQueue = trpc.workflow.reorderBathQueue.useMutation({
    onSuccess: () => { toast.success("Bath queue reordered"); setBathQueueDragId(null); refetch(); },
    onError: (error) => { setBathQueueDragId(null); toast.error(error.message); },
  });

  /**
   * Checking a dog in, asking first whether its party comes too.
   *
   * Andy, 27/10/2026: "Perhaps a button that pops up to say 'would you
   * like to check in all dogs related to this family?'" — asked, never
   * assumed. Only check-in does this; bath, dry and groom are each dog's
   * own, because two dogs share a car and not a bath.
   *
   * The linked dogs are worked out from the board rows already in hand,
   * using the same rule the server uses (inSameParty): shared booking
   * session, else same family at the same time. A shared bath is NOT a
   * party; see shared/linkedWorkflowCascade.ts. Only dogs still
   * at "scheduled" are offered — one already in the bath must not be
   * dragged backwards.
   */
  const linkedStillToArrive = useCallback((appointmentId: number) => {
    const rows = boardData ?? [];
    const self = rows.find(r => r.id === appointmentId);
    if (!self) return [];
    const sameParty = (r: typeof self) => inSameParty(self as any, r as any);
    return rows.filter(r =>
      r.id !== appointmentId && sameParty(r)
      && r.workflowState === "scheduled"
      && cascadeEligible(String((r as any).status ?? "confirmed"), r.workflowState),
    );
  }, [boardData]);

  const update = useCallback((appointmentId: number, fields: Omit<Parameters<typeof updateStage.mutate>[0], 'appointmentId'>, options?: { petName?: string | null }) => {
    // Ask before bringing the rest of the party in with this dog.
    // Only when it has not been answered: "Just this dog" arrives as false,
    // and asking again on false made that button reopen the question forever.
    if (fields.workflowState === "checked_in" && (fields as any).alsoCheckInLinked === undefined) {
      const linked = linkedStillToArrive(appointmentId);
      if (shouldAskAboutLinkedCheckIn(fields as any, linked.length)) {
        setCheckInFamilyPrompt({
          appointmentId,
          fields,
          petName: options?.petName ?? "this dog",
          linked: linked.map(r => ({ id: r.id, petName: r.petName ?? "a dog" })),
        });
        return true;
      }
    }
    let expectedFromState: string | undefined;
    if (fields.workflowState !== undefined) {
      if (stagePressLocked(stageHoldUntil.current.get(appointmentId), Date.now())) {
        toast.info("One moment. The board is still updating that dog.", { id: "stage-hold", duration: 2500 });
        return false;
      }
      stageHoldUntil.current.set(appointmentId, Date.now() + STAGE_PRESS_MAX_HOLD_MS);
      // The stage this screen is showing, so the server can refuse the
      // press if somebody else has already moved the dog.
      expectedFromState = (boardData ?? []).find(row => row.id === appointmentId)?.workflowState;
    }
    // mutateAsync, not per-call onSuccess: per-call callbacks only fire for
    // the most recent press, so moving a second dog before the first reply
    // came back used to lose the first dog's pickup-text prompt.
    updateStage.mutateAsync({ appointmentId, ...fields, ...(expectedFromState ? { expectedFromState } : {}) }).then(() => {
      {
        // Send the "ready for pickup" text prompt the moment a dog actually
        // becomes ready — not after they've already been marked OUT, since
        // by then they may already be gone.
        if (fields.workflowState === "ready") {
          // One text per family. Lauren, 13/10: "it's a double dog family
          // so best to have both dogs names and just text once." Prompting
          // on the first dog would tell the owner to come while the second
          // was still on the table.
          //
          // Decided with the same shared function the server uses, from
          // the board rows already in hand — this dog's new state is
          // applied locally because boardData has not refetched yet.
          const rows = boardData ?? [];
          const justReady = rows.find(row => row.id === appointmentId);
          const siblings = rows
            .filter(row => justReady && row.clientId === justReady.clientId)
            .map(row => ({
              appointmentId: row.id,
              petName: row.petName,
              workflowState: row.id === appointmentId ? "ready" : row.workflowState,
              serviceType: row.serviceType,
            }));
          const group = siblings.length > 0
            ? pickupPrompt(siblings)
            : { prompt: true, appointmentIds: [appointmentId], petNames: [options?.petName ?? "this dog"], waitingFor: [] };

          if (group.prompt) {
            setPickupMessageAppointment({ id: appointmentId, petName: joinPetNames(group.petNames) });
            setSelectedPickupRecipientId("");
          } else if (group.waitingFor.length > 0) {
            toast.info(
              `${options?.petName ?? "This dog"} is ready`,
              { description: `Holding the pickup text until ${joinPetNames(group.waitingFor)} ${group.waitingFor.length === 1 ? "is" : "are"} done, so the family gets one message.` },
            );
          }
        }
      }
    }, () => { /* the mutation's own onError has already told the user */ });
    return true;
  }, [updateStage, linkedStillToArrive, boardData]);

  const sendPickupMessage = trpc.sms.sendPickupMessage.useMutation({
    onSuccess: result => {
      if (!result.success) {
        toast.error(`The pickup text to ${result.recipientName} did not send${result.error ? `: ${result.error}` : ""}`);
        return;
      }
      void unsentHeldTexts.refetch();
      toast.success(`Pickup message sent to ${result.recipientName}`);
      setPickupMessageAppointment(null);
      setSelectedPickupRecipientId("");
    },
    onError: error => toast.error(error.message),
  });
  // Fix desk 0189: hold the text until a time staff pick, no earlier than
  // 2.5 hours after drop-off (shared/scheduledPickupText.ts).
  const [pickupSendAt, setPickupSendAt] = useState<string>("now");
  const pickupUtils = trpc.useUtils();
  const closePickupDialog = () => { setPickupMessageAppointment(null); setSelectedPickupRecipientId(""); setPickupSendAt("now"); };
  const schedulePickupMessage = trpc.sms.schedulePickupMessage.useMutation({
    onSuccess: result => {
      toast.success(`Pickup text to ${result.recipientName} will go at ${result.sendAtLabel}`);
      closePickupDialog();
    },
    onError: error => toast.error(error.message),
  });
  // Held texts that did not go, shown on the board so nobody is left
  // thinking the client was told (review of 0189).
  const unsentHeldTexts = trpc.sms.unsentHeldPickupTexts.useQuery(undefined, { refetchInterval: 60_000 });
  const dismissHeldText = trpc.sms.dismissHeldPickupText.useMutation({
    onSuccess: () => { void unsentHeldTexts.refetch(); },
    onError: error => toast.error(error.message),
  });
  const cancelHeldPickupMessage = trpc.sms.cancelScheduledPickupMessage.useMutation({
    onSuccess: () => {
      toast.success("Held pickup text cancelled");
      void pickupUtils.sms.getPickupRecipients.invalidate();
    },
    onError: error => toast.error(error.message),
  });

  const completeAppointment = useCallback((appointment: { id: number; petName?: string | null }, extraFields: Record<string, unknown> = {}) => {
    if (stagePressLocked(stageHoldUntil.current.get(appointment.id), Date.now())) {
      toast.info("One moment. The board is still updating that dog.", { id: "stage-hold", duration: 2500 });
      return false;
    }
    stageHoldUntil.current.set(appointment.id, Date.now() + STAGE_PRESS_MAX_HOLD_MS);
    const expectedFromState = (boardData ?? []).find(row => row.id === appointment.id)?.workflowState;
    updateStage.mutate({
      appointmentId: appointment.id,
      workflowState: "complete",
      completedAt: Date.now(),
      ...extraFields,
      ...(expectedFromState ? { expectedFromState } : {}),
    } as Parameters<typeof updateStage.mutate>[0]);
    return true;
  }, [boardData, updateStage]);

  const advanceStage = useCallback((appt: { id: number; petName?: string | null; workflowState: string }) => {
    const next = NEXT_STAGE[appt.workflowState as StageKey];
    if (!next) return;
    if (appt.workflowState === "ready") {
      // Going home always asks first: the same "Mark as Out?" question the
      // OUT button opens, instead of marking the dog out on one press.
      setOutConfirm({ id: appt.id, petName: appt.petName ?? "this dog" });
      return;
    }
    const now = Date.now();
    const timeFields: Record<string, number | null> = {};
    if (next === "checked_in") timeFields.checkedInAt = now;
    if (next === "ready") timeFields.readyAt = now;
    if (next === "complete") timeFields.completedAt = now;
    update(appt.id, { workflowState: next, ...timeFields }, { petName: appt.petName });
  }, [update]);

  const revertStage = useCallback((appt: { id: number; workflowState: string }) => {
    const prev = PREV_STAGE[appt.workflowState as StageKey];
    if (!prev) return;
    update(appt.id, { workflowState: prev });
  }, [update]);

  /**
   * Day care comes off the grooming board entirely.
   *
   * Those dogs sat in the twelve-state machine with bath, dry and
   * groom columns they will never use. They get their own section
   * below, so the stage filters and the family grouping above apply
   * only to dogs actually being groomed.
   */
  const { grooming: groomingBoard, daycare: daycareBoard } = useMemo(
    () => splitDaycare(boardData ?? []),
    [boardData],
  );

  const rows = groupFamilyWorkflowRows(groomingBoard.filter(a =>
    shouldShowWorkflowRow({ state: a.workflowState, showCompleted, stageFilter }) &&
    (groomerFilter === "__all__" || String(a.staffId) === groomerFilter) &&
    (stageFilter === "__all__" || a.workflowState === stageFilter) &&
    (familyFilter === null || (a as any).petFamilyGroupId === familyFilter)
  ));

  /**
   * Day care is filtered only by the groomer picker. The stage filters
   * name stages a day care dog does not have, so "show me the dogs
   * waiting for a bath" should empty this section rather than leave it
   * showing everybody.
   */
  const daycareRows = daycareBoard.filter((a) =>
    (groomerFilter === "__all__" || String(a.staffId) === groomerFilter)
    && stageFilter === "__all__"
    && (showCompleted || a.workflowState !== "complete")
  );
  const bathQueue = useMemo(() => buildBathPriorityQueue(boardData ?? []), [boardData]);
  const bathQueueByAppointmentId = useMemo(() => {
    const queueItems = new Map<number, (typeof bathQueue)[number]>();
    for (const item of bathQueue) for (const itemRow of item.rows) queueItems.set(itemRow.id, item);
    return queueItems;
  }, [bathQueue]);
  const bathQueueRepresentativeIds = useMemo(() => bathQueue.map((item) => item.rows[0]!.id), [bathQueue]);
  const bathGroupCandidates = useMemo(() => (boardData ?? []).filter((appointment) => isBathPriorityMutable(appointment.workflowState)), [boardData]);
  const reorderBathQueueByRepresentative = useCallback((draggedId: number, targetId: number) => {
    if (bathOrderLocked || draggedId === targetId || reorderBathQueue.isPending) return;
    const nextIds = [...bathQueueRepresentativeIds];
    const fromIndex = nextIds.indexOf(draggedId);
    const targetIndex = nextIds.indexOf(targetId);
    if (fromIndex < 0 || targetIndex < 0) return;
    nextIds.splice(fromIndex, 1);
    nextIds.splice(targetIndex, 0, draggedId);
    reorderBathQueue.mutate({ date: boardDate, orderedQueueRepresentativeIds: nextIds });
  }, [bathOrderLocked, bathQueueRepresentativeIds, boardDate, reorderBathQueue]);
  const moveBathQueueItem = useCallback((representativeId: number, direction: -1 | 1) => {
    const index = bathQueueRepresentativeIds.indexOf(representativeId);
    const nextId = bathQueueRepresentativeIds[index + direction];
    if (index < 0 || !nextId) return;
    reorderBathQueueByRepresentative(representativeId, nextId);
  }, [bathQueueRepresentativeIds, reorderBathQueueByRepresentative]);

  const popupStageTimer = petPopup ? formatLiveStageElapsed(getLiveStageElapsedSeconds(petPopup, now)) : null;
  const selectedPickupRecipient = pickupRecipients?.recipients.find(recipient => String(recipient.id) === selectedPickupRecipientId) ?? null;
  const pickupMessagePreview = selectedPickupRecipient && pickupMessageAppointment
    ? `Hi ${selectedPickupRecipient.name.split(" ")[0] || "there"}! ${pickupMessageAppointment.petName} is all done and looking fabulous at ${clientSalonName(salonBrand?.name)}. Come pick them up whenever you're ready! 🐾✨`
    : null;

  // Everyone the query returns is rostered — it filters on that — so the
  // only question left is which job a given person does.
  //
  // Lauren, 08/10/2026: "I can't select myself still for bathing and
  // drying." Her salon role is `owner`, and bathers used to require
  // `bather` or `groomer`, so the person who owns the place could not be
  // put down as having washed a dog she had just washed.
  const groomers = staffList?.filter(s => s.role !== "bather") ?? [];
  // Anyone on the roster can bathe or dry. In a salon this size the owner
  // and the groomers do it constantly, and a list that excludes them means
  // the work goes unrecorded — which then skews the timing analytics that
  // are built on who did what.
  const bathers = staffList ?? [];

  const performanceSnapshot = useMemo(() => {
    type Metric = { total: number; count: number; reviews: number };
    type Person = { staffId: number; name: string; bath: Metric; dry: Metric; groom: Metric; total: Metric };
    const people = new Map<number, Person>();
    const ensure = (id: number | null | undefined) => {
      if (!id) return null;
      const known = people.get(id);
      if (known) return known;
      const entry: Person = {
        staffId: id,
        name: staffList?.find(s => s.id === id)?.name ?? "Unassigned",
        bath: { total: 0, count: 0, reviews: 0 },
        dry: { total: 0, count: 0, reviews: 0 },
        groom: { total: 0, count: 0, reviews: 0 },
        total: { total: 0, count: 0, reviews: 0 },
      };
      people.set(id, entry);
      return entry;
    };
    const add = (metric: Metric, minutes: number, reviewAfter: number) => {
      if (minutes < 0) return;
      metric.total += minutes;
      metric.count += 1;
      if (minutes > reviewAfter) metric.reviews += 1;
    };

    for (const appointment of boardData ?? []) {
      const bath = appointment.bathingStartedAt && appointment.bathingCompletedAt
        ? Math.floor((appointment.bathingCompletedAt - appointment.bathingStartedAt) / 60000) : null;
      const dry = appointment.dryingStartedAt && appointment.dryingCompletedAt
        ? Math.floor((appointment.dryingCompletedAt - appointment.dryingStartedAt) / 60000) : null;
      const groom = appointment.groomingStartedAt && appointment.groomingCompletedAt
        ? Math.floor((appointment.groomingCompletedAt - appointment.groomingStartedAt) / 60000) : null;
      const total = appointment.checkedInAt && appointment.completedAt
        ? Math.floor((appointment.completedAt - appointment.checkedInAt) / 60000) : null;
      const bather = ensure(appointment.bathStaffId);
      const dryer = ensure(appointment.dryStaffId);
      const groomer = ensure(appointment.staffId);
      const threshold = resolveTimingReviewThreshold({ breed: appointment.petBreed, weightKg: appointment.petWeightKg, weight: appointment.petWeight }, timingReviewThresholds?.rules ?? []);
      if (bath !== null && bather) add(bather.bath, bath, threshold.thresholds.bathMinutes);
      if (dry !== null && dryer) add(dryer.dry, dry, threshold.thresholds.dryMinutes);
      if (groom !== null && groomer) add(groomer.groom, groom, threshold.thresholds.groomMinutes);
      if (total !== null && groomer) add(groomer.total, total, threshold.thresholds.totalMinutes);
    }
    return Array.from(people.values()).filter(person => person.bath.count + person.dry.count + person.groom.count + person.total.count > 0);
  }, [boardData, staffList, timingReviewThresholds]);

  const today = dayInZone(Date.now(), salonTimezone) ?? "";
  const isToday = boardDate === today;

  // ─── TV Mode ────────────────────────────────────────────────────────────────
  // ── One table, two modes ────────────────────────────────────────────────────
  // TV mode renders exactly this markup with every control swapped for static
  // text: same columns, same pet photos, same colours. It used to be a separate,
  // thinner table, and the two drifted until the wall display looked like a
  // different product from the board standing next to it. Keeping one copy is
  // what stops that happening again — a column added here appears on the TV.

  const { ref: boardFitRef, scale: boardScale } = useBoardFitScale();

  if (tvMode) {
    return (
      <div className="fixed inset-0 bg-muted dark:bg-slate-950 text-foreground dark:text-white overflow-auto z-50">
        <div className="p-4">
          {/* TV Header */}
          <div className="flex flex-col gap-3 mb-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3 min-w-0">
              <SalonLogo brand={salonBrand} className="h-10 w-auto shrink-0 dark:brightness-0 dark:invert" badgeClassName="h-10 w-10 shrink-0 text-sm" />
              <div className="min-w-0">
                <h1 className="text-2xl font-bold truncate">Live Workflow Board</h1>
                <p className="text-sm text-muted-foreground dark:text-muted-foreground truncate">{formatAestDate(new Date(), { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p>
              </div>
            </div>
            <div className="flex items-center justify-between gap-3 sm:justify-end">
              <span className="text-sm text-muted-foreground dark:text-muted-foreground">{rows.length} dogs today</span>
              <Button
                variant="outline"
                size="sm"
                onClick={toggleTvTheme}
                className="border-border dark:border-slate-600 text-muted-foreground dark:text-slate-300 shrink-0 gap-1.5"
                title={tvIsDark ? "Switch to light mode" : "Switch to dark mode"}
                aria-pressed={tvIsDark}
              >
                {tvIsDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                {tvIsDark ? "Light" : "Dark"}
              </Button>
              <Button variant="outline" size="sm" onClick={() => setTvMode(false)} className="border-border dark:border-slate-600 text-muted-foreground dark:text-slate-300 shrink-0">
                Exit TV Mode
              </Button>
            </div>
          </div>

          {/* Stage summary pills */}
          <div className="flex gap-2 mb-4 flex-wrap">
            {STAGES.filter(s => s.key !== "scheduled").map(stage => {
              const count = rows.filter(r => r.workflowState === stage.key).length;
              return (
                <div key={stage.key} className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-semibold" style={{ background: stage.colour + "33", color: tvIsDark ? stage.colour : `color-mix(in oklch, ${stage.colour} 78%, black)`, border: `1px solid ${stage.colour}55` }}>
                  <span style={{ background: stage.colour }} className="h-2 w-2 rounded-full" />
                  {stage.label}: {count}
                </div>
              );
            })}
          </div>

          <SessionDogCounts rows={rows} className="mb-4" />

          <WorkflowBoardTable
            rows={rows}
            now={now}
            bathers={bathers}
            groomers={groomers}
            bathQueueByAppointmentId={bathQueueByAppointmentId}
            readOnly
          />
          <p className="text-xs text-muted-foreground dark:text-slate-300 mt-3 text-right">Updates live</p>
        </div>
      </div>
    );
  }

  const boardActions = {
    update,
    updateStagePending: updateStage.isPending,
    advanceStage,
    revertStage,
    dragApptId,
    boardData,
    completeAppointment,
    setPetPopup,
    setEditingNotes,
    setOutConfirm,
    familyFilter,
    setFamilyFilter,
    setFamilyLinkPopup,
    setFamilySearch,
    setBathPriority,
    toggleAddOnDone: (addOnId: number, done: boolean) => toggleAddOn.mutate({ id: addOnId, done }),
    bathGroupCandidates,
    setBathGroupPopup,
    setBathGroupSelectedIds,
    setBathGroupPriority,
  };

  // ─── Main Board View ─────────────────────────────────────────────────────────
  return (
    <DashboardLayout>
      {/* Scaled as one picture so it looks the same on any screen —
          see shared/boardFitScale.ts. The outer div is the unscaled
          measure; the inner one carries the zoom. */}
      <div ref={boardFitRef}>
      <div className="space-y-3" style={boardScale < 1 ? { zoom: boardScale } : undefined} data-board-scale={boardScale}>
        {/* Header */}
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h1 className="text-3xl font-bold font-display flex items-center gap-2.5">
              <Dog className="h-7 w-7 text-primary" />
              Workflow Board
            </h1>
            <p className="text-[0.9375rem] text-muted-foreground mt-1">
              {isToday ? "Today" : formatAestDate(boardDate + "T12:00:00Z", { weekday: "long", day: "numeric", month: "long" })}
              {" · "}{rows.length} dogs
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {/* Prev / Next day + Today */}
            {/* The calendar's own day control (shared classes in
                lib/dayNavigation): arrows either side of a solid Today, and
                the day itself as a button that opens a month to pick from. */}
            <div className="flex items-center gap-2">
              <Button variant="outline" size="icon" className={DAY_STEP_BUTTON} aria-label="Previous day"
                onClick={() => setBoardDate(current => shiftDateKey(current, -1))}>
                <ChevronLeft className="h-5 w-5" />
              </Button>
              <Button size="sm" className={DAY_TODAY_BUTTON} onClick={() => setBoardDate(today)}>Today</Button>
              <Button variant="outline" size="icon" className={DAY_STEP_BUTTON} aria-label="Next day"
                onClick={() => setBoardDate(current => shiftDateKey(current, 1))}>
                <ChevronRight className="h-5 w-5" />
              </Button>
              <Popover open={boardDatePickerOpen} onOpenChange={setBoardDatePickerOpen}>
                <PopoverTrigger asChild>
                  <button type="button" aria-label="Choose the board date" className="ml-1 flex shrink-0 items-center gap-2 whitespace-nowrap rounded-[var(--radius-control)] px-2 py-1.5 text-base font-bold transition-colors hover:bg-primary/10">
                    <span className="rounded-md bg-primary/10 p-1 text-primary"><CalendarDays className="h-4 w-4" /></span>
                    {formatAestDate(boardDate + "T12:00:00Z", { weekday: "short", day: "numeric", month: "short", year: "numeric" })}
                  </button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start" collisionPadding={8}>
                  <CalendarPicker
                    mode="single"
                    selected={new Date(`${boardDate}T12:00:00`)}
                    onSelect={(d) => {
                      if (!d) return;
                      // The picker hands back a local midnight; the board
                      // keys days as YYYY-MM-DD, so read the local date.
                      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
                      setBoardDate(key);
                      setBoardDatePickerOpen(false);
                    }}
                    initialFocus
                  />
                </PopoverContent>
              </Popover>
            </div>
            <Button variant="outline" size="sm" className={BOARD_CONTROL} onClick={() => setShowCompleted(v => !v)}>
              {showCompleted ? "Hide Completed" : "Show Completed"}
            </Button>
            <Button
              variant={simpleMode ? "default" : "outline"}
              size="sm"
              className={BOARD_CONTROL}
              aria-pressed={simpleMode}
              onClick={() => setSimpleMode(!simpleMode)}
              title={simpleMode ? "Back to the full board" : "Simple mode: one card per dog, in columns"}
            >
              {simpleMode ? <Rows3 className="h-4 w-4 mr-1.5" /> : <Columns3 className="h-4 w-4 mr-1.5" />}
              {simpleMode ? "Full board" : "Simple mode"}
            </Button>
            {/* Groomer filter */}
            <Select value={groomerFilter} onValueChange={setGroomerFilter}>
              <SelectTrigger className={`${BOARD_CONTROL} w-40`}>
                <Filter className="h-4 w-4 mr-1.5 text-muted-foreground" />
                <SelectValue placeholder="All groomers" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">All groomers</SelectItem>
                {staffList?.map(s => (
                  <SelectItem key={s.id} value={String(s.id)}>{s.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {/* Stage filter */}
            <Select value={stageFilter} onValueChange={setStageFilter}>
              <SelectTrigger className={`${BOARD_CONTROL} w-40`}>
                <SelectValue placeholder="All stages" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">All stages</SelectItem>
                {ALL_STAGE_OPTIONS.map(s => (
                  <SelectItem key={s.key} value={s.key}>
                    <span className="flex items-center gap-1.5">
                      <span className="inline-block h-2 w-2 rounded-full" style={{ background: s.colour }} />
                      {s.label}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="outline" size="icon" className={`${BOARD_CONTROL} w-10`} onClick={() => refetch()} title="Refresh">
              <RefreshCw className={`h-[1.125rem] w-[1.125rem] ${isLoading ? "animate-spin" : ""}`} />
            </Button>
            <Button variant="outline" size="sm" className={`${BOARD_CONTROL} gap-2`} asChild>
              <a href="/workflow/display" target="_blank" rel="noreferrer" title="Open a separate read-only workflow screen for a TV or back-room iPad. This does not change this controller board.">
                <ExternalLink className="h-[1.125rem] w-[1.125rem]" /> Open TV Screen
              </a>
            </Button>
            <Button variant="outline" size="sm" className={`${BOARD_CONTROL} gap-2`} onClick={() => setTvMode(true)} title="Preview the TV layout in this tab. Use Open TV Screen to keep a separate controller view.">
              <Tv2 className="h-[1.125rem] w-[1.125rem]" /> TV Preview
            </Button>
            <QuickAppointmentDialog
              onCreated={() => refetch()}
              triggerLabel="Add Walk-in"
              triggerVariant="default"
              triggerIcon={<UserPlus className="h-[1.125rem] w-[1.125rem]" />}
              triggerClassName="h-10 text-[0.9375rem] gap-2 bg-violet-600 hover:bg-violet-700 text-white shadow-sm"
            />
          </div>
        </div>

        {/* Family filter active banner */}
        {familyFilter !== null && (
          <div className="flex items-center gap-2 px-3 py-1.5 bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-900/50 rounded-lg text-sm text-violet-800 dark:text-violet-300">
            <span>🐾</span>
            <span className="font-medium">Showing family group only</span>
            <button
              className="ml-auto text-xs text-violet-600 dark:text-violet-400 hover:text-violet-800 dark:hover:text-violet-300 font-medium underline"
              onClick={() => setFamilyFilter(null)}
            >
              Clear filter
            </button>
          </div>
        )}

        {/* Stage progress bar.
            Was a row of coloured segments containing a bare number, with the
            stage name hidden in a native title attribute - so it told you
            eleven dogs were somewhere, but not where unless you already knew
            the colours by heart. Each segment now carries its own label when
            there is room, there is a legend beneath for the ones too narrow to
            fit, and hovering a segment names the stage and lists the dogs in
            it. */}
        {/* Segments, not slices of one bar. The box this used to sit
            in was `rounded-lg overflow-hidden`, which squared off every
            segment inside it AND clipped the hover tooltip below —
            `top-full` puts the tooltip outside the segment, so
            overflow-hidden on both meant the tooltip the comment above
            describes has never once appeared. */}
        <div className="flex h-9 gap-1.5">
          {STAGES.map(stage => {
            const inStage = rows.filter(r => r.workflowState === stage.key);
            const count = inStage.length;
            const total = rows.length || 1;
            const pct = Math.round((count / total) * 100);
            if (count === 0) return null;
            const names = inStage
              .map(r => r.petName ?? "Unnamed")
              .slice(0, 12)
              .join(", ");
            return (
              <div
                key={stage.key}
                className="meter-seg group relative flex items-center justify-center rounded-full px-2 text-white transition-all duration-500"
                /* backgroundColor rather than the `background` shorthand,
                   which would reset background-image and lose
                   .meter-seg's gradient — an inline style beats a class. */
                style={{ ["--seg"]: stage.colour, backgroundColor: stage.colour, width: `${Math.max(pct, 6)}%`, minWidth: "48px" } as React.CSSProperties}
              >
                {/* The clipping lives on this inner span now, so a long
                    label is still cut off without taking the tooltip
                    with it. min-w-0 is what lets `truncate` engage at
                    all: a flex item will not shrink below its content
                    without it. */}
                <span className="flex min-w-0 items-center gap-1.5 overflow-hidden">
                  <span className="text-[11px] font-bold tabular-nums">{count}</span>
                  {/* Only when the segment is genuinely wide enough to read;
                      narrower ones are named by the legend underneath. A
                      container query was wrong here - the parent has no
                      container-type, so the class silently did nothing. */}
                  {pct >= 15 && (
                    <span className="truncate text-[10px] font-semibold uppercase tracking-wide opacity-90">
                      {stage.label}
                    </span>
                  )}
                </span>
                <div
                  role="tooltip"
                  className="pointer-events-none absolute left-1/2 top-full z-30 mt-1 hidden w-max max-w-[16rem] -translate-x-1/2 rounded-md border bg-popover px-2.5 py-1.5 text-left text-popover-foreground shadow-md group-hover:block"
                >
                  <p className="text-[11px] font-semibold">{stage.label} &middot; {count} {count === 1 ? "dog" : "dogs"}</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                    {names}{inStage.length > 12 ? ` +${inStage.length - 12} more` : ""}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
        {/* Legend: every stage that has dogs, named, for narrow segments and
            for anyone reading the board from across the room. */}
        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
          {STAGES.map(stage => {
            const count = rows.filter(r => r.workflowState === stage.key).length;
            if (count === 0) return null;
            return (
              <span key={stage.key} className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: stage.colour }} />
                <span className="font-medium text-foreground">{stage.label}</span>
                <span className="tabular-nums">{count}</span>
              </span>
            );
          })}
        </div>

        {bathQueue.length > 0 && (
          <section className="rounded-xl border border-violet-200 dark:border-violet-900/50 bg-gradient-to-r from-violet-50 dark:from-violet-950/40 via-white to-violet-50 dark:to-violet-950/40 px-3 py-2.5" aria-label="Bathing priority queue">
            <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-sm font-bold text-violet-950">Bath queue</h2><p className="text-xs text-violet-800 dark:text-violet-300">Drag a group to reorder it. Numbers count down on their own as dogs leave the bath. Priority changes do not move the appointment or change its workflow stage.</p></div><span className="rounded-full bg-violet-700 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">1 = next</span></div>
            <div className="mt-2 flex flex-wrap gap-2" role="list" aria-label="Draggable bath queue">
              {bathQueue.map((item, index) => {
                const representativeId = item.rows[0]!.id;
                const meta = bathQueuePositionMeta(item.position);
                const isDragging = bathQueueDragId === representativeId;
                return <div key={`${item.priority}-${item.rows.map((row) => row.id).join("-")}`} data-bath-queue-item={representativeId} role="listitem" tabIndex={0} draggable={!bathOrderLocked && !reorderBathQueue.isPending} aria-grabbed={isDragging} onDragStart={(event) => { event.dataTransfer.effectAllowed = "move"; setBathQueueDragId(representativeId); }} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); if (bathQueueDragId) reorderBathQueueByRepresentative(bathQueueDragId, representativeId); }} onDragEnd={() => setBathQueueDragId(null)} onTouchStart={() => setBathQueueDragId(representativeId)} onTouchEnd={(event) => { const touch = event.changedTouches[0]; const target = touch ? document.elementFromPoint(touch.clientX, touch.clientY)?.closest("[data-bath-queue-item]") as HTMLElement | null : null; const targetId = Number(target?.dataset.bathQueueItem); if (bathQueueDragId && Number.isFinite(targetId)) reorderBathQueueByRepresentative(bathQueueDragId, targetId); else setBathQueueDragId(null); }} onKeyDown={(event) => { if (event.key === "ArrowLeft" || event.key === "ArrowUp") { event.preventDefault(); moveBathQueueItem(representativeId, -1); } if (event.key === "ArrowRight" || event.key === "ArrowDown") { event.preventDefault(); moveBathQueueItem(representativeId, 1); } }} className={`touch-none group flex items-center gap-1.5 rounded-lg border bg-card px-2 py-1.5 text-xs text-violet-950 outline-none transition-[transform,opacity] duration-150 focus:ring-2 focus:ring-violet-500 ${isDragging ? "scale-95 opacity-50" : bathOrderLocked ? "" : "cursor-grab active:cursor-grabbing"}`} style={{ borderColor: meta.colour, background: meta.softColour }} title={bathOrderLocked ? "The bath order is set by the groomers." : "Drag to reorder. Use arrow keys when focused for a keyboard alternative."}>{!bathOrderLocked && <GripVertical className="h-4 w-4 shrink-0 text-violet-700 dark:text-violet-300" aria-hidden="true" />}<span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-[10px] font-bold text-white" style={{ background: meta.colour }}>{item.position}</span><span className="font-semibold">{item.petNames.join(" & ")}</span>{item.isCoordinatedBooking && <span className="text-[10px] font-semibold text-violet-700 dark:text-violet-300">together</span>}<span className="sr-only">{meta.label}. Position {item.position} of {bathQueue.length}. Set priority {item.priority}.</span><div className={`ml-0.5 hidden gap-0.5 ${bathOrderLocked ? "" : "group-focus-within:flex group-hover:flex"}`}><button type="button" className="rounded p-0.5 text-violet-800 dark:text-violet-300 hover:bg-card" disabled={index === 0 || reorderBathQueue.isPending} onClick={() => moveBathQueueItem(representativeId, -1)} aria-label={`Move ${item.petNames.join(" and ")} earlier in bath queue`}><ArrowUp className="h-3 w-3" /></button><button type="button" className="rounded p-0.5 text-violet-800 dark:text-violet-300 hover:bg-card" disabled={index === bathQueue.length - 1 || reorderBathQueue.isPending} onClick={() => moveBathQueueItem(representativeId, 1)} aria-label={`Move ${item.petNames.join(" and ")} later in bath queue`}><ArrowDown className="h-3 w-3" /></button></div></div>;
              })}
            </div>
          </section>
        )}

        {(unsentHeldTexts.data?.length ?? 0) > 0 && (
          <div data-testid="unsent-held-texts" className="mb-3 space-y-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-sm dark:border-rose-900/60 dark:bg-rose-950/40">
            {unsentHeldTexts.data!.map((t) => (
              <div key={t.id} className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-rose-900 dark:text-rose-200">{t.petName}: the pickup text held for {t.sendAtLabel} was not sent.</span>
                <span className="text-rose-800/80 dark:text-rose-200/80">{t.note}</span>
                <span className="ml-auto flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => { setPickupMessageAppointment({ id: t.appointmentId, petName: t.petName }); setSelectedPickupRecipientId(""); setPickupSendAt("now"); }}>Open text</Button>
                  <Button size="sm" variant="ghost" disabled={dismissHeldText.isPending} onClick={() => dismissHeldText.mutate({ id: t.id })}>Dismiss</Button>
                </span>
              </div>
            ))}
          </div>
        )}

        {newBuildAvailable && (
          /* Not a reload: somebody may be part-way through typing a
             price or a cage number. It waits to be asked. */
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm dark:border-amber-900/60 dark:bg-amber-950/40">
            <span className="font-medium text-amber-900 dark:text-amber-200">
              This board is running an old version.
            </span>
            <span className="text-amber-800/80 dark:text-amber-200/80">
              Reload when you have a moment — nothing is lost once you do.
            </span>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="ml-auto rounded-lg border border-amber-400 bg-white px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
            >
              Reload now
            </button>
          </div>
        )}

        {/* How the day is split. The red line in the table shows WHERE
            the morning ends; these say whether it is balanced, which is
            the question that prompted the line in the first place. */}
        <SessionDogCounts rows={rows} className="mb-3" />

        {/* Main whiteboard table, or Simple mode's columns */}
        {simpleMode ? (
          <WorkflowKanban
            rows={rows}
            now={now}
            bathers={bathers}
            groomers={groomers}
            showOut={showCompleted}
            actions={boardActions}
          />
        ) : (
        <WorkflowBoardTable
            // The staff board is the one surface not hanging on a wall.
            showContact
            bathOrderLocked={bathOrderLocked}
            rows={rows}
            now={now}
            bathers={bathers}
            groomers={groomers}
            bathQueueByAppointmentId={bathQueueByAppointmentId}
            isLoading={isLoading}
            hasReviewAppointmentFocus={hasReviewAppointmentFocus}
            reviewAppointmentId={reviewAppointmentId}
            actions={boardActions}
          />
        )}

        {/* Below the board, as asked: time in, time out, no stages. */}
        <DaycareBoardSection
          rows={daycareRows}
          now={now}
          busy={updateStage.isPending}
          onArrive={(id) => update(id, { workflowState: "checked_in" })}
          onCollect={(id) => update(id, { workflowState: "complete" })}
        />

        {/* Daily production snapshot — useful for delay and pricing review */}
        {performanceSnapshot.length > 0 && (
          <section className="rounded-xl border bg-card overflow-hidden">
            <div className="px-4 py-3 border-b flex items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold text-sm">Daily workflow timing</h2>
                <p className="text-xs text-muted-foreground">Average completed duration, and how many dogs each person finished, by assigned bather and groomer. Amber values need a review; they may point to a delay or pricing exception.</p>
              </div>
              <Badge variant="outline" className="text-[10px]">Today only</Badge>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[640px]">
                <thead className="bg-muted text-xs uppercase tracking-wide text-muted-foreground">
                  <tr><th className="text-left px-4 py-2">Team member</th><th className="text-center px-3 py-2">Bath avg</th><th className="text-center px-3 py-2">Dry avg</th><th className="text-center px-3 py-2">Groom avg</th><th className="text-center px-3 py-2">Total avg</th><th className="text-center px-3 py-2">Review</th></tr>
                </thead>
                <tbody>
                  {performanceSnapshot.map(person => {
                    const average = (metric: { total: number; count: number }) => metric.count ? Math.round(metric.total / metric.count) : null;
                    const reviews = person.bath.reviews + person.dry.reviews + person.groom.reviews + person.total.reviews;
                    return (
                      <tr key={person.staffId} className="border-t">
                        <td className="px-4 py-2.5 font-medium">{person.name}</td>
                        {[person.bath, person.dry, person.groom, person.total].map((metric, index) => {
                          const avg = average(metric);
                          const review = metric.reviews > 0;
                          /**
                           * The count beneath the average, because the
                           * average alone does not say how much work
                           * somebody did. Lauren, 27/10/2026: "would be
                           * good to see.. Akilah for example bathed 25
                           * dogs, Steph did 10".
                           *
                           * `count` was already carried here to divide
                           * by — it is the number of dogs whose stage
                           * both started and finished — and was simply
                           * never shown. Per stage rather than one
                           * "dogs" column, because this table lists
                           * bathers, dryers and groomers together and a
                           * single number would not say which.
                           */
                          return (
                            <td key={index} className={`px-3 py-2.5 text-center font-mono ${review ? "text-amber-700 dark:text-amber-300 font-bold" : "text-foreground"}`}>
                              <div>{formatDuration(avg)}{review ? " ⚠" : ""}</div>
                              {metric.count > 0 && (
                                <div className="mt-0.5 font-sans text-[10px] font-normal text-muted-foreground">
                                  {metric.count} dog{metric.count === 1 ? "" : "s"}
                                </div>
                              )}
                            </td>
                          );
                        })}
                        <td className="px-3 py-2.5 text-center">
                          <Button
                            type="button"
                            size="sm"
                            variant={reviews > 0 ? "outline" : "ghost"}
                            className={reviews > 0 ? "h-7 border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-2 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/50" : "h-7 px-2 text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"}
                            onClick={() => navigate(`/staff/review/${person.staffId}?date=${boardDate}`)}
                            title={`Review ${person.name}'s timing exceptions and recommended actions`}
                          >
                            {reviews > 0 ? <><AlertTriangle className="mr-1 h-3 w-3" /> {reviews} review{reviews === 1 ? "" : "s"}</> : "View profile"}
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Legend */}
        <div className="flex items-center gap-4 text-xs text-muted-foreground flex-wrap pb-2">
          <span className="font-medium">Service colours:</span>
          {/*
            * Driven off SERVICE_TYPES, so the legend cannot advertise a
            * colour no row can wear. It used to iterate a local map that
            * still had `tidy` in it — a type renamed to `fft` long ago —
            * so this legend promised a pink "Tidy" while every FFT row
            * rendered grey. A groomer clipped a tidy on 04/11/2026.
            */}
          {SERVICE_TYPES.map((key) => (
            <span key={key} className="flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm inline-block" style={{ background: SERVICE_COLOUR[key] }} />
              {SERVICE_LABEL[key]}
            </span>
          ))}
          <span className="flex items-center gap-1 ml-4"><span className="h-2.5 w-2.5 rounded-sm inline-block bg-amber-200 dark:bg-amber-900/50" /> 30-60 min in stage</span>
          <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm inline-block bg-red-200 dark:bg-red-900/50" /> 60+ min in stage</span>
          <span className="ml-auto text-muted-foreground">Updates live</span>
        </div>
      </div>
      </div>

      {/* ── OUT Payment Confirmation ── */}
      {/* Asked on check-in only, and only when there is somebody to add.
          Both buttons check THIS dog in — the choice is whether the rest
          of the party comes with it, so neither option is a dead end. */}
      {checkInFamilyPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => setCheckInFamilyPrompt(null)}>
          <div className="absolute inset-0 bg-black/50" />
          <div className="relative bg-card rounded-2xl shadow-2xl max-w-xs w-full p-6 space-y-4" onClick={e => e.stopPropagation()}>
            <div className="text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-sky-100 dark:bg-sky-950/50">
                <Users className="h-6 w-6 text-sky-600 dark:text-sky-400" />
              </div>
              <h3 className="text-lg font-bold">
                {describeCascadePrompt(checkInFamilyPrompt.linked.map(l => l.petName))}
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {checkInFamilyPrompt.petName} is from the same booking. Families usually arrive together.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <Button
                onClick={() => {
                  const p = checkInFamilyPrompt;
                  setCheckInFamilyPrompt(null);
                  update(p.appointmentId, { ...p.fields, alsoCheckInLinked: true } as never, { petName: p.petName });
                }}
              >
                Check in all {checkInFamilyPrompt.linked.length + 1} dogs
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  const p = checkInFamilyPrompt;
                  setCheckInFamilyPrompt(null);
                  update(p.appointmentId, { ...p.fields, alsoCheckInLinked: false } as never, { petName: p.petName });
                }}
              >
                Just {checkInFamilyPrompt.petName}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Two dogs on one bath number. Both buttons leave the number
          alone — the only question is whether they go in together, so
          neither answer is a dead end. */}
      {bathTogetherPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => setBathTogetherPrompt(null)}>
          <div className="absolute inset-0 bg-black/50" />
          <div className="relative bg-card rounded-2xl shadow-2xl max-w-xs w-full p-6 space-y-4" onClick={e => e.stopPropagation()}>
            <div className="text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-violet-100 dark:bg-violet-950/50">
                <Link2 className="h-6 w-6 text-violet-600 dark:text-violet-400" />
              </div>
              <h3 className="text-lg font-bold">Bath these dogs together?</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {joinPetNames(bathTogetherPrompt.others.map(o => o.petName))}
                {bathTogetherPrompt.others.length === 1 ? " is " : " are "}
                also on {bathTogetherPrompt.priorityLabel}.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <Button
                className="bg-violet-700 text-white hover:bg-violet-800"
                disabled={setBathGroup.isPending}
                onClick={() => {
                  const prompt = bathTogetherPrompt;
                  setBathTogetherPrompt(null);
                  setBathGroup.mutate({
                    appointmentId: prompt.appointmentId,
                    date: boardDate,
                    linkedAppointmentIds: prompt.others.map(o => o.id),
                  });
                }}
              >
                Yes — one bath for {bathTogetherPrompt.others.length + 1} dogs
              </Button>
              <Button variant="outline" onClick={() => setBathTogetherPrompt(null)}>
                {/* Not "Cancel": the number is already saved, and nothing
                    here is undone by saying no. */}
                No — same number, separate baths
              </Button>
            </div>
          </div>
        </div>
      )}

      {outConfirm && (
        <MarkOutDialog
          appointmentId={outConfirm.id}
          petName={outConfirm.petName}
          onCancel={() => setOutConfirm(null)}
          onConfirm={() => {
            const sent = completeAppointment(outConfirm, { pickedUpAt: Date.now() });
            setOutConfirm(null);
            if (sent) toast.success(`${outConfirm.petName} marked as out`);
          }}
        />
      )}

      <Dialog open={Boolean(pickupMessageAppointment)} onOpenChange={open => { if (!open && !sendPickupMessage.isPending && !schedulePickupMessage.isPending) closePickupDialog(); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>Send ready-for-pickup message</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">{pickupRecipients?.petNames?.length ? joinPetNames(pickupRecipients.petNames) : (pickupMessageAppointment?.petName ?? "This dog")} {(pickupRecipients?.petNames?.length ?? 1) === 1 ? "is" : "are"} ready for pickup. One text covers the whole family. Choose a saved client contact, review the SMS and send it only when ready.</p>
            {pickupRecipientsLoading && <p className="py-5 text-center text-sm text-muted-foreground">Loading saved contacts…</p>}
            {!pickupRecipientsLoading && pickupRecipientsError && <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{pickupRecipientsError.message}</p>}
            {!pickupRecipientsLoading && !pickupRecipientsError && pickupRecipients?.recipients.length === 0 && <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">No saved mobile contacts are available. Add a mobile number to the client profile before sending.</p>}
            {!pickupRecipientsLoading && (pickupRecipients?.recipients.length ?? 0) > 0 && <div className="space-y-2"><p className="text-sm font-semibold">Send to</p>{pickupRecipients!.recipients.map(recipient => <label key={`${recipient.type}-${recipient.id}`} className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 transition-colors ${String(recipient.id) === selectedPickupRecipientId ? "border-primary bg-primary/5" : "hover:bg-muted/40"}`}><input type="radio" name="pickup-recipient" checked={String(recipient.id) === selectedPickupRecipientId} onChange={() => setSelectedPickupRecipientId(String(recipient.id))} className="h-4 w-4 accent-primary" /><span className="min-w-0"><span className="block text-sm font-medium">{recipient.name} {recipient.type === "primary" && <Badge variant="outline" className="ml-1">Primary</Badge>}</span><span className="block text-xs text-muted-foreground">{recipient.phone} · {recipient.relationship}</span></span></label>)}</div>}
            {pickupMessagePreview && <div className="rounded-lg border bg-muted/30 p-3"><p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">SMS preview</p><p className="text-sm leading-relaxed">{pickupMessagePreview}</p></div>}
            {pickupRecipients?.held && <div data-testid="pickup-text-held" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900 dark:border-sky-900/50 dark:bg-sky-950/40 dark:text-sky-200"><span>This text is held until <strong>{pickupRecipients.held.sendAtLabel}</strong>. Sending now or picking a new time replaces it.</span><Button size="sm" variant="outline" disabled={cancelHeldPickupMessage.isPending || !pickupMessageAppointment} onClick={() => pickupMessageAppointment && cancelHeldPickupMessage.mutate({ appointmentId: pickupMessageAppointment.id })}>Cancel held text</Button></div>}
            {(pickupRecipients?.sendTimes?.length ?? 0) > 0 && <div className="space-y-1.5"><p className="text-sm font-semibold">When</p><select aria-label="When to send the pickup text" className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={pickupSendAt} onChange={e => setPickupSendAt(e.target.value)}><option value="now">Send now</option>{pickupRecipients!.sendTimes.map(t => <option key={t.at} value={t.at}>Send at {t.label}</option>)}</select><p className="text-xs text-muted-foreground">Finished early? Hold the text. The earliest time is 2.5 hours after drop-off.</p></div>}
            <div className="flex justify-end gap-2 border-t pt-4"><Button variant="outline" disabled={sendPickupMessage.isPending || schedulePickupMessage.isPending} onClick={closePickupDialog}>Not now</Button><Button disabled={!pickupMessageAppointment || !selectedPickupRecipient || sendPickupMessage.isPending || schedulePickupMessage.isPending} onClick={() => { if (!pickupMessageAppointment || !selectedPickupRecipient) return; const choice = { appointmentId: pickupMessageAppointment.id, recipientType: selectedPickupRecipient.type, contactId: selectedPickupRecipient.type === "additional" ? selectedPickupRecipient.id : undefined }; if (pickupSendAt === "now") sendPickupMessage.mutate(choice); else schedulePickupMessage.mutate({ ...choice, sendAt: new Date(pickupSendAt) }); }}>{sendPickupMessage.isPending ? "Sending…" : schedulePickupMessage.isPending ? "Holding…" : pickupSendAt === "now" ? "Send SMS" : `Send at ${pickupRecipients?.sendTimes.find(t => t.at === pickupSendAt)?.label ?? "the chosen time"}`}</Button></div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Pet Grooming Notes Popup ── */}
      {petPopup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => setPetPopup(null)}>
          <div className="absolute inset-0 bg-black/40" />
          <div
            className="relative max-h-[85vh] w-full max-w-md overflow-y-auto rounded-2xl bg-card p-5 shadow-2xl space-y-3"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-lg font-bold flex items-center gap-2">
                  <Dog className="h-5 w-5 text-primary" />
                  {petPopup.petName}
                  {petPopup.isVipMember && <VipMark />}
                </h3>
                {petPopup.petBreed && <p className="text-sm text-muted-foreground">{petPopup.petBreed}</p>}
              </div>
              <button onClick={() => setPetPopup(null)} className="text-muted-foreground hover:text-foreground p-1 rounded">
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Alert */}
            {(petPopup.petAlertLevel === "danger" || petPopup.petAlertLevel === "caution") && (
              <div className={`flex items-start gap-2 p-3 rounded-lg border ${petPopup.petAlertLevel === "danger" ? "bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900/50 text-red-800 dark:text-red-300" : "bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900/50 text-amber-800 dark:text-amber-300"}`}>
                <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-sm capitalize">{petPopup.petAlertLevel} Alert</p>
                  {petPopup.petWarnings && <p className="text-sm mt-0.5">{petPopup.petWarnings}</p>}
                </div>
              </div>
            )}

            {/* The dog's warning CODES — SENSITIVE, DOG AGGRESSIVE and the
                rest. A separate record from the alert above, so a dog with
                an alert level of "ok" used to open to no red box at all. */}
            <PetCodeWarningBox codes={petPopup.petMoegoCodeLabels} />

            {/* Stage + timer */}
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded-full text-xs font-bold text-white" style={{ background: stageColour(petPopup.workflowState) }}>
                {STAGES.find(s => s.key === petPopup.workflowState)?.label ?? petPopup.workflowState}
              </span>
              {popupStageTimer && (
                <span className="inline-flex items-center gap-1 rounded border border-border bg-muted px-2 py-0.5 font-mono text-xs font-bold text-foreground">
                  <Clock className="h-3 w-3" /> {popupStageTimer} in stage
                </span>
              )}
              {petPopup.staffName && (
                <span className="text-xs text-muted-foreground">Groomer: <strong>{petPopup.staffName}</strong></span>
              )}
            </div>

            {/* What the groom actually is: out-time, extras, and how this
                dog is cut. Above the timing block because somebody opening
                this wants the work, not the stopwatch. All of it from
                shared/dogBoardSummary.ts, the same source as the hover
                card, so the two cannot disagree. */}
            {(() => {
              const s = dogBoardSummary(petPopup as any);
              return (
                <>
                  {s.collect && (
                    <div className="flex items-center gap-2" data-testid="popup-collect">
                      <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-extrabold ${collectByTone(s.collect.risk)}`}>
                        <Clock className="h-3 w-3" /> {s.collect.label}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {s.collect.minutesLeft < 0
                          ? `${Math.abs(s.collect.minutesLeft)} min past the time this dog had to leave`
                          : `${s.collect.minutesLeft} min left, about ${s.collect.minutesNeeded} min of work to do`}
                      </span>
                    </div>
                  )}

                  {s.addOnBadges.length > 0 && (
                    <div className="space-y-1" data-testid="popup-addons">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Add-ons</p>
                      <div className="flex flex-wrap gap-1">
                        {(petPopup as any).addOns?.map((a: { name: string; quantity: number }, i: number) => (
                          <span
                            key={`${a.name}-${i}`}
                            className="inline-flex items-center rounded px-1.5 py-0.5 text-xs font-semibold bg-amber-100 text-amber-900 ring-1 ring-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:ring-amber-800"
                          >
                            {a.name}{a.quantity > 1 && ` ×${a.quantity}`}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {(s.styleNote || s.styleWarnings) && (
                    <div className="space-y-1" data-testid="popup-style">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Grooming notes</p>
                      {s.styleNote && (
                        <p className="whitespace-pre-wrap rounded-lg border bg-violet-50/60 p-2.5 text-sm dark:bg-violet-950/40">
                          {s.styleNote}
                        </p>
                      )}
                      {s.styleWarnings && (
                        <p className="text-sm text-amber-800 dark:text-amber-300">{s.styleWarnings}</p>
                      )}
                    </div>
                  )}

                  {s.codes.length > 0 && (
                    <div className="flex flex-wrap gap-1" data-testid="popup-codes">
                      {s.codes.map((code: string) => (
                        <span key={code} className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-semibold">{code}</span>
                      ))}
                    </div>
                  )}

                  {s.boardNote && (
                    <p className="text-xs text-muted-foreground" data-testid="popup-board-note">
                      Board note: {s.boardNote}
                    </p>
                  )}
                </>
              );
            })()}

            {/* Extra work found on the table. Above the stopwatch for the
                same reason the groom details are: somebody opening this has
                their hands on a dog, not on a report. Staff board only —
                tvMode returns its own read-only view long before here, so
                this never reaches the wall screen. */}
            <GroomQuotePanel
              appointmentId={petPopup.id}
              petName={petPopup.petName}
              workflowState={petPopup.workflowState}
            />

            {/* Workflow timing */}
            <div className="rounded-lg border bg-muted p-3 space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Workflow timing</p>
                <span className="text-xs font-bold text-foreground">
                  Total in salon: {petPopup.checkedInAt
                    ? formatDuration(Math.floor(((petPopup.completedAt ?? Date.now()) - petPopup.checkedInAt) / 60000))
                    : "Not checked in"}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                <span className="text-muted-foreground">Bath</span>
                <span className="text-right font-medium">{petPopup.bathingStartedAt && petPopup.bathingCompletedAt ? formatDuration(Math.floor((petPopup.bathingCompletedAt - petPopup.bathingStartedAt) / 60000)) : "—"}</span>
                <span className="text-muted-foreground">Dry</span>
                <span className="text-right font-medium">{petPopup.dryingStartedAt && petPopup.dryingCompletedAt ? formatDuration(Math.floor((petPopup.dryingCompletedAt - petPopup.dryingStartedAt) / 60000)) : "—"}</span>
                <span className="text-muted-foreground">Groom</span>
                <span className="text-right font-medium">{petPopup.groomingStartedAt && petPopup.groomingCompletedAt ? formatDuration(Math.floor((petPopup.groomingCompletedAt - petPopup.groomingStartedAt) / 60000)) : "—"}</span>
                <span className="text-muted-foreground">Ready / waiting</span>
                <span className="text-right font-medium">{petPopup.readyAt ? formatDuration(Math.floor(((petPopup.completedAt ?? Date.now()) - petPopup.readyAt) / 60000)) : "—"}</span>
              </div>
            </div>

            {/* Appointment notes, and the dog's grooming record beside them */}
            <div className="space-y-1.5">
              <div className="flex gap-1 rounded-lg bg-muted p-0.5">
                {([
                  ["appointment", "Appointment notes"],
                  ["grooming", "Grooming notes"],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setNotesTab(key)}
                    className={`flex-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                      notesTab === key
                        ? "bg-card text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {notesTab === "grooming" ? (
              <GroomingNoteTab
                key={petPopup.id}
                petId={petPopup.petId}
                appointmentId={petPopup.id}
                petName={petPopup.petName}
                existing={petPopup.groomStyleNote ?? null}
                onSaved={(note: string) => setPetPopup(prev => prev ? { ...prev, groomStyleNote: note } : null)}
              />
            ) : (
            <div className="space-y-1.5">
              <Textarea
                value={editingNotes}
                onChange={e => setEditingNotes(e.target.value)}
                placeholder="Add notes for this appointment..."
                rows={3}
                className="text-sm resize-none"
              />
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] text-muted-foreground">Tap outside to close</p>
                <Button
                  size="sm"
                  className="gap-1.5 h-7 text-xs"
                  disabled={savingNotes || editingNotes === (petPopup.notes ?? "")}
                  onClick={async () => {
                    setSavingNotes(true);
                    try {
                      await update(petPopup.id, { notes: editingNotes });
                      setPetPopup(prev => prev ? { ...prev, notes: editingNotes } : null);
                      toast.success("Notes saved");
                    } finally {
                      setSavingNotes(false);
                    }
                  }}
                >
                  <Save className="h-3 w-3" />
                  {savingNotes ? "Saving..." : "Save Notes"}
                </Button>
              </div>
            </div>
            )}
          </div>
        </div>
      )}
      <Dialog open={Boolean(bathGroupPopup)} onOpenChange={(open) => { if (!open && !setBathGroup.isPending) { setBathGroupPopup(null); setBathGroupSelectedIds([]); } }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle className="flex items-center gap-2"><Link2 className="h-5 w-5 text-violet-700 dark:text-violet-300" /> Coordinate bathing</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">Select the dogs that need to be bathed together with <strong>{bathGroupPopup?.petName}</strong>. They share one bath priority for this day only. This does not change family links, appointment times or workflow stages.</p>
            <p className="text-xs text-muted-foreground">Family dogs booked at the same time share a bath number automatically. To give <strong>{bathGroupPopup?.petName}</strong> a number of its own, use <strong>Bath on its own</strong> below.</p>
            <div className="max-h-64 space-y-2 overflow-y-auto rounded-lg border border-violet-100 dark:border-violet-950/50 bg-violet-50/40 dark:bg-violet-950/40 p-2">
              {bathGroupCandidates.map((candidate) => {
                const selected = bathGroupSelectedIds.includes(candidate.id);
                return <label key={candidate.id} className={`flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm transition-colors ${selected ? "border-violet-500 bg-card" : "border-transparent hover:border-violet-200 dark:hover:border-violet-900/50 hover:bg-card/70"}`}><input type="checkbox" checked={selected} onChange={() => setBathGroupSelectedIds((current) => selected ? current.filter((id) => id !== candidate.id) : [...current, candidate.id])} className="h-4 w-4 accent-violet-700" /><span className="min-w-0 flex-1"><span className="font-semibold">{candidate.petName}</span><span className="ml-2 text-xs text-muted-foreground">{fmtTime(candidate.scheduledStart)} · {candidate.clientLastName}</span></span>{candidate.bathPriority && <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-bold text-white" style={{ background: BATH_PRIORITY_META[candidate.bathPriority as typeof BATH_PRIORITY_VALUES[number]]?.colour ?? "#0f766e" }}>{candidate.bathPriority}</span>}</label>;
              })}
            </div>
            <div className="space-y-1.5"><label className="text-sm font-semibold">Shared bath priority</label><Select value={bathGroupPriority} onValueChange={setBathGroupPriority}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="__keep__">Keep current priority</SelectItem><SelectItem value="__none__">No priority</SelectItem>{BATH_PRIORITY_VALUES.map((priority) => <SelectItem key={priority} value={String(priority)}><span className="inline-flex items-center gap-2"><span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-bold text-white" style={{ background: BATH_PRIORITY_META[priority].colour }}>{priority}</span>{BATH_PRIORITY_META[priority].label}</span></SelectItem>)}</SelectContent></Select></div>
            <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-between"><div className="flex flex-wrap gap-2">
              {/* Lauren, 30/10/2026: "Abby & Ollie are family and it won't
                  let me in-group their bathing number. I wanted Ollie to
                  be 3." Two family dogs booked at one time share a queue
                  item automatically, so neither could carry its own
                  number. This gives one dog a bath group of its own,
                  which beats the family rule and frees its number.

                  Distinct from Remove coordination, which clears any
                  group and drops the dog back into that same automatic
                  cohort — the state she was stuck in. */}
              <Button variant="outline" className="border-violet-200 dark:border-violet-900/50 text-violet-800 dark:text-violet-300 hover:bg-violet-50 dark:hover:bg-violet-950/40" disabled={setBathGroup.isPending} onClick={() => { if (!bathGroupPopup) return; setBathGroup.mutate({ appointmentId: bathGroupPopup.appointmentId, date: boardDate, linkedAppointmentIds: [], separate: true, bathPriority: bathGroupPriority === "__keep__" ? undefined : bathGroupPriority === "__none__" ? null : Number(bathGroupPriority) as typeof BATH_PRIORITY_VALUES[number] }); }}>Bath on its own</Button>
              <Button variant="outline" className="border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40" disabled={setBathGroup.isPending} onClick={() => { if (!bathGroupPopup) return; setBathGroup.mutate({ appointmentId: bathGroupPopup.appointmentId, date: boardDate, linkedAppointmentIds: [], separate: false, bathPriority: undefined }); }}>Remove coordination</Button>
            </div><div className="flex gap-2"><Button variant="outline" disabled={setBathGroup.isPending} onClick={() => { setBathGroupPopup(null); setBathGroupSelectedIds([]); }}>Cancel</Button><Button disabled={!bathGroupPopup || bathGroupSelectedIds.length < 2 || setBathGroup.isPending} className="bg-violet-700 text-white hover:bg-violet-800" onClick={() => { if (!bathGroupPopup) return; setBathGroup.mutate({ appointmentId: bathGroupPopup.appointmentId, date: boardDate, linkedAppointmentIds: bathGroupSelectedIds.filter((id) => id !== bathGroupPopup.appointmentId), bathPriority: bathGroupPriority === "__keep__" ? undefined : bathGroupPriority === "__none__" ? null : Number(bathGroupPriority) as typeof BATH_PRIORITY_VALUES[number] }); }}>{setBathGroup.isPending ? "Saving…" : `Coordinate ${bathGroupSelectedIds.length} dogs`}</Button></div></div>
          </div>
        </DialogContent>
      </Dialog>
      {/* ── Family Link Popup ── */}
      {familyLinkPopup && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" onClick={() => setFamilyLinkPopup(null)}>
          <div className="bg-card rounded-2xl shadow-2xl p-5 max-w-sm w-full space-y-4" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">🔗 Family Link — {familyLinkPopup.petName}</h3>
              <button onClick={() => setFamilyLinkPopup(null)} className="text-muted-foreground hover:text-muted-foreground p-1 rounded"><X className="h-4 w-4" /></button>
            </div>

            {/* Current family members */}
            {familyLinkPopup.petFamilyGroupId && (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Currently linked with</p>
                <div className="rounded-lg border border-violet-200 dark:border-violet-900/50 bg-violet-50 dark:bg-violet-950/40 px-3 py-2 text-sm text-violet-800 dark:text-violet-300">
                  {Array.from(new Set((boardData?.find(row => row.id === familyLinkPopup.apptId) as any)?.familyPetNames ?? rows.filter(row => (row as any).petFamilyGroupId === familyLinkPopup.petFamilyGroupId).map(row => row.petName))).join(", ")}
                </div>
                <div className="flex items-center justify-between gap-3 rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 px-3 py-2">
                  <p className="text-xs text-red-900 dark:text-red-200">Need separate processing? Remove {familyLinkPopup.petName} from this family group. Appointments and workflow history are not changed.</p>
                  <Button size="sm" variant="outline" className="shrink-0 border-red-300 dark:border-red-800 bg-card text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950/50" disabled={unlinkPetMutation.isPending} onClick={() => unlinkPetMutation.mutate({ petId: familyLinkPopup.petId })}>{unlinkPetMutation.isPending ? "Unlinking…" : "Unlink dog"}</Button>
                </div>
              </div>
            )}

            {/* Search to link */}
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Link to another dog today</p>
              <input
                type="text"
                value={familySearch}
                onChange={e => setFamilySearch(e.target.value)}
                placeholder="Search dog or owner name..."
                className="w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-400"
                autoFocus
              />
              {familySearch.length >= 2 && (
                <div className="space-y-1 max-h-48 overflow-y-auto">
                  {/* Dogs on the board today */}
                  {rows.filter(r =>
                    r.petId !== familyLinkPopup.petId &&
                    (r.petName?.toLowerCase().includes(familySearch.toLowerCase()) ||
                     r.clientLastName?.toLowerCase().includes(familySearch.toLowerCase()))
                  ).map(r => (
                    <button
                      key={r.id}
                      className="w-full text-left px-3 py-2 rounded-lg hover:bg-violet-50 dark:hover:bg-violet-950/40 border border-transparent hover:border-violet-200 dark:hover:border-violet-900/50 transition-colors text-sm"
                      onClick={() => linkPetsMutation.mutate({ petIds: [familyLinkPopup.petId, r.petId] })}
                    >
                      <span className="font-medium">{r.petName}</span>
                      <span className="text-muted-foreground ml-1">({r.clientLastName}) — {r.petBreed ?? "Unknown breed"}</span>
                    </button>
                  ))}
                  {/* Also search all pets in DB */}
                  {familySearchResults?.filter(p => !rows.some(r => r.petId === p.id)).map(p => (
                    <button
                      key={p.id}
                      className="w-full text-left px-3 py-2 rounded-lg hover:bg-violet-50 dark:hover:bg-violet-950/40 border border-transparent hover:border-violet-200 dark:hover:border-violet-900/50 transition-colors text-sm opacity-70"
                      onClick={() => linkPetsMutation.mutate({ petIds: [familyLinkPopup.petId, p.id] })}
                    >
                      <span className="font-medium">{p.name}</span>
                      <span className="text-muted-foreground ml-1">({(p as any).clientName ?? ""}) — {p.breed ?? "Unknown breed"}</span>
                      <span className="text-xs text-muted-foreground ml-1">(not on board today)</span>
                    </button>
                  ))}
                  {rows.filter(r =>
                    r.petId !== familyLinkPopup.petId &&
                    (r.petName?.toLowerCase().includes(familySearch.toLowerCase()) ||
                     r.clientLastName?.toLowerCase().includes(familySearch.toLowerCase()))
                  ).length === 0 && (!familySearchResults || familySearchResults.length === 0) && (
                    <p className="text-sm text-muted-foreground text-center py-2">No dogs found</p>
                  )}
                </div>
              )}
            </div>

            {!familyLinkPopup.petFamilyGroupId && familySearch.length < 2 && (
              <p className="text-xs text-muted-foreground text-center">Type a dog or owner name to search</p>
            )}
          </div>
        </div>
      )}

    </DashboardLayout>
  );
}
