import { onlineBookingClientFill, onlineBookingPetFill } from "../shared/onlineBookingPetDetails";
import { getSalonClientBaseUrl, getSalonStaffBaseUrl } from "./salonLinks";
import { dateOfBirthFromAge } from "../shared/newClientForm";
import { planFamilyLink, strandedAfterUnlink } from "@shared/familyLink";
import { dateTimeFormat } from "@shared/intlCache";
import { petPhotoDeletionVerdict } from "@shared/petPhotoDeletion";
import { declineHistoryByMembership, NO_DECLINES, type DeclineHistory } from "@shared/declineHistory";
import { lapsedPetsByClient } from "@shared/lapsedPets";
import { duplicateBookingMessage } from "@shared/duplicateBooking";
import {
  assertDogsNotAlreadyBookedThatDay,
  findDogsAlreadyBookedThatDay,
} from "./duplicateBooking";
import { vipPetIds } from "@shared/vipPetIds";
import { dogsNamedInPlan } from "@shared/membershipCoveredPets";
import { buildRescheduleUpdate } from "@shared/rescheduleUpdate";
import { extraPhotoCardParam, parseExtraPhotos, serializeExtraPhotos, validateExtraPhotos, type ClientExtraPhoto } from "@shared/groomingExtraPhotos";
import { isValidTimeZone } from "@shared/auditTimestamp";
import { properName } from "@shared/personName";
import { searchTerms } from "@shared/clientSearchMatch";
import { applyDiscount, validateDiscount, fromCents, toCents } from "@shared/appointmentDiscount";
import { buildRevenueBuckets } from "@shared/revenueBuckets";
import { DOG_BREED_CATALOGUE } from "@shared/dogBreedCatalogue";
import type { BusyInterval } from "@shared/groomerAvailability";
import { timeValueToMinutes } from "@shared/bookingTimeSlots";
import { buildPaymentTimeline } from "@shared/portalBilling";
import { sizePriceChoices, type SizePriceChoice } from "@shared/sizeChangePricing";
import { prepareClientProfile, prepareClientContact, canAddPortalContact, normaliseAustralianPhoneForStorage } from "@shared/clientProfileEdit";
import { FUTURE_BOOKING_CHOICES, ZERO_KEPT_PRICE_MESSAGE, describeFutureBookingOutcome, hasRealPrice, keptBookingPrice, type FutureBookingChoice } from "@shared/membershipCancelBookings";
import { systemRouter } from "./_core/systemRouter";
import { excludeTestPets } from "./testPets";
import { findDuplicateGroups, suggestSurvivor } from "@shared/clientMerge";
import { previewMerge, mergeClientInto } from "./clientMerge";
import { forgetPetThumb } from "./petThumbCache";
import { adminProcedure, operationalProcedure, publicProcedure, protectedProcedure, requireCallerTenant, router, tenantOf } from "./_core/trpc";
import { parseMessageSearch } from "@shared/messageSearch";
import { lastBookingByPet, runningOutSoon, RUNNING_OUT_DEFAULT_WEEKS } from "@shared/runningOutSoon";
import { CONFIRMATION_REPLY_INTENTS, countThreadsBySection, threadSection } from "@shared/messageThreadSection";
import { orderMessageThreads } from "@shared/messageThreadOrder";
import { needsPetAssignment, missingPetCount, planCoveredPetIds } from "@shared/membershipCoveredPets";
import { missedCallSearchFilter } from "./missedCallSearchFilter";
import { departedBookingMessage } from "@shared/petBookable";
import { messageSearchFilter } from "./messageSearchFilter";
import { TRPCError } from "@trpc/server";
import { authRouter } from "./routers/auth";
import { agreementsRouter, clientReviewsRouter, packagesRouter, petPaperworkRouter, clientNotesRouter } from "./routers/clientRecord";
import { getDb } from "./db"
import { z } from "zod";
import { eq, and, or, ne, gte, lte, gt, lt, desc, asc, like, sql, inArray, notInArray, isNull, isNotNull } from "drizzle-orm";
import { decidePasswordSignIn, inSalonOrder } from "@shared/portalSignInSalon";
import { workflowBoardDayBounds } from "../shared/workflowBoardVersion";
import { appointmentsByDate } from "./appointmentIndexHints";
import { liveBoard, loadBoardVersion } from "./liveBoard";
import {
  tenants, staff, clients, pets, appointments, workflowLogs,
  systemNotifications,
  clientReviews,
  memberships, membershipPayments, membershipLedgerEntries, invoices, invoiceLineItems, retailProducts,
  timesheets, petPhotos, migrationJobs, staffBlockouts, groomStyleNotes,
  emailCampaigns, emailCampaignSends, emailUnsubscribes,
  invoiceAppointments, groomingReports, groomStylePresets, familyGroups, smsLogs, users, petMembershipEvents, membershipPets, staffInvitations, staffAccessEvents, clientPortalAccess, workflowTimingReviewThresholds, clientContacts, pricingServices, membershipPlans, storeCreditTransactions, petWeights, missedCalls, appointmentPayments, messageThreadStars, massTextBatches, massTextRecipientRows, portalThreads, portalMessages,
  appointmentAddOns,
  clientPackages, agreementSignatures, agreementDocuments, clientNotes, stripeEvents,
  groomQuotes,
  groomQuoteLines,
} from "../drizzle/schema";
import { nanoid } from "nanoid";
import bcrypt from "bcryptjs";
import { deriveWorkflowTimingUpdate, type WorkflowState } from "./workflowTiming";
import { BATH_RESOURCE_MINUTES, countOverlappingBookings, countSharedBathResourceOverlaps } from "./onlineBookingRules";
import { onlineDailyCapacityVerdict } from "../shared/onlineBookingCapacity";
import { ESTIMATE_DISCLAIMER, estimateOnlineBookingPrice } from "../shared/onlineBookingPrice";
import { notifyOnlineBooking } from "./onlineBookingNotify";
import { getPetWeightBand, isEligibleOnlineBookingService, isEligibleOnlineBookingServiceForBand } from "../shared/onlineBookingWeightEligibility";
import { bandForWeight, type DogSizeBand } from "../shared/dogSizeBand";
import { buildOnlineBookingNotes } from "../shared/onlineBookingPreview";
import { buildOnlineBookingSlotStarts, isOfferedOnlineStart } from "../shared/onlineBookingSlots";
import { groomerHoursCoverStart, groomerTakesDogWeight, groomerTakesFollowOnStart, groomerTakesOnlineStart, normaliseStartTimes } from "../shared/groomerOnlineHours";
import { onOnlineRoster } from "../shared/staffOnlineSettings";
import { planMembershipSeries } from "../shared/membershipSeries";
import { busyForStaff } from "./staffBusy";
import { addWeeks, gapsBetween, manualInterval, rebookInterval } from "../shared/rebook";
import { smsOptOutUpdate, offSwitchUpdate } from "../shared/smsOptOut";
import { intervalWeeksForTier } from "../shared/membershipPackages";
import { SERVICE_TYPES } from "../shared/serviceTypes";
import { getLargeDogCapacityResult, isLargeDogFullGroom } from "../shared/onlineBookingLargeDogCapacity";
import { sendSms, buildAppointmentReminderSms, buildPetTrackerSms, buildReadyForPickupSms, buildMembershipPaymentFailedSms, buildCustomSms } from "./sms";
import { notifyOwner } from "./ownerNotification";
import { calculateGroomIntervalStats } from "./groomInterval";
import { resolveLastAppointmentDates } from "./lastAppointment";
import { resolveAppointmentDeletionIds } from "../shared/appointmentDeletion";
import { consumeAppointmentDeletionUndo, createAppointmentDeletionUndo, getAppointmentDeletionUndo, type AppointmentDeletionSnapshot } from "./appointmentDeletionUndo";
import { getNewSharedSessionPetIds, sessionAddRefusal, sortRequestedSessionPets } from "../shared/appointmentSession";
import { canAssignTo, markUnreadPatch } from "../shared/messageReadState";
import { buildAdminRightsEmail, buildPortalAccessEmail, buildRoleChangeEmail, describeAdminRightsChange, diffAdminRights } from "../shared/staffAdminNotice";
import { PRODUCT_NAME } from "../shared/salonTitle";
import { getReplacementWeightBand, isEligibleMembershipReplacement } from "../shared/departedPetMembership";
import { getStripePrototypeStatus } from "../shared/stripeMembershipReconciliation";
import { calculateMembershipAccount } from "../shared/membershipAccountsReceivable";
import { drawDownPrepaidGrooms, loadPrepaidCreditPositions } from "./prepaidCredit";
import { isPrepaidMembership, prepaidNeedsContact, PREPAID_PAYMENT_GATEWAY } from "../shared/prepaidMembership";
import { createStaffInvitationToken, hashStaffInvitationToken, isLinkedStaffUser, isStaffInvitationExpired } from "../shared/staffInvitation";
import { createInvoiceCheckout, createPortalAppointmentCheckout } from "./stripePayments";
import { loadTodaysBill } from "./portalAppointmentPayment";
import { checkPortalPayment, portalPayMaxCents } from "@shared/portalAppointmentPay";
import { outstandingForInvoice } from "./invoicePaymentPosting";
import { isMoegoInvoice, portalInvoicePayable } from "@shared/portalInvoicePay";
import { normalizePetAlertLevel } from "../shared/petAlertStatus";
import { CLIENT_PORTAL_ACCESS_TTL_MS, clientPortalLinkRenewal, createClientPortalToken, hashClientPortalToken, isClientPortalLinkExpired } from "../shared/clientPortalAccess";
import { answerPortalMessage, isJustAcknowledgement, offerToModel, portalHandoffLine, unreadForClient, unreadForStaff, type PortalChatFacts, type PortalChatReply } from "../shared/portalChat";
import { asksForPerson } from "../shared/supportChat";
import { textableNumbers } from "../shared/textableNumbers";
import { answerPortalWithModel } from "./portalAssistant";
import { decideAppointmentInvoice, groomInvoiceNumber, invoiceDueAt, invoiceStatusForPayments } from "../shared/appointmentInvoicing";
import { buildInvoiceLines, addOnsTotal, addOnRequiresManualPrice } from "../shared/appointmentAddOns";
import { groomQuotesRouter } from "./routers/groomQuotes";
import { salonsRouter } from "./routers/salons";
import { platformBillingRouter } from "./routers/platformBilling";
import { canQuoteInWorkflowState } from "@shared/groomQuote";
import {
  recurrenceStarts, lapsedCoverageMessage,
  MIN_FREQUENCY_WEEKS, MAX_FREQUENCY_WEEKS, MAX_OCCURRENCES,
} from "@shared/recurrenceRule";
import { loadApprovedQuoteExtras, approvedQuoteExtrasTotal } from "./groomQuoteExtras";
import { clearClientPortalSessionCookie, readClientPortalSession, setClientPortalSessionCookie, createClientPortalSignInToken, verifyClientPortalSignInToken, clientPortalSignInCode, signInCodeWindow, signInCodeMatches } from "./clientPortalSession";
import { DEFAULT_TIMING_REVIEW_THRESHOLDS, getTimingReviewScopeKey, resolveTimingReviewThreshold, TIMING_REVIEW_SIZE_PRESETS, type TimingReviewThresholdRule } from "../shared/workflowTimingReviewThresholds";
import { getFamilySessionTimeAlignments } from "../shared/familyAppointmentAlignment";
import { resolveAppointmentMembershipCoverage, type AppointmentService } from "../shared/appointmentMembershipCoverage";
import { getMembershipPackageById, getMembershipPackagesForWeight, getMembershipWeightBand, MEMBERSHIP_PACKAGES, MEMBERSHIP_WEIGHT_BANDS } from "../shared/membershipPackages";
import { initialMembershipStatus } from "../shared/membershipInitialStatus";
import { assignablePackagesFor, customPlanId, fromPlan, validatePlanForAssignment, STORABLE_TIERS, STORABLE_SERVICE_TYPES } from "../shared/membershipAssignable";
import { cleanPlanFields } from "../shared/membershipPlanFields";
import { portalAllSetEmail } from "../shared/portalAllSetEmail";
import { SIGNIN_LINK_SENT_MESSAGE, portalSignInEmail } from "../shared/portalSignInEmail";
import { loadVipMembers } from "./vipMembers";
import { repeatBookingRefusal } from "../shared/repeatBookingRefusal";
import { bookingLengthProblem } from "../shared/bookingLength";
import {
  RESET_REQUESTED_MESSAGE, SELF_RESET_TTL_MS, ipRequestAllowed, portalPasswordResetEmail, resetEmailAllowed,
} from "../shared/portalPasswordReset";

/** Self-service reset throttles. In memory: one web process, and a restart only forgives. */
const selfResetByEmail = new Map<string, number>();
const selfResetByIp = new Map<string, number[]>();
/** Same throttles for "email me a sign-in link". */
const signInLinkByEmail = new Map<string, number>();
const signInLinkByIp = new Map<string, number[]>();
/** Wrong-code guesses per address, for redeemSignInCode. */
const signInCodeAttempts = new Map<string, number[]>();
import { describeCard, canChargeOffSession, isCardExpired, describeMembershipFailure, planAfterFailure, clientFailureNotice } from "../shared/stripeBilling";
import { createCardSetupLink, clientCardLink, invoiceFailureDetail } from "./stripeCards";
import { BATH_ORDER_LOCKED_MESSAGE, buildBathPriorityQueue, canChangeBathOrder, isBathPriorityMutable } from "../shared/bathPriorityQueue";
import { partyKeyOf } from "../shared/linkedWorkflowCascade";
import { judgeStagePress, STALE_STAGE_PRESS_MESSAGE } from "../shared/stagePressGuard";
import { clientNameUpdate } from "../shared/clientName";
import { brisbaneDayBounds, brisbaneExplicitRange, brisbaneLocalInputValue, parseBrisbaneLocalDateTime, yearOptions } from "../shared/localDateTime";
import { bookingsCancelledByPassing } from "../shared/petPassingBookings";
import { nextVisitAfter } from "@shared/nextVisit";
import { buildUpcomingDatesSms, upcomingDatesShown } from "@shared/upcomingDatesSms";
import { calculateSmsCost } from "@shared/smsSegments";
import { dogDayTiming, byArrival } from "../shared/dayTimingReport";
import { dayCapacity, capacityState, describeCapacity } from "../shared/dayCapacity";
import {
  firstFreeSlot, describeNoSlot, nextFreeSlots, nextFreeSlotsByGroomer, summariseSearch, DEFAULT_SLOT_OPTIONS,
} from "../shared/nextAvailableSlot";
import { getAutoDurationMinutes } from "@shared/appointmentDuration";
import {
  QUICK_DEFAULT_MINUTES, QUICK_MAX_DOGS, quickDogLines, quickDurationMinutes,
  parseCounterPrice, quickWalkInError, quickWalkInTotal, walkInOnlyClientIds,
  type QuickService,
} from "@shared/quickAppointment";
import { phoneMatchKey } from "@shared/moegoImport";
import { buildDayAvailability } from "./dayAvailability";
import { slotsAroundTarget, describeNoSlotReason, combineGroomerSlots, anyGroomerAllowed } from "../shared/rebookSlots";
import { minutesToTimeValue, salonBookingStarts } from "../shared/bookingTimeSlots";

/**
 * Every start time the app may OFFER — down the phone, in Next
 * available, or in the rebook dialog.
 *
 * Lauren, 10/11/2026, with Next available showing 7am slots: "can we
 * adjust the times to our work hours, first dogs 7:30, last booking come
 * in at 1pm".
 *
 * It used to be the staff dropdown's grid, 07:00 to 18:00, on the
 * reasoning that the button must not offer a time the dropdown cannot
 * express. That is the right constraint pointed the wrong way: the
 * dropdown is deliberately WIDER than the working day so staff can
 * record the odd 13:30 or 14:00 booking — 41 of them in the last six
 * months — and inheriting its width made the phone tool read 7am slots
 * out to clients for a salon whose first dog is 7:30.
 *
 * So the dropdown keeps its range and this is the salon's own. Every
 * time here is still on the dropdown's half-hour grid, so the original
 * constraint holds.
 */
const OFFERABLE_SLOT_STARTS = salonBookingStarts();
import { getPricingAmountValidationError, normalisePricingCode } from "../shared/pricingCatalogue";
import { getAppBaseUrl, getPortalBaseUrl } from "./appUrl";
import { loadSalonName } from "./salonName";
import { clientSalonName } from "@shared/salonBrand";
import { escapeHtml } from "@shared/escapeHtml";
import { canAdministerStaff, STAFF_ADMIN_DENIED_MESSAGE } from "@shared/staffAdministrators";
import { withoutRevenueTarget } from "@shared/staffRecord";
import { requireSalonOwner, isSalonOwner } from "./tenantOwner";
import { isUsableSenderNumber } from "@shared/senderNumber";
import { forgetNumberTenant } from "./tenantByNumber";
import { SIZE_BAND_IDS } from "@shared/dogSizeBand";
import { petWeightUpdate } from "@shared/petWeight";
import { onlineBookingNewPetWeight } from "@shared/onlineBookingPetDetails";
import { collidesWithFamily, followOnFitsSalonDay, planFamilyPlacement, portalBookingDogs, type FamilyPlacement } from "@shared/portalFamilyPlacement";
import { ONLINE_BOOKING_CLOSE_MINUTES } from "@shared/onlineBookingSlots";
import { quoteWithLastPrice } from "@shared/regularLastPrice";
import { planCreditCorrection } from "@shared/storeCreditCorrection";
import { completionCreditDraw } from "@shared/storeCreditSpend";
import { needsPriceTerms, WEIGHT_PRICE_TERMS_NOTE } from "@shared/portalSelfBooking";
import { identifyPortalClient } from "./portalClientIdentity";
import { loadLastPrices } from "./lastPrices";
import { isDuplicateEntryError } from "./dbErrors";
import { canSendPickupMessage, PICKUP_MESSAGE_TOO_EARLY } from "@shared/pickupMessage";
import { pickupPrompt, pickupSendDecision } from "@shared/pickupGroup";
import { retentionRows } from "@shared/clientRetention";
import { lapsedClients as lapsedClientRows, sortLapsedRows, LAPSED_SORT_KEYS } from "@shared/lapsedClients";
import { SETTABLE_CLIENT_STATUSES, CLIENT_STATUS_BULK_MAX } from "@shared/clientStatus";
import { bufferedSearchWindow, isClearOfBookings, CLIENT_BOOKING_BUFFER_MINUTES } from "@shared/clientBookingBuffer";
import { clearCandidatesOnDay, searchDayKeys } from "@shared/portalNextAvailable";
import { groomersByStart, groomersToSearch, shareAmongGroomers } from "@shared/onlineNextAvailable";
import { decidePortalBooking, isClientPickableAddOn, memberServiceFor, MEMBER_EXTRAS_MESSAGE, PORTAL_BOOKING_SERVICES, PORTAL_BOOKING_SERVICE_LABELS, portalExtraPrice, type PlanState } from "@shared/portalSelfBooking";
import { getAppointmentMembershipCoverage, getAppointmentMembershipCoverageByService } from "./appointmentCoverage";
import { portalLinkIssueEffect, portalLinkExpiryEffect, portalSetupAddress, REDEEMABLE_PORTAL_STATUSES, type PortalAccountStatus } from "@shared/portalSetupLink";
import { loadPendingAgreements, recordPortalSignatures, requestIp } from "./portalAgreements";
import { PORTAL_INVITE_SCOPES, PORTAL_INVITE_SKIP_LABELS, guardPortalInviteSend, restOfBrisbaneWeek, type PortalInviteSkipReason } from "@shared/portalInviteAudience";
import {
  PORTAL_INVITE_AUDIENCE_TYPE, portalInviteAudience, portalInviteEmail, portalInviteProgress,
  runPortalInviteCampaign, isPortalInviteRunning, withPortalInviteStartLock, heldClientIds,
} from "./portalInviteCampaign";
import { DEFAULT_TIMEZONE as SALON_TIME_ZONE } from "@shared/auditTimestamp";
import { checkClientDeletion, describeDeletionRefusal } from "@shared/clientDeletion";
import { priceForAddedFamilyPet, priceForCoveredAppointment, serviceForPet } from "@shared/appointmentMembershipCoverage";
import { CLIENT_PUBLIC_COLUMNS } from "./clientColumns";
import { activeMembership } from "@shared/clientListFacts";
import { collectByInstant, brisbaneDay } from "@shared/collectBy";
import { christmasCountdown, christmasSeason, seasonYearFor } from "@shared/christmasCountdown";
import { fillDailySeries } from "@shared/dailySeries";
import { actualEndFor } from "@shared/appointmentActualTimes";
import { STAFF_SECTION_KEYS, parseSections, canEditSection, sectionLabel, type StaffSection } from "@shared/staffPermissions";
import { OWNER_ROLE, isStaffRole, defaultEditSections, defaultViewSections } from "@shared/staffRoleDefaults";
import { validateAudience, describeAudience, guardSend, MAX_BODY_LENGTH, type MassTextAudience } from "@shared/massTextRecipients";
import { usesCardLink, usesAgreementLink, renderMassTextBody } from "@shared/massTextMerge";
import { agreementLinkUrl, readAgreementLinkToken } from "./agreementLinkToken";
import { agreementsAwaitingSignature } from "@shared/portalAgreements";
import { hasUsableEmail } from "@shared/portalInviteAudience";
import { PORTAL_NO_CARD_AUDIENCE_TYPE, portalNoCardRecipients } from "@shared/portalNoCardAudience";
import { audienceFilterIs, audienceTypeForDisplay, audienceTypeForSend, campaignsWithAudience } from "@shared/campaignAudienceFilter";
import { normaliseAustralianMobile } from "./inboundSms";
import { paymentsRouter } from "./routers/payments";
import { bookingRequestsRouter } from "./routers/bookingRequests";
import { randomUUID } from "node:crypto";
import {
  expandDateRange, rangeLengthInDays, blockoutDateValue, blockoutDateKey,
  findBlockingBlockout, MAX_BLOCKOUT_DAYS, todayDateKey, addDaysToDateKey,
} from "../shared/staffBlockouts";
import { holidaysOnOpenDays } from "../shared/queenslandPublicHolidays";
import { sidebarCountsRouter, smsUsageRouter } from "./routers/sidebarCounts";
import { automatedMessagesRouter } from "./routers/automatedMessages";
import { pushSubscriptionsRouter } from "./routers/pushSubscriptions";
import { appointmentAddOnsRouter, loadAddOnsForInvoice, loadExtrasForRepeats, copyExtrasToRepeat } from "./routers/appointmentAddOns";
import { counterSaleRouter } from "./routers/counterSale";
import { issueReportsRouter } from "./routers/issueReports";
import { supportChatRouter } from "./routers/supportChat";
import { clipLoadOf } from "@shared/groomerCapacity";
import { loadCycleWindow } from "./cycleReschedule";
import { isWithinWindow } from "@shared/cycleRescheduleWindow";
import { findBlockoutsCovering } from "./groomerBlockout";
import { recurringOccurrenceRefusal } from "@shared/recurringOccurrence";
import { recurrenceWindow, type RecurrenceEnd } from "@shared/recurrenceRule";
import { countInvoicesCovering } from "./invoiceCoverage";
import { trackerSmsAllowed } from "../shared/trackerSmsGate";
import { priceForPet } from "../shared/multiPetPricing";
import { validateLineDiscount, applyLineDiscount } from "../shared/lineDiscount";
import { sendBookingConfirmation, sendBookingDetailsByStaff } from "./bookingConfirmation";
import { sendCancellationNotice, sendRescheduleNotice, clearCancellationClaim } from "./appointmentChangeNotify";
import { wholeBookingCancellation } from "@shared/sharedBookingAttendance";
import { planCancelAllUpcoming } from "@shared/cancelAllUpcoming";
import { overduePets, type OverduePet } from "../shared/overdueForGroom";
import { DEFAULT_TIMEZONE } from "../shared/auditTimestamp";
import { weeklyToMonthly, annualisedCost, describeRate, resolveChargePlan } from "../shared/membershipBillingCycle";
import { presenceRouter } from "./routers/presence";
import { petCodesRouter } from "./routers/petCodes";
import { searchRouter } from "./routers/search";
import { parsePetCodes } from "../shared/petCodes";
import { buildPassingReview, describePassingReview, type PassingReview } from "../shared/petPassingReview";
import { canDeletePet } from "../shared/petDeletion";
import { archiveBlocker } from "../shared/petArchive";
import { combineInvoice, combinedInvoiceNumber, type CombinableAppointment } from "../shared/combinedInvoice";
import { bookingPricingRouter } from "./routers/bookingPricing";
import { stripeConnectRouter } from "./routers/stripeConnect";
import { salonSignupRouter } from "./routers/salonSignup";
import { groomigoAdminRouter } from "./routers/groomigoAdmin";
import { salonOnboardingRouter } from "./routers/salonOnboarding";
import { clientImportRouter } from "./routers/clientImport";
import { trialRouter } from "./routers/trial";
import { revenueTargetsRouter } from "./routers/revenueTargets";
import { stripeCardsRouter } from "./routers/stripeCards";
import { membershipSignupRouter } from "./routers/membershipSignup";
import { newClientFormRouter } from "./routers/newClientForm";
import { clientPhotosRouter } from "./routers/clientPhotos";
import { waitlistRouter } from "./routers/waitlist";
import { portalPhoneSignInRouter } from "./routers/portalPhoneSignIn";
import { cancellationFeesRouter } from "./routers/cancellationFees";
import { bookingMembershipRouter } from "./routers/bookingMembership";
import { prepaidCreditRouter } from "./routers/prepaidCredit";
import { mergePortalAppointments, PORTAL_RECENT_LIMIT, PORTAL_UPCOMING_LIMIT } from "@shared/portalAppointmentWindow";
import { isLateCancellation, lateCancellationFee, lateCancellationWarning } from "../shared/lateCancellation";
import { bookingTouchSchema } from "../shared/bookingSource";
import { bookingSourceFor } from "./bookingSourceHosts";
import {
  requireApprovedStaffTenant,
  requireApprovedFamilyLinkStaff,
  requireApprovedStaffAppointmentAccess,
  requireApprovedStaffPetAccess,
  assertCanManageBlockout,
} from "./staffAccess";

// The four staff-access guards moved to ./staffAccess so the payments router
// can use the same ones rather than a second copy.

/**
 * Changing SOMEONE ELSE'S staff record - details, role, portal access.
 *
 * protectedProcedure only means "signed in and not a restricted staff
 * account", and four of the salon's groomers hold users.role = "admin"
 * because that is how they were given the floor. This narrows personnel
 * changes to the owner. Editing your own profile is unaffected.
 */
/**
 * May this signed-in person CHANGE things in this section?
 *
 * ⚠ NOTHING CALLS THIS YET, DELIBERATELY. Section grants are additive only:
 * they widen a restricted staff account's sidebar to whatever the owner
 * ticked, and they take nothing away from anyone. Every existing authority
 * is unchanged.
 *
 * It is kept as the hook for the day that changes. Applying it to a
 * procedure is what turns a grant into a restriction - so if you add a call,
 * know that the four groomers holding users.role = "admin" are relying on
 * blanket access until they have been given grants that cover their work.
 *
 * Layered ON TOP of the procedure's own gate, never instead of it. The
 * procedure has already decided the caller is allowed in at all; this asks
 * the narrower question of whether their grant covers this section.
 *
 *   owner                  -> always
 *   has admin rights       -> only the sections ticked for them
 *   no grant at all        -> unchanged, whatever the procedure already said
 *
 * The last line is what makes this safe to deploy to a working salon. Four
 * groomers hold users.role = "admin" because that was how they were given
 * the floor; enforcing a grant they do not have would lock them out
 * mid-shift. Giving someone a grant is therefore the act that starts
 * restricting them, and it is reversible by clearing it.
 */
async function requireSection(db: any, user: { id: number; role: string; email?: string | null }, section: StaffSection) {
  if (canAdministerStaff(user)) return null;
  const [member] = await db.select({
    id: staff.id, tenantId: staff.tenantId, isAdmin: staff.isAdmin, adminSections: staff.adminSections,
  }).from(staff).where(eq(staff.userId, user.id)).limit(1);
  if (!member?.isAdmin) return member ?? null;
  if (!canEditSection(member, section)) {
    throw new Error(`You do not have permission to change ${sectionLabel(section)}.`);
  }
  return member;
}

function requireStaffAdministrator(user: { id: number; role: string; email?: string | null }) {
  if (!canAdministerStaff(user)) throw new Error(STAFF_ADMIN_DENIED_MESSAGE);
}
/**
 * Record an access change and tell the person it happened to.
 *
 * Everything here is best-effort and caught. An access change that already
 * succeeded must never be undone because an email provider was unreachable or
 * because somebody has no address on file — so this returns whether they were
 * told rather than throwing, and the caller hands that back so the UI can say
 * "saved, but we could not email them".
 */
async function notifyStaffOfAccessChange(db: any, input: {
  tenantId: number; staffId: number; actorUserId: number; actorName: string | null;
  staffName: string; recipient: string | null | undefined;
  eventType?: "admin_rights_changed" | "role_changed"; note?: string | null;
  skipAudit?: boolean;
  email: (ctx: { staffName: string; salonName: string; productName: string; actorName: string | null; signInUrl: string }) => { subject: string; html: string };
}): Promise<boolean> {
  if (!input.skipAudit && input.eventType) {
    try {
      await recordStaffAccessEvent(db, {
        tenantId: input.tenantId, staffId: input.staffId,
        actorUserId: input.actorUserId, eventType: input.eventType, note: input.note ?? null,
      });
    } catch (err) {
      console.error("[staff] could not record the access audit row", err);
    }
  }
  const to = (input.recipient ?? "").trim();
  if (!to) return false;
  try {
    const [tenant] = await db.select({ name: tenants.name })
      .from(tenants).where(eq(tenants.id, input.tenantId)).limit(1);
    const { subject, html } = input.email({
      staffName: input.staffName,
      salonName: tenant?.name ?? "your salon",
      productName: PRODUCT_NAME,
      actorName: input.actorName,
      signInUrl: await getSalonStaffBaseUrl(input.tenantId),
    });
    const { sendEmail } = await import("./email");
    return await sendEmail({ to, subject, html });
  } catch (err) {
    console.error("[staff] access notification failed to send", err);
    return false;
  }
}

const SYSTEM_NOTIFICATIONS_DENIED =
  "System notifications are visible to the salon owner only.";

/**
 * Add a row to the owner's System feed.
 *
 * Caught, always. These notifications are a record of something that already
 * happened — failing to write one must never undo it, and a staff member
 * must never be unable to accept an invitation because a notification could
 * not be stored.
 *
 * Deliberately separate from staff_access_events, which remains the detailed
 * per-staff audit trail. This table is a feed and carries read state, which
 * an audit table should not.
 */
async function recordSystemNotification(db: any, row: {
  tenantId: number;
  kind: "client_portal_activated" | "staff_invited" | "staff_account_created";
  clientId?: number | null; actorUserId?: number | null; detail?: string | null;
}) {
  try {
    await db.insert(systemNotifications).values({
      tenantId: row.tenantId, kind: row.kind,
      clientId: row.clientId ?? null, actorUserId: row.actorUserId ?? null,
      detail: row.detail ?? null,
    });
  } catch (err) {
    console.error("[system] could not record a system notification", err);
  }
}

async function recordStaffAccessEvent(db: any, event: Omit<typeof staffAccessEvents.$inferInsert, "occurredAtMs" | "createdAt">) {
  const occurredAtMs = Date.now();
  await db.insert(staffAccessEvents).values({ ...event, occurredAtMs, createdAt: new Date(occurredAtMs) });
  return occurredAtMs;
}


// ─── Calendar / Appointments ──────────────────────────────────────────────────
/**
 * Resolves the groomer for each dog in a booking, and checks every staff
 * member it refers to belongs to this salon before anything is written.
 *
 * The single-groomer path never validated staffId either, so a posted id from
 * another tenant would have been accepted; this closes both at once.
 */
async function resolveGroomerPerPet(
  db: any,
  tenantId: number,
  petIds: number[],
  defaultStaffId: number | undefined,
  staffByPetId: Record<string, number> | undefined,
): Promise<(petId: number) => number | undefined> {
  const { referencedStaffIds, resolveGroomerAssignments } = await import("@shared/groomerPerPet");
  const referenced = referencedStaffIds(petIds, defaultStaffId, staffByPetId);
  if (referenced.length > 0) {
    const rows = await db.select({ id: staff.id })
      .from(staff)
      .where(and(eq(staff.tenantId, tenantId), inArray(staff.id, referenced)));
    if (rows.length !== referenced.length) {
      throw new Error("One of the selected groomers is not available to this salon");
    }
  }
  const assignments = resolveGroomerAssignments(petIds, defaultStaffId, staffByPetId);
  return (petId: number) => assignments.get(petId);
}

/**
 * Which linked dogs a cascade may move, as a SQL condition.
 *
 * Check-in only ever moves a dog that has not arrived: pulling a dog
 * already in the bath back to "checked in" would lose its timings and
 * take it off the bather's queue mid-wash. Completion moves anything not
 * already complete. See shared/linkedWorkflowCascade.ts.
 */
function cascadeFilter(stage: "checked_in" | "complete") {
  return stage === "checked_in"
    ? sql`${appointments.workflowState} = 'scheduled'`
    : sql`${appointments.workflowState} <> 'complete'`;
}

/**
 * A client's upcoming bookings, as a text body ready for a person to read.
 *
 * Shared by the preview and the send so the two cannot drift: a composer
 * showing one body and a send transmitting another is the worst version
 * of this feature.
 *
 * Deliberate choices:
 *
 * - **Future only, and never cancelled.** A list that includes a date
 *   the salon has already cancelled would have the client turn up.
 * - **One entry per DATE, not per row.** A family booking is several
 *   appointment rows at one time; "Fri 12 Feb, Fri 12 Feb, Fri 12 Feb"
 *   is how Mellissa Luckman's three pickup texts read, in list form.
 * - **The salon's own timezone**, via SALON_TIME_ZONE. A client reading
 *   "Fri 12 Feb" means the salon's Friday, not the server's.
 */
async function buildUpcomingDatesForClient(db: any, tenantId: number, clientId: number) {
  const [client] = await db.select({
    firstName: clients.firstName, phone: clients.phone,
  }).from(clients)
    .where(and(eq(clients.id, clientId), eq(clients.tenantId, tenantId)))
    .limit(1);
  if (!client) throw new Error("That client is not available to this salon");

  const rows = await db.select({
    scheduledStart: appointments.scheduledStart, petName: pets.name,
  }).from(appointments)
    .leftJoin(pets, eq(appointments.petId, pets.id))
    .where(and(
      eq(appointments.tenantId, tenantId),
      eq(appointments.clientId, clientId),
      gte(appointments.scheduledStart, new Date()),
      ne(appointments.status, "cancelled"),
      ne(appointments.workflowState, "cancelled"),
    ))
    .orderBy(asc(appointments.scheduledStart));

  const formatter = dateTimeFormat("en-AU", {
    timeZone: SALON_TIME_ZONE, weekday: "short", day: "numeric", month: "short",
  });
  const seen = new Set<string>();
  const dates: string[] = [];
  const petNames: string[] = [];
  for (const row of rows as Array<{ scheduledStart: Date; petName: string | null }>) {
    const label = formatter.format(new Date(row.scheduledStart));
    if (!seen.has(label)) { seen.add(label); dates.push(label); }
    const name = row.petName?.trim();
    if (name && !petNames.includes(name)) petNames.push(name);
  }

  const { shown, omitted } = upcomingDatesShown(dates);
  return {
    phone: client.phone as string | null,
    body: buildUpcomingDatesSms({
      clientFirstName: client.firstName ?? "",
      petNames,
      dates,
    }),
    datesShown: shown,
    datesOmitted: omitted,
  };
}

const calendarRouter = router({
  /**
   * "Text booking details" on the appointment: a person sending the client
   * their booking, in the same words as the automatic confirmation.
   * Lauren, 11/11/2026 — see sendBookingDetailsByStaff for why it exists.
   *
   * operationalProcedure behind the same per-appointment gate every other
   * operational write uses, so a restricted groomer can text the owner of
   * a dog on their own book and no one else's.
   */
  textBookingDetails: operationalProcedure
    .input(z.object({ appointmentId: z.number().int().positive(), again: z.boolean().default(false) }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      await requireApprovedStaffAppointmentAccess(db, ctx.user, input.appointmentId);
      return sendBookingDetailsByStaff(db, { appointmentId: input.appointmentId, tenantId: tenantOf(ctx), again: input.again });
    }),

  /**
   * Apply or remove a staff discount on an appointment.
   *
   * preDiscountPrice keeps what price was before, and price becomes what
   * the client pays — so the family price breakdown, split bills and the
   * payment panel all pick it up without changing, because they already
   * read price. It is deliberately NOT grossPrice: that already means
   * "charged before non-payment" on imported rows, and reusing it would
   * have overwritten the collected figure on rows nobody paid in full.
   *
   * applyToSession discounts every dog booked together, which is what
   * "20% off for the Jeffries family" means. Each dog is discounted by the
   * percentage of its own price.
   */
  setAppointmentDiscount: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      appointmentId: z.number().int().positive(),
      percent: z.number().int().nullable(),
      /**
       * A flat dollar discount instead of a percentage. Andy,
       * 27/10/2026: "plus the overall total if required". One or the
       * other — an amount wins if both arrive, and the two columns are
       * never both written.
       */
      amount: z.number().positive().nullable().optional(),
      reason: z.string().max(200).nullable().optional(),
      applyToSession: z.boolean().default(false),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });

      // Same gate every other operational write on an appointment uses.
      // Without it any authenticated user could discount any appointment.
      await requireApprovedStaffAppointmentAccess(db, ctx.user, input.appointmentId);

      // A dollar figure goes through the general validator; a percentage
      // keeps the 5/10/15/20 ladder it has always had, so the staff
      // discount cannot quietly become a free-text field.
      const usingAmount = input.amount !== null && input.amount !== undefined;
      const validated = usingAmount
        ? null
        : validateDiscount({ percent: input.percent, reason: input.reason });
      if (validated && !validated.ok) throw new TRPCError({ code: "BAD_REQUEST", message: validated.error });

      const [target] = await db
        .select({
          id: appointments.id,
          tenantId: appointments.tenantId,
          clientId: appointments.clientId,
          sessionId: appointments.sessionId,
          status: appointments.status,
        })
        .from(appointments)
        .where(eq(appointments.id, input.appointmentId))
        .limit(1);
      if (!target) throw new TRPCError({ code: "NOT_FOUND", message: "Appointment not found" });

      const columns = {
        id: appointments.id,
        price: appointments.price,
        preDiscountPrice: appointments.preDiscountPrice,
        membershipId: appointments.membershipId,
        status: appointments.status,
      };

      const candidates = input.applyToSession && target.sessionId
        ? await db.select(columns).from(appointments).where(and(
            eq(appointments.tenantId, target.tenantId),
            eq(appointments.sessionId, target.sessionId),
            // One client's visit, never a stray row sharing a session.
            eq(appointments.clientId, target.clientId),
          ))
        : await db.select(columns).from(appointments).where(eq(appointments.id, target.id));

      const now = new Date();
      const updated: { id: number; before: string; after: string; discount: string }[] = [];
      const skipped: { id: number; why: string }[] = [];

      for (const row of candidates) {
        const status = (row.status ?? "").toLowerCase();
        if (status === "cancelled" || status === "no_show") {
          skipped.push({ id: row.id, why: "cancelled" });
          continue;
        }
        // A membership-covered dog is already $0. "20% off nothing" is a
        // false audit entry, not a discount.
        if (row.membershipId !== null && toCents(row.price) === 0) {
          skipped.push({ id: row.id, why: "covered by membership" });
          continue;
        }
        // Add-pet deliberately inserts siblings with no price. Labelling
        // one "20% off" with no amount, then pricing it later, charges the
        // client in full under a discount badge.
        const base = row.preDiscountPrice ?? row.price;
        if (base === null || base === "") {
          skipped.push({ id: row.id, why: "no price set" });
          continue;
        }

        // Money already taken must not exceed the new total.
        const [paidRow] = await db
          .select({ paid: sql<string>`COALESCE(SUM(${appointmentPayments.amount}), 0)` })
          .from(appointmentPayments)
          .where(and(
            eq(appointmentPayments.tenantId, target.tenantId),
            eq(appointmentPayments.appointmentId, row.id),
          ));
        // A dollar discount is checked against THIS row's own price, so
        // "$20 off" across a session cannot take more off a cheap dog
        // than that dog costs.
        const lineCheck = usingAmount
          ? validateLineDiscount({ kind: "amount", value: input.amount!, reason: input.reason, gross: base })
          : null;
        if (lineCheck && !lineCheck.ok) {
          skipped.push({ id: row.id, why: lineCheck.error });
          continue;
        }
        const breakdown = usingAmount
          ? applyLineDiscount(base, lineCheck && lineCheck.ok ? lineCheck.discount : null)
          : applyDiscount(base, validated && validated.ok ? validated.percent : null);
        if (toCents(paidRow?.paid ?? 0) > breakdown.netCents) {
          skipped.push({ id: row.id, why: "already paid more than the discounted total" });
          continue;
        }

        const clearing = usingAmount ? false : !(validated && validated.ok && validated.percent !== null);
        const reasonToStore = usingAmount
          ? (lineCheck && lineCheck.ok ? lineCheck.reason : null)
          : (validated && validated.ok ? validated.reason : null);
        await db.update(appointments).set({
          preDiscountPrice: clearing ? null : fromCents(breakdown.grossCents),
          price: fromCents(breakdown.netCents),
          discountPercent: usingAmount ? null : (validated && validated.ok ? validated.percent : null),
          discountAmount: usingAmount ? (breakdown.discountCents / 100).toFixed(2) : null,
          discountReason: reasonToStore,
          discountAppliedByUserId: clearing ? null : ctx.user.id,
          discountAppliedAt: clearing ? null : now,
        }).where(and(eq(appointments.id, row.id), eq(appointments.tenantId, target.tenantId)));

        updated.push({
          id: row.id,
          before: fromCents(breakdown.grossCents),
          after: fromCents(breakdown.netCents),
          discount: fromCents(breakdown.discountCents),
        });
      }

      if (updated.length === 0) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: skipped[0]
            ? `Can't discount this appointment — ${skipped[0].why}.`
            : "Nothing to discount.",
        });
      }

      return {
        updated, skipped,
        percent: usingAmount ? null : (validated && validated.ok ? validated.percent : null),
        amount: usingAmount ? input.amount ?? null : null,
        reason: usingAmount
          ? (input.reason ?? "").trim() || null
          : (validated && validated.ok ? validated.reason : null),
      };
    }),

  /**
   * What the next visit should look like, without booking it.
   *
   * Lauren, 03/11/2026: "a rebook button.. to schedule from today's
   * booking and make one jumping ahead in time. Instead of manually
   * going in and asking the clients again their name."
   *
   * Everything comes off the booking already on screen: the dogs, the
   * groomer, the service, the length. The only open question is which
   * day, and the cadence answers it — membership first, then the dog's
   * own rhythm, then the house six weeks.
   *
   * Placement reuses planMembershipSeries, which already knows how to
   * shift off a clash and is already tested. A second placement rule
   * would be a second thing to be wrong.
   */
  rebookSuggestion: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      appointmentId: z.number(),
      /**
       * Staff picking an interval themselves, overriding what the dog's
       * history suggests. Capped at half a year: beyond that it is not a
       * rebook, and an unbounded number would send the placement search
       * walking the diary for a date nobody meant to ask for.
       */
      weeksOverride: z.number().int().min(1).max(26).optional(),
    }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      await requireApprovedStaffAppointmentAccess(db, ctx.user, input.appointmentId);
      const tenantId = tenantOf(ctx, input);

      const [source] = await db
        .select({
          id: appointments.id,
          clientId: appointments.clientId,
          petId: appointments.petId,
          staffId: appointments.staffId,
          serviceType: appointments.serviceType,
          sessionId: appointments.sessionId,
          scheduledStart: appointments.scheduledStart,
          scheduledEnd: appointments.scheduledEnd,
        })
        .from(appointments)
        .where(and(eq(appointments.id, input.appointmentId), eq(appointments.tenantId, tenantId)))
        .limit(1);
      if (!source) throw new TRPCError({ code: "NOT_FOUND", message: "Appointment not found" });

      // Every dog on the booking, not just the one clicked.
      const siblings = source.sessionId
        ? await db
            .select({
              id: appointments.id, petId: appointments.petId, staffId: appointments.staffId,
              serviceType: appointments.serviceType, price: appointments.price,
              scheduledStart: appointments.scheduledStart, scheduledEnd: appointments.scheduledEnd,
              petName: pets.name,
            })
            .from(appointments)
            .leftJoin(pets, eq(pets.id, appointments.petId))
            .where(and(
              eq(appointments.tenantId, tenantId),
              eq(appointments.sessionId, source.sessionId),
            ))
        : await db
            .select({
              id: appointments.id, petId: appointments.petId, staffId: appointments.staffId,
              serviceType: appointments.serviceType, price: appointments.price,
              scheduledStart: appointments.scheduledStart, scheduledEnd: appointments.scheduledEnd,
              petName: pets.name,
            })
            .from(appointments)
            .leftJoin(pets, eq(pets.id, appointments.petId))
            .where(eq(appointments.id, source.id));

      // Cadence: the membership they pay for, else what this dog does.
      const [membership] = await db
        .select({ tier: memberships.tier })
        .from(memberships)
        .where(and(
          eq(memberships.tenantId, tenantId),
          eq(memberships.clientId, source.clientId),
          eq(memberships.status, "active"),
        ))
        .limit(1);

      const history = await db
        .select({ start: appointments.scheduledStart })
        .from(appointments)
        .where(and(
          eq(appointments.tenantId, tenantId),
          eq(appointments.petId, source.petId),
          notInArray(appointments.workflowState, ["cancelled", "no_show"]),
        ))
        .orderBy(desc(appointments.scheduledStart))
        .limit(6);

      /*
       * What the dog's own history says, computed even when staff have
       * overridden it. The recommendation stays on screen beside their
       * choice, so "usually about every 3 weeks" is still readable while
       * they are trying 6 - which is the difference between an override
       * and simply losing the advice.
       */
      const recommended = rebookInterval({
        membershipTierWeeks: membership ? intervalWeeksForTier(membership.tier) : null,
        recentGapWeeks: gapsBetween(history.map((h: any) => new Date(h.start))),
      });
      const interval = input.weeksOverride
        ? manualInterval(input.weeksOverride)
        : recommended;

      const durationMinutes = Math.max(
        15,
        Math.round(
          (new Date(source.scheduledEnd).getTime() - new Date(source.scheduledStart).getTime()) / 60000,
        ),
      );
      const target = addWeeks(new Date(source.scheduledStart), interval.weeks);

      // Only shift around the groomer actually named. An unassigned
      // booking has nothing to clash with, which is how the diary
      // already treats one.
      const busy = source.staffId
        ? await busyForStaff(db, tenantId, source.staffId,
            new Date(target.getTime() - 14 * 86_400_000),
            new Date(target.getTime() + 14 * 86_400_000))
        : [];

      const plan = planMembershipSeries({
        firstStart: target,
        durationMinutes,
        intervalWeeks: interval.weeks,
        occurrenceCount: 1,
        busy,
        slotsForDate: buildOnlineBookingSlotStarts,
      });

      const placed = plan.occurrences[0]?.start ?? null;
      return {
        intervalWeeks: interval.weeks,
        intervalSource: interval.source,
        reason: interval.reason,
        /** What history suggests, whether or not it is what is being used. */
        recommendedWeeks: recommended.weeks,
        recommendedReason: recommended.reason,
        /** What was aimed at, before any shift off a clash. */
        targetStart: target.toISOString(),
        /** Where it actually fits, or null when nothing does. */
        suggestedStart: placed ? new Date(placed).toISOString() : null,
        shifted: Boolean(placed && new Date(placed).getTime() !== target.getTime()),
        durationMinutes,
        staffId: source.staffId,
        dogs: siblings.map((s: any) => ({
          appointmentId: s.id, petId: s.petId, petName: s.petName,
          serviceType: s.serviceType, price: s.price, staffId: s.staffId,
          durationMinutes: Math.max(15, Math.round(
            (new Date(s.scheduledEnd).getTime() - new Date(s.scheduledStart).getTime()) / 60000)),
        })),
      };
    }),

  /**
   * Book the next visit for every dog on this booking.
   *
   * Copies what the salon already decided — service, groomer, length
   * and price, per dog, from that dog's own row rather than the one
   * that was clicked. Two dogs on one booking routinely have different
   * services and different groomers, and cloning the clicked dog onto
   * its sibling is the exact mistake the MoeGo importer had to be
   * taught not to make.
   *
   * Price is copied rather than re-derived. "Same again" is what the
   * button means, and a membership dog's row already carries 0.00, so
   * that carries across correctly too.
   */
  rebook: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      appointmentId: z.number(),
      /** ISO instant. The browser sends what the staff member confirmed. */
      start: z.string().min(10),
      /**
       * A different groomer, picked from the dialog's "Any groomer" view.
       * Every dog on the visit goes to them. Absent: each dog keeps its own.
       */
      staffId: z.number().int().positive().optional(),
      /**
       * A different groomer for individual dogs on a family visit, keyed
       * by pet id (ticket 0131). Dogs not named keep their own groomer.
       */
      staffByPetId: z.record(z.string().regex(/^\d+$/), z.number().int().positive()).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      await requireApprovedStaffAppointmentAccess(db, ctx.user, input.appointmentId);
      const tenantId = tenantOf(ctx, input);

      const [source] = await db
        .select({
          id: appointments.id, clientId: appointments.clientId,
          sessionId: appointments.sessionId, scheduledStart: appointments.scheduledStart,
        })
        .from(appointments)
        .where(and(eq(appointments.id, input.appointmentId), eq(appointments.tenantId, tenantId)))
        .limit(1);
      if (!source) throw new TRPCError({ code: "NOT_FOUND", message: "Appointment not found" });

      const siblings = await db
        .select({
          id: appointments.id, petId: appointments.petId, staffId: appointments.staffId,
          serviceType: appointments.serviceType, price: appointments.price,
          scheduledStart: appointments.scheduledStart, scheduledEnd: appointments.scheduledEnd,
        })
        .from(appointments)
        .where(source.sessionId
          ? and(eq(appointments.tenantId, tenantId), eq(appointments.sessionId, source.sessionId))
          : and(eq(appointments.tenantId, tenantId), eq(appointments.id, source.id)));

      if (input.staffId != null) {
        if (!anyGroomerAllowed(siblings.length)) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "A visit with more than one dog keeps its own groomers" });
        }
        // The same people rebookFreeTimes offers: active, rostered, clipping.
        const [groomer] = await db
          .select({ id: staff.id })
          .from(staff)
          .where(and(
            eq(staff.id, input.staffId),
            eq(staff.tenantId, tenantId),
            eq(staff.isActive, true),
            eq(staff.rostered, true),
            gt(staff.dailyClipCapacity, 0),
          ))
          .limit(1);
        if (!groomer) throw new TRPCError({ code: "BAD_REQUEST", message: "That groomer is not on this salon's roster" });
      }

      /*
       * A groomer per dog on a family visit (Lauren, 03/12/2026: "it
       * wouldnt let me choose different groomers"). Every dog named must be
       * on this visit, and every groomer must be one rebook accepts:
       * active, rostered, taking clips.
       */
      const staffByPetId = new Map<number, number>(
        Object.entries(input.staffByPetId ?? {}).map(([petId, staffId]) => [Number(petId), staffId]),
      );
      if (staffByPetId.size > 0) {
        if (input.staffId != null) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Choose one groomer for the visit or one per dog, not both" });
        }
        const onVisit = new Set(siblings.map((s: any) => Number(s.petId)));
        if ([...staffByPetId.keys()].some((petId) => !onVisit.has(petId))) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "That dog isn't on this visit" });
        }
        const wanted = Array.from(new Set(staffByPetId.values()));
        const accepted = await db
          .select({ id: staff.id })
          .from(staff)
          .where(and(
            inArray(staff.id, wanted),
            eq(staff.tenantId, tenantId),
            eq(staff.isActive, true),
            eq(staff.rostered, true),
            gt(staff.dailyClipCapacity, 0),
          ));
        if (accepted.length !== wanted.length) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "That groomer is not on this salon's roster" });
        }
      }

      const start = new Date(input.start);
      if (Number.isNaN(start.getTime())) throw new TRPCError({ code: "BAD_REQUEST", message: "That date is not valid" });
      if (start.getTime() <= Date.now()) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "A rebook has to be in the future" });
      }

      /*
       * Nothing else live for these dogs that day. Duplicating a dog is
       * the worst thing this can do — staff work from that board — and
       * matching on the booking id alone is what let it happen twice on
       * 29/09.
       *
       * Through the shared guard since 09/11/2026. The copy that used to
       * live here computed the day from the UTC date and shifted it,
       * which named the day BEFORE for anything in the Brisbane
       * 00:00–10:00 band — so a 07:30 or 08:00 rebook, the salon's
       * busiest slots, was checked against the wrong 24 hours. It also
       * counted cancelled rows, so a client who cancelled in the
       * morning was told to "pick another date" for an afternoon that
       * was in fact free.
       */
      await assertDogsNotAlreadyBookedThatDay(db, {
        tenantId,
        petIds: siblings.map((s: any) => s.petId),
        at: start,
      });

      /*
       * A dog recorded as passed away stays on the record and stays
       * visible, but must not be bookable — and a rebook is a booking
       * like any other. Caught by departedBookingCoverage.test.ts,
       * which pins every insert site in this file against the shared
       * rule, before this path ever ran.
       */
      const bookablePets = await db
        .select({ id: pets.id, name: pets.name, status: pets.status })
        .from(pets)
        .where(and(
          eq(pets.tenantId, tenantId),
          inArray(pets.id, siblings.map((s: any) => s.petId)),
        ));
      const departedMessage = departedBookingMessage(bookablePets);
      if (departedMessage) throw new TRPCError({ code: "BAD_REQUEST", message: departedMessage });

      /*
       * A rebook is a booking, so it prices like one.
       *
       * It copied `price` straight off the source row and never set
       * `membership_id` at all. Both are wrong the moment coverage has
       * changed since that row was written — and for a member they are
       * wrong almost always, because 450 of 456 upcoming bookings are
       * MoeGo imports carrying a MoeGo figure rather than "0.00". So
       * rebooking a member's existing appointment charged them for a
       * groom their weekly payment already covers. Pointing the other
       * way, a lapsed member's "0.00" was copied forward into a free
       * groom.
       *
       * `membership_id` left NULL also meant no gold VIP disc on the
       * calendar for the new booking, since showsMembershipMark reads
       * the booking's own column and not the client's plans.
       *
       * Resolved PER SERVICE TYPE: a booking can carry a different
       * service per dog, and a classic plan does not cover a styled
       * groom. Same shape as createRecurringAppointments, and
       * `fullyCovered` is used exactly as the other insert paths use
       * it so this does not become a third pricing rule.
       */
      const rebookServiceTypes = Array.from(new Set(
        siblings.map((dog: any) => String(dog.serviceType)),
      ));
      const rebookCoverageByService = new Map<
        string, Awaited<ReturnType<typeof getAppointmentMembershipCoverage>>
      >();
      for (const serviceType of rebookServiceTypes) {
        rebookCoverageByService.set(serviceType, await getAppointmentMembershipCoverage(
          db, tenantId, source.clientId,
          siblings.map((dog: any) => dog.petId),
          serviceType as AppointmentService,
        ));
      }

      const sessionId = siblings.length > 1 ? nanoid(16) : null;
      const created: number[] = [];
      for (const dog of siblings) {
        const dogCoverage = rebookCoverageByService.get(String(dog.serviceType));
        const coveredMembership = dogCoverage?.membershipByPetId[dog.petId] ?? null;
        const minutes = Math.max(15, Math.round(
          (new Date(dog.scheduledEnd).getTime() - new Date(dog.scheduledStart).getTime()) / 60000));
        const [res]: any = await db.insert(appointments).values({
          tenantId,
          clientId: source.clientId,
          petId: dog.petId,
          staffId: input.staffId ?? staffByPetId.get(Number(dog.petId)) ?? dog.staffId,
          serviceType: dog.serviceType,
          scheduledStart: start,
          scheduledEnd: new Date(start.getTime() + minutes * 60000),
          workflowState: "scheduled",
          /*
           * CONFIRMED, not pending — changed 06/11/2026.
           *
           * It was pending, and `status` does not mean what that
           * suggests. shared/reminderDecision.ts had to work this out
           * the hard way: every booking created in Groomigo is born
           * "confirmed" before any client has confirmed anything, and
           * every MoeGo import lands "pending", so the field records
           * where a booking came from rather than whether anyone agreed
           * to it. shared/bookingBuckets.ts has the count — 1,023 of
           * 1,025 future bookings read "pending".
           *
           * It mattered here because the confirmation gate DOES read it,
           * and correctly so for an online request nobody has approved.
           * A rebook is the opposite: a staff member at the counter
           * pressing "book the next visit" with the client in front of
           * them. Born pending, it was refused "not_confirmed" and the
           * client was never told their next date — Lauren, 06/11/2026:
           * "Also they dont get a text with their next date."
           */
          status: "confirmed",
          price: priceForCoveredAppointment(dogCoverage?.fullyCovered ?? false, dog.price),
          membershipId: coveredMembership?.id ?? null,
          sessionId,
          // Booked here, so no MoeGo id. reminder_* stay NULL: this is a
          // real upcoming booking and should behave like any other.
          notes: null,
        });
        created.push(res.insertId);
        await db.insert(workflowLogs).values({
          appointmentId: res.insertId,
          fromState: null,
          toState: "scheduled",
          changedAt: new Date(),
          notes: `Rebooked from appointment ${source.id}.`,
        });
      }

      /*
       * One text for the whole booking, through the same gate every
       * other confirmation goes through — so a client who replied STOP,
       * a booking inside the lead time, and the quiet hours are all
       * honoured without this path knowing about any of them.
       *
       * After the inserts and never throwing: the dogs are booked and
       * the staff member has seen it succeed, so a Twilio outage must
       * not surface as a failed rebook. The reason comes back instead,
       * and the screen shows it.
       */
      const confirmationSms = await sendBookingConfirmation(db, created);

      return { success: true, created, sessionId, dogs: siblings.length, confirmationSms };
    }),

  searchAppointments: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      query: z.string().min(1),
    }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      if (ctx.user.role === "staff") {
        const portalStaff = await requireApprovedStaffTenant(db, ctx.user);
        if (portalStaff && portalStaff.tenantId !== tenantOf(ctx, input)) {
          throw new Error("This calendar is not available to your salon staff profile");
        }
      }
      const term = `%${input.query.trim()}%`;
      const rows = await db
        .select({
          id: appointments.id,
          scheduledStart: appointments.scheduledStart,
          scheduledEnd: appointments.scheduledEnd,
          workflowState: appointments.workflowState,
          status: appointments.status,
          serviceType: appointments.serviceType,
          // Needed so a result can open that client's full appointment list.
          clientId: appointments.clientId,
          clientFirstName: clients.firstName,
          clientLastName: clients.lastName,
          petName: pets.name,
          staffName: staff.name,
        })
        .from(appointments)
        .leftJoin(clients, eq(appointments.clientId, clients.id))
        .leftJoin(pets, eq(appointments.petId, pets.id))
        .leftJoin(staff, eq(appointments.staffId, staff.id))
        .where(and(
          eq(appointments.tenantId, tenantOf(ctx, input)),
          sql`${pets.name} LIKE ${term} OR ${clients.firstName} LIKE ${term} OR ${clients.lastName} LIKE ${term} OR CONCAT(${clients.firstName}, ' ', ${clients.lastName}) LIKE ${term}`,
        ))
        .orderBy(desc(appointments.scheduledStart))
        .limit(50);
      return rows;
    }),

  /**
   * Every appointment for one client, for the calendar's client search.
   *
   * operationalProcedure and a tenant check, matching getAppointments below:
   * approved staff already see every appointment on the calendar, so listing
   * one client's is the same data arranged differently, not new exposure.
   * Splitting upcoming from past is shared/appointmentHistorySplit's job.
   */
  appointmentsForClient: operationalProcedure
    .input(z.object({ tenantId: z.number().default(1), clientId: z.number().int().positive(), limit: z.number().int().min(1).max(500).default(200) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      if (ctx.user.role === "staff") {
        const portalStaff = await requireApprovedStaffTenant(db, ctx.user);
        if (portalStaff && portalStaff.tenantId !== tenantOf(ctx, input)) {
          throw new Error("This calendar is not available to your salon staff profile");
        }
      }
      return db
        .select({
          id: appointments.id,
          scheduledStart: appointments.scheduledStart,
          scheduledEnd: appointments.scheduledEnd,
          status: appointments.status,
          workflowState: appointments.workflowState,
          serviceType: appointments.serviceType,
          price: appointments.price,
          petId: appointments.petId,
          petName: pets.name,
          staffId: appointments.staffId,
          staffName: staff.name,
        })
        .from(appointments)
        .leftJoin(pets, eq(appointments.petId, pets.id))
        .leftJoin(staff, eq(appointments.staffId, staff.id))
        .where(and(
          eq(appointments.tenantId, tenantOf(ctx, input)),
          eq(appointments.clientId, input.clientId),
        ))
        .orderBy(desc(appointments.scheduledStart))
        .limit(input.limit);
    }),

  /**
   * What one groomer already has on, on one day.
   *
   * For the New Appointment dialog, which until now offered every
   * half-hour from 7am to 6pm whoever was selected — so the only way to
   * find out Charlotte was already on a three-hour Mastiff at 10:30 was
   * to book over her and notice afterwards.
   *
   * Returns INTERVALS rather than a free/busy answer per slot: one query
   * instead of twenty-three, and the warning can name what is in the way,
   * which is what decides whether to go ahead. A blockout is a different
   * decision from a dog.
   *
   * Minutes from midnight Brisbane, converted here. The client must never
   * rebuild these as Dates — it reads them in the browser's zone and lands
   * an hour out for anyone outside Brisbane (`e6a4662`).
   */
  groomerDay: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      /**
       * EVERY groomer the booking needs, not just the dialog's default.
       * `preferredGroomerDefaults` gives each dog its usual groomer, so a
       * two-dog family routinely spans two people — and checking only the
       * default books the second one straight over an existing
       * appointment. The recurring path already guards this; the single
       * booking path did not.
       */
      staffIds: z.array(z.number().int().positive()).min(1).max(12),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      /** Editing an existing booking: it must not clash with itself. */
      excludeAppointmentId: z.number().optional(),
    }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return { busyByStaff: [] as { staffId: number; staffName: string; busy: BusyInterval[]; clipLoad: number }[] };
      if (ctx.user.role === "staff") {
        const portalStaff = await requireApprovedStaffTenant(db, ctx.user);
        if (portalStaff && portalStaff.tenantId !== tenantOf(ctx, input)) {
          throw new Error("This calendar is not available to your salon staff profile");
        }
      }
      const tenantId = tenantOf(ctx, input);
      const staffIds = Array.from(new Set(input.staffIds));
      const { start, end } = aestDayBounds(input.date);

      /** An instant to minutes past midnight in the salon's day. */
      const minutesInDay = (at: Date): number => {
        const parts = dateTimeFormat("en-GB", {
          timeZone: "Australia/Brisbane", hour: "2-digit", minute: "2-digit", hour12: false,
        }).formatToParts(at);
        const hour = Number(parts.find((pt) => pt.type === "hour")?.value ?? "0");
        const minute = Number(parts.find((pt) => pt.type === "minute")?.value ?? "0");
        return hour * 60 + minute;
      };

      // Three queries for the whole booking, not three per groomer.
      const apptConditions = [
        eq(appointments.tenantId, tenantId),
        inArray(appointments.staffId, staffIds),
        gte(appointments.scheduledStart, start),
        lt(appointments.scheduledStart, end),
        ne(appointments.status, "cancelled"),
        ne(appointments.workflowState, "cancelled"),
      ];
      if (input.excludeAppointmentId !== undefined) {
        apptConditions.push(ne(appointments.id, input.excludeAppointmentId));
      }
      const booked = await db.select({
        staffId: appointments.staffId,
        scheduledStart: appointments.scheduledStart,
        scheduledEnd: appointments.scheduledEnd,
        serviceType: appointments.serviceType,
        status: appointments.status,
        workflowState: appointments.workflowState,
        petName: pets.name,
        clientLastName: clients.lastName,
      }).from(appointments)
        .leftJoin(pets, eq(appointments.petId, pets.id))
        .leftJoin(clients, eq(appointments.clientId, clients.id))
        .where(and(...apptConditions));

      const dayStart = blockoutDateValue(input.date);
      const leave = await db.select({
        staffId: staffBlockouts.staffId,
        isFullDay: staffBlockouts.isFullDay,
        startTime: staffBlockouts.startTime,
        endTime: staffBlockouts.endTime,
        reason: staffBlockouts.reason,
      }).from(staffBlockouts).where(and(
        eq(staffBlockouts.tenantId, tenantId),
        inArray(staffBlockouts.staffId, staffIds),
        gte(staffBlockouts.blockoutDate, dayStart),
        lt(staffBlockouts.blockoutDate, new Date(dayStart.getTime() + 86_400_000)),
      ));

      const names = await db.select({ id: staff.id, name: staff.name })
        .from(staff).where(and(eq(staff.tenantId, tenantId), inArray(staff.id, staffIds)));
      const nameById = new Map(names.map((row) => [row.id, row.name]));

      const byStaff = new Map<number, BusyInterval[]>(staffIds.map((id) => [id, []]));
      /* Clips already on each groomer's day, for the over-capacity warning.
         Lauren, 11/11/2026: staff can book whenever, but it must still warn
         when a groomer goes over their grooms for the day. The dialog used
         to count only what the diary had loaded on screen, so booking a
         January date while looking at November counted nothing and never
         warned. This is the booked day, whatever is on screen. */
      const serviceTypesByStaff = new Map<number, string[]>(staffIds.map((id) => [id, []]));
      for (const row of booked) {
        // A dog that did not turn up is not a groom on the day.
        const noShow = row.status === "no_show" || row.workflowState === "no_show";
        if (row.staffId != null && !noShow) serviceTypesByStaff.get(row.staffId)?.push(row.serviceType ?? "");
        if (row.staffId == null || !row.scheduledStart || !row.scheduledEnd) continue;
        const startMinutes = minutesInDay(new Date(row.scheduledStart));
        const rawEnd = minutesInDay(new Date(row.scheduledEnd));
        // A booking running past midnight is clamped to the end of the day
        // rather than wrapping to a small number and marking the morning.
        const endMinutes = rawEnd > startMinutes ? rawEnd : 24 * 60;
        byStaff.get(row.staffId)?.push({
          startMinutes, endMinutes, kind: "appointment",
          label: row.petName
            ? `${row.petName}${row.clientLastName ? ` (${row.clientLastName})` : ""}`
            : "Booked",
        });
      }
      for (const row of leave) {
        const fromMinutes = row.isFullDay ? 0 : (timeValueToMinutes(row.startTime) ?? 0);
        const toMinutes = row.isFullDay ? 24 * 60 : (timeValueToMinutes(row.endTime) ?? 24 * 60);
        if (!(toMinutes > fromMinutes)) continue;
        byStaff.get(row.staffId)?.push({
          startMinutes: fromMinutes, endMinutes: toMinutes, kind: "blockout",
          label: row.reason?.trim() || "Not working",
        });
      }

      return {
        busyByStaff: staffIds.map((staffId) => ({
          staffId,
          staffName: nameById.get(staffId) ?? "",
          busy: (byStaff.get(staffId) ?? []).sort((a, b) => a.startMinutes - b.startMinutes),
          clipLoad: clipLoadOf(serviceTypesByStaff.get(staffId) ?? []),
        })),
      };
    }),

  getAppointments: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      dateFrom: z.string(),
      dateTo: z.string(),
    }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      const conditions = [
        eq(appointments.tenantId, tenantOf(ctx, input)),
        gte(appointments.scheduledStart, new Date(input.dateFrom)),
        lte(appointments.scheduledStart, new Date(input.dateTo)),
      ];
      if (ctx.user.role === "staff") {
        const portalStaff = await requireApprovedStaffTenant(db, ctx.user);
        if (portalStaff && portalStaff.tenantId !== tenantOf(ctx, input)) {
          throw new Error("This calendar is not available to your salon staff profile");
        }
      }
      const rows = await db
        .select({
          id: appointments.id,
          scheduledStart: appointments.scheduledStart,
          scheduledEnd: appointments.scheduledEnd,
          workflowState: appointments.workflowState,
          status: appointments.status,
          /* A client-made booking still "pending" is a request to approve
             (shared/bookingRequests.ts); the edit panel offers Approve. */
          bookedOnline: appointments.bookedOnline,
          serviceType: appointments.serviceType,
          notes: appointments.notes,
          price: appointments.price,
          /* Paid from store credit (migration 0180), and which repeat it
             belongs to, for the edit panel's Payment choice. */
          payWithStoreCredit: appointments.payWithStoreCredit,
          recurringGroupId: appointments.recurringGroupId,
          /* So the calendar can show at a glance which dogs are settled.
             Named explicitly rather than relying on a bare select — the
             column has existed for a long time, it simply was not asked
             for here. */
          paymentStatus: appointments.paymentStatus,
          /**
           * The covering plan's rate and tier, so the sidebar can value
           * a covered groom. A LEFT JOIN would be 1:1 here, but the
           * calendar list is a hot query with several joins already and
           * these two are only read by one panel.
           */
          membershipPricePerCycle: sql<string | null>`(
            SELECT m.price_per_cycle FROM memberships m WHERE m.id = ${appointments.membershipId}
          )`,
          membershipTier: sql<string | null>`(
            SELECT m.tier FROM memberships m WHERE m.id = ${appointments.membershipId}
          )`,
          /**
           * Does this dog's CLIENT hold a membership this booking is not
           * linked to? 128 of 713 upcoming bookings are in that state.
           */
          clientHasMembership: sql<number>`(
            SELECT EXISTS (
              SELECT 1 FROM memberships m
              WHERE m.client_id = ${appointments.clientId} AND m.status = 'active'
            )
          )`,
          /**
           * Money actually recorded against this dog, for the sidebar's
           * revenue split.
           *
           * A correlated subquery rather than a join: an appointment can
           * have several payments — a deposit then the balance, or a
           * split across two cards — and joining would return the
           * appointment once per payment, silently duplicating dogs on
           * the board. Indexed by idx_appointment_payments_appointment.
           */
          paidAmount: sql<string>`(
            SELECT COALESCE(SUM(${appointmentPayments.amount}), 0)
            FROM ${appointmentPayments}
            WHERE ${appointmentPayments.appointmentId} = ${appointments.id}
          )`,
          // Where this booking came from. A MoeGo import keeps its
          // original price by design (Andy, 22/10/2026), so the
          // surfaces that let somebody change a price say which
          // rows those are.
          moegoAppointmentId: appointments.moegoAppointmentId,
          preDiscountPrice: appointments.preDiscountPrice,
          discountPercent: appointments.discountPercent,
          discountReason: appointments.discountReason,
          trackerToken: appointments.trackerToken,
          staffId: appointments.staffId,
          clientId: appointments.clientId,
          petId: appointments.petId,
          // Who to ring about this one. Null is the client themselves.
          // Joined here rather than fetched per card so the workflow board
          // can show it without a request per dog.
          contactId: appointments.contactId,
          contactName: clientContacts.name,
          contactPhone: clientContacts.phone,
          contactRelationship: clientContacts.relationship,
          membershipId: appointments.membershipId,
          sessionId: appointments.sessionId,
          reminderSentAt: appointments.reminderSentAt,
          clientFirstName: clients.firstName,
          clientLastName: clients.lastName,
          clientPhone: clients.phone,
          clientEmail: clients.email,
          petName: pets.name,
          petBreed: pets.breed,
          // The dog's profile on the calendar hover card (shared/petHoverProfile.ts).
          petWeightKg: pets.weightKg,
          petDateOfBirth: pets.dateOfBirth,
          petGender: pets.gender,
          // Who usually grooms this dog, so moving a booking can ask before
          // taking it off them (shared/usualGroomerChange.ts).
          petPreferredGroomerId: pets.preferredGroomerId,
          // The dog's codes, so the appointment dialog can show them
          // alongside the board. Same column the board already reads.
          petMoegoCodeLabels: pets.moegoCodeLabels,
          // The dog's alert, so the appointment dialog can put it in the
          // same red box the workflow board shows. Both columns already
          // exist; the calendar simply never asked for them.
          petAlertLevel: pets.alertLevel,
          petWarnings: pets.warnings,
          staffName: staff.name,
          staffColour: staff.colourHex,
        })
        .from(appointments)
        .leftJoin(clients, eq(appointments.clientId, clients.id))
        .leftJoin(pets, eq(appointments.petId, pets.id))
        .leftJoin(staff, eq(appointments.staffId, staff.id))
        .leftJoin(clientContacts, and(
          eq(appointments.contactId, clientContacts.id),
          // Belt and braces. updateDetails already refuses a contact that
          // is not on this booking's client, but this join prints a name and
          // a phone number onto the board, and a stray id arriving by any
          // other route — a direct write, an import — must not surface it.
          // The CLIENT matters as much as the tenant: without it another
          // client's contact in the same salon would render here while the
          // pickup dialog, which only offers this client's own contacts,
          // quietly preselected the owner — the board and the text then
          // disagreeing about who is being rung.
          eq(clientContacts.tenantId, appointments.tenantId),
          eq(clientContacts.clientId, appointments.clientId),
        ))
        .where(and(...conditions))
        .orderBy(asc(appointments.scheduledStart));

      const appointmentIds = rows.map(r => r.id);
      const reminderStatusByAppointment: Record<number, string> = {};
      if (appointmentIds.length > 0) {
        const reminderLogs = await db
          .select({ appointmentId: smsLogs.appointmentId, status: smsLogs.status })
          .from(smsLogs)
          .where(and(
            inArray(smsLogs.appointmentId, appointmentIds),
            eq(smsLogs.type, "reminder"),
            eq(smsLogs.direction, "outbound")
          ))
          .orderBy(desc(smsLogs.sentAt));
        for (const log of reminderLogs) {
          if (log.appointmentId && !reminderStatusByAppointment[log.appointmentId]) {
            reminderStatusByAppointment[log.appointmentId] = log.status;
          }
        }
      }

      // Enrich each appointment with the pet's next future appointment date
      const now = new Date();
      const petIds = Array.from(new Set(rows.map(r => r.petId).filter((id): id is number => id !== null)));
      const laterByPet: Record<number, Array<{ scheduledStart: Date; status: string | null; workflowState: string | null }>> = {};
      const lastAppointmentMap: Record<number, Date> = {};
      if (petIds.length > 0) {
        /*
         * The visit after EACH ROW, not after now — see shared/nextVisit.ts.
         * Candidates start from the earliest row on screen, so a past day's
         * card still finds what came after it.
         */
        const earliestRow = rows.reduce<Date>((min, r) => {
          const at = new Date(r.scheduledStart);
          return at < min ? at : min;
        }, now);
        const laterAppts = await db
          .select({ petId: appointments.petId, scheduledStart: appointments.scheduledStart, status: appointments.status, workflowState: appointments.workflowState })
          .from(appointments)
          .where(and(
            inArray(appointments.petId, petIds),
            gt(appointments.scheduledStart, earliestRow),
            eq(appointments.tenantId, tenantOf(ctx, input))
          ))
          .orderBy(asc(appointments.scheduledStart));
        for (const la of laterAppts) {
          if (la.petId === null) continue;
          (laterByPet[la.petId] ??= []).push(la);
        }

        /*
         * Never the booking being looked at.
         *
         * "Prior" is `scheduled_start < now`, and for a dog in the salon
         * RIGHT NOW its own 7:30am slot qualifies — so the card read
         * "Last visit: Wed, 4 Nov 2026" about the appointment it was
         * printed on, hiding the real previous groom. Excluding the rows
         * on screen gives the dog's actual last visit back.
         */
        /*
         * And never a visit on TODAY's date, by Brisbane calendar day
         * (Andy, 11/11/2026): "If it is the appt on the day it still needs
         * to show the previous appt as last. Once that day passes, it then
         * shows that appt". So "before now" became "before the start of
         * today in Brisbane" — shared/clientVisitDates.ts has the rule.
         */
        const startOfTodayBrisbane = brisbaneExplicitRange(brisbaneDateKey(now), brisbaneDateKey(now)).from;
        const priorAppointments = await db
          .select({ petId: appointments.petId, scheduledStart: appointments.scheduledStart, status: appointments.status, workflowState: appointments.workflowState })
          .from(appointments)
          .where(and(
            inArray(appointments.petId, petIds),
            lt(appointments.scheduledStart, startOfTodayBrisbane),
            appointmentIds.length > 0 ? notInArray(appointments.id, appointmentIds) : undefined,
            eq(appointments.tenantId, tenantOf(ctx, input))
          ))
          .orderBy(desc(appointments.scheduledStart));
        Object.assign(lastAppointmentMap, resolveLastAppointmentDates(priorAppointments));
      }

      // petIsVip: the dog is on an active plan — a PROFILE fact for the
      // booking dialog's header. The card's VIP stays membershipId
      // ("this groom is covered"), see shared/membershipMark.ts.
      const vip = await loadVipMembers(db, tenantOf(ctx, input), { petIds: rows.map(r => r.petId) });
      return rows.map(r => ({
        ...r,
        petIsVip: r.petId !== null && vip.pets.has(r.petId),
        nextAppointmentDate: r.petId !== null ? nextVisitAfter(r.scheduledStart, laterByPet[r.petId] ?? [], brisbaneDateKey) : null,
        lastAppointmentDate: r.petId !== null ? (lastAppointmentMap[r.petId] ?? null) : null,
        reminderStatus: reminderStatusByAppointment[r.id] ?? (r.reminderSentAt ? "sent" : null),
      }));
    }),

  /**
   * How full each day of a month is, for the dots on the calendar rail.
   *
   * Lauren, 30/10/2026: "we need something similar to see at a glance
   * days that aren't at full Capacity. Moego has a green dot on the
   * whole month calendar on days that aren't at full capacity."
   *
   * Counted per groomer against their own `dailyClipCapacity`, because
   * the salon-wide total hides the answer — 06/01/2027 holds 24 dogs
   * against a nominal 33 and reads busy, while Brooklyn and Zakaria
   * have nine clips free between them.
   *
   * One query per month rather than per day: the rail redraws on every
   * month change and this is a hot path.
   */
  monthCapacity: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      /** Any day inside the month wanted. */
      month: z.string().regex(/^\d{4}-\d{2}$/),
    }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return { days: [] as any[] };
      const tenant = tenantOf(ctx, input);

      const from = parseBrisbaneLocalDateTime(`${input.month}-01T00:00:00`);
      const to = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 1));

      const [bookings, roster, away] = await Promise.all([
        db.select({
          staffId: appointments.staffId,
          /* DATE_FORMAT, not DATE: mysql2 hands a bare DATE back as a Date
             OBJECT, so String() on it yields "Mon Jul 22" and every key
             misses. Formatting in SQL returns a real string. */
          day: sql<string>`DATE_FORMAT(CONVERT_TZ(${appointments.scheduledStart}, '+00:00', '+10:00'), '%Y-%m-%d')`,
        }).from(appointments, appointmentsByDate).where(and(
          eq(appointments.tenantId, tenant),
          notInArray(appointments.status, ["cancelled", "no_show"]),
          notInArray(appointments.workflowState, ["cancelled", "no_show"]),
          gte(appointments.scheduledStart, from),
          lt(appointments.scheduledStart, to),
          excludeTestPets(appointments.petId, tenantOf(ctx, input)),
        )),
        db.select({
          id: staff.id, name: staff.name,
          dailyClipCapacity: staff.dailyClipCapacity, isActive: staff.isActive,
        }).from(staff).where(eq(staff.tenantId, tenant)),
        db.select({
          staffId: staffBlockouts.staffId,
          day: sql<string>`DATE_FORMAT(${staffBlockouts.blockoutDate}, '%Y-%m-%d')`,
        }).from(staffBlockouts).where(and(
          eq(staffBlockouts.tenantId, tenant),
          eq(staffBlockouts.isFullDay, true),
          gte(staffBlockouts.blockoutDate, from),
          lt(staffBlockouts.blockoutDate, to),
        )),
      ]);

      const byDay = new Map<string, { staffId: number | null }[]>();
      for (const b of bookings) {
        const key = String(b.day);
        if (!byDay.has(key)) byDay.set(key, []);
        byDay.get(key)!.push({ staffId: b.staffId ?? null });
      }
      const awayByDay = new Map<string, number[]>();
      for (const a of away) {
        const key = String(a.day);
        if (!awayByDay.has(key)) awayByDay.set(key, []);
        awayByDay.get(key)!.push(a.staffId);
      }

      /* Every day of the month, not only the booked ones: an empty
         trading day is exactly the day Lauren is looking for. */
      const days: any[] = [];
      for (let d = new Date(from); d < to; d = new Date(d.getTime() + 86_400_000)) {
        const key = new Date(d.getTime() + 10 * 3_600_000).toISOString().slice(0, 10);
        const capacity = dayCapacity(byDay.get(key) ?? [], roster, awayByDay.get(key) ?? []);
        days.push({
          date: key,
          state: capacityState(capacity),
          summary: describeCapacity(capacity),
          booked: capacity.booked,
          capacity: capacity.capacity,
          remaining: capacity.remaining,
          unassigned: capacity.unassigned,
          perGroomer: capacity.perGroomer,
        });
      }
      return { days };
    }),

  /**
   * The first slot this booking will actually fit in.
   *
   * Andy, 30/10/2026, asking for MoeGo's smart scheduling. The staff
   * dialog offers every half hour from 7am to 6pm and knows nothing
   * about who is free, so finding a gap means opening days one at a
   * time — which is why Lauren was still rebooking in MoeGo.
   *
   * Every groomer on the booking must be free, not just the first: a
   * two-dog family routinely spans two people, and a slot that suits
   * only one of them is not a slot.
   *
   * CAPACITY is checked as well as clashes, and it is the half the
   * board could not see. A groomer with eight of eight clips booked
   * has no room at 2pm however empty 2pm looks.
   */
  /**
   * A walk-in who is already on the books, found by their number.
   *
   * Typed into the Quick Appointment form as the phone goes in, so a
   * client who has walked in before is one tap rather than four fields
   * retyped — and so three visits do not become three Jo Gerards.
   *
   * Matched on the last nine digits via phoneMatchKey, the same rule the
   * MoeGo importer uses, because a number gets written down five ways
   * at a counter and "(07) 3123 4567" and "0731234567" are one client.
   */
  walkInMatch: operationalProcedure
    .input(z.object({ tenantId: z.number().default(1), phone: z.string().min(4) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return { clients: [] };
      const tenantId = tenantOf(ctx, input);
      const key = phoneMatchKey(input.phone);
      if (!key) return { clients: [] };

      /* Fetched by tenant and matched in JS rather than in SQL: the
         stored numbers are not normalised, so no LIKE pattern finds
         "(07) 3123 4567" from "0731234567". */
      const rows = await db.select({
        id: clients.id, firstName: clients.firstName, lastName: clients.lastName,
        phone: clients.phone, email: clients.email,
      }).from(clients).where(and(
        eq(clients.tenantId, tenantId),
        isNotNull(clients.phone),
        ne(clients.status, "blocked"),
      ));

      const matched = rows
        .filter((row: { phone: string | null }) => phoneMatchKey(row.phone) === key)
        .slice(0, 5);
      if (matched.length === 0) return { clients: [] };

      const dogs = await db.select({
        id: pets.id, name: pets.name, breed: pets.breed, clientId: pets.clientId,
      }).from(pets).where(and(
        eq(pets.tenantId, tenantId),
        inArray(pets.clientId, matched.map((c: { id: number }) => c.id)),
        eq(pets.status, "active"),
      ));

      return {
        clients: matched.map((client: { id: number }) => ({
          ...client,
          pets: dogs.filter((dog: { clientId: number }) => dog.clientId === client.id),
        })),
      };
    }),

  /**
   * A walk-in nail clip or quick bath, booked at the counter.
   *
   * Andy, 06/11/2026: a Quick Appointment with a two-item service list,
   * free pricing, shown on the board as "Walk-In: Nail Clip", outside
   * the normal stages because the job takes ten minutes.
   *
   * ## It creates a REAL client and dog, not a placeholder
   *
   * The first design filed walk-ins under one shared "Walk-in" client.
   * Andy asked for mandatory details the same day — "just in case
   * anything goes wrong, they have a record of who came in and when" —
   * and that makes the better version possible: a real client and a
   * real pet, searchable for ever, with paperwork able to hang off the
   * dog and the second visit one tap instead of four fields.
   *
   * Four fields are enforced and two are not. shared/quickAppointment.ts
   * has the reasoning; the short version is that a mandatory email at a
   * counter produces `a@a.com`, and a record that looks like it has
   * contact details and does not is worse than an honest blank.
   *
   * ## It does not text them
   *
   * Confirmations are live in the allow-list since 04/11, and texting a
   * booking confirmation to somebody standing in front of you is noise.
   * sendBookingConfirmation is simply never called here, which is the
   * honest way to mean it rather than relying on a gate to refuse.
   *
   * ## And it records when
   *
   * `scheduled` is skipped: the dog is here. workflow_logs gets the
   * check-in, and a second row when staff press done — which is the
   * "and when" half of what this feature is for.
   */
  createQuickAppointment: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      /** An existing client, when the phone matched one. */
      clientId: z.number().int().positive().optional(),
      petId: z.number().int().positive().optional(),
      firstName: z.string().trim().max(100).default(""),
      lastName: z.string().trim().max(100).default(""),
      petName: z.string().trim().max(100).default(""),
      phone: z.string().trim().max(30).default(""),
      breed: z.string().trim().max(100).optional(),
      email: z.string().trim().max(320).optional(),
      /**
       * The rest of the family, when more than one dog came in together.
       *
       * Lauren, 09/11/2026: "2 dogs for nails same family. Same invoice.
       * One lady has 4 x dogs having nails." The first dog still arrives
       * as petName/petId so nothing else had to change; these are the
       * ones after it.
       *
       * `price` is per dog, not a total to divide: appointments.price is
       * per row and the invoice sums it, so splitting a typed total
       * across four dogs would write four prices that are each wrong and
       * only right added up.
       */
      extraDogs: z.array(z.object({
        name: z.string().trim().min(1).max(100),
        breed: z.string().trim().max(100).optional(),
        petId: z.number().int().positive().optional(),
        /**
         * This dog's own service and price. Absent means "same as the
         * first dog" — see QuickDog in shared/quickAppointment.ts.
         *
         * Andy, 09/11/2026: "I think these dogs need to have services
         * linked individually." Two dogs in together is routinely one
         * nail clip and one quick bath.
         */
        serviceType: z.enum(["nail_trim", "bath_only"]).nullish(),
        price: z.string().trim().max(12).nullish(),
      })).max(QUICK_MAX_DOGS - 1).default([]),
      /** The FIRST dog's service, and the default for any that follow. */
      serviceType: z.enum(["nail_trim", "bath_only"]),
      price: z.string().trim().max(12).optional(),
      staffId: z.number().int().positive().nullable().default(null),
      notes: z.string().trim().max(1000).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const tenantId = tenantOf(ctx, input);

      /*
       * Every dog's service and price, resolved and validated BEFORE
       * anything is written.
       *
       * The client and the dogs are created first, so a price the
       * column would reject used to leave a real person and a real dog
       * on the books with no booking — and a retry made another pair.
       * Now that each dog carries its own price, the FOURTH one being
       * unreadable has to stop the run before the first row is written,
       * not after three.
       */
      const lines = quickDogLines(
        {
          name: input.petName,
          breed: input.breed,
          petId: input.petId,
          serviceType: input.serviceType,
          price: input.price,
        },
        input.extraDogs.map((d) => ({
          name: d.name,
          breed: d.breed,
          petId: d.petId,
          serviceType: d.serviceType ?? null,
          price: d.price ?? null,
        })),
      );
      /* One call, so the server's wording and the counter's are the
         same string from the same function — it names the dog whose
         price it cannot read, which matters once there are four boxes. */
      const totals = quickWalkInTotal(lines);
      if (!totals.ok) throw new Error(totals.reason);
      const linePrices = lines.map((line) => {
        const parsed = parseCounterPrice(line.rawPrice);
        // Unreachable: quickWalkInTotal above parsed every one of them.
        return parsed.ok ? parsed.price : null;
      });

      /* A groomer from another salon must not end up on this booking.
         clientId and petId are tenant-checked below; this was not, and a
         second salon goes live on 23/11. */
      if (input.staffId !== null) {
        const [groomer] = await db.select({ id: staff.id }).from(staff)
          .where(and(eq(staff.id, input.staffId), eq(staff.tenantId, tenantId))).limit(1);
        if (!groomer) throw new Error("That groomer is not on this salon's roster");
      }

      let clientId = input.clientId ?? null;
      let petId = input.petId ?? null;

      if (clientId) {
        const [existing] = await db.select({ id: clients.id }).from(clients)
          .where(and(eq(clients.id, clientId), eq(clients.tenantId, tenantId))).limit(1);
        if (!existing) throw new Error("That client is not on this salon's books");
      }

      if (!clientId || !petId) {
        /* Checked here as well as on the form. The form is not the only
           way in, and this is the record that has to exist if something
           goes wrong. */
        const problem = quickWalkInError({
          firstName: input.firstName, lastName: input.lastName,
          petName: input.petName, phone: input.phone,
        });
        if (problem) throw new Error(problem);
      }

      /*
       * One transaction for the four writes.
       *
       * A client, a dog, the appointment and its audit row. Any of them
       * failing part-way leaves a person and a dog on the books with no
       * booking, which somebody then has to find and clean up — and the
       * obvious reaction at a counter is to press the button again,
       * which makes a second pair.
       */
      return await db.transaction(async (tx: any) => {
      if (!clientId) {
        const [created]: any = await tx.insert(clients).values({
          tenantId,
          firstName: input.firstName,
          lastName: input.lastName,
          phone: input.phone,
          email: input.email?.trim() || null,
          status: "active",
          /* Said out loud on the record rather than inferred later from
             the booking: somebody reading this client in six months
             should know they walked in rather than booked. */
          notes: "Walk-in, added at the counter.",
        });
        clientId = Number(created?.insertId ?? 0);
        if (!clientId) throw new Error("Could not create the client");
      }

      if (!petId) {
        const [createdPet]: any = await tx.insert(pets).values({
          tenantId,
          clientId,
          name: input.petName,
          breed: input.breed?.trim() || null,
          species: "dog",
          status: "active",
        });
        petId = Number(createdPet?.insertId ?? 0);
        if (!petId) throw new Error("Could not create the dog");
      } else {
        const [existingPet] = await tx.select({ id: pets.id, status: pets.status, name: pets.name })
          .from(pets)
          .where(and(eq(pets.id, petId), eq(pets.tenantId, tenantId), eq(pets.clientId, clientId)))
          .limit(1);
        if (!existingPet) throw new Error("That dog is not on this client's record");
        const departed = departedBookingMessage([existingPet]);
        if (departed) throw new Error(departed);
      }

      const start = new Date();
      // Fifteen for the first dog, five for each after it — the greeting,
      // the lead and the payment do not repeat. Lauren's four-dog family
      // is half an hour, not the hour a flat 15 each would block out.
      //
      // Counted off `lines`, not off the raw input: usableQuickDogs
      // drops a blank row and a repeated name, and billing a slot for a
      // dog that is not being booked blocks the board for nothing.
      const dogCount = lines.length;
      const end = new Date(start.getTime() + quickDurationMinutes(dogCount) * 60_000);

      /*
       * One sessionId across the dogs is what makes it ONE invoice.
       *
       * payments.forBooking groups by sessionId, so without it Lauren's
       * four nail clips are four separate bookings to take payment on,
       * four times at the counter, which is the opposite of what she
       * asked for. Null for a single dog, matching
       * createMultiPetAppointment.
       */
      const sessionId = dogCount > 1 ? nanoid(16) : null;

      /*
       * Every dog on the walk-in, the first one included, so the row is
       * written the same way whether a family brought one or four.
       */
      /*
       * The dog ROW for each line, in the same order as `lines`, so the
       * service and price that came off the form stay with the dog they
       * were typed against. Indexing two parallel arrays by position is
       * exactly how the MoeGo import mis-assigned groomers (Trap 3); it
       * is safe here only because `lines` is the thing being walked and
       * each entry carries its own.
       */
      const dogRows: { petId: number; serviceType: QuickService; price: string | null }[] = [
        { petId, serviceType: lines[0].serviceType, price: linePrices[0] },
      ];
      for (const [index, extra] of input.extraDogs.entries()) {
        const line = lines[index + 1];
        /* A row usableQuickDogs dropped — blank or a duplicate name —
           has no line, and must not be booked. */
        if (!line) continue;
        const resolved = { serviceType: line.serviceType, price: linePrices[index + 1] };
        if (extra.petId) {
          const [onFile] = await tx.select({ id: pets.id, status: pets.status, name: pets.name })
            .from(pets)
            .where(and(eq(pets.id, extra.petId), eq(pets.tenantId, tenantId), eq(pets.clientId, clientId)))
            .limit(1);
          if (!onFile) throw new Error(`${extra.name} is not on this client's record`);
          const departed = departedBookingMessage([onFile]);
          if (departed) throw new Error(departed);
          dogRows.push({ petId: onFile.id, ...resolved });
          continue;
        }
        const [madePet]: any = await tx.insert(pets).values({
          tenantId, clientId, name: extra.name,
          breed: extra.breed?.trim() || null,
          species: "dog", status: "active",
        });
        const madeId = Number(madePet?.insertId ?? 0);
        if (!madeId) throw new Error(`Could not create ${extra.name}`);
        dogRows.push({ petId: madeId, ...resolved });
      }

      const appointmentIds: number[] = [];
      for (const dog of dogRows) {
        const [bookedRow]: any = await tx.insert(appointments).values({
          tenantId,
          clientId,
          petId: dog.petId,
          staffId: input.staffId,
          // This dog's own, which is the whole point: two dogs in
          // together is routinely one nail clip and one quick bath.
          serviceType: dog.serviceType,
          scheduledStart: start,
          scheduledEnd: end,
          sessionId,
          // Per dog, not a total split between them: the invoice sums
          // these, so a divided total writes prices that are each wrong.
          price: dog.price,
          notes: input.notes?.trim() || null,
          trackerToken: nanoid(32),
          /* The dog is here. `scheduled` would be a lie for the ten
             seconds before somebody pressed check-in, and the board would
             show a walk-in as not yet arrived. */
          workflowState: "checked_in",
          status: "confirmed",
          isQuick: true,
        });
        const id = Number(bookedRow?.insertId ?? 0);
        if (!id) throw new Error("Could not create the appointment");
        appointmentIds.push(id);

        /* The audit row. workflow_logs is what the Pet Tracker and the
           timing analytics read, and it is also the "and when" this
           feature exists for. One per dog: a family arriving together is
           still four dogs that were each here. */
        await tx.insert(workflowLogs).values({
          appointmentId: id,
          fromState: null,
          toState: "checked_in",
          changedAt: start,
          notes: "Walk-in, arrived at the counter.",
        });
      }

      const appointmentId = appointmentIds[0];
      return { success: true, appointmentId, appointmentIds, clientId, petId, dogCount };
      });
    }),

  availability: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      /** The dog, when the caller named one. Fills in the rest. */
      petId: z.number().int().positive().optional(),
      /** Used when there is no dog — the duration chips. */
      durationMinutes: z.number().int().min(15).max(600).optional(),
      staffIds: z.array(z.number().int().positive()).max(12).default([]),
      fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      days: z.number().int().min(1).max(90).default(60),
      limit: z.number().int().min(1).max(10).default(DEFAULT_SLOT_OPTIONS),
    }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const tenantId = tenantOf(ctx, input);
      if (ctx.user.role === "staff") {
        const portalStaff = await requireApprovedStaffTenant(db, ctx.user);
        if (portalStaff && portalStaff.tenantId !== tenantId) {
          throw new Error("This calendar is not available to your salon staff profile");
        }
      }

      /* The dog, when one was named. Weight and size band give the
         length; preferred_groomer_id is who usually does it. */
      let pet: {
        id: number; name: string | null; weightKg: string | null;
        sizeBand: string | null; preferredGroomerId: number | null;
      } | null = null;
      if (input.petId) {
        const [row] = await db.select({
          id: pets.id, name: pets.name, weightKg: pets.weightKg,
          sizeBand: pets.sizeBand, preferredGroomerId: pets.preferredGroomerId,
        }).from(pets)
          .where(and(eq(pets.id, input.petId), eq(pets.tenantId, tenantId)))
          .limit(1);
        pet = row ?? null;
        if (!pet) throw new Error("That dog is not on this salon's books");
      }

      /* The dog's usual service, so the length is the one it actually
         gets rather than a default nobody chose. */
      let serviceType = "classic_groom";
      if (pet) {
        const [last] = await db.select({ serviceType: appointments.serviceType })
          .from(appointments)
          .where(and(eq(appointments.tenantId, tenantId), eq(appointments.petId, pet.id)))
          .orderBy(desc(appointments.scheduledStart)).limit(1);
        if (last?.serviceType) serviceType = last.serviceType;
      }

      const derivedMinutes = pet
        ? getAutoDurationMinutes(serviceType, pet.weightKg, pet.sizeBand)
        : null;
      /* The dog decides when it can; the chips otherwise; and an hour
         when neither — never a silent zero, which would match every
         slot and offer times nothing fits in. */
      const durationMinutes = derivedMinutes ?? input.durationMinutes ?? 60;

      const fromDate = input.fromDate ?? brisbaneDateKey(new Date());
      const todayKey = brisbaneDateKey(new Date());

      /* Who clips here, in name order: the groomers "anyone" means, the
         same set buildDayAvailability searches when nobody is chosen. */
      const roster = await db.select({
        id: staff.id, name: staff.name, isActive: staff.isActive, dailyClipCapacity: staff.dailyClipCapacity,
        startTimes: staff.onlineStartTimes,
      }).from(staff).where(eq(staff.tenantId, tenantId)).orderBy(asc(staff.name));
      const hoursOf = new Map(roster.map((r) => [r.id, r.startTimes] as const));
      const nameOf = new Map(roster.map((r) => [r.id, r.name] as const));
      const clippers = roster
        .filter((r) => r.isActive && typeof r.dailyClipCapacity === "number" && r.dailyClipCapacity > 0)
        .map((r) => r.id);

      const search = async (staffIds: number[]) => {
        /* The salon-wide picture still gives the "N fully booked, N
           closed" line and the reason when nothing is free. */
        const { days, minutesInSalonDay, error } = await buildDayAvailability(db, tenantId, {
          staffIds, fromDate, days: input.days,
        });
        if (error) return { slots: [], summary: { searched: 0, closed: 0, full: 0 }, message: error };
        const opts = {
          durationMinutes,
          slotStartsFor: () => OFFERABLE_SLOT_STARTS,
          todayKey, nowMinutes: minutesInSalonDay(new Date()),
        };
        /* With nobody chosen, each groomer's own diary decides their own
           times, so every time names who is free then (Lauren,
           03/12/2026: "with these times an Idea which groomer these
           slots are for?"). The salon-as-one-unit search behind it asked
           only whether anyone had room that DAY, and offered 7.30am with
           no name and nobody actually free at 7.30. Named staff keep
           their existing search: all of them must be free. */
        /* One groomer (the dog's usual one) goes through the same
           per-groomer search, so her own hours apply there too. */
        const slots = staffIds.length > 1
          ? nextFreeSlots(days, opts, input.limit).map((slot) => ({ ...slot, staffIds }))
          : nextFreeSlotsByGroomer(
            await Promise.all((staffIds.length === 1 ? staffIds : clippers).map(async (staffId) => ({
              staffId,
              days: (await buildDayAvailability(db, tenantId, { staffIds: [staffId], fromDate, days: input.days })).days,
              /* Their own hours too (ticket 0127, Lauren: "just want to
                 show afternoon"), read from the same start times the
                 booking page keeps them to. */
              takesStart: (startMinutes: number) => groomerHoursCoverStart(hoursOf.get(staffId), startMinutes),
            }))),
            opts, input.limit,
          );
        return {
          slots: slots.map((slot) => ({
            date: slot.dateKey,
            time: minutesToTimeValue(slot.startMinutes),
            daysAhead: slot.daysAhead,
            groomers: slot.staffIds.map((id) => ({ id, name: nameOf.get(id) ?? null })),
          })),
          summary: summariseSearch(days),
          message: slots.length === 0 ? describeNoSlot(days) : "",
        };
      };

      const anyone = await search(input.staffIds);

      /*
       * The usual groomer, as a SECOND answer rather than a filter.
       *
       * "Next with Charlotte is the 18th, next with anyone is the 13th"
       * lets the person on the phone offer both. Filtering to Charlotte
       * would hide the 13th; not searching her at all would hide the
       * reason the client rang.
       *
       * Skipped when the caller already named staff, because then they
       * have asked a narrower question and this would answer a
       * different one.
       */
      let withUsual: { staffId: number; staffName: string | null; slots: typeof anyone.slots } | null = null;
      if (pet?.preferredGroomerId && input.staffIds.length === 0) {
        const [usual] = await db.select({ id: staff.id, name: staff.name })
          .from(staff)
          .where(and(eq(staff.id, pet.preferredGroomerId), eq(staff.tenantId, tenantId)))
          .limit(1);
        if (usual) {
          const mine = await search([usual.id]);
          withUsual = { staffId: usual.id, staffName: usual.name, slots: mine.slots };
        }
      }

      return {
        durationMinutes,
        /* Where the length came from, so the panel can say "60 min
           (Bella's usual)" rather than a number nobody can check. */
        durationSource: derivedMinutes ? ("pet" as const)
          : input.durationMinutes ? ("chosen" as const) : ("default" as const),
        serviceType,
        petName: pet?.name ?? null,
        fromDate,
        anyone,
        withUsual,
      };
    }),

  nextAvailable: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      staffIds: z.array(z.number().int().positive()).max(12).default([]),
      durationMinutes: z.number().int().min(15).max(600),
      /** Search starts here, inclusive. */
      fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      days: z.number().int().min(1).max(90).default(60),
    }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return { found: null as null | { date: string; time: string; daysAhead: number }, searchedDays: 0, message: "" };
      const tenantId = tenantOf(ctx, input);
      if (ctx.user.role === "staff") {
        const portalStaff = await requireApprovedStaffTenant(db, ctx.user);
        if (portalStaff && portalStaff.tenantId !== tenantId) {
          throw new Error("This calendar is not available to your salon staff profile");
        }
      }

      /* The whole availability picture — trading days, leave, capacity
         — now lives in server/dayAvailability.ts, because the rebook
         dialog needs exactly the same one and a second copy of it is
         what drifts. */
      const { days, minutesInSalonDay, error } = await buildDayAvailability(db, tenantId, {
        staffIds: input.staffIds,
        fromDate: input.fromDate,
        days: input.days,
      });
      if (error) return { found: null, searchedDays: 0, message: error };

      const todayKey = brisbaneDateKey(new Date());
      const nowMinutes = minutesInSalonDay(new Date());
      const found = firstFreeSlot(days, {
        durationMinutes: input.durationMinutes,
        slotStartsFor: () => OFFERABLE_SLOT_STARTS,
        todayKey, nowMinutes,
      });

      return {
        found: found ? { date: found.dateKey, time: minutesToTimeValue(found.startMinutes), daysAhead: found.daysAhead } : null,
        searchedDays: days.length,
        message: found ? "" : describeNoSlot(days),
      };
    }),

  /**
   * What is actually free on the day the rebook dialog jumped to.
   *
   * Lauren, 05/11/2026, having just taught Megs to invoice and rebook:
   * "when then when we jump weeks ahead.. it would be handy to only show
   * timeslots that are free for those dates. Like 10 weeks from now..
   * time slots - 9am, 12pm, 12:30 or no time slots on that day. Shows
   * other alternative dates around that 10 week mark."
   *
   * The dialog offers every half hour whether or not anyone is free, so
   * a time gets picked at the counter and the clash shows up afterwards,
   * with the client still standing there.
   *
   * Reads the same availability picture as nextAvailable — same helper,
   * same trading-day and capacity rules — so the time this OFFERS and
   * the one the finder SUGGESTS cannot disagree.
   *
   * operationalProcedure, matching nextAvailable and rebookSuggestion:
   * rebooking at the counter is the salon floor, and a restricted
   * groomer doing it must not hit a FORBIDDEN.
   */
  rebookFreeTimes: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      staffIds: z.array(z.number().int().positive()).max(12).default([]),
      durationMinutes: z.number().int().min(15).max(600),
      targetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      /** How far either side still counts as "around" the mark. */
      windowDays: z.number().int().min(1).max(30).default(14),
      /**
       * Look at every rostered groomer separately and say who is free
       * when (the dialog's "Any groomer"). staffIds is ignored.
       */
      byGroomer: z.boolean().default(false),
    }))
    .query(async ({ input, ctx }) => {
      const empty = {
        target: { date: input.targetDate, times: [] as string[], reason: "unknown" as const, message: "" },
        alternatives: [] as { date: string; times: string[] }[],
        groomers: [] as { staffId: number; name: string; times: string[] }[],
      };
      const db = await getDb();
      if (!db) return empty;
      const tenantId = tenantOf(ctx, input);
      if (ctx.user.role === "staff") {
        const portalStaff = await requireApprovedStaffTenant(db, ctx.user);
        if (portalStaff && portalStaff.tenantId !== tenantId) {
          throw new Error("This calendar is not available to your salon staff profile");
        }
      }

      /*
       * The window starts a fortnight before the target so alternatives
       * can be offered on BOTH sides — but never before today, because
       * a date already gone is not an alternative.
       */
      const todayKey = brisbaneDateKey(new Date());
      const wanted = new Date(`${input.targetDate}T00:00:00+10:00`);
      const earliest = new Date(wanted.getTime() - input.windowDays * 86_400_000);
      const fromDate = [brisbaneDateKey(earliest), todayKey].sort()[1]!;
      const spanDays = Math.min(
        90,
        Math.max(
          1,
          Math.round((wanted.getTime() - new Date(`${fromDate}T00:00:00+10:00`).getTime()) / 86_400_000)
            + input.windowDays + 1,
        ),
      );

      const aroundOpts = (minutesInSalonDay: (at: Date) => number) => ({
        durationMinutes: input.durationMinutes,
        slotStartsFor: () => OFFERABLE_SLOT_STARTS,
        todayKey,
        nowMinutes: minutesInSalonDay(new Date()),
        maxDistanceDays: input.windowDays,
      });

      if (input.byGroomer) {
        // Each groomer on their own: their bookings, leave and capacity.
        // Rostered, active and clipping — the people a groom can go to.
        const groomerRows = await db
          .select({ id: staff.id, name: staff.name })
          .from(staff)
          .where(and(
            eq(staff.tenantId, tenantId),
            eq(staff.isActive, true),
            eq(staff.rostered, true),
            gt(staff.dailyClipCapacity, 0),
          ));
        const perGroomer = [];
        for (const g of groomerRows) {
          const one = await buildDayAvailability(db, tenantId, { staffIds: [g.id], fromDate, days: spanDays });
          if (one.error) continue;
          perGroomer.push({
            staffId: g.id,
            name: g.name,
            around: slotsAroundTarget(one.days, input.targetDate, aroundOpts(one.minutesInSalonDay)),
          });
        }
        const combined = combineGroomerSlots(input.targetDate, perGroomer);
        return {
          target: {
            date: input.targetDate,
            times: [] as string[],
            reason: combined.reason,
            message: combined.reason ? describeNoSlotReason(combined.reason) : "",
          },
          alternatives: combined.alternatives.map((a) => ({ date: a.dateKey, times: a.slots.map(minutesToTimeValue) })),
          groomers: combined.groomers.map((g) => ({
            staffId: g.staffId, name: g.name, times: g.slots.map(minutesToTimeValue),
          })),
        };
      }

      const { days, minutesInSalonDay, error } = await buildDayAvailability(db, tenantId, {
        staffIds: input.staffIds,
        fromDate,
        days: spanDays,
      });
      if (error) return { ...empty, target: { ...empty.target, message: error } };

      const around = slotsAroundTarget(days, input.targetDate, aroundOpts(minutesInSalonDay));

      return {
        target: {
          date: around.target.dateKey,
          times: around.target.slots.map(minutesToTimeValue),
          reason: around.target.reason,
          message: around.target.reason ? describeNoSlotReason(around.target.reason) : "",
        },
        alternatives: around.alternatives.map((a) => ({
          date: a.dateKey,
          times: a.slots.map(minutesToTimeValue),
        })),
        groomers: empty.groomers,
      };
    }),

  createAppointment: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      clientId: z.number(),
      petId: z.number(),
      staffId: z.number().optional(),
      serviceType: z.enum(SERVICE_TYPES).default("classic_groom"),
      /**
       * Already booked somewhere else, so do not confirm it again.
       *
       * createMultiPetAppointment has taken this since 28/10/2026 and
       * this one did not, which left the gap that matters: the CALENDAR
       * books a single dog through here, and the calendar is where
       * Lauren back-fills a MoeGo booking. A back-filled row carries no
       * moego_appointment_id for the import guard to catch, so only the
       * person typing it knows.
       *
       * Lauren, 28/10/2026: "Kevin was in moego but not synced over to
       * Groomigo so put it in manually. It sent her a text." With 164
       * December bookings to re-enter by hand, that is 164 texts about
       * appointments the clients made weeks ago.
       */
      alreadyArranged: z.boolean().optional(),
      scheduledStart: z.string(),
      scheduledEnd: z.string(),
      notes: z.string().optional(),
      price: z.string().optional(),
      membershipId: z.number().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      { const lengthProblem = bookingLengthProblem(input.scheduledStart, input.scheduledEnd); if (lengthProblem) throw new TRPCError({ code: "BAD_REQUEST", message: lengthProblem }); }
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const portalStaff = await requireApprovedStaffTenant(db, ctx.user);
      if (portalStaff && portalStaff.tenantId !== tenantOf(ctx, input)) throw new Error("This salon is not available to your staff profile");
      const [pet] = await db.select({ id: pets.id, name: pets.name, clientId: pets.clientId, tenantId: pets.tenantId, status: pets.status })
        .from(pets).where(eq(pets.id, input.petId)).limit(1);
      if (!pet || pet.clientId !== input.clientId || pet.tenantId !== tenantOf(ctx, input)) {
        throw new Error("The selected client and pet are not available to this salon");
      }
      const departedMessage = departedBookingMessage([pet]);
      if (departedMessage) throw new Error(departedMessage);
      /*
       * One booking per dog per day. Tanya Leek's Bonnie and Chester
       * were booked at 12:30 on 6 November and again at 11:30 on the
       * 8th by somebody who meant to MOVE the first booking; both
       * confirmations went out and she agreed to both. See
       * shared/duplicateBooking.ts.
       */
      await assertDogsNotAlreadyBookedThatDay(db, {
        tenantId: tenantOf(ctx, input),
        petIds: [input.petId],
        at: parseBrisbaneLocalDateTime(input.scheduledStart),
      });
      const coverage = await getAppointmentMembershipCoverage(db, tenantOf(ctx, input), input.clientId, [input.petId], input.serviceType);
      const coveredMembership = coverage.membershipByPetId[input.petId] ?? null;
      const token = nanoid(32);
      await db.insert(appointments).values({
        tenantId: tenantOf(ctx, input),
        clientId: input.clientId,
        petId: input.petId,
        staffId: input.staffId,
        serviceType: input.serviceType,
        scheduledStart: parseBrisbaneLocalDateTime(input.scheduledStart),
        scheduledEnd: parseBrisbaneLocalDateTime(input.scheduledEnd),
        notes: input.notes,
        price: priceForCoveredAppointment(coverage.fullyCovered, input.price),
        membershipId: coveredMembership?.id ?? null,
        trackerToken: token,
        workflowState: "scheduled",
        status: "confirmed",
      });

      /**
       * Text the client that their dog is in.
       *
       * NOTE: nothing in the client calls this procedure — Calendar.tsx
       * declares the mutation at :1307 and never invokes it, and every
       * real booking goes through createMultiPetAppointment, one dog or
       * many. Wired anyway so the two paths cannot diverge if this one
       * is ever used, but the live path is the other one.
       */
      const [booked] = await db.select({ id: appointments.id })
        .from(appointments)
        .where(and(eq(appointments.tenantId, tenantOf(ctx, input)), eq(appointments.trackerToken, token)))
        .limit(1);
      const confirmation = booked
        ? await sendBookingConfirmation(db, [booked.id], { alreadyArranged: input.alreadyArranged === true })
        : { sent: false as const, reason: "appointment not found" };

      return {
        success: true, trackerToken: token, membershipCovered: coverage.fullyCovered,
        confirmationSms: confirmation,
      };
    }),

  createRecurringAppointments: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      clientId: z.number(),
      petIds: z.array(z.number()).min(1),
      staffId: z.number().optional(),
      // See createMultiPetAppointment: one groomer per dog, falling back to
      // staffId. A repeat booking keeps the same split on every occurrence.
      staffByPetId: z.record(z.string(), z.number()).optional(),
      serviceType: z.enum(SERVICE_TYPES).default("classic_groom"),
      scheduledStart: z.string(), // first occurrence's start
      scheduledEnd: z.string(),   // first occurrence's end
      frequencyWeeks: z.number().int().min(1).max(26),
      /*
       * How the series ends. Andy, 10/11/2026: "Don't add mandatory end
       * date - choose option for 'no end date' 'after xx weeks' or
       * 'choose end date'."
       *
       * The same three the EDIT dialog has always offered, through the
       * same shared rule — see recurrenceWindow. `untilDate` stays
       * optional and is read when no `end` is sent, so a caller that
       * predates this keeps working and means what it always meant.
       */
      end: z.discriminatedUnion("kind", [
        z.object({ kind: z.literal("count"), sessions: z.number().int().min(1).max(60) }),
        z.object({ kind: z.literal("date"), untilDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
        z.object({ kind: z.literal("ongoing") }),
      ]).optional(),
      untilDate: z.string().optional(), // yyyy-mm-dd, inclusive
      notes: z.string().optional(),
      price: z.string().optional(),
      /*
       * Each dog's own price, as createMultiPetAppointment takes it.
       * Lauren, 24/11/2026: a booking made to repeat "doesn't save the
       * price". The New Appointment dialog fills a price per dog and only
       * sent the old single box, which is empty, so every repeat was
       * booked with no price.
       */
      priceByPetId: z.record(z.string(), z.string()).optional(),
      /** Every visit in the series is paid from the client's store credit. */
      payWithStoreCredit: z.boolean().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      { const lengthProblem = bookingLengthProblem(input.scheduledStart, input.scheduledEnd); if (lengthProblem) throw new TRPCError({ code: "BAD_REQUEST", message: lengthProblem }); }
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const portalStaff = await requireApprovedStaffTenant(db, ctx.user);
      if (portalStaff && portalStaff.tenantId !== tenantOf(ctx, input)) throw new Error("This salon is not available to your salon profile");
      const petIds = Array.from(new Set(input.petIds));
      const selectedPets = await db.select({ id: pets.id, name: pets.name, clientId: pets.clientId, tenantId: pets.tenantId, status: pets.status })
        .from(pets).where(inArray(pets.id, petIds));
      if (selectedPets.length !== petIds.length || selectedPets.some(pet => pet.clientId !== input.clientId || pet.tenantId !== tenantOf(ctx, input))) {
        throw new Error("The selected client and pets are not available to this salon");
      }
      // A dog recorded as passed away stays on the record and stays
      // visible, but must not be bookable. Checked here as well as in the
      // dialog, because the dialog is not the only way in.
      const departedMessage = departedBookingMessage(selectedPets);
      if (departedMessage) throw new Error(departedMessage);

      const firstStart = parseBrisbaneLocalDateTime(input.scheduledStart);
      const firstEnd = parseBrisbaneLocalDateTime(input.scheduledEnd);
      const durationMs = firstEnd.getTime() - firstStart.getTime();
      /* One rule for all three endings, shared with the edit dialog. */
      const end: RecurrenceEnd = input.end
        ?? (input.untilDate ? { kind: "date", untilDate: input.untilDate } : { kind: "ongoing" });
      const window = recurrenceWindow(firstStart, end, input.frequencyWeeks);
      const until = window.until;
      if (Number.isNaN(until.getTime()) || until.getTime() < firstStart.getTime()) {
        throw new Error("The 'repeat until' date must be after the first appointment");
      }
      const stepMs = input.frequencyWeeks * 7 * 24 * 60 * 60 * 1000;
      /* The cap IS the ending for "after a number of sessions", and a
         safety net for the other two. See recurrenceWindow. */
      const maxOccurrences = window.maxOccurrences;

      const recurringGroupId = nanoid(24);
      const created: { scheduledStart: Date; petCount: number }[] = [];
      const skipped: { scheduledStart: Date; reason: string }[] = [];

      let occurrenceStart = firstStart;
      const recurringGroomerForPet = await resolveGroomerPerPet(
        db, tenantOf(ctx, input), petIds, input.staffId, input.staffByPetId,
      );
      // Distinct, and skipping unassigned dogs — there is nothing to clash with.
      const occurrenceGroomerIds = Array.from(new Set(
        petIds.map((petId) => recurringGroomerForPet(petId)).filter((id): id is number => typeof id === "number"),
      ));

      let count = 0;
      while (occurrenceStart.getTime() <= until.getTime() && count < maxOccurrences) {
        count++;
        const occurrenceEnd = new Date(occurrenceStart.getTime() + durationMs);

        // For a family booking (multiple dogs), a clash for the groomer at this
        // time skips the whole occurrence rather than booking some dogs and not
        // others \u2014 keeps each occurrence's dogs together or not booked at all.
        // Every groomer this occurrence needs, not just the booking default:
        // with the dogs split between two people, checking only the default
        // would book the second groomer straight over an existing appointment.
        /*
         * Only LEAVE stops an occurrence.
         *
         * This used to refuse on ANY overlapping appointment, and so
         * refused nearly every date it was given — Lauren, 10/11/2026,
         * got all four dates of a six-weekly series rejected because the
         * groomer had another dog at 7:30, which they do most mornings.
         * An overlap is how this salon runs: 14,445 overlapping pairs
         * against 12,728 appointments. Every other path settled that
         * long ago; this was the last one still asking the blunt
         * question. See shared/recurringOccurrence.ts.
         *
         * Capacity is the real limit on a groomer's day and it is a
         * warning everywhere else, so it is reported below rather than
         * refusing a series booked six months out against a diary that
         * is barely filled in.
         */
        const blockouts = await findBlockoutsCovering(db, {
          tenantId: tenantOf(ctx, input),
          staffIds: occurrenceGroomerIds,
          start: occurrenceStart,
          end: occurrenceEnd,
        });
        /*
         * And nothing else live for these dogs that day.
         * addRecurrenceToAppointment — the path that EXTENDS a series —
         * has carried this since it was written; this one, which creates
         * the series, did not. A skip rather than a throw, so the rest of
         * the series still books and the report says which dates did not.
         */
        const dogsBusy = blockouts.length > 0 ? [] : await findDogsAlreadyBookedThatDay(db, {
          tenantId: tenantOf(ctx, input),
          petIds,
          at: occurrenceStart,
        });
        const clashReason = recurringOccurrenceRefusal({
          blockouts,
          dogsAlreadyBooked: dogsBusy,
          duplicateMessage: dogsBusy.length > 0 ? duplicateBookingMessage(dogsBusy) : null,
        });
        if (clashReason) {
          skipped.push({ scheduledStart: occurrenceStart, reason: clashReason });
          occurrenceStart = new Date(occurrenceStart.getTime() + stepMs);
          continue;
        }

        const coverage = await getAppointmentMembershipCoverage(db, tenantOf(ctx, input), input.clientId, petIds, input.serviceType);
        const sessionId = petIds.length > 1 ? nanoid(16) : null;
        for (const petId of petIds) {
          await db.insert(appointments).values({
            tenantId: tenantOf(ctx, input),
            clientId: input.clientId,
            petId,
            staffId: recurringGroomerForPet(petId),
            serviceType: input.serviceType,
            scheduledStart: occurrenceStart,
            scheduledEnd: occurrenceEnd,
            notes: input.notes,
            /* Each dog's own figure and its own cover, the same rule as
               a one-off booking (createMultiPetAppointment). */
            price: priceForCoveredAppointment(
              coverage.fullyCovered || coverage.coveredPetIds.includes(petId),
              priceForPet({ petId, priceByPetId: input.priceByPetId, singlePrice: input.price, petCount: petIds.length }),
            ),
            membershipId: coverage.membershipByPetId[petId]?.id ?? null,
            trackerToken: nanoid(32),
            sessionId,
            workflowState: "scheduled",
            status: "confirmed",
            recurringGroupId,
            payWithStoreCredit: input.payWithStoreCredit ? true : null,
          });
        }
        created.push({ scheduledStart: occurrenceStart, petCount: petIds.length });
        occurrenceStart = new Date(occurrenceStart.getTime() + stepMs);
      }

      return {
        success: true,
        recurringGroupId,
        createdCount: created.length,
        skipped,
        hitSafetyCap: count >= maxOccurrences,
      };
    }),


  /**
   * Repeat a booking that already exists.
   *
   * Andy, 06/11/2026, about Bronwyn Waegh: tick "recurring appt" while
   * editing a booking, pick 1-14 weeks, and end it after a number of
   * sessions, on a date, or ongoing.
   *
   * ## It never touches the booking it repeats
   *
   * createRecurringAppointments builds a series from scratch and creates
   * its first occurrence too. Here the first one already exists — it is
   * the booking being edited — so this starts one interval later and
   * leaves the original exactly as it is.
   *
   * That also removes the confusion that cost an hour this morning:
   * Lauren built a series FROM 15 January, the 15th clashed with a
   * groomer, it was skipped, the series began on 12 February, and she
   * had no way to see why. There is no first occurrence left to lose.
   *
   * ## Every dog on the booking comes with it
   *
   * A two-dog family is two appointment rows at the same time, and a
   * repeat that carried only the dog whose pencil was clicked would book
   * one sibling for a year and not the other.
   */
  addRecurrenceToAppointment: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      appointmentId: z.number(),
      frequencyWeeks: z.number().int().min(MIN_FREQUENCY_WEEKS).max(MAX_FREQUENCY_WEEKS),
      end: z.discriminatedUnion("kind", [
        z.object({ kind: z.literal("count"), sessions: z.number().int().min(1).max(MAX_OCCURRENCES) }),
        z.object({ kind: z.literal("date"), untilDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
        z.object({ kind: z.literal("ongoing") }),
      ]),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const tenantId = tenantOf(ctx, input);
      await requireApprovedStaffAppointmentAccess(db, ctx.user, input.appointmentId);

      const [source] = await db.select().from(appointments)
        .where(and(eq(appointments.id, input.appointmentId), eq(appointments.tenantId, tenantId)))
        .limit(1);
      if (!source) throw new Error("That booking no longer exists");
      // Cancelled, a no-show, or an online request not yet accepted
      // (shared/repeatBookingRefusal.ts — an imported "pending" is fine).
      const refusal = repeatBookingRefusal(source);
      if (refusal) throw new Error(refusal);

      /*
       * Every dog at that exact time for that client: a family booking is
       * several rows and they travel together. Matched on client and start
       * rather than session_id, because session_id is NULL on every MoeGo
       * import — the same reason cancelWholeBooking matches this way.
       *
       * no_show is excluded alongside cancelled. shared/sharedBookingAttendance
       * treats both as "not coming this time", and a dog that did not turn
       * up is not one to book for the next year.
       */
      const bookingRows = await db.select().from(appointments).where(and(
        eq(appointments.tenantId, tenantId),
        eq(appointments.clientId, source.clientId),
        eq(appointments.scheduledStart, source.scheduledStart),
        ne(appointments.status, "cancelled"),
        ne(appointments.workflowState, "cancelled"),
        ne(appointments.status, "no_show"),
        ne(appointments.workflowState, "no_show"),
      ));
      /* One row per dog. A duplicate row on the source booking would
         otherwise be replicated into every single occurrence. */
      const booking = bookingRows.filter(
        (row: { petId: number }, i: number) =>
          bookingRows.findIndex((other: { petId: number }) => other.petId === row.petId) === i,
      );
      if (booking.length === 0) throw new Error("There is nothing on that booking to repeat");

      /* A dog recorded as passed away must not be given a year of
         bookings. The booking it is repeating already exists and stays,
         so this refuses the repeat rather than touching history. */
      const bookingPets = await db.select({ id: pets.id, name: pets.name, status: pets.status })
        .from(pets).where(inArray(pets.id, booking.map((row: { petId: number }) => row.petId)));
      const departedMessage = departedBookingMessage(bookingPets);
      if (departedMessage) throw new Error(departedMessage);

      /* The booking's own wall-clock time, as "YYYY-MM-DDTHH:mm".
         brisbaneLocalInputValue is the exact inverse of the parse below, so
         the series keeps the time the client was actually given. */
      const firstStartLocal = brisbaneLocalInputValue(new Date(source.scheduledStart));

      const plan = recurrenceStarts({
        firstStart: firstStartLocal,
        frequencyWeeks: input.frequencyWeeks,
        end: input.end,
      });
      if (!plan.ok) throw new Error(plan.reason);

      const recurringGroupId = source.recurringGroupId ?? nanoid(24);
      const groomerIds = Array.from(new Set(
        booking.map((row: { staffId: number | null }) => row.staffId).filter((id): id is number => typeof id === "number"),
      ));

      /*
       * Membership coverage is RESOLVED for the series, not carried over.
       *
       * The first version of this set membershipId to null on every
       * occurrence and copied the row's price, on the reasoning that
       * coverage should be decided at invoicing. Nothing decides it at
       * invoicing: decideAppointmentInvoice reads the row's OWN
       * membershipId, and with that null a copied price bills
       * "everything".
       *
       * That is not a theoretical row. fullyCovered is true only when
       * EVERY dog on a booking is covered, so a family where one dog is
       * on a plan and the other is casual legitimately carries both a
       * membership link and a price — as do MoeGo rows linked afterwards
       * by scripts/backfill-appointment-memberships.ts, which
       * deliberately leaves price alone. Repeating one of those invoiced
       * the member in full for a groom their weekly fee had paid for.
       *
       * Resolving instead of copying also closes the opposite hole: a
       * copied "0.00" with no link would have given a year of free
       * grooms to a client whose payments are failing, because
       * bookingSuspended is checked by the resolver and by nothing else.
       */
      const serviceTypes = Array.from(new Set(
        booking.map((row: { serviceType: string }) => row.serviceType),
      ));
      const petIdsOnBooking = booking.map((row: { petId: number }) => row.petId);
      const coverageByService = new Map<string, Awaited<ReturnType<typeof getAppointmentMembershipCoverage>>>();
      for (const serviceType of serviceTypes) {
        coverageByService.set(serviceType, await getAppointmentMembershipCoverage(
          db, tenantId, source.clientId, petIdsOnBooking, serviceType as AppointmentService,
        ));
      }

      /*
       * A dog whose row is linked today but whose plan no longer covers
       * it — paused, suspended for failed payment, or cancelled — stops
       * the whole repeat rather than being quietly re-priced or given
       * away. Which of those it is, and what to do about it, is a
       * conversation with the client, not something to guess at sixty
       * times.
       */
      const petNameById = new Map(
        bookingPets.map((pet: { id: number; name: string | null }) => [pet.id, pet.name]),
      );
      const lapsedMessage = lapsedCoverageMessage(booking.map(
        (row: { petId: number; serviceType: string; membershipId: number | null }) => ({
          petId: row.petId,
          petName: petNameById.get(row.petId) ?? null,
          membershipId: row.membershipId,
          coveredNow: Boolean(coverageByService.get(row.serviceType)?.membershipByPetId[row.petId]),
        }),
      ));
      if (lapsedMessage) throw new Error(lapsedMessage);

      /*
       * Where the series may be placed at all.
       *
       * Past dates are refused: an occurrence before today is a phantom
       * booking nobody attended, and an "ongoing" series from an old
       * booking would manufacture a year of them.
       */
      const notBefore = Date.now();

      /*
       * Leave, public holidays and "salon closed" ONLY — the same
       * findBlockoutsCovering the new-booking repeat uses, with its real
       * reason ("Ashleigh is on annual leave").
       *
       * This used busyForStaff, which also counts every dog the groomer
       * already has. Overlapping another dog is how the salon runs (see
       * the note below), and one mistyped booking ending a year later —
       * Gizmo, 15/01/2027 to 15/01/2028 — refused every 2027 date with
       * Ashleigh as "away or closed" (Hunter, 12/11/2026).
       */
      const created: Date[] = [];
      const skipped: { scheduledStart: Date; reason: string }[] = [];
      /* Extras follow the booking onto its repeats (shared/repeatBookingExtras.ts). */
      const extrasForRepeats = await loadExtrasForRepeats(db, tenantId, booking.map((row: { id: number }) => row.id));

      for (const localStart of plan.starts) {
        const occurrenceStart = parseBrisbaneLocalDateTime(localStart);
        /* Each dog keeps its OWN length. Siblings usually share an end
           time, but once one dog's end has been edited they do not, and
           cloning the clicked dog's length onto a giant sibling is the
           mistake the MoeGo importer had to be taught not to make. */
        const endFor = (row: { scheduledStart: Date | string; scheduledEnd: Date | string }) => {
          const ms = new Date(row.scheduledEnd).getTime() - new Date(row.scheduledStart).getTime();
          // A zero-length booking is invisible to the overlap query below.
          return new Date(occurrenceStart.getTime() + Math.max(ms, 15 * 60_000));
        };
        const occurrenceEnd = new Date(Math.max(...booking.map((row: any) => endFor(row).getTime())));

        if (occurrenceStart.getTime() < notBefore) {
          skipped.push({ scheduledStart: occurrenceStart, reason: "That date has already passed" });
          continue;
        }

        /*
         * A clash skips the WHOLE occurrence rather than booking some dogs
         * and not others — and the dates come back named, because "1
         * skipped" is not something anybody can act on.
         *
         * Two questions, not three. The groomer being away or the salon
         * shut; and the DOG's own day, which is the one that matters
         * most. Duplicating a dog is the worst thing this can do and
         * staff work from that board.
         *
         * The third question — "does this groomer have another dog
         * then?" — was removed on 10/11/2026 along with its twin in
         * createRecurringAppointments. An overlap is how this salon
         * runs, 14,445 overlapping pairs against 12,728 appointments,
         * and refusing on it refused nearly every date a series was
         * given. See shared/recurringOccurrence.ts.
         */
        const blockouts = await findBlockoutsCovering(db, {
          tenantId, staffIds: groomerIds, start: occurrenceStart, end: occurrenceEnd,
        });
        let clashReason: string | null = blockouts.length > 0
          ? recurringOccurrenceRefusal({ blockouts, dogsAlreadyBooked: [], duplicateMessage: null })
          : null;

        if (!clashReason) {
          /* Nothing else live for these dogs that day — the same guard
             rebook carries, written after a dog was duplicated onto a
             live board twice on 29/09, and shared since 09/11/2026. The
             copy that was here read the UTC date, so a 07:30 occurrence
             was checked against the previous day. */
          const dogsBusy = await findDogsAlreadyBookedThatDay(db, {
            tenantId,
            petIds: petIdsOnBooking,
            at: occurrenceStart,
          });
          if (dogsBusy.length > 0) clashReason = duplicateBookingMessage(dogsBusy);
        }

        if (clashReason) {
          skipped.push({ scheduledStart: occurrenceStart, reason: clashReason });
          continue;
        }

        const sessionId = booking.length > 1 ? nanoid(16) : null;
        /* Booking and extras together, so a failure never leaves a repeat
           on the diary without the extras it was meant to carry. */
        await db.transaction(async (tx: any) => {
        for (const row of booking) {
          const coverage = coverageByService.get(row.serviceType)!;
          const [made] = await tx.insert(appointments).values({
            tenantId,
            clientId: row.clientId,
            petId: row.petId,
            staffId: row.staffId,
            serviceType: row.serviceType,
            scheduledStart: occurrenceStart,
            scheduledEnd: endFor(row),
            notes: row.notes,
            /* Resolved, never copied — see the note above the resolver. */
            price: priceForCoveredAppointment(coverage.fullyCovered, row.price),
            membershipId: coverage.membershipByPetId[row.petId]?.id ?? null,
            trackerToken: nanoid(32),
            sessionId,
            workflowState: "scheduled",
            status: "confirmed",
            recurringGroupId,
          });
          await copyExtrasToRepeat(tx, {
            tenantId,
            appointmentId: Number((made as any)?.insertId ?? 0),
            extras: extrasForRepeats.get(row.id) ?? [],
            userId: ctx.user?.id ?? null,
          });
        }
        });
        created.push(occurrenceStart);
      }

      /* The source joins its own series, so the board and any later edit
         can see the whole run together. */
      if (!source.recurringGroupId && created.length > 0) {
        await db.update(appointments)
          .set({ recurringGroupId })
          .where(and(
            eq(appointments.tenantId, tenantId),
            inArray(appointments.id, booking.map((row: { id: number }) => row.id)),
          ));
      }

      return {
        success: true,
        recurringGroupId,
        createdCount: created.length,
        petsPerOccurrence: booking.length,
        skipped,
        truncated: plan.truncated,
      };
    }),


  /**
   * Book ONE date of a repeat that was skipped — on another day, or with
   * another groomer.
   *
   * Andy, 12/11/2026: "Instead of this error ... show the dates that are
   * clashing and offer an option to swap out a groomer, or choose a
   * different day so the staff member can have this discussion with the
   * client." Add bookings now lists what it skipped and each row offers
   * this. Same rules as the series: leave and closures refuse, the dog
   * already booked that day refuses, membership coverage is resolved for
   * the new row, and it joins the same series.
   */
  addRecurrenceOccurrence: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      /** Any booking of the series — the one the dialog has open. */
      appointmentId: z.number(),
      /** Brisbane wall clock, "YYYY-MM-DDTHH:mm". */
      scheduledStart: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),
      /** A different groomer for every dog on it; omitted keeps each dog's own. */
      staffId: z.number().int().positive().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const tenantId = tenantOf(ctx, input);
      await requireApprovedStaffAppointmentAccess(db, ctx.user, input.appointmentId);

      const [source] = await db.select().from(appointments)
        .where(and(eq(appointments.id, input.appointmentId), eq(appointments.tenantId, tenantId)))
        .limit(1);
      if (!source) throw new Error("That booking no longer exists");
      const refusal = repeatBookingRefusal(source);
      if (refusal) throw new Error(refusal);

      const bookingRows = await db.select().from(appointments).where(and(
        eq(appointments.tenantId, tenantId),
        eq(appointments.clientId, source.clientId),
        eq(appointments.scheduledStart, source.scheduledStart),
        ne(appointments.status, "cancelled"),
        ne(appointments.workflowState, "cancelled"),
        ne(appointments.status, "no_show"),
        ne(appointments.workflowState, "no_show"),
      ));
      const booking = bookingRows.filter(
        (row: { petId: number }, i: number) =>
          bookingRows.findIndex((other: { petId: number }) => other.petId === row.petId) === i,
      );
      if (booking.length === 0) throw new Error("There is nothing on that booking to repeat");
      const bookingPets = await db.select({ id: pets.id, name: pets.name, status: pets.status })
        .from(pets).where(inArray(pets.id, booking.map((row: { petId: number }) => row.petId)));
      const departedMessage = departedBookingMessage(bookingPets);
      if (departedMessage) throw new Error(departedMessage);

      if (input.staffId) {
        const [groomer] = await db.select({ id: staff.id, isActive: staff.isActive }).from(staff)
          .where(and(eq(staff.id, input.staffId), eq(staff.tenantId, tenantId))).limit(1);
        if (!groomer || !groomer.isActive) throw new Error("That groomer isn't available to book");
      }

      const start = parseBrisbaneLocalDateTime(input.scheduledStart);
      if (start.getTime() < Date.now()) throw new Error("That date has already passed");
      const endFor = (row: { scheduledStart: Date | string; scheduledEnd: Date | string }) => {
        const ms = new Date(row.scheduledEnd).getTime() - new Date(row.scheduledStart).getTime();
        return new Date(start.getTime() + Math.min(Math.max(ms, 15 * 60_000), 12 * 3_600_000));
      };
      const end = new Date(Math.max(...booking.map((row: any) => endFor(row).getTime())));
      const staffFor = (row: { staffId: number | null }) => input.staffId ?? row.staffId;
      const groomerIds = Array.from(new Set(
        booking.map(staffFor).filter((id: number | null): id is number => typeof id === "number"),
      ));

      const blockouts = await findBlockoutsCovering(db, { tenantId, staffIds: groomerIds, start, end });
      if (blockouts.length > 0) {
        throw new Error(recurringOccurrenceRefusal({ blockouts, dogsAlreadyBooked: [], duplicateMessage: null }) ?? "That groomer is away then");
      }
      const dogsBusy = await findDogsAlreadyBookedThatDay(db, {
        tenantId, petIds: booking.map((row: { petId: number }) => row.petId), at: start,
      });
      if (dogsBusy.length > 0) throw new Error(duplicateBookingMessage(dogsBusy));

      const recurringGroupId = source.recurringGroupId ?? nanoid(24);
      const sessionId = booking.length > 1 ? nanoid(16) : null;
      const coverageByService = new Map<string, Awaited<ReturnType<typeof getAppointmentMembershipCoverage>>>();
      for (const row of booking) {
        if (!coverageByService.has(row.serviceType)) {
          coverageByService.set(row.serviceType, await getAppointmentMembershipCoverage(
            db, tenantId, source.clientId, booking.map((r: { petId: number }) => r.petId), row.serviceType as AppointmentService,
          ));
        }
      }
      const extrasForRepeat = await loadExtrasForRepeats(db, tenantId, booking.map((row: { id: number }) => row.id));
      await db.transaction(async (tx: any) => {
      for (const row of booking) {
        const coverage = coverageByService.get(row.serviceType)!;
        const [made] = await tx.insert(appointments).values({
          tenantId,
          clientId: row.clientId,
          petId: row.petId,
          staffId: staffFor(row),
          serviceType: row.serviceType,
          scheduledStart: start,
          scheduledEnd: endFor(row),
          notes: row.notes,
          price: priceForCoveredAppointment(coverage.fullyCovered, row.price),
          membershipId: coverage.membershipByPetId[row.petId]?.id ?? null,
          trackerToken: nanoid(32),
          sessionId,
          workflowState: "scheduled",
          status: "confirmed",
          recurringGroupId,
        });
        await copyExtrasToRepeat(tx, {
          tenantId,
          appointmentId: Number((made as any)?.insertId ?? 0),
          extras: extrasForRepeat.get(row.id) ?? [],
          userId: ctx.user?.id ?? null,
        });
      }
      });
      if (!source.recurringGroupId) {
        await db.update(appointments).set({ recurringGroupId }).where(and(
          eq(appointments.tenantId, tenantId),
          inArray(appointments.id, booking.map((row: { id: number }) => row.id)),
        ));
      }
      return { success: true, scheduledStart: start, staffId: input.staffId ?? null, dogs: booking.length };
    }),

  createMultiPetAppointment: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      clientId: z.number(),
      petIds: z.array(z.number()).min(1),
      staffId: z.number().optional(),
      // One groomer per dog. A two-dog family is one booking but two
      // appointment rows, and the salon routinely splits them — Lola with
      // Lauren, Poppy with Megs. Keyed by pet id as a string because that is
      // what JSON gives us. Falls back to staffId for any pet not named here,
      // so the single-groomer case is unchanged.
      staffByPetId: z.record(z.string(), z.number()).optional(),
      serviceType: z.enum(SERVICE_TYPES).default("classic_groom"),
      // One service per dog. Lauren, 18/11/2026, booking three dogs from
      // one household: "wont let me edit the service per dog, 1 style,
      // 1 classic, 1 bath". Same shape as staffByPetId; any dog not named
      // here has serviceType, so the one-service case is unchanged.
      serviceByPetId: z.record(z.string(), z.enum(SERVICE_TYPES)).optional(),
      /**
       * The client already has this booking somewhere else, so do not
       * confirm it to them.
       *
       * A back-filled MoeGo booking carries no moego id for the import
       * guard to catch — only the person typing it knows. Lauren,
       * 28/10/2026: "Kevin was in moego but not synced over to
       * Groomigo so put it in manually. It sent her a text."
       */
      alreadyArranged: z.boolean().optional(),
      scheduledStart: z.string(),
      scheduledEnd: z.string(),
      notes: z.string().optional(),
      price: z.string().optional(),
      // One price per dog. A two-dog family is one booking but two
      // appointment rows, and the dialog used to offer a single box for
      // both — so the salon put the whole family's fee on the first dog
      // and left the sibling NULL. 80 of the 102 unpriced appointments
      // found on 12/10/2026 are exactly that. Keyed by pet id as a
      // string, the same shape as staffByPetId. `price` stays as the
      // fallback for any pet not named here, so an older client and the
      // recurring path are unchanged.
      priceByPetId: z.record(z.string(), z.string()).optional(),
      // "Must be finished by", as a Brisbane wall clock. Lauren, 13/10:
      // "if a client has to be finished by a certain time it's BOLD and
      // near the groomers box so its clear to everyone including bathers".
      // The column, the risk model and the board badge all already
      // existed; nothing set it, because the only input was buried in the
      // edit dialog. Zero of 15,643 appointments had one.
      collectByTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional(),
      // Extras chosen while booking rather than added on the day. The
      // price is taken from the catalogue here, never from the client —
      // see appointmentAddOns.add, which this mirrors.
      addOnsByPetId: z.record(z.string(), z.array(z.object({
        pricingServiceId: z.number().int().positive(),
        quantity: z.number().int().min(1).max(20).default(1),
        unitPrice: z.number().min(0).max(10000).optional(),
      })).max(20)).optional(),
      membershipId: z.number().optional(),
      /** Paid from the client's store credit when it is completed. */
      payWithStoreCredit: z.boolean().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      { const lengthProblem = bookingLengthProblem(input.scheduledStart, input.scheduledEnd); if (lengthProblem) throw new TRPCError({ code: "BAD_REQUEST", message: lengthProblem }); }
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const portalStaff = await requireApprovedStaffTenant(db, ctx.user);
      if (portalStaff && portalStaff.tenantId !== tenantOf(ctx, input)) throw new Error("This salon is not available to your staff profile");
      const petIds = Array.from(new Set(input.petIds));
      const selectedPets = await db.select({ id: pets.id, name: pets.name, clientId: pets.clientId, tenantId: pets.tenantId, status: pets.status })
        .from(pets).where(inArray(pets.id, petIds));
      if (selectedPets.length !== petIds.length || selectedPets.some(pet => pet.clientId !== input.clientId || pet.tenantId !== tenantOf(ctx, input))) {
        throw new Error("The selected client and pets are not available to this salon");
      }
      // A dog recorded as passed away stays on the record and stays
      // visible, but must not be bookable. Checked here as well as in the
      // dialog, because the dialog is not the only way in.
      const departedMessage = departedBookingMessage(selectedPets);
      if (departedMessage) throw new Error(departedMessage);
      /*
       * One booking per dog per day. Tanya Leek's Bonnie and Chester
       * were booked at 12:30 on 6 November and again at 11:30 on the
       * 8th by somebody who meant to MOVE the first booking; both
       * confirmations went out and she agreed to both. See
       * shared/duplicateBooking.ts.
       */
      await assertDogsNotAlreadyBookedThatDay(db, {
        tenantId: tenantOf(ctx, input),
        petIds,
        at: parseBrisbaneLocalDateTime(input.scheduledStart),
      });
      const groomerForPet = await resolveGroomerPerPet(db, tenantOf(ctx, input), petIds, input.staffId, input.staffByPetId);
      // Each dog against its own service: a Classic plan does not pay
      // for the styled cut the dog beside it is having.
      const serviceOf = (petId: number) => serviceForPet(petId, input.serviceType, input.serviceByPetId);
      const coverage = await getAppointmentMembershipCoverageByService(
        db, tenantOf(ctx, input), input.clientId, petIds.map(petId => ({ petId, service: serviceOf(petId) })),
      );
      // Assign a shared sessionId when booking multiple pets together
      const sessionId = petIds.length > 1 ? nanoid(16) : null;
      const created: number[] = [];

      // Every add-on named in the request, looked up once. The catalogue
      // is the only source of a fixed price: a figure sent by the client
      // is accepted only for a quoted item, which by definition has none.
      const requestedAddOnIds = Array.from(new Set(
        Object.values(input.addOnsByPetId ?? {}).flat().map(addOn => addOn.pricingServiceId),
      ));
      const addOnCatalogue = new Map<number, { id: number; name: string; priceMode: string; priceAud: string | null }>();
      if (requestedAddOnIds.length > 0) {
        const rows = await db.select({
          id: pricingServices.id,
          name: pricingServices.name,
          priceMode: pricingServices.priceMode,
          priceAud: pricingServices.priceAud,
        }).from(pricingServices).where(and(
          inArray(pricingServices.id, requestedAddOnIds),
          eq(pricingServices.tenantId, tenantOf(ctx, input)),
          eq(pricingServices.catalogueType, "add_on"),
        ));
        for (const row of rows) addOnCatalogue.set(row.id, row as any);
        const missing = requestedAddOnIds.filter(id => !addOnCatalogue.has(id));
        if (missing.length > 0) throw new Error("One of the selected add-ons is not in this salon's catalogue");

        // Every quoted add-on must carry a figure BEFORE anything is
        // written. There is no transaction around the loop below, so a
        // throw halfway through would leave some dogs booked, some not,
        // and the extras lost — with an error on screen that looks like
        // nothing saved at all.
        for (const addOn of Object.values(input.addOnsByPetId ?? {}).flat()) {
          const service = addOnCatalogue.get(addOn.pricingServiceId)!;
          if (addOnRequiresManualPrice(service.priceMode) && addOn.unitPrice === undefined) {
            throw new Error(`${service.name} is priced per dog — enter the agreed amount`);
          }
        }
      }

      // Every row of this booking, so the confirmation text can name
      // all the dogs and claim them together rather than per row.
      const createdAppointmentIds: number[] = [];
      for (const petId of petIds) {
        const token = nanoid(32);
        // The membership pays for the groom, so the price is zero whatever
        // the dialog sent. Checked before the per-dog figure so a filled-in
        // box can never bill a member for a groom they already pay for.
        const petPrice = priceForCoveredAppointment(
          // This dog's own cover, not only the whole booking's. One dog
          // on a plan having its cut beside a dog having a bath used to
          // keep the catalogue price on a groom the plan had paid for.
          coverage.fullyCovered || coverage.coveredPetIds.includes(petId),
          /**
           * This dog's own figure, never the booking total.
           *
           * It used to be `priceByPetId[pet] ?? price`, so a dog missing
           * from the map silently took the WHOLE booking figure — $590
           * for three dogs landed entirely on Ruby, 27/10/2026. A dog
           * nobody priced is now left unpriced, which the salon already
           * handles and which somebody can see and fix.
           */
          priceForPet({
            petId,
            priceByPetId: input.priceByPetId,
            singlePrice: input.price,
            petCount: petIds.length,
          }),
        );
        const [result] = await db.insert(appointments).values({
          tenantId: tenantOf(ctx, input),
          clientId: input.clientId,
          petId,
          staffId: groomerForPet(petId),
          serviceType: serviceOf(petId),
          scheduledStart: parseBrisbaneLocalDateTime(input.scheduledStart),
          scheduledEnd: parseBrisbaneLocalDateTime(input.scheduledEnd),
          notes: input.notes,
          price: petPrice,
          // Every dog on the booking shares the deadline: the client is
          // collecting them together, so one dog making it and the other
          // not is no use to anybody.
          collectBy: collectByInstant(brisbaneDay(parseBrisbaneLocalDateTime(input.scheduledStart)), input.collectByTime ?? null),
          membershipId: coverage.membershipByPetId[petId]?.id ?? null,
          trackerToken: token,
          sessionId,
          workflowState: "scheduled",
          status: "confirmed",
          payWithStoreCredit: input.payWithStoreCredit ? true : null,
        });

        // Extras are charged even on a membership groom — the weekly
        // payment covers the cut, not the de-matt done on the day.
        const appointmentId = (result as any)?.insertId as number | undefined;
        if (appointmentId) createdAppointmentIds.push(appointmentId);
        for (const addOn of input.addOnsByPetId?.[String(petId)] ?? []) {
          const service = addOnCatalogue.get(addOn.pricingServiceId)!;
          // Already validated above, before any row was written.
          if (!appointmentId) continue;
          await db.insert(appointmentAddOns).values({
            tenantId: tenantOf(ctx, input),
            appointmentId,
            pricingServiceId: service.id,
            // Snapshots, so a later rename or price rise never changes
            // what this client was quoted today.
            name: service.name,
            unitPrice: addOn.unitPrice !== undefined ? addOn.unitPrice.toFixed(2) : (service.priceAud ?? "0.00"),
            quantity: addOn.quantity,
            createdByUserId: ctx.user?.id ?? null,
          });
        }
        created.push(petId);
      }

      /**
       * One text for the whole booking, naming every dog on it.
       *
       * This is the path the app actually books through — one dog or
       * several, from the Calendar dialog and the client page alike. It
       * can never throw: the rows are committed and the staff member has
       * already seen the booking succeed, so a Twilio outage must not
       * surface as a failed booking.
       */
      const confirmation = await sendBookingConfirmation(db, createdAppointmentIds, {
        alreadyArranged: input.alreadyArranged === true,
      });

      return {
        success: true, created: created.length, membershipCovered: coverage.fullyCovered,
        confirmationSms: confirmation,
      };
    }),

  getMembershipCoverage: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      clientId: z.number(),
      petIds: z.array(z.number()).min(1),
      serviceType: z.enum(SERVICE_TYPES),
      // See createMultiPetAppointment: the form asks with the same map it books with.
      serviceByPetId: z.record(z.string(), z.enum(SERVICE_TYPES)).optional(),
    }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const portalStaff = await requireApprovedStaffTenant(db, ctx.user);
      if (portalStaff && portalStaff.tenantId !== tenantOf(ctx, input)) throw new Error("This salon is not available to your staff profile");
      const petIds = Array.from(new Set(input.petIds));
      const selectedPets = await db.select({ id: pets.id, name: pets.name, clientId: pets.clientId, tenantId: pets.tenantId, status: pets.status })
        .from(pets).where(inArray(pets.id, petIds));
      if (selectedPets.length !== petIds.length || selectedPets.some(pet => pet.clientId !== input.clientId || pet.tenantId !== tenantOf(ctx, input))) {
        throw new Error("The selected client and pets are not available to this salon");
      }
      // A dog recorded as passed away stays on the record and stays
      // visible, but must not be bookable. Checked here as well as in the
      // dialog, because the dialog is not the only way in.
      const departedMessage = departedBookingMessage(selectedPets);
      if (departedMessage) throw new Error(departedMessage);
      const coverage = await getAppointmentMembershipCoverageByService(
        db, tenantOf(ctx, input), input.clientId,
        petIds.map(petId => ({ petId, service: serviceForPet(petId, input.serviceType, input.serviceByPetId) })),
      );
      return {
        ...coverage,
        memberships: Object.values(coverage.membershipByPetId).map(membership => ({
          id: membership.id,
          petId: membership.petId,
          name: membership.name,
          tier: membership.tier,
        })),
      };
    }),

  getClientMembershipSummary: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      clientId: z.number(),
    }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const portalStaff = await requireApprovedStaffTenant(db, ctx.user);
      if (portalStaff && portalStaff.tenantId !== tenantOf(ctx, input)) throw new Error("This salon is not available to your staff profile");
      const [client] = await db.select({ id: clients.id, tenantId: clients.tenantId })
        .from(clients).where(eq(clients.id, input.clientId)).limit(1);
      if (!client || client.tenantId !== tenantOf(ctx, input)) throw new Error("This client is not available to this salon");
      const clientMemberships = await db.select({
        id: memberships.id,
        petId: memberships.petId,
        name: memberships.name,
        tier: memberships.tier,
        serviceType: memberships.serviceType,
        status: memberships.status,
        bookingSuspended: memberships.bookingSuspended,
      }).from(memberships).where(and(
        eq(memberships.tenantId, tenantOf(ctx, input)),
        eq(memberships.clientId, input.clientId),
        eq(memberships.status, "active"),
      )).orderBy(asc(memberships.name));
      return {
        activeMemberships: clientMemberships,
        activeCount: clientMemberships.length,
        coveredPetIds: clientMemberships.filter((membership) => !membership.bookingSuspended).map((membership) => membership.petId),
        suspendedPetIds: clientMemberships.filter((membership) => membership.bookingSuspended).map((membership) => membership.petId),
      };
    }),

  /**
   * Cancel every dog on a booking, in one action and one text.
   *
   * Andy, 04/11/2026: "Build the cancel whole booking action."
   *
   * Cancelling a family dog by dog sends one text PER DOG, because
   * each press is a separate request arriving minutes apart and there
   * is no scheduler to batch them. That breaks the rule he states most
   * plainly — "Do not ever send 2 or 3" — and until now the dialog
   * offered no other way.
   *
   * The fix is the ORDER. Every row is cancelled first, and the notice
   * runs once afterwards; sendCancellationNotice covers every dog of
   * the booking that is cancelled and untold, so by then that is all of
   * them and it sends one text naming all of them.
   *
   * The booking is (client, scheduled start), not session_id, for the
   * reason shared/reminderGrouping.ts gives at length: session_id is
   * NULL on MoeGo imports, which is nearly every upcoming booking.
   */
  cancelWholeBooking: operationalProcedure
    .input(z.object({ appointmentId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");

      const [anchorRow] = await db
        .select({
          id: appointments.id, tenantId: appointments.tenantId,
          clientId: appointments.clientId, scheduledStart: appointments.scheduledStart,
        })
        .from(appointments).where(eq(appointments.id, input.appointmentId)).limit(1);
      if (!anchorRow) throw new Error("Appointment not found");
      const portalStaff = await requireApprovedStaffAppointmentAccess(db, ctx.user, anchorRow.id);

      const rows = await db
        .select({
          id: appointments.id,
          status: appointments.status,
          workflowState: appointments.workflowState,
          petName: pets.name,
        })
        .from(appointments)
        .leftJoin(pets, eq(pets.id, appointments.petId))
        .where(and(
          eq(appointments.tenantId, anchorRow.tenantId),
          eq(appointments.clientId, anchorRow.clientId),
          eq(appointments.scheduledStart, anchorRow.scheduledStart),
        ));

      const plan = wholeBookingCancellation(rows.map((r: any) => ({
        id: r.id, petName: r.petName, status: r.status, workflowState: r.workflowState,
      })));
      if (plan.cancel.length === 0) {
        return { cancelled: 0, blocked: plan.blocked.map((b) => b.name), notice: null };
      }

      /*
       * Access is checked for EVERY row, not just the one clicked. A
       * restricted groomer may reach one dog of a family and not its
       * siblings, and this cancels siblings.
       */
      const ids: number[] = [];
      for (const row of plan.cancel) {
        await requireApprovedStaffAppointmentAccess(db, ctx.user, row.id);
        ids.push(row.id);
      }

      const before = new Map(rows.map((r: any) => [r.id, r.workflowState]));
      await db.update(appointments)
        .set({ workflowState: "cancelled", status: "cancelled" })
        .where(inArray(appointments.id, ids));
      // The audit trail, one row per dog. A bulk state change that skips
      // it leaves no record of who cancelled what.
      //
      // It does NOT drive the Pet Tracker or the timing analytics, which
      // this comment used to claim: the tracker reads
      // appointments.workflowState and the analytics read the row's own
      // *At columns through workflowTiming.ts. workflowLogs is read in
      // exactly one place, the deletion snapshot, so an undo can restore
      // it. Write it anyway — but nothing queries it, so nothing will
      // tell you when a new path forgets.
      await db.insert(workflowLogs).values(ids.map((id) => ({
        appointmentId: id,
        fromState: before.get(id) ?? "scheduled",
        toState: "cancelled" as const,
        changedByStaffId: portalStaff?.id,
      })));

      // AFTER the writes, and exactly once. This is the whole point.
      const notice = await sendCancellationNotice(db, ids[0]);
      return { cancelled: ids.length, blocked: plan.blocked.map((b) => b.name), notice };
    }),

  /**
   * Cancel every upcoming booking a client has, in one action.
   *
   * Lauren, 21/11/2026: a client moving away had five bookings ahead and
   * each had to be cancelled by hand. Andy: "Add the function to cancel
   * all." The rules are in shared/cancelAllUpcoming.ts: upcoming means the
   * client page's Upcoming tab, a dog already in the salon is never
   * cancelled in bulk, and NO text is sent (one per booking otherwise, to
   * a client who asked for this).
   *
   * operationalProcedure like cancelWholeBooking beside it, and the same
   * guard: every row is access-checked before anything is written, so a
   * restricted groomer who cannot reach all of a client's bookings is
   * refused the whole action rather than cancelling some of them.
   */
  cancelAllUpcoming: operationalProcedure
    .input(z.object({ tenantId: z.number().default(1), clientId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const tenantId = tenantOf(ctx, input);
      const [client] = await db.select({ id: clients.id, tenantId: clients.tenantId })
        .from(clients).where(eq(clients.id, input.clientId)).limit(1);
      if (!client || client.tenantId !== tenantId) throw new Error("This client is not available to this salon");

      const rows = await db
        .select({
          id: appointments.id,
          scheduledStart: appointments.scheduledStart,
          status: appointments.status,
          workflowState: appointments.workflowState,
          petName: pets.name,
        })
        .from(appointments)
        .leftJoin(pets, eq(pets.id, appointments.petId))
        .where(and(
          eq(appointments.tenantId, tenantId),
          eq(appointments.clientId, input.clientId),
          gt(appointments.scheduledStart, new Date()),
        ));

      const plan = planCancelAllUpcoming(rows);
      const inSalon = plan.inSalon.map((r) => r.petName);
      if (plan.cancel.length === 0) return { cancelled: 0, inSalon };

      let staffId: number | undefined;
      for (const id of plan.cancel) {
        const portalStaff = await requireApprovedStaffAppointmentAccess(db, ctx.user, id);
        staffId = portalStaff?.id ?? staffId;
      }

      const before = new Map(rows.map((r: any) => [r.id, r.workflowState]));
      await db.update(appointments)
        .set({ workflowState: "cancelled", status: "cancelled" })
        .where(and(
          inArray(appointments.id, plan.cancel),
          eq(appointments.tenantId, tenantId),
          eq(appointments.clientId, input.clientId),
        ));
      await db.insert(workflowLogs).values(plan.cancel.map((id) => ({
        appointmentId: id,
        fromState: before.get(id) ?? "scheduled",
        toState: "cancelled" as const,
        changedByStaffId: staffId,
      })));
      // A quote still waiting on the owner for a groom that is now off
      // would let them approve work that will never happen: the same
      // expiry a single cancellation applies.
      await db.update(groomQuotes)
        .set({ status: "expired", updatedAt: new Date() })
        .where(and(
          eq(groomQuotes.tenantId, tenantId),
          inArray(groomQuotes.appointmentId, plan.cancel),
          eq(groomQuotes.status, "sent"),
        ));
      return { cancelled: plan.cancel.length, inSalon };
    }),

  addPetsToSharedAppointment: operationalProcedure
    .input(z.object({
      appointmentId: z.number(),
      petIds: z.array(z.number()).min(1),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");

      const [source] = await db.select().from(appointments).where(eq(appointments.id, input.appointmentId)).limit(1);
      if (!source) throw new Error("Appointment not found");
      await requireApprovedStaffAppointmentAccess(db, ctx.user, source.id);
      if (source.status === "cancelled" || source.status === "no_show") {
        throw new Error("A cancelled or no-show booking cannot be expanded with additional pets");
      }

      const requestedPetIds = Array.from(new Set(input.petIds));
      const eligiblePets = await db.select({ id: pets.id }).from(pets).where(and(
        eq(pets.tenantId, source.tenantId),
        eq(pets.clientId, source.clientId),
        inArray(pets.id, requestedPetIds),
        eq(pets.status, "active"),
      ));
      if (eligiblePets.length !== requestedPetIds.length) {
        throw new Error("Every added pet must be an active pet belonging to the same client");
      }

      // A session is a label, not a place: a dog can carry it while sitting
      // at another time, or while marked as not coming. Only a dog that is
      // live at THIS start is "already here" (shared/appointmentSession.ts).
      const sessionMembers = source.sessionId
        ? await db.select({
            petId: appointments.petId,
            petName: pets.name,
            status: appointments.status,
            workflowState: appointments.workflowState,
            scheduledStart: appointments.scheduledStart,
          }).from(appointments).leftJoin(pets, eq(pets.id, appointments.petId)).where(and(
            eq(appointments.tenantId, source.tenantId),
            eq(appointments.sessionId, source.sessionId),
          ))
        : [{ petId: source.petId, petName: null, status: source.status, workflowState: source.workflowState, scheduledStart: source.scheduledStart }];
      const sessionSort = sortRequestedSessionPets(source.scheduledStart, sessionMembers, requestedPetIds);
      const addRefusal = sessionAddRefusal(sessionSort);
      if (addRefusal) throw new TRPCError({ code: "BAD_REQUEST", message: addRefusal });
      const petIdsToAdd = getNewSharedSessionPetIds(sessionSort.alreadyHere, requestedPetIds);
      if (petIdsToAdd.length === 0) return { success: true, added: 0 };
      /*
       * A dog joining this booking must not already be in that day on
       * another one. Dogs already on THIS session are removed above, so
       * anything found here is a second booking.
       */
      await assertDogsNotAlreadyBookedThatDay(db, {
        tenantId: source.tenantId,
        petIds: petIdsToAdd,
        at: source.scheduledStart,
      });

      const sessionId = source.sessionId ?? nanoid(16);
      if (!source.sessionId) {
        await db.update(appointments).set({ sessionId }).where(eq(appointments.id, source.id));
      }
      // A dog added to a family booking gets its membership resolved like
      // any other booking. This path set membershipId to null outright, so
      // adding a member's dog to an existing booking left the groom
      // unlinked AND unpriced — the two things the membership decides.
      const addedCoverage = await getAppointmentMembershipCoverage(
        db, source.tenantId, source.clientId, petIdsToAdd, source.serviceType as AppointmentService,
      );
      await db.insert(appointments).values(petIdsToAdd.map((petId) => ({
        tenantId: source.tenantId,
        clientId: source.clientId,
        petId,
        staffId: source.staffId,
        // A dog added to a family booking is collected by the same person
        // as the rest of it. Without this it reverted to the owner, which
        // would split one family's pickup text two ways.
        contactId: source.contactId,
        serviceType: source.serviceType,
        scheduledStart: source.scheduledStart,
        scheduledEnd: source.scheduledEnd,
        notes: source.notes,
        // The existing line may contain a total package price. Do not invent
        // or duplicate a per-pet charge — EXCEPT for a covered dog, whose
        // groom is zero because the weekly payment already paid for it.
        price: priceForAddedFamilyPet(Boolean(addedCoverage.membershipByPetId[petId])),
        membershipId: addedCoverage.membershipByPetId[petId]?.id ?? null,
        trackerToken: nanoid(32),
        sessionId,
        workflowState: source.workflowState,
        status: source.status,
      })));
      return { success: true, added: petIdsToAdd.length };
    }),

  updateWorkflowState: operationalProcedure
    .input(z.object({
      appointmentId: z.number(),
      newState: z.enum(["scheduled", "checked_in", "waiting_for_bath", "bathing", "waiting_for_dry", "drying", "waiting_for_groom", "grooming", "ready", "complete", "cancelled", "no_show"]),
      staffId: z.number().optional(),
      estimatedPickupAt: z.string().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const [appt] = await db.select().from(appointments).where(eq(appointments.id, input.appointmentId)).limit(1);
      if (!appt) throw new Error("Appointment not found");
      const portalStaff = await requireApprovedStaffAppointmentAccess(db, ctx.user, input.appointmentId);
      const isTerminal = input.newState === "cancelled" || input.newState === "no_show";
      const nextStatus: "confirmed" | "pending" | "cancelled" | "no_show" = isTerminal
        ? (input.newState as "cancelled" | "no_show")
        : (appt.status === "pending" ? "pending" : "confirmed");
      const now = Date.now();
      const timingUpdates = deriveWorkflowTimingUpdate(appt as WorkflowState extends never ? never : any, input.newState as WorkflowState, now);
      await db.update(appointments).set({
        workflowState: input.newState,
        status: nextStatus,
        estimatedPickupAt: input.estimatedPickupAt ? new Date(input.estimatedPickupAt) : undefined,
        actualStart: input.newState === "checked_in" ? new Date(now) : appt.actualStart,
        actualEnd: actualEndFor({ newState: input.newState, previousState: appt.workflowState, currentActualEnd: appt.actualEnd, now: new Date(now) }),
        ...timingUpdates,
      }).where(eq(appointments.id, input.appointmentId));
      await db.insert(workflowLogs).values({
        appointmentId: input.appointmentId,
        fromState: appt.workflowState,
        toState: input.newState,
        changedByStaffId: portalStaff?.id ?? input.staffId,
      });

      /*
       * The dog is leaving, so any quote still waiting on the owner stops
       * waiting.
       *
       * Without this an unanswered quote keeps a live link for up to four
       * hours after pickup. The owner taps Yes from the car park, their
       * page says "it will be added to your bill", and nothing is
       * charged — decideAppointmentInvoice has already returned
       * already_invoiced, and nothing in the app adds a line to an
       * invoice that exists. Expiring it means the owner is told the
       * truth and the groomer sees "No answer — not charged" rather than
       * a clock that never stops.
       *
       * Only `sent` rows, so an answer arriving in the same second wins.
       * A draft is left alone: it was never shown to anybody and the
       * groomer may still be mid-sentence with them at the counter.
       */
      if (!canQuoteInWorkflowState(input.newState)) {
        await db.update(groomQuotes)
          .set({ status: "expired", updatedAt: new Date() })
          .where(and(
            eq(groomQuotes.tenantId, appt.tenantId),
            eq(groomQuotes.appointmentId, input.appointmentId),
            eq(groomQuotes.status, "sent"),
          ));
      }

      /*
       * Andy, 04/11/2026: "Send auto cancellation and reschedule texts
       * also."
       *
       * Fired only on the EDGE into cancelled, never on a re-save of a
       * booking that was already cancelled — the board writes this state
       * more than once and the client should hear about it once.
       *
       * `no_show` is deliberately silent. The dog did not turn up; the
       * client knows, and "your appointment has been cancelled" hours
       * after they missed it reads as a rebuke.
       *
       * Awaited but never allowed to throw. The dog is off the board by
       * now whatever Twilio does, and that is the part that matters.
       */
      let clientNotice: { sent: boolean; reason?: string } | null = null;
      if (input.newState === "cancelled" && appt.workflowState !== "cancelled") {
        // Returned to the caller so the screen can say whether the
        // client was told. It used to be discarded, which left staff
        // unable to tell a sent text from a silently refused one.
        clientNotice = await sendCancellationNotice(db, input.appointmentId);
      }
      /*
       * Put back on. A dog cancelled, reinstated and cancelled again is
       * two real cancellations, so the claim is released or the second
       * one would read as already sent and stay silent.
       */
      if (input.newState !== "cancelled" && appt.workflowState === "cancelled") {
        await clearCancellationClaim(db, input.appointmentId);
      }

      // Automatically draw down the client's store credit balance the moment
      // an appointment is completed, up to whatever balance is available.
      // Never goes negative — if credit doesn't fully cover it, we deduct
      // what's there and leave the rest for normal invoicing.
      //
      // Two things this has to do that it did not until 30/10/2026:
      //
      // 1. RECORD A PAYMENT. Debiting the balance alone left the groom
      //    reading `unpaid`, and the invoice raised a few lines below
      //    reads appointment_payments to decide its status — so a groom
      //    paid out of credit was billed again in full.
      // 2. NOT FIRE TWICE. The guard is "entering complete from
      //    something else", and ready -> complete -> ready -> complete is
      //    an ordinary morning on the board. Each pass took the money
      //    again. Skipping when the booking already has a payment makes
      //    it idempotent, and also stops it doubling up with a
      //    store-credit payment somebody took at the counter.
      // Only a booking set to be paid from store credit draws it (Andy,
      // 01/12/2026, shared/storeCreditSpend.ts completionCreditDraw).
      if (input.newState === "complete" && appt.workflowState !== "complete" && appt.price && Number(appt.price) > 0 && Number(appt.payWithStoreCredit)) {
        const [takenRow] = await db.select({ n: sql<number>`COUNT(*)` })
          .from(appointmentPayments)
          .where(eq(appointmentPayments.appointmentId, appt.id));
        const alreadyPaidSomething = Number(takenRow?.n ?? 0) > 0;

        const [balanceRow] = await db.select({ total: sql<string>`COALESCE(SUM(${storeCreditTransactions.amount}), 0)` })
          .from(storeCreditTransactions)
          .where(and(eq(storeCreditTransactions.tenantId, appt.tenantId), eq(storeCreditTransactions.clientId, appt.clientId)));
        const availableBalance = Number(balanceRow?.total ?? 0);

        const deduction = completionCreditDraw({
          payWithStoreCredit: appt.payWithStoreCredit,
          price: appt.price,
          balance: availableBalance,
          alreadyPaid: alreadyPaidSomething,
        });
        if (deduction > 0) {
          await db.insert(storeCreditTransactions).values({
            tenantId: appt.tenantId,
            clientId: appt.clientId,
            amount: (-deduction).toFixed(2),
            type: "appointment_deduction",
            appointmentId: appt.id,
            note: `Paid from store credit on completion`,
          });
          // The other half of the same movement. Without it the balance
          // goes down and nothing says the groom was paid.
          await db.insert(appointmentPayments).values({
            tenantId: appt.tenantId,
            appointmentId: appt.id,
            clientId: appt.clientId,
            amount: deduction.toFixed(2),
            method: "store_credit",
            note: "Paid from store credit (booked to use it)",
          });
        }
      }



      // A covered groom on a PREPAID plan takes one groom's worth out of
      // the client's store credit (Andy, 04/12/2026; shared/prepaidMembership.ts).
      // Not the block above: that one is for a priced booking set to be
      // paid from credit, and a covered groom is $0, so it never fires
      // here. Idempotent per appointment, so complete -> ready -> complete
      // draws once; it pushes Lauren and Andy if this groom took the
      // credit under one groom cycle. Never throws.
      if (input.newState === "complete") {
        await drawDownPrepaidGrooms(db, [appt.id]);
      }

      // Raise the invoice for the groom that just finished.
      //
      // Until now nothing did: an invoice only existed if a staff member
      // remembered to press "Create Bills" on the calendar. That is why 114
      // completed grooms were sitting with no price and no invoice when this
      // was written.
      //
      // Every reason to skip lives in shared/appointmentInvoicing.ts, so this
      // path and the manual button cannot drift. Nothing is sent to anyone:
      // raising an invoice writes a row, it does not email or charge.
      if (input.newState === "complete" && appt.workflowState !== "complete") {
        const invoiceCount = await countInvoicesCovering(db, appt.id);
        // Loaded before the decision, not after: an appointment with no
        // price but a real add-on still has something to bill.
        const addOns = await loadAddOnsForInvoice(db, appt.tenantId, appt.id);
        // Work the owner agreed to mid-groom. Loaded beside the add-ons
        // and counted in the SAME decision, because this function decides
        // whether an invoice exists at all — a membership dog with no
        // add-ons and an agreed $60 de-matt would otherwise raise nothing
        // and give it away in silence.
        const quoteExtras = await loadApprovedQuoteExtras(db, appt.tenantId, appt.id);
        const decision = decideAppointmentInvoice({
          price: appt.price,
          membershipId: appt.membershipId,
          existingInvoiceCount: invoiceCount,
          workflowState: "complete",
          status: appt.status,
          addOnsTotal: addOnsTotal(addOns),
          approvedExtrasTotal: approvedQuoteExtrasTotal(quoteExtras),
        });
        if (decision.invoice) {
          const [paidRow] = await db.select({ total: sql<string>`COALESCE(SUM(${appointmentPayments.amount}), 0)` })
            .from(appointmentPayments).where(eq(appointmentPayments.appointmentId, appt.id));
          const [petRow] = await db.select({ name: pets.name }).from(pets).where(eq(pets.id, appt.petId)).limit(1);
          const total = Number(appt.price).toFixed(2);
          const SERVICE_LABELS: Record<string, string> = {
            classic_groom: "Classic Groom", styled_groom: "Styled Groom", bath_only: "Bath Only",
            fft: "FFT", nail_trim: "Nail Trim", daycare: "Daycare", deshed: "Deshed", other: "Other",
          };
          const invoiceNumber = groomInvoiceNumber(
            petRow?.name, new Date(appt.scheduledStart), Date.now().toString(36).slice(-4));
          // Itemised: the groom, then every add-on done on the day. The
          // total is the groom PLUS the extras — billing the appointment
          // price alone would hand the add-ons over for free.
          const itemised = buildInvoiceLines({
            petName: petRow?.name,
            serviceLabel: SERVICE_LABELS[appt.serviceType] ?? appt.serviceType,
            servicePrice: total,
            addOns,
            membershipCovered: decision.bill === "extras_only",
            approvedExtras: quoteExtras,
          });
          // Judged against the WHOLE bill, not the groom alone. Paying the
          // $145 groom on a $180 booking leaves the $35 extra owing, and
          // stamping that invoice "paid" is how an extra never gets
          // collected.
          const status = invoiceStatusForPayments(itemised.subtotal, paidRow?.total ?? 0);
          const [created] = await db.insert(invoices).values({
            tenantId: appt.tenantId,
            clientId: appt.clientId,
            appointmentId: appt.id,
            // NOT linked to the membership, even though the groom is.
            // invoices.membershipId means "this is the membership's own
            // bill": the Memberships screen reads it to show an open
            // balance, and raising arrears THROWS when one exists. An
            // extras invoice sitting there would read as unpaid dues and
            // block arrears invoicing for that client. The appointment
            // link keeps the trail.
            membershipId: decision.bill === "extras_only" ? null : appt.membershipId,
            invoiceNumber,
            subtotal: itemised.subtotal,
            taxAmount: "0",
            total: itemised.subtotal,
            status,
            paidAt: status === "paid" ? new Date() : null,
            dueAt: invoiceDueAt(),
            notes: "Raised automatically when the appointment was completed.",
          });
          const invoiceId = Number((created as any)?.insertId ?? 0);
          if (invoiceId) {
            await db.insert(invoiceLineItems).values(
              itemised.lines.map(line => ({ invoiceId, ...line })),
            );
          }
        }
      }

      // Pet Tracker links are operationally useful but must not be sent during the
      // prototype. A successful send is logged and marked once to prevent repeats.
      // Off unless TRACKER_SMS_ENABLED is explicitly "true" — Andy,
      // 27/10/2026: "Do not send any check in SMS to the clients with
      // the workflow at this point." Its own switch rather than the
      // global one, which also gates the reminders.
      if (input.newState === "checked_in" && !appt.trackerSmsSent && appt.trackerToken && trackerSmsAllowed(process.env)) {
        const [trackerRecipient] = await db.select({
          firstName: clients.firstName,
          phone: clients.phone,
          petName: pets.name,
          tenantName: tenants.name,
        }).from(appointments)
          .leftJoin(clients, eq(appointments.clientId, clients.id))
          .leftJoin(pets, eq(appointments.petId, pets.id))
          .leftJoin(tenants, eq(appointments.tenantId, tenants.id))
          .where(eq(appointments.id, input.appointmentId))
          .limit(1);
        if (trackerRecipient?.phone) {
          const trackerUrl = `${await getSalonClientBaseUrl(appt.tenantId)}/track/${appt.trackerToken}`;
          const body = buildPetTrackerSms({
            clientFirstName: trackerRecipient.firstName ?? "there",
            petName: trackerRecipient.petName ?? "your dog",
            salonName: trackerRecipient.tenantName,
            trackerUrl,
          });
          const result = await sendSms(trackerRecipient.phone, body, { tenantId: appt.tenantId, trigger: "automated", type: "tracker" });
          // Not logged when policy blocked it: no text was attempted, and
          // a row here is a visible message in the client's thread.
          if (!result.blocked) {
            await db.insert(smsLogs).values({
              tenantId: appt.tenantId,
              clientId: appt.clientId,
              appointmentId: appt.id,
              toNumber: trackerRecipient.phone,
              body,
              twilioSid: result.sid,
              status: result.success ? "sent" : "failed",
              type: "tracker",
              direction: "outbound",
              errorMessage: result.error,
            });
          }
          if (result.success) {
            await db.update(appointments).set({ trackerSmsSent: true }).where(eq(appointments.id, appt.id));
          }
        }
      }
      // clientNotice is null unless this call cancelled the booking.
      return { success: true, clientNotice };
    }),

  reschedule: operationalProcedure
    .input(z.object({
      appointmentId: z.number(),
      scheduledStart: z.string(),
      scheduledEnd: z.string(),
      staffId: z.number().optional().nullable(),
      /*
       * Move the other dogs on the same booking too. For callers that
       * act on ONE row of a per-dog list (the client's Bookings tab):
       * without it, moving Maddie leaves Misha on the old day, still
       * tied to her by sessionId. The calendar sends it too since
       * 18/11/2026, from both its Save and its drag.
       */
      withBooking: z.boolean().optional(),
      /*
       * false: staff were asked and chose not to text the client about
       * this move (Lauren, 19/11/2026, shared/moveTextQuestion.ts). Left
       * out, the move behaves as it always has, so a caller that does not
       * ask keeps the text.
       */
      textClient: z.boolean().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      { const lengthProblem = bookingLengthProblem(input.scheduledStart, input.scheduledEnd); if (lengthProblem) throw new TRPCError({ code: "BAD_REQUEST", message: lengthProblem }); }
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      await requireApprovedStaffAppointmentAccess(db, ctx.user, input.appointmentId);
      /*
       * The companions, found BEFORE anything moves: same booking, at
       * the same time as this dog, and still to come. A dog already at
       * the salon, or one somebody has deliberately put on another day,
       * is left where it is.
       */
      const companions: Array<{ id: number; scheduledStart: Date; scheduledEnd: Date }> = [];
      if (input.withBooking) {
        const [anchor] = await db
          .select({ tenantId: appointments.tenantId, sessionId: appointments.sessionId, scheduledStart: appointments.scheduledStart })
          .from(appointments).where(eq(appointments.id, input.appointmentId)).limit(1);
        if (anchor?.sessionId) {
          const rows = await db
            .select({ id: appointments.id, scheduledStart: appointments.scheduledStart, scheduledEnd: appointments.scheduledEnd })
            .from(appointments)
            .where(and(
              eq(appointments.tenantId, anchor.tenantId),
              eq(appointments.sessionId, anchor.sessionId),
              eq(appointments.scheduledStart, anchor.scheduledStart),
              eq(appointments.workflowState, "scheduled"),
              ne(appointments.id, input.appointmentId),
            ));
          for (const row of rows) {
            await requireApprovedStaffAppointmentAccess(db, ctx.user, row.id);
            companions.push(row);
          }
        }
      }
      /*
       * Read BEFORE the update, because the whole decision is "did this
       * move to a different day" and afterwards there is nothing left to
       * compare against.
       */
      const [before] = await db
        .select({ scheduledStart: appointments.scheduledStart })
        .from(appointments)
        .where(eq(appointments.id, input.appointmentId))
        .limit(1);
      // Omitted staffId leaves the groomer alone; null unassigns. See
      // buildRescheduleUpdate — the old `input.staffId ?? null` took the
      // dog off its groomer whenever a caller moved only the time.
      await db.update(appointments).set(buildRescheduleUpdate({
        scheduledStart: parseBrisbaneLocalDateTime(input.scheduledStart),
        scheduledEnd: parseBrisbaneLocalDateTime(input.scheduledEnd),
        staffId: input.staffId,
      })).where(eq(appointments.id, input.appointmentId));
      // Each companion keeps its own length and its own groomer; only
      // the start moves. Done before the notice so one text names them all.
      for (const row of companions) {
        const newStart = parseBrisbaneLocalDateTime(input.scheduledStart);
        const length = new Date(row.scheduledEnd).getTime() - new Date(row.scheduledStart).getTime();
        await db.update(appointments).set(buildRescheduleUpdate({
          scheduledStart: newStart,
          scheduledEnd: new Date(newStart.getTime() + length),
          staffId: undefined,
        })).where(and(eq(appointments.id, row.id), eq(appointments.workflowState, "scheduled")));
      }
      /*
       * Andy, 04/11/2026: "Send auto cancellation and reschedule texts
       * also." Only a change of DAY reaches the client — staff drag
       * bookings around this board all day long, and the rule and its
       * reasoning live in shared/appointmentChangeSms.ts.
       *
       * Awaited but never allowed to throw: the dog HAS moved by now,
       * and a Twilio outage must not surface to staff as a failed
       * reschedule. Same shape as sendBookingConfirmation.
       */
      const notice = input.textClient === false
        ? { sent: false as const, reason: "staff chose not to text" }
        : before
          ? await sendRescheduleNotice(db, input.appointmentId, before.scheduledStart)
          : { sent: false as const, reason: "appointment not found" };
      return { success: true, notice, movedWith: companions.length };
    }),

  updateDetails: operationalProcedure
    .input(z.object({
      appointmentId: z.number(),
      serviceType: z.enum(SERVICE_TYPES).optional(),
      notes: z.string().optional().nullable(),
      price: z.string().optional().nullable(),
      // null clears it back to the client. Omitted leaves it alone — the
      // same only-send-what-changed contract the price relies on.
      contactId: z.number().int().positive().optional().nullable(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      await requireApprovedStaffAppointmentAccess(db, ctx.user, input.appointmentId);
      const updates: Record<string, unknown> = { updatedAt: new Date() };
      if (input.serviceType !== undefined) updates.serviceType = input.serviceType;
      if (input.notes !== undefined) updates.notes = input.notes;
      if (input.contactId !== undefined) {
        // The contact has to belong to THIS booking's client. Nothing else
        // checks it: requireApprovedStaffAppointmentAccess guards the
        // appointment and enforceTenant guards the tenantId field, but a
        // request pairing its own appointment with a contact id belonging
        // to another client — or another salon — would be stored happily,
        // and the board joins on that id to print a name and a phone
        // number. That is somebody else's contact details on screen.
        if (input.contactId !== null) {
          const [target] = await db
            .select({ clientId: appointments.clientId, tenantId: appointments.tenantId })
            .from(appointments)
            .where(eq(appointments.id, input.appointmentId))
            .limit(1);
          if (!target) throw new Error("Appointment not found");
          const [contact] = await db
            .select({ id: clientContacts.id })
            .from(clientContacts)
            .where(and(
              eq(clientContacts.id, input.contactId),
              eq(clientContacts.clientId, target.clientId),
              eq(clientContacts.tenantId, target.tenantId),
            ))
            .limit(1);
          if (!contact) throw new Error("That contact is not on this client's record");
        }
        updates.contactId = input.contactId;
      }
      if (input.price !== undefined) {
        updates.price = input.price;
        // A hand-typed price replaces whatever the discount produced, so
        // the discount no longer describes this figure. Leaving it would
        // label a $120 upgrade "10% off", and re-opening the dialog would
        // silently snap the price back to the old discounted amount.
        updates.discountPercent = null;
        updates.discountReason = null;
        updates.preDiscountPrice = null;
        updates.discountAppliedByUserId = null;
        updates.discountAppliedAt = null;
      }
      await db.update(appointments).set(updates).where(eq(appointments.id, input.appointmentId));
      return { success: true };
    }),

  /**
   * Whether a booking is paid from store credit or on the day (Andy,
   * 01/12/2026). "series" also sets every later visit in the same repeat
   * that has not happened yet. protectedProcedure: how a client pays is the
   * front desk's call, not a restricted groomer's.
   */
  setPaymentPlan: protectedProcedure
    .input(z.object({
      appointmentId: z.number().int().positive(),
      payWithStoreCredit: z.boolean(),
      scope: z.enum(["this", "series"]).default("this"),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const tenantId = requireCallerTenant(ctx);
      const [appt] = await db.select({ id: appointments.id, recurringGroupId: appointments.recurringGroupId, scheduledStart: appointments.scheduledStart })
        .from(appointments).where(and(eq(appointments.id, input.appointmentId), eq(appointments.tenantId, tenantId))).limit(1);
      if (!appt) throw new TRPCError({ code: "NOT_FOUND", message: "Appointment not found" });
      const value = input.payWithStoreCredit ? true : null;
      const where = input.scope === "series" && appt.recurringGroupId
        ? and(
          eq(appointments.tenantId, tenantId),
          eq(appointments.recurringGroupId, appt.recurringGroupId),
          gte(appointments.scheduledStart, appt.scheduledStart),
          notInArray(appointments.workflowState, ["complete", "cancelled", "no_show"]),
        )
        : and(eq(appointments.id, appt.id), eq(appointments.tenantId, tenantId));
      const result = await db.update(appointments).set({ payWithStoreCredit: value, updatedAt: new Date() }).where(where);
      const changed = Number((result as any)?.[0]?.affectedRows ?? (result as any)?.affectedRows ?? 1);
      return { success: true, changed };
    }),

  deleteAppointment: operationalProcedure
    .input(z.object({
      appointmentId: z.number(),
      // Just this dog, leaving the others on the booking. Omitted, a
      // shared booking is deleted whole, as the calendar's Delete does.
      onlyThisDog: z.boolean().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");

      const [target] = await db
        .select({ id: appointments.id, tenantId: appointments.tenantId, sessionId: appointments.sessionId })
        .from(appointments)
        .where(eq(appointments.id, input.appointmentId))
        .limit(1);
      if (!target) throw new Error("Appointment not found");
      await requireApprovedStaffAppointmentAccess(db, ctx.user, target.id);

      const sessionRows = target.sessionId
        ? await db
            .select({ id: appointments.id })
            .from(appointments)
            .where(and(eq(appointments.tenantId, target.tenantId), eq(appointments.sessionId, target.sessionId)))
        : [];
      const appointmentIds = resolveAppointmentDeletionIds(target.id, target.sessionId, sessionRows.map((row) => row.id), input.onlyThisDog === true);

      // Capture all records affected by this action before deletion. The snapshot is
      // retained only in the short-lived, one-use undo window returned to the admin.
      const deletedAppointments = await db.select().from(appointments).where(inArray(appointments.id, appointmentIds));
      const deletedWorkflowLogs = await db.select().from(workflowLogs).where(inArray(workflowLogs.appointmentId, appointmentIds));
      const deletedGroomingReports = await db.select().from(groomingReports).where(inArray(groomingReports.appointmentId, appointmentIds));
      const linkedInvoices = await db.select({ id: invoices.id, appointmentId: invoices.appointmentId }).from(invoices).where(inArray(invoices.appointmentId, appointmentIds));
      const linkedPetPhotos = await db.select({ id: petPhotos.id, appointmentId: petPhotos.appointmentId }).from(petPhotos).where(inArray(petPhotos.appointmentId, appointmentIds));
      const linkedStyleNotes = await db.select({ id: groomStyleNotes.id, appointmentId: groomStyleNotes.appointmentId }).from(groomStyleNotes).where(inArray(groomStyleNotes.appointmentId, appointmentIds));
      const linkedSmsLogs = await db.select({ id: smsLogs.id, appointmentId: smsLogs.appointmentId }).from(smsLogs).where(inArray(smsLogs.appointmentId, appointmentIds));
      const retainedLinks = <T extends { id: number; appointmentId: number | null }>(rows: T[]) => rows
        .filter((row): row is T & { appointmentId: number } => row.appointmentId !== null)
        .map(({ id, appointmentId }) => ({ id, appointmentId }));
      const undoSnapshot: AppointmentDeletionSnapshot = {
        appointments: deletedAppointments as unknown as Record<string, unknown>[],
        workflowLogs: deletedWorkflowLogs as unknown as Record<string, unknown>[],
        groomingReports: deletedGroomingReports as unknown as Record<string, unknown>[],
        invoiceLinks: retainedLinks(linkedInvoices),
        petPhotoLinks: retainedLinks(linkedPetPhotos),
        styleNoteLinks: retainedLinks(linkedStyleNotes),
        smsLogLinks: retainedLinks(linkedSmsLogs),
      };

      // Keep finance and client-history records intact where the appointment link is optional.
      // Remove only records that cannot exist without their parent appointment.
      await db.delete(workflowLogs).where(inArray(workflowLogs.appointmentId, appointmentIds));
      await db.delete(groomingReports).where(inArray(groomingReports.appointmentId, appointmentIds));
      /* A quote cannot exist without its appointment — it names the dog,
         the booking and the work found on the day. Lines first, so a
         failure between the two cannot strand lines with no quote.
         Nothing financial is lost: an approved quote that reached a bill
         is already on the invoice, and invoices are unlinked rather than
         deleted just below. */
      {
        const quoteIds = (await db.select({ id: groomQuotes.id }).from(groomQuotes)
          .where(inArray(groomQuotes.appointmentId, appointmentIds)))
          .map((r: { id: number }) => r.id);
        if (quoteIds.length > 0) {
          await db.delete(groomQuoteLines).where(inArray(groomQuoteLines.quoteId, quoteIds));
          await db.delete(groomQuotes).where(inArray(groomQuotes.id, quoteIds));
        }
      }
      await db.update(invoices).set({ appointmentId: null }).where(inArray(invoices.appointmentId, appointmentIds));
      await db.update(petPhotos).set({ appointmentId: null }).where(inArray(petPhotos.appointmentId, appointmentIds));
      await db.update(groomStyleNotes).set({ appointmentId: null }).where(inArray(groomStyleNotes.appointmentId, appointmentIds));
      await db.update(smsLogs).set({ appointmentId: null }).where(inArray(smsLogs.appointmentId, appointmentIds));
      await db.delete(appointments).where(inArray(appointments.id, appointmentIds));

      const undo = createAppointmentDeletionUndo(undoSnapshot);
      return { success: true, deleted: appointmentIds.length, undoToken: undo.token, undoExpiresAt: undo.expiresAt };
    }),

  undoDeleteAppointment: operationalProcedure
    .input(z.object({ undoToken: z.string().min(1) }))
    .mutation(async ({ input, ctx }) => {
      const pendingSnapshot = getAppointmentDeletionUndo(input.undoToken);
      if (!pendingSnapshot) throw new Error("This undo window has expired. The booking can no longer be restored automatically.");
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const portalStaff = await requireApprovedStaffTenant(db, ctx.user);
      const snapshotTenantIds = new Set(pendingSnapshot.appointments.map((row) => Number(row.tenantId)).filter(Number.isFinite));
      if (portalStaff && Array.from(snapshotTenantIds).some((tenantId) => tenantId !== portalStaff.tenantId)) {
        throw new Error("This booking is not available to your salon staff profile");
      }
      const snapshot = consumeAppointmentDeletionUndo(input.undoToken);
      if (!snapshot) throw new Error("This undo window has expired. The booking can no longer be restored automatically.");
      const appointmentIds = snapshot.appointments.map((row) => Number(row.id)).filter(Number.isFinite);
      const existing = appointmentIds.length > 0
        ? await db.select({ id: appointments.id }).from(appointments).where(inArray(appointments.id, appointmentIds)).limit(1)
        : [];
      if (existing.length > 0) throw new Error("This booking has already been restored.");

      if (snapshot.appointments.length > 0) await db.insert(appointments).values(snapshot.appointments as any);
      if (snapshot.workflowLogs.length > 0) await db.insert(workflowLogs).values(snapshot.workflowLogs as any);
      if (snapshot.groomingReports.length > 0) await db.insert(groomingReports).values(snapshot.groomingReports as any);

      for (const link of snapshot.invoiceLinks) await db.update(invoices).set({ appointmentId: link.appointmentId }).where(eq(invoices.id, link.id));
      for (const link of snapshot.petPhotoLinks) await db.update(petPhotos).set({ appointmentId: link.appointmentId }).where(eq(petPhotos.id, link.id));
      for (const link of snapshot.styleNoteLinks) await db.update(groomStyleNotes).set({ appointmentId: link.appointmentId }).where(eq(groomStyleNotes.id, link.id));
      for (const link of snapshot.smsLogLinks) await db.update(smsLogs).set({ appointmentId: link.appointmentId }).where(eq(smsLogs.id, link.id));

      return { success: true, restored: snapshot.appointments.length };
    }),

  createSessionBills: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      appointmentIds: z.array(z.number()).min(1),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      await requireApprovedStaffTenant(db, ctx.user);

      const appts = await db
        .select({
          id: appointments.id,
          petId: appointments.petId,
          clientId: appointments.clientId,
          membershipId: appointments.membershipId,
          price: appointments.price,
          serviceType: appointments.serviceType,
          scheduledStart: appointments.scheduledStart,
          petName: pets.name,
        })
        .from(appointments)
        .leftJoin(pets, eq(appointments.petId, pets.id))
        .leftJoin(clients, eq(appointments.clientId, clients.id))
        .where(and(
          eq(appointments.tenantId, tenantOf(ctx, input)),
          inArray(appointments.id, input.appointmentIds),
        ));

      const SERVICE_LABELS_SERVER: Record<string, string> = {
        classic_groom: "Classic Groom", styled_groom: "Styled Groom",
        bath_only: "Bath Only", fft: "FFT", nail_trim: "Nail Trim",
        daycare: "Daycare", deshed: "Deshed", other: "Other",
      };

      const created: Array<{ invoiceId: number; invoiceNumber: string; petName: string; total: string }> = [];
      const skipped: Array<{ petName: string; reason: string }> = [];
      for (const appt of appts) {
        // Pressing this button twice used to bill the client twice, and it
        // billed membership grooms that the weekly charge already covers.
        // Same decision as the automatic path on completion, so the two
        // cannot diverge — see shared/appointmentInvoicing.ts.
        const already = await countInvoicesCovering(db, appt.id);
        const addOns = await loadAddOnsForInvoice(db, tenantOf(ctx, input), appt.id);
        // Work the owner agreed to mid-groom. Loaded beside the add-ons
        // and counted in the SAME decision, because this function decides
        // whether an invoice exists at all — a membership dog with no
        // add-ons and an agreed $60 de-matt would otherwise raise nothing
        // and give it away in silence.
        const quoteExtras = await loadApprovedQuoteExtras(db, tenantOf(ctx, input), appt.id);
        const decision = decideAppointmentInvoice({
          price: appt.price,
          membershipId: appt.membershipId,
          existingInvoiceCount: already,
          workflowState: "complete",
          status: "confirmed",
          addOnsTotal: addOnsTotal(addOns),
          approvedExtrasTotal: approvedQuoteExtrasTotal(quoteExtras),
        });
        if (!decision.invoice) { skipped.push({ petName: appt.petName ?? "Pet", reason: decision.reason }); continue; }
        const price = appt.price ? parseFloat(String(appt.price)) : 0;
        const total = price.toFixed(2);
        const petSlug = (appt.petName ?? "PET").toUpperCase().replace(/[^A-Z0-9]/g, "-").slice(0, 8);
        const datePart = new Date(appt.scheduledStart).toLocaleDateString("en-AU", {
          timeZone: "Australia/Brisbane", day: "2-digit", month: "2-digit", year: "2-digit",
        }).replace(/\//g, "");
        const invNum = `GROOM-${petSlug}-${datePart}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
        const serviceLabel = SERVICE_LABELS_SERVER[appt.serviceType] ?? appt.serviceType;
        // Same itemisation as the automatic path, from the same helper, so
        // a bill raised by hand and one raised on completion cannot differ.
        const itemised = buildInvoiceLines({
          petName: appt.petName, serviceLabel, servicePrice: total, addOns,
          membershipCovered: decision.bill === "extras_only",
          approvedExtras: quoteExtras,
        });
        const [result] = await db.insert(invoices).values({
          tenantId: tenantOf(ctx, input),
          clientId: appt.clientId,
          appointmentId: appt.id,
          // See the completion path: an extras invoice must not look like
          // the membership's own unpaid bill.
          membershipId: decision.bill === "extras_only" ? null : appt.membershipId,
          invoiceNumber: invNum,
          subtotal: itemised.subtotal,
          taxAmount: "0",
          total: itemised.subtotal,
          status: "draft",
          dueAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
          notes: `Grooming invoice \u2014 ${appt.petName ?? "Pet"} \u2014 ${new Date(appt.scheduledStart).toLocaleDateString("en-AU", { timeZone: "Australia/Brisbane" })}`,
        });
        const invoiceId = Number((result as any).insertId);
        await db.insert(invoiceLineItems).values(
          itemised.lines.map(line => ({ invoiceId, ...line })),
        );
        // A single-dog invoice gets a link row too, so "has this
        // appointment been billed?" has one place to look whichever
        // path raised it.
        await db.insert(invoiceAppointments).values({
          tenantId: tenantOf(ctx, input), invoiceId, appointmentId: appt.id,
        });
        created.push({ invoiceId, invoiceNumber: invNum, petName: appt.petName ?? "Pet", total: itemised.subtotal });
      }
      return { success: true, created, skipped };
    }),

  /**
   * One invoice for the whole booking.
   *
   * Lauren, 23/10/2026: "how do I invoice a total double dog invoice?"
   * createSessionBills raises one per dog, so a household paying once
   * for Agnes and Shirley got two bills.
   *
   * The line items are the same per-dog ones from the same helper, so a
   * combined bill and two separate ones itemise identically. All this
   * changes is the envelope.
   */
  createCombinedSessionBill: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      appointmentIds: z.array(z.number()).min(1),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      await requireApprovedStaffTenant(db, ctx.user);
      const tenantId = tenantOf(ctx, input);

      const appts = await db
        .select({
          id: appointments.id, petId: appointments.petId, clientId: appointments.clientId,
          membershipId: appointments.membershipId, price: appointments.price,
          serviceType: appointments.serviceType, scheduledStart: appointments.scheduledStart,
          petName: pets.name, clientLastName: clients.lastName,
        })
        .from(appointments)
        .leftJoin(pets, eq(appointments.petId, pets.id))
        .leftJoin(clients, eq(appointments.clientId, clients.id))
        .where(and(eq(appointments.tenantId, tenantId), inArray(appointments.id, input.appointmentIds)))
        .orderBy(asc(appointments.id));
      if (appts.length === 0) throw new Error("No appointments found");

      // One household per invoice. Billing two clients on one bill would
      // put somebody else's dog on a client's paperwork.
      const clientIds = Array.from(new Set(appts.map((a) => a.clientId)));
      if (clientIds.length > 1) throw new Error("These bookings belong to different clients");

      const SERVICE_LABELS_COMBINED: Record<string, string> = {
        classic_groom: "Classic Groom", styled_groom: "Styled Groom",
        bath_only: "Bath Only", fft: "FFT", nail_trim: "Nail Trim",
        daycare: "Daycare", deshed: "Deshed", other: "Other",
      };

      const parts: CombinableAppointment[] = [];
      const skipped: Array<{ petName: string; reason: string }> = [];
      for (const appt of appts) {
        const already = await countInvoicesCovering(db, appt.id);
        const addOns = await loadAddOnsForInvoice(db, tenantId, appt.id);
        // Work the owner agreed to mid-groom. Loaded beside the add-ons
        // and counted in the SAME decision, because this function decides
        // whether an invoice exists at all — a membership dog with no
        // add-ons and an agreed $60 de-matt would otherwise raise nothing
        // and give it away in silence.
        const quoteExtras = await loadApprovedQuoteExtras(db, tenantId, appt.id);
        const decision = decideAppointmentInvoice({
          price: appt.price,
          membershipId: appt.membershipId,
          existingInvoiceCount: already,
          workflowState: "complete",
          status: "confirmed",
          addOnsTotal: addOnsTotal(addOns),
          approvedExtrasTotal: approvedQuoteExtrasTotal(quoteExtras),
        });
        if (!decision.invoice) { skipped.push({ petName: appt.petName ?? "Pet", reason: decision.reason }); continue; }
        const itemised = buildInvoiceLines({
          petName: appt.petName,
          serviceLabel: SERVICE_LABELS_COMBINED[appt.serviceType] ?? appt.serviceType,
          servicePrice: appt.price ? parseFloat(String(appt.price)).toFixed(2) : "0.00",
          addOns,
          membershipCovered: decision.bill === "extras_only",
          approvedExtras: quoteExtras,
        });
        parts.push({
          appointmentId: appt.id, petName: appt.petName,
          lines: itemised.lines, subtotalCents: itemised.subtotalCents,
          membershipCovered: decision.bill === "extras_only",
        });
      }

      const combined = combineInvoice(parts);
      if (!combined) return { success: true, created: null, skipped };

      const first = appts[0];
      const invNum = combinedInvoiceNumber({
        clientLastName: first.clientLastName,
        date: new Date(first.scheduledStart),
        suffix: Date.now().toString(36).slice(-4).toUpperCase(),
      });
      const [result] = await db.insert(invoices).values({
        tenantId, clientId: first.clientId,
        // Left null: the invoice covers several, and invoice_appointments
        // is where that is recorded. Picking one would make the other
        // dogs invisible to anything reading this column.
        appointmentId: null,
        membershipId: null,
        invoiceNumber: invNum,
        subtotal: combined.subtotal, taxAmount: "0", total: combined.subtotal,
        status: "draft",
        dueAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
        notes: `Grooming invoice \u2014 ${combined.who} \u2014 ${new Date(first.scheduledStart).toLocaleDateString("en-AU", { timeZone: "Australia/Brisbane" })}`,
      });
      const invoiceId = Number((result as any).insertId);
      await db.insert(invoiceLineItems).values(combined.lines.map((line) => ({ invoiceId, ...line })));
      await db.insert(invoiceAppointments).values(
        combined.appointmentIds.map((appointmentId) => ({ tenantId, invoiceId, appointmentId })),
      );

      return {
        success: true,
        created: {
          invoiceId, invoiceNumber: invNum, total: combined.subtotal,
          who: combined.who, pets: combined.petNames,
        },
        skipped,
      };
    }),
});

// ─── Workflow Board ───────────────────────────────────────────────────
const workflowRouter = router({
  getTodayBoard: operationalProcedure
    .input(z.object({ tenantId: z.number().default(1) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      const portalStaff = await requireApprovedStaffTenant(db, ctx.user);
      if (portalStaff && portalStaff.tenantId !== tenantOf(ctx, input)) throw new Error("This workflow is not available to your salon staff profile");
      // The salon's day, not the server's. Render runs UTC, so a naive local
      // midnight here put the window at 10:00-10:00 Brisbane: the dashboard
      // listed yesterday's dogs from 10am alongside today's up to 10am, and
      // disagreed with both the calendar and the workflow board, which use the
      // Brisbane day. brisbaneDayRange() is the same boundary getBoard uses.
      const { start: today, endExclusive: tomorrow } = brisbaneDayRange();
      const todayRows = await db
        .select({
          id: appointments.id,
          petId: appointments.petId,
          workflowState: appointments.workflowState,
          scheduledStart: appointments.scheduledStart,
          estimatedPickupAt: appointments.estimatedPickupAt,
          serviceType: appointments.serviceType,
          petName: pets.name,
          petBreed: pets.breed,
          clientFirstName: clients.firstName,
          clientLastName: clients.lastName,
          staffName: staff.name,
          staffColour: staff.colourHex,
          staffId: appointments.staffId,
        })
        .from(appointments, appointmentsByDate)
        .leftJoin(pets, eq(appointments.petId, pets.id))
        .leftJoin(clients, eq(appointments.clientId, clients.id))
        .leftJoin(staff, eq(appointments.staffId, staff.id))
        .where(and(
          eq(appointments.tenantId, tenantOf(ctx, input)),
          gte(appointments.scheduledStart, today),
          lte(appointments.scheduledStart, tomorrow),
        ))
        .orderBy(asc(appointments.scheduledStart));
      // VIP beside member dogs on the dashboard (server/vipMembers.ts).
      const vip = await loadVipMembers(db, tenantOf(ctx, input), { petIds: todayRows.map((r) => r.petId) });
      return todayRows.map((r) => ({ ...r, isVipMember: r.petId !== null && vip.pets.has(r.petId) }));
    }),

  getBoard: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      date: z.string().optional(),
    }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      const portalStaff = await requireApprovedStaffTenant(db, ctx.user);
      if (portalStaff && portalStaff.tenantId !== tenantOf(ctx, input)) throw new Error("This workflow is not available to your salon staff profile");
      const dateStr = input.date || new Date(Date.now() + 10 * 3600000).toISOString().slice(0, 10);
      // One load per salon and day, shared by every screen for up to a minute
      // and dropped the moment anything changes (server/boardWatch.ts). The
      // result depends only on the salon and the day, never on who asks.
      return liveBoard.getCachedBoard(tenantOf(ctx, input), dateStr, async () => {
        // AEST = UTC+10. Midnight AEST = 14:00 UTC previous day.
        const { start: dayStart, end: dayEnd } = workflowBoardDayBounds(dateStr);
        const boardRows = await db
          .select({
            id: appointments.id,
            sessionId: appointments.sessionId,
            scheduledStart: appointments.scheduledStart,
            scheduledEnd: appointments.scheduledEnd,
            workflowState: appointments.workflowState,
            serviceType: appointments.serviceType,
            /* Tells the board to draw "Walk-In: Nail Clip" rather than
               "NAIL", and tells a groomer this one is not part of the
               day's run. */
            isQuick: appointments.isQuick,
            price: appointments.price,
            status: appointments.status,
            notes: appointments.notes,
            cageNumber: appointments.cageNumber,
            tagNumber: appointments.tagNumber,
            bathStaffId: appointments.bathStaffId,
            bathPriority: appointments.bathPriority,
            collectBy: appointments.collectBy,
            // Needed to judge the deadline: how long a dog still takes depends
            // on its size — see shared/collectBy.ts.
            petSizeBand: pets.sizeBand,
            bathQueueOrder: appointments.bathQueueOrder,
            bathGroupId: appointments.bathGroupId,
            dryStaffId: appointments.dryStaffId,
            workflowAddOns: appointments.workflowAddOns,
            checkedInAt: appointments.checkedInAt,
            stageStartedAt: appointments.stageStartedAt,
            bathingStartedAt: appointments.bathingStartedAt,
            bathingCompletedAt: appointments.bathingCompletedAt,
            dryingStartedAt: appointments.dryingStartedAt,
            dryingCompletedAt: appointments.dryingCompletedAt,
            groomingStartedAt: appointments.groomingStartedAt,
            groomingCompletedAt: appointments.groomingCompletedAt,
            readyAt: appointments.readyAt,
            completedAt: appointments.completedAt,
            pickedUpAt: appointments.pickedUpAt,
            staffId: appointments.staffId,
            petId: appointments.petId,
            clientId: appointments.clientId,
            membershipId: appointments.membershipId,
            petName: pets.name,
            petBreed: pets.breed,
            petWeightKg: pets.weightKg,
            petWeight: pets.weight,
            petAlertLevel: pets.alertLevel,
            petWarnings: pets.warnings,
            petFamilyGroupId: pets.familyGroupId,
            petMoeGoPetCodes: pets.moeGoPetCodes,
            /** MoeGo's own tags — "✂5f, #7f, No cologne, SENSITIVE". */
            petMoegoCodeLabels: pets.moegoCodeLabels,
            clientFirstName: clients.firstName,
            clientLastName: clients.lastName,
            // Who to ring about this dog. Null is the client themselves. On
            // the board because the person doing the collecting is what a
            // groomer needs at the point the dog is ready, and it used to
            // live in green marker on the whiteboard.
            contactId: appointments.contactId,
            contactName: clientContacts.name,
            contactPhone: clientContacts.phone,
            contactRelationship: clientContacts.relationship,
            staffName: staff.name,
            staffColour: staff.colourHex,
          })
          .from(appointments, appointmentsByDate)
          .leftJoin(pets, eq(appointments.petId, pets.id))
          .leftJoin(clients, eq(appointments.clientId, clients.id))
          .leftJoin(staff, eq(appointments.staffId, staff.id))
          .leftJoin(clientContacts, and(
            eq(appointments.contactId, clientContacts.id),
            // Belt and braces. updateDetails already refuses a contact that
            // is not on this booking's client, but this join prints a name and
            // a phone number onto the board, and a stray id arriving by any
            // other route — a direct write, an import — must not surface it.
            // The CLIENT matters as much as the tenant: without it another
            // client's contact in the same salon would render here while the
            // pickup dialog, which only offers this client's own contacts,
            // quietly preselected the owner — the board and the text then
            // disagreeing about who is being rung.
            eq(clientContacts.tenantId, appointments.tenantId),
            eq(clientContacts.clientId, appointments.clientId),
          ))
          .where(and(
            eq(appointments.tenantId, tenantOf(ctx, input)),
            gte(appointments.scheduledStart, dayStart),
            lte(appointments.scheduledStart, dayEnd),
            sql`${appointments.status} NOT IN ('cancelled', 'no_show')`,
          ))
          .orderBy(asc(appointments.scheduledStart));

        const familyGroupIds = Array.from(new Set(boardRows.map(row => row.petFamilyGroupId).filter((id): id is number => id !== null)));
        const familyPetNamesByGroup = new Map<number, string[]>();
        if (familyGroupIds.length > 0) {
          const familyPets = await db.select({ familyGroupId: pets.familyGroupId, name: pets.name })
            .from(pets)
            .where(and(eq(pets.tenantId, tenantOf(ctx, input)), inArray(pets.familyGroupId, familyGroupIds)))
            .orderBy(asc(pets.name));
          for (const familyPet of familyPets) {
            if (!familyPet.familyGroupId) continue;
            const names = familyPetNamesByGroup.get(familyPet.familyGroupId) ?? [];
            names.push(familyPet.name);
            familyPetNamesByGroup.set(familyPet.familyGroupId, names);
          }
        }

        const appointmentIds = boardRows.map(row => row.id);
        const latestGroomNoteByAppointment = new Map<number, { note: string; warnings: string | null; alertLevel: string | null }>();
        if (appointmentIds.length > 0) {
          const styleNoteRows = await db
            .select({
              appointmentId: groomStyleNotes.appointmentId,
              note: groomStyleNotes.note,
              warnings: groomStyleNotes.warnings,
              alertLevel: groomStyleNotes.alertLevel,
              createdAt: groomStyleNotes.createdAt,
            })
            .from(groomStyleNotes)
            .where(inArray(groomStyleNotes.appointmentId, appointmentIds))
            .orderBy(asc(groomStyleNotes.createdAt));
          // Rows are ordered oldest-first, so the last write per appointmentId
          // (via Map overwrite) ends up being the most recent style note.
          for (const noteRow of styleNoteRows) {
            if (noteRow.appointmentId === null) continue;
            latestGroomNoteByAppointment.set(noteRow.appointmentId, {
              note: noteRow.note,
              warnings: noteRow.warnings,
              alertLevel: noteRow.alertLevel,
            });
          }
        }

        /**
         * The extras booked on each dog, so a groomer can see at a glance
         * what else needs doing.
         *
         * Lauren, 22/10/2026: "need to show any add-ons on the workflow so
         * groomers can see what else needs to be done at a glance."
         *
         * The board already had a line for this, bound to
         * `appointments.workflow_add_ons` — a free-text field that is
         * empty on all 15,659 rows and that nothing writes. The real
         * extras live in `appointment_add_ons`, which the board had never
         * queried, so Teeth Ultra Clean and Anal Glands were invisible to
         * the person who has to do them.
         */
        const addOnsByAppointment = new Map<number, Array<{ id: number; name: string; quantity: number; completedAt: Date | null }>>();
        if (appointmentIds.length > 0) {
          const addOnRows = await db
            .select({
              appointmentId: appointmentAddOns.appointmentId,
              // The board needs the id to tick it off, and completedAt to
              // show whether it has been. Lauren, 27/10/2026.
              id: appointmentAddOns.id,
              name: appointmentAddOns.name,
              quantity: appointmentAddOns.quantity,
              completedAt: appointmentAddOns.completedAt,
            })
            .from(appointmentAddOns)
            .where(and(
              eq(appointmentAddOns.tenantId, tenantOf(ctx, input)),
              inArray(appointmentAddOns.appointmentId, appointmentIds),
            ))
            .orderBy(asc(appointmentAddOns.id));
          for (const addOn of addOnRows) {
            const list = addOnsByAppointment.get(addOn.appointmentId) ?? [];
            list.push({ id: addOn.id, name: addOn.name, quantity: addOn.quantity, completedAt: addOn.completedAt });
            addOnsByAppointment.set(addOn.appointmentId, list);
          }
        }

        /**
         * When the owner was told their dog is ready.
         *
         * Lauren, 03/11/2026: "tracking down if the customers has been texted
         * or not. Can't tell from the workflow".
         *
         * The fact was already recorded — `smsLogs` is written on every pickup
         * send — but the only place it surfaced was inside the pickup dialog,
         * one dog at a time. From the board she had to open each ready dog to
         * find out, which is the search she is describing.
         *
         * A failed send is deliberately NOT a send: the row exists, but nobody
         * was told, and showing it as texted is the one way this could be
         * worse than showing nothing. Same filter the pickup dialog already
         * uses for `alreadyTexted`.
         *
         * Reduced in JS rather than with MAX()/GROUP BY, matching
         * `petCodes.list` — TiDB runs ONLY_FULL_GROUP_BY and the grouping trap
         * in CLAUDE.md §6 is not worth risking for a set this small. Measured
         * 03/11/2026: `sms_logs` holds 574 rows in total and has no index on
         * `appointment_id`, so the scan is free today. Worth an index if it
         * ever reaches the tens of thousands.
         */
        const pickupTextByAppointment = new Map<number, Date>();
        if (appointmentIds.length > 0) {
          const pickupLogs = await db
            .select({ appointmentId: smsLogs.appointmentId, sentAt: smsLogs.sentAt })
            .from(smsLogs)
            .where(and(
              eq(smsLogs.tenantId, tenantOf(ctx, input)),
              inArray(smsLogs.appointmentId, appointmentIds),
              eq(smsLogs.type, "ready_pickup"),
              eq(smsLogs.direction, "outbound"),
              ne(smsLogs.status, "failed"),
            ));
          for (const log of pickupLogs) {
            if (log.appointmentId === null || !log.sentAt) continue;
            const seen = pickupTextByAppointment.get(log.appointmentId);
            // The LAST one, because a second text is a re-send and that is the
            // time staff would be asked about.
            if (!seen || log.sentAt > seen) pickupTextByAppointment.set(log.appointmentId, log.sentAt);
          }
        }

        const petIdsOnBoard = Array.from(new Set(boardRows.map(row => row.petId).filter((id): id is number => id !== null)));
        // A plan covers its primary dog AND every dog assigned to it. Reading
        // memberships.pet_id alone left the second dog on an "x2" plan without
        // a badge — Lauren, 28/10/2026. See shared/vipPetIds.ts.
        let vipPetIdSet = new Set<number>();
        if (petIdsOnBoard.length > 0) {
          const [primaries, covered] = await Promise.all([
            db.select({ petId: memberships.petId }).from(memberships)
              .where(and(eq(memberships.tenantId, tenantOf(ctx, input)), eq(memberships.status, "active"), inArray(memberships.petId, petIdsOnBoard))),
            db.select({ petId: membershipPets.petId }).from(membershipPets)
              .innerJoin(memberships, eq(memberships.id, membershipPets.membershipId))
              .where(and(eq(membershipPets.tenantId, tenantOf(ctx, input)), eq(memberships.status, "active"), inArray(membershipPets.petId, petIdsOnBoard))),
          ]);
          vipPetIdSet = vipPetIds({
            primaryPetIds: primaries.map(m => m.petId),
            coveredPetIds: covered.map(m => m.petId),
          });
        }

        return boardRows.map(row => ({
          ...row,
          familyPetNames: row.petFamilyGroupId ? familyPetNamesByGroup.get(row.petFamilyGroupId) ?? [row.petName] : [],
          petAlertLevel: normalizePetAlertLevel(row.petAlertLevel),
          groomStyleNote: latestGroomNoteByAppointment.get(row.id)?.note ?? null,
          groomStyleWarnings: latestGroomNoteByAppointment.get(row.id)?.warnings ?? null,
          isVipMember: row.petId ? vipPetIdSet.has(row.petId) : false,
          addOns: addOnsByAppointment.get(row.id) ?? [],
          pickupTextSentAt: pickupTextByAppointment.get(row.id) ?? null,
        }));
      });
    }),

  // A fingerprint of the board's day, asked for every few seconds so each
  // screen reloads getBoard only when something changed. Reads the day's few
  // rows through idx_appt_tenant_date; see shared/workflowBoardVersion.ts for
  // why (TiDB spending limit, 23/11/2026). Same access rule as getBoard.
  getBoardVersion: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      date: z.string().optional(),
    }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return "0:0";
      const portalStaff = await requireApprovedStaffTenant(db, ctx.user);
      if (portalStaff && portalStaff.tenantId !== tenantOf(ctx, input)) throw new Error("This workflow is not available to your salon staff profile");
      const dateStr = input.date || new Date(Date.now() + 10 * 3600000).toISOString().slice(0, 10);
      return loadBoardVersion(tenantOf(ctx, input), dateStr);
    }),

  updateStage: operationalProcedure
    .input(z.object({
      appointmentId: z.number(),
      workflowState: z.enum(["scheduled", "checked_in", "waiting_for_bath", "bathing", "waiting_for_dry", "drying", "waiting_for_groom", "grooming", "ready", "complete", "cancelled", "no_show"]).optional(),
      cageNumber: z.number().nullable().optional(),
      tagNumber: z.number().nullable().optional(),
      bathStaffId: z.number().nullable().optional(),
      dryStaffId: z.number().nullable().optional(),
      staffId: z.number().nullable().optional(),
      workflowAddOns: z.string().nullable().optional(),
      checkedInAt: z.number().nullable().optional(),
      completedAt: z.number().nullable().optional(),
      pickedUpAt: z.number().nullable().optional(),
      notes: z.string().nullable().optional(),
      /**
       * Also check in the rest of this dog's party.
       *
       * Andy, 27/10/2026: "Perhaps a button that pops up to say 'would
       * you like to check in all dogs related to this family?'" — so the
       * cascade is asked for, never assumed. The screen prompts and
       * sends this; nothing happens to a linked dog otherwise.
       */
      alsoCheckInLinked: z.boolean().default(false),
      /**
       * The stage the pressing screen was showing for this dog. Lets the
       * server refuse a press made on a screen that is behind. Optional
       * so a tab loaded before this shipped keeps working. See
       * shared/stagePressGuard.ts.
       */
      expectedFromState: z.string().max(40).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error('DB unavailable');
      const { appointmentId, alsoCheckInLinked, expectedFromState, ...sentFields } = input;
      let fields = sentFields;
      /** Set when this is a repeat of a stage press that already landed. */
      let repeatedStage: typeof sentFields.workflowState;
      const [currentAppointment] = await db.select().from(appointments).where(eq(appointments.id, appointmentId)).limit(1);
      if (!currentAppointment) throw new Error("Appointment not found");
      await requireApprovedStaffAppointmentAccess(db, ctx.user, appointmentId);
      if (fields.workflowState !== undefined) {
        const verdict = judgeStagePress({
          expectedFromState,
          currentState: String(currentAppointment.workflowState),
          targetState: fields.workflowState,
        });
        if (verdict === "stale") {
          throw new TRPCError({ code: "CONFLICT", message: STALE_STAGE_PRESS_MESSAGE });
        }
        // A repeat of a press that already landed. The STAGE is not written
        // again: that would restamp its start time and log a move that did
        // not happen. Everything else the press carried still is — the OUT
        // dialog's pickedUpAt, a cage number — and so is the party cascade
        // below, because "check in all" pressed on a dog somebody else has
        // just checked in must still bring the rest of the party in.
        if (verdict === "already_there") {
          repeatedStage = fields.workflowState;
          // The stage's own timestamps are part of the stage write: a repeat
          // must not move the time the dog was checked in or went home.
          fields = { ...sentFields, workflowState: undefined, checkedInAt: undefined, completedAt: undefined };
        }
      }
      const updateData: Record<string, unknown> = {};
      let workflowChangedAtMs: number | null = null;
      if (fields.workflowState !== undefined) {
        const now = Date.now();
        workflowChangedAtMs = now;
        updateData.workflowState = fields.workflowState;
        if (fields.workflowState === "cancelled" || fields.workflowState === "no_show") {
          updateData.status = fields.workflowState;
        } else if (currentAppointment.status === "cancelled" || currentAppointment.status === "no_show") {
          updateData.status = "confirmed";
        }
        Object.assign(updateData, deriveWorkflowTimingUpdate(currentAppointment as WorkflowState extends never ? never : any, fields.workflowState as WorkflowState, now));
      }
      if (fields.cageNumber !== undefined) updateData.cageNumber = fields.cageNumber;
      if (fields.tagNumber !== undefined) updateData.tagNumber = fields.tagNumber;
      if (fields.bathStaffId !== undefined) updateData.bathStaffId = fields.bathStaffId;
      if (fields.dryStaffId !== undefined) updateData.dryStaffId = fields.dryStaffId;
      if (fields.staffId !== undefined) updateData.staffId = fields.staffId;
      if (fields.workflowAddOns !== undefined) updateData.workflowAddOns = fields.workflowAddOns;
      if (fields.checkedInAt !== undefined) updateData.checkedInAt = fields.checkedInAt;
      if (fields.completedAt !== undefined) updateData.completedAt = fields.completedAt;
      if (fields.pickedUpAt !== undefined) updateData.pickedUpAt = fields.pickedUpAt;
      if (fields.notes !== undefined) updateData.notes = fields.notes;
      if (Object.keys(updateData).length === 0) {
        // A repeat stage press that carried nothing else has nothing to
        // write for THIS dog, and that is fine: it still falls through to
        // the party cascade below. Anything else with nothing to write is
        // a caller's mistake, as before.
        if (repeatedStage === undefined) throw new TRPCError({ code: "BAD_REQUEST", message: "Choose a workflow detail to update." });
      } else {
        await db.update(appointments).set(updateData).where(eq(appointments.id, appointmentId));
      }

      /*
       * The board can cancel too, and this path sent nothing.
       *
       * "A cancellation always texts the client" was true only of the
       * Calendar's controls — the stage dropdown on the workflow board
       * offers Cancelled and comes through here, which a review that
       * traced the callers found. Two ways to cancel, one of which
       * tells the client, is worse than either rule applied honestly.
       *
       * Same edge test as calendar.updateWorkflowState, and the claim
       * is released the same way on the way back out, or a dog
       * cancelled from the board and reinstated there would never be
       * able to tell the client about a second cancellation.
       */
      if (fields.workflowState === "cancelled" && currentAppointment.workflowState !== "cancelled") {
        await sendCancellationNotice(db, appointmentId);
      }
      if (fields.workflowState !== undefined && fields.workflowState !== "cancelled"
          && currentAppointment.workflowState === "cancelled") {
        await clearCancellationClaim(db, appointmentId);
      }

      // Marking one dog from a joined/family booking as OUT (picked up) means
      // the whole party has gone \u2014 staff shouldn't have to click each dog
      // individually. The party is the shared booking session, else the
      // same pet-family at the same scheduled time. A shared bath group is
      // NOT a party (partyKeyOf, shared/linkedWorkflowCascade.ts).
      let linkedCompleteIds: number[] = [];
      /**
       * Only check-in and completion ever move a linked dog, and they do
       * it on different terms.
       *
       * Andy, 27/10/2026: "it's only the check-in that should check in
       * all dogs in that family. No other stages in the grooming cycle
       * should have that feature. They need to be bathed, dryed etc
       * separately." So bath, dry and groom never cascade — two dogs
       * share a car, not a bath.
       *
       * Check-in cascades only when the screen asked and the user said
       * yes. Completion keeps the automatic behaviour it has always had:
       * one dog of a party being collected means the party has gone.
       */
      const cascadeFrom = fields.workflowState ?? repeatedStage;
      const cascadeStage =
        cascadeFrom === "complete" ? "complete" as const
        : cascadeFrom === "checked_in" && alsoCheckInLinked ? "checked_in" as const
        : null;
      if (cascadeStage !== null) {
        const [linkKeys] = await db.select({
          sessionId: appointments.sessionId,
          scheduledStart: appointments.scheduledStart,
          petFamilyGroupId: pets.familyGroupId,
        }).from(appointments).leftJoin(pets, eq(appointments.petId, pets.id))
          .where(eq(appointments.id, appointmentId)).limit(1);
        if (linkKeys) {
          let linkedRows: { id: number }[] = [];
          // Session, else family at the same time. A shared bath group is
          // not a party: see partyKeyOf in shared/linkedWorkflowCascade.ts.
          const party = partyKeyOf(linkKeys);
          if (party?.kind === "session") {
            linkedRows = await db.select({ id: appointments.id }).from(appointments).where(and(
              eq(appointments.tenantId, currentAppointment.tenantId),
              eq(appointments.sessionId, party.sessionId),
              sql`${appointments.status} NOT IN ('cancelled', 'no_show')`,
              cascadeFilter(cascadeStage),
            ));
          } else if (party?.kind === "family") {
            linkedRows = await db.select({ id: appointments.id }).from(appointments)
              .leftJoin(pets, eq(appointments.petId, pets.id))
              .where(and(
                eq(appointments.tenantId, currentAppointment.tenantId),
                eq(pets.familyGroupId, Number(party.familyGroupId)),
                eq(appointments.scheduledStart, linkKeys.scheduledStart),
                sql`${appointments.status} NOT IN ('cancelled', 'no_show')`,
                cascadeFilter(cascadeStage),
              ));
          }
          linkedCompleteIds = linkedRows.map(r => r.id).filter(id => id !== appointmentId);
        }
        if (linkedCompleteIds.length > 0) {
          const at = Date.now();
          await db.update(appointments).set({
            workflowState: cascadeStage,
            // The stage's own timestamp, not completedAt for both — a
            // check-in that stamped completedAt would mark the dog
            // finished before it had been bathed.
            ...(cascadeStage === "complete"
              ? { completedAt: at, actualEnd: new Date(at) }
              : { checkedInAt: at, actualStart: new Date(at) }),
            status: currentAppointment.status === "cancelled" || currentAppointment.status === "no_show" ? undefined : "confirmed",
          }).where(and(eq(appointments.tenantId, currentAppointment.tenantId), inArray(appointments.id, linkedCompleteIds)));

          // The audit trail the Pet Tracker and the timing analytics read.
          // Without these the linked dogs change stage with no record of
          // who or why.
          for (const id of linkedCompleteIds) {
            await db.insert(workflowLogs).values({
              appointmentId: id,
              fromState: null,
              toState: cascadeStage,
              changedByStaffId: null,
              notes: `Moved with the rest of the booking when another dog was ${cascadeStage === "complete" ? "picked up" : "checked in"}`,
              changedAtMs: at,
            }).catch(() => {});
          }
        }
      }
      /*
       * Prepaid plans draw one groom's worth of store credit when the dog
       * goes home (Andy, 04/12/2026; shared/prepaidMembership.ts). This
       * dog and every dog the cascade just completed with it. A repeat
       * press is included on purpose: the draw-down is idempotent per
       * appointment, so a dog already drawn takes nothing, and one whose
       * first press failed half way gets its draw now. Never throws.
       */
      if (cascadeFrom === "complete") {
        await drawDownPrepaidGrooms(db, [appointmentId, ...linkedCompleteIds]);
      }
      if (fields.workflowState !== undefined && workflowChangedAtMs !== null) {
        const [portalStaff] = await db.select({ id: staff.id, tenantId: staff.tenantId }).from(staff)
          .where(and(eq(staff.userId, ctx.user.id), eq(staff.tenantId, currentAppointment.tenantId))).limit(1);
        await db.insert(workflowLogs).values({
          appointmentId,
          fromState: currentAppointment.workflowState,
          toState: fields.workflowState,
          changedByStaffId: portalStaff?.id ?? null,
          changedAtMs: workflowChangedAtMs,
          changedAt: new Date(workflowChangedAtMs),
          notes: `Workflow changed from ${currentAppointment.workflowState} to ${fields.workflowState}`,
        });
        if (portalStaff) {
          // The activity feed used to read "Appointment 150029 moved to
          // bathing". An internal id is unusable when someone is trying to
          // work out what happened to a particular dog, so name the dog and
          // the day instead - "Cleo - 30 Sep moved to bathing".
          const [petRow] = currentAppointment.petId
            ? await db.select({ name: pets.name }).from(pets).where(eq(pets.id, currentAppointment.petId)).limit(1)
            : [undefined];
          const day = currentAppointment.scheduledStart
            ? new Date(currentAppointment.scheduledStart).toLocaleDateString("en-AU", {
                timeZone: "Australia/Brisbane", day: "numeric", month: "short",
              })
            : null;
          const subject = petRow?.name
            ? `${petRow.name}${day ? ` - ${day}` : ""}`
            : `Appointment ${appointmentId}`;
          await recordStaffAccessEvent(db, {
            tenantId: portalStaff.tenantId,
            staffId: portalStaff.id,
            actorUserId: ctx.user.id,
            eventType: "workflow_updated",
            appointmentId,
            workflowFromState: currentAppointment.workflowState,
            workflowToState: fields.workflowState,
            note: `${subject} moved to ${fields.workflowState}`,
          });
        }
        if (linkedCompleteIds.length > 0) {
          for (const linkedId of linkedCompleteIds) {
            await db.insert(workflowLogs).values({
              appointmentId: linkedId,
              fromState: currentAppointment.workflowState,
              toState: "complete",
              changedByStaffId: portalStaff?.id ?? null,
              changedAtMs: workflowChangedAtMs,
              changedAt: new Date(workflowChangedAtMs),
              notes: `Auto-completed alongside appointment ${appointmentId} (joined booking)`,
            });
          }
        }
      }
      return { success: true, linkedCompleted: linkedCompleteIds.length };
    }),

  /**
   * When this dog has to be gone by.
   *
   * operationalProcedure: whoever is on the floor takes the call that says
   * "she needs to be home by twelve", and it is no use if only an owner can
   * record it.
   */
  setCollectBy: operationalProcedure
    .input(z.object({
      appointmentId: z.number(),
      /** Brisbane wall-clock time, "12:00", or null to clear it. */
      time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      await requireApprovedStaffAppointmentAccess(db, ctx.user, input.appointmentId);
      const [appointment] = await db.select({
        id: appointments.id, scheduledStart: appointments.scheduledStart,
      }).from(appointments).where(eq(appointments.id, input.appointmentId)).limit(1);
      if (!appointment) throw new Error("Appointment not found");

      // The deadline is on the day of the appointment, in Brisbane. The
      // salon says "by twelve", never "by 2026-10-08T02:00Z".
      const collectBy = collectByInstant(brisbaneDay(appointment.scheduledStart), input.time);

      await db.update(appointments).set({ collectBy }).where(eq(appointments.id, appointment.id));
      return { success: true, collectBy };
    }),

  setBathPriority: operationalProcedure
    .input(z.object({
      appointmentId: z.number(),
      bathPriority: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]).nullable(),
      applyToLinkedDogs: z.boolean().default(true),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const [appointment] = await db.select({
        id: appointments.id,
        tenantId: appointments.tenantId,
        sessionId: appointments.sessionId,
        scheduledStart: appointments.scheduledStart,
        workflowState: appointments.workflowState,
        status: appointments.status,
        petFamilyGroupId: pets.familyGroupId,
        bathGroupId: appointments.bathGroupId,
      }).from(appointments).leftJoin(pets, eq(appointments.petId, pets.id))
        .where(eq(appointments.id, input.appointmentId)).limit(1);
      if (!appointment) throw new Error("Appointment not found");
      const portalStaff = await requireApprovedStaffAppointmentAccess(db, ctx.user, input.appointmentId);
      if (!canChangeBathOrder(portalStaff?.role)) throw new TRPCError({ code: "FORBIDDEN", message: BATH_ORDER_LOCKED_MESSAGE });
      if (!isBathPriorityMutable(appointment.workflowState) || appointment.status === "cancelled" || appointment.status === "no_show") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Bath priority cannot be changed after a terminal workflow outcome." });
      }

      let targetIds = [appointment.id];
      if (input.applyToLinkedDogs && appointment.bathGroupId?.trim()) {
        const linkedRows = await db.select({ id: appointments.id }).from(appointments).where(and(
          eq(appointments.tenantId, appointment.tenantId),
          eq(appointments.bathGroupId, appointment.bathGroupId),
          sql`${appointments.status} NOT IN ('cancelled', 'no_show')`,
          sql`${appointments.workflowState} <> 'complete'`,
        ));
        targetIds = linkedRows.map((row: { id: number }) => row.id);
      } else if (input.applyToLinkedDogs && appointment.sessionId?.trim()) {
        const linkedRows = await db.select({ id: appointments.id }).from(appointments).where(and(
          eq(appointments.tenantId, appointment.tenantId),
          eq(appointments.sessionId, appointment.sessionId),
          /* A dog with a bath group of its own has been deliberately
             coordinated elsewhere; a session-wide change must not reach
             across and undo that. See bathPriorityChangeReaches. */
          sql`(${appointments.bathGroupId} IS NULL OR TRIM(${appointments.bathGroupId}) = '')`,
          sql`${appointments.status} NOT IN ('cancelled', 'no_show')`,
          sql`${appointments.workflowState} <> 'complete'`,
        ));
        targetIds = Array.from(new Set([appointment.id, ...linkedRows.map((row: { id: number }) => row.id)]));
      } else if (input.applyToLinkedDogs && appointment.petFamilyGroupId) {
        const linkedRows = await db.select({ id: appointments.id }).from(appointments)
          .leftJoin(pets, eq(appointments.petId, pets.id))
          .where(and(
            eq(appointments.tenantId, appointment.tenantId),
            eq(pets.familyGroupId, appointment.petFamilyGroupId),
            eq(appointments.scheduledStart, appointment.scheduledStart),
            /* Lauren, 30/10/2026: Bear and Abby grouped to bath
               together, then Ollie numbered. Ollie's change runs on the
               family rule and used to pull his sister Abby back out of
               the group she had just been put in. */
            sql`(${appointments.bathGroupId} IS NULL OR TRIM(${appointments.bathGroupId}) = '')`,
            sql`${appointments.status} NOT IN ('cancelled', 'no_show')`,
            sql`${appointments.workflowState} <> 'complete'`,
          ));
        targetIds = Array.from(new Set([appointment.id, ...linkedRows.map((row: { id: number }) => row.id)]));
      }
      targetIds = Array.from(new Set(targetIds));
      await db.update(appointments).set({ bathPriority: input.bathPriority, bathQueueOrder: null }).where(and(
        eq(appointments.tenantId, appointment.tenantId),
        inArray(appointments.id, targetIds),
      ));

      if (portalStaff) {
        await recordStaffAccessEvent(db, {
          tenantId: portalStaff.tenantId,
          staffId: portalStaff.id,
          actorUserId: ctx.user.id,
          eventType: "bath_priority_updated",
          appointmentId: appointment.id,
          note: input.bathPriority
            ? `Bath priority ${input.bathPriority} set for ${targetIds.length} active linked booking${targetIds.length === 1 ? "" : "s"}`
            : `Bath priority cleared for ${targetIds.length} active linked booking${targetIds.length === 1 ? "" : "s"}`,
        });
      }
      return { success: true, updated: targetIds.length };
    }),

  setBathGroup: operationalProcedure
    .input(z.object({
      appointmentId: z.number(),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      linkedAppointmentIds: z.array(z.number()).max(12),
      bathPriority: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]).nullable().optional(),
      /**
       * Give this ONE dog a bath group of its own, so it leaves the
       * automatic same-time family cohort and can be numbered alone.
       *
       * Without it a single-dog call means "remove coordination", which
       * drops the dog straight back into the family cohort — which is
       * exactly what Lauren could not get out of on 30/10/2026.
       */
      separate: z.boolean().default(false),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const [anchor] = await db.select({
        id: appointments.id,
        tenantId: appointments.tenantId,
        workflowState: appointments.workflowState,
        status: appointments.status,
        bathPriority: appointments.bathPriority,
        bathGroupId: appointments.bathGroupId,
      }).from(appointments).where(eq(appointments.id, input.appointmentId)).limit(1);
      if (!anchor) throw new Error("Appointment not found");
      const portalStaff = await requireApprovedStaffAppointmentAccess(db, ctx.user, anchor.id);
      if (!canChangeBathOrder(portalStaff?.role)) throw new TRPCError({ code: "FORBIDDEN", message: BATH_ORDER_LOCKED_MESSAGE });
      if (!isBathPriorityMutable(anchor.workflowState) || anchor.status === "cancelled" || anchor.status === "no_show") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Bath groups cannot be changed after a terminal workflow outcome." });
      }

      const [year, month, day] = input.date.split("-").map(Number);
      const dayStart = new Date(Date.UTC(year!, month! - 1, day! - 1, 14, 0, 0, 0));
      const dayEnd = new Date(Date.UTC(year!, month! - 1, day!, 13, 59, 59, 999));
      const targetIds = Array.from(new Set([anchor.id, ...input.linkedAppointmentIds]));
      const targetRows = await db.select({
        id: appointments.id,
        workflowState: appointments.workflowState,
        status: appointments.status,
        bathPriority: appointments.bathPriority,
        bathGroupId: appointments.bathGroupId,
      }).from(appointments).where(and(
        eq(appointments.tenantId, anchor.tenantId),
        inArray(appointments.id, targetIds),
        gte(appointments.scheduledStart, dayStart),
        lte(appointments.scheduledStart, dayEnd),
      ));
      if (targetRows.length !== targetIds.length || targetRows.some((row: any) => !isBathPriorityMutable(row.workflowState) || row.status === "cancelled" || row.status === "no_show")) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Only active appointments in your salon can be coordinated for bathing." });
      }

      const previousGroupIds = Array.from(new Set(targetRows.map((row: any) => row.bathGroupId).filter((groupId: string | null): groupId is string => Boolean(groupId))));
      if (previousGroupIds.length > 0) {
        await db.update(appointments).set({ bathGroupId: null }).where(and(
          eq(appointments.tenantId, anchor.tenantId),
          inArray(appointments.bathGroupId, previousGroupIds),
        ));
      }

      const groupId = targetIds.length > 1 || (input.separate && targetIds.length === 1)
        ? `bath-${nanoid(12)}`
        : null;
      const inheritedPriority = input.bathPriority !== undefined
        ? input.bathPriority
        : anchor.bathPriority ?? targetRows.find((row: any) => row.bathPriority !== null)?.bathPriority ?? null;
      await db.update(appointments).set({
        bathGroupId: groupId,
        bathPriority: inheritedPriority,
        bathQueueOrder: null,
      }).where(and(eq(appointments.tenantId, anchor.tenantId), inArray(appointments.id, targetIds)));

      if (portalStaff) {
        await recordStaffAccessEvent(db, {
          tenantId: portalStaff.tenantId,
          staffId: portalStaff.id,
          actorUserId: ctx.user.id,
          eventType: "bath_priority_updated",
          appointmentId: anchor.id,
          note: groupId
            ? `${targetIds.length} dogs coordinated for bathing${inheritedPriority ? ` at priority ${inheritedPriority}` : ""}`
            : "Bath coordination removed",
        });
      }
      return { success: true, groupId, updated: targetIds.length, bathPriority: inheritedPriority };
    }),

  reorderBathQueue: operationalProcedure
    .input(z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      orderedQueueRepresentativeIds: z.array(z.number()).min(1).max(100),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const firstAppointmentId = input.orderedQueueRepresentativeIds[0]!;
      const [firstAppointment] = await db.select({ id: appointments.id, tenantId: appointments.tenantId }).from(appointments).where(eq(appointments.id, firstAppointmentId)).limit(1);
      if (!firstAppointment) throw new Error("Appointment not found");
      const portalStaff = await requireApprovedStaffAppointmentAccess(db, ctx.user, firstAppointmentId);
      if (!canChangeBathOrder(portalStaff?.role)) throw new TRPCError({ code: "FORBIDDEN", message: BATH_ORDER_LOCKED_MESSAGE });
      const [year, month, day] = input.date.split("-").map(Number);
      const dayStart = new Date(Date.UTC(year!, month! - 1, day! - 1, 14, 0, 0, 0));
      const dayEnd = new Date(Date.UTC(year!, month! - 1, day!, 13, 59, 59, 999));
      const queueRows = await db.select({
        id: appointments.id,
        bathPriority: appointments.bathPriority,
        bathQueueOrder: appointments.bathQueueOrder,
        bathGroupId: appointments.bathGroupId,
        petName: pets.name,
        scheduledStart: appointments.scheduledStart,
        sessionId: appointments.sessionId,
        petFamilyGroupId: pets.familyGroupId,
        workflowState: appointments.workflowState,
      }).from(appointments).leftJoin(pets, eq(appointments.petId, pets.id)).where(and(
        eq(appointments.tenantId, firstAppointment.tenantId),
        gte(appointments.scheduledStart, dayStart),
        lte(appointments.scheduledStart, dayEnd),
        sql`${appointments.status} NOT IN ('cancelled', 'no_show')`,
        sql`${appointments.workflowState} <> 'complete'`,
      ));
      const queue = buildBathPriorityQueue(queueRows);
      const expectedRepresentativeIds = queue.map(item => item.rows[0]!.id);
      const suppliedIds = input.orderedQueueRepresentativeIds;
      if (suppliedIds.length !== expectedRepresentativeIds.length || new Set(suppliedIds).size !== suppliedIds.length || expectedRepresentativeIds.some(id => !suppliedIds.includes(id))) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "The bath queue has changed. Refresh and try reordering again." });
      }

      for (let index = 0; index < suppliedIds.length; index += 1) {
        const representativeId = suppliedIds[index]!;
        const queueItem = queue.find(item => item.rows[0]!.id === representativeId)!;
        await db.update(appointments).set({
          bathPriority: Math.min(index + 1, 5),
          bathQueueOrder: index + 1,
        }).where(and(eq(appointments.tenantId, firstAppointment.tenantId), inArray(appointments.id, queueItem.rows.map(row => row.id))));
      }
      if (portalStaff) {
        await recordStaffAccessEvent(db, {
          tenantId: portalStaff.tenantId,
          staffId: portalStaff.id,
          actorUserId: ctx.user.id,
          eventType: "bath_priority_updated",
          appointmentId: firstAppointmentId,
          note: `Bath queue reordered across ${suppliedIds.length} queue group${suppliedIds.length === 1 ? "" : "s"}`,
        });
      }
      return { success: true };
    }),

  getStaff: operationalProcedure
    .input(z.object({ tenantId: z.number().default(1) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      const portalStaff = await requireApprovedStaffTenant(db, ctx.user);
      if (portalStaff && portalStaff.tenantId !== tenantOf(ctx, input)) throw new Error("This staff directory is not available to your salon staff profile");
      // Rostered only, and `rostered` is returned so the board does not have
      // to infer who takes dogs from their job title. Andy and Christie are
      // managers who administer the system and never groom; without this
      // they appear in the groomer picker on every row.
      return db.select({
        id: staff.id, name: staff.name, role: staff.role,
        rostered: staff.rostered,
        colourHex: staff.colourHex, photoUrl: staff.onlineProfilePhotoUrl,
      })
        .from(staff)
        .where(and(
          eq(staff.tenantId, tenantOf(ctx, input)),
          eq(staff.isActive, true),
          eq(staff.rostered, true),
        ))
        .orderBy(asc(staff.name));
    }),
});

// ─── Pet Tracker (public) ─────────────────────────────────────────────────────
const trackerRouter = router({
  getByToken: publicProcedure
    .input(z.object({ token: z.string() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return null;
      const [row] = await db
        .select({
          id: appointments.id,
          workflowState: appointments.workflowState,
          scheduledStart: appointments.scheduledStart,
          estimatedPickupAt: appointments.estimatedPickupAt,
          // For the 45-minute countdown once grooming starts (ticket 0115).
          groomingStartedAt: appointments.groomingStartedAt,
          stageStartedAt: appointments.stageStartedAt,
          serviceType: appointments.serviceType,
          petName: pets.name,
          petBreed: pets.breed,
          clientFirstName: clients.firstName,
          staffName: staff.name,
          tenantName: tenants.name,
          tenantPhone: tenants.phone,
        })
        .from(appointments)
        .leftJoin(pets, eq(appointments.petId, pets.id))
        .leftJoin(clients, eq(appointments.clientId, clients.id))
        .leftJoin(staff, eq(appointments.staffId, staff.id))
        .leftJoin(tenants, eq(appointments.tenantId, tenants.id))
        .where(eq(appointments.trackerToken, input.token))
        .limit(1);
      return row ?? null;
    }),

  getSiblings: protectedProcedure
    .input(z.object({
      appointmentId: z.number(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return [];
      // Get the base appointment
      const [base] = await db
        .select({
          clientId: appointments.clientId,
          scheduledStart: appointments.scheduledStart,
          scheduledEnd: appointments.scheduledEnd,
        })
        .from(appointments)
        .where(eq(appointments.id, input.appointmentId))
        .limit(1);
      if (!base) return [];
      // Find all appointments for same client that overlap (within 30 min of start)
      const windowMs = 30 * 60 * 1000;
      const windowStart = new Date(base.scheduledStart.getTime() - windowMs);
      const windowEnd = new Date(base.scheduledStart.getTime() + windowMs);
      const siblings = await db
        .select({
          id: appointments.id,
          scheduledStart: appointments.scheduledStart,
          scheduledEnd: appointments.scheduledEnd,
          serviceType: appointments.serviceType,
          workflowState: appointments.workflowState,
          price: appointments.price,
          notes: appointments.notes,
          staffId: appointments.staffId,
          petId: appointments.petId,
          petName: pets.name,
          petBreed: pets.breed,
          petGender: pets.gender,
          petWeightKg: pets.weightKg,
          staffName: staff.name,
        })
        .from(appointments)
        .leftJoin(pets, eq(appointments.petId, pets.id))
        .leftJoin(staff, eq(appointments.staffId, staff.id))
        .where(and(
          eq(appointments.clientId, base.clientId),
          sql`${appointments.scheduledStart} BETWEEN ${windowStart} AND ${windowEnd}`,
          sql`${appointments.id} != ${input.appointmentId}`,
        ))
        .orderBy(asc(appointments.scheduledStart));
      return siblings;
    }),
});

// ─── Workflow timing review configuration and alerts ─────────────────────────
const timingReviewThresholdInput = z.object({
  tenantId: z.number().default(1),
  scope: z.enum(["default", "size", "breed"]),
  petSize: z.enum(["small", "small_medium", "medium", "large", "extra_large", "giant"]).optional(),
  breedName: z.string().trim().min(1).max(100).optional(),
  waitMinutes: z.number().int().min(1).max(1440),
  bathMinutes: z.number().int().min(1).max(1440),
  dryMinutes: z.number().int().min(1).max(1440),
  groomMinutes: z.number().int().min(1).max(1440),
  totalMinutes: z.number().int().min(1).max(1440),
});

function timingReviewRules(rows: Array<typeof workflowTimingReviewThresholds.$inferSelect>): TimingReviewThresholdRule[] {
  return rows.map((row) => ({
    scope: row.scope,
    scopeKey: row.scopeKey,
    petSize: row.petSize,
    breedName: row.breedName,
    waitMinutes: row.waitMinutes,
    bathMinutes: row.bathMinutes,
    dryMinutes: row.dryMinutes,
    groomMinutes: row.groomMinutes,
    totalMinutes: row.totalMinutes,
  }));
}

function brisbaneDateKey(value: Date | string | number) {
  const date = new Date(value);
  const parts = dateTimeFormat("en-AU", { timeZone: "Australia/Brisbane", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function brisbaneDayRange(dateInput?: string) {
  const date = dateInput && /^\d{4}-\d{2}-\d{2}$/.test(dateInput)
    ? dateInput
    : brisbaneDateKey(new Date());
  const [year, month, day] = date.split("-").map(Number);
  return {
    date,
    start: new Date(Date.UTC(year, month - 1, day - 1, 14, 0, 0, 0)),
    endExclusive: new Date(Date.UTC(year, month - 1, day, 14, 0, 0, 0)),
  };
}

const workflowReviewRouter = router({
  getThresholds: adminProcedure
    .input(z.object({ tenantId: z.number().default(1) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return { defaults: DEFAULT_TIMING_REVIEW_THRESHOLDS, rules: [], sizePresets: TIMING_REVIEW_SIZE_PRESETS };
      const rows = await db.select().from(workflowTimingReviewThresholds).where(eq(workflowTimingReviewThresholds.tenantId, tenantOf(ctx, input)));
      return { defaults: DEFAULT_TIMING_REVIEW_THRESHOLDS, rules: timingReviewRules(rows), sizePresets: TIMING_REVIEW_SIZE_PRESETS };
    }),

  getBoardThresholds: operationalProcedure
    .input(z.object({ tenantId: z.number().default(1) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return { defaults: DEFAULT_TIMING_REVIEW_THRESHOLDS, rules: [] };
      const portalStaff = await requireApprovedStaffTenant(db, ctx.user);
      if (portalStaff && portalStaff.tenantId !== tenantOf(ctx, input)) throw new Error("This workflow is not available to your salon staff profile");
      const rows = await db.select().from(workflowTimingReviewThresholds).where(eq(workflowTimingReviewThresholds.tenantId, tenantOf(ctx, input)));
      return { defaults: DEFAULT_TIMING_REVIEW_THRESHOLDS, rules: timingReviewRules(rows) };
    }),

  upsertThreshold: adminProcedure
    .input(timingReviewThresholdInput)
    .mutation(async ({ input, ctx }) => {
      if (input.scope === "size" && !input.petSize) throw new TRPCError({ code: "BAD_REQUEST", message: "Choose a pet size for this preset." });
      if (input.scope === "breed" && !input.breedName) throw new TRPCError({ code: "BAD_REQUEST", message: "Enter a breed name for this override." });
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const breedName = input.scope === "breed" ? input.breedName?.trim() ?? null : null;
      const petSize = input.scope === "size" ? input.petSize ?? null : null;
      const scopeKey = getTimingReviewScopeKey({ scope: input.scope, petSize, breedName });
      await db.insert(workflowTimingReviewThresholds).values({
        tenantId: tenantOf(ctx, input),
        scope: input.scope,
        scopeKey,
        petSize,
        breedName,
        waitMinutes: input.waitMinutes,
        bathMinutes: input.bathMinutes,
        dryMinutes: input.dryMinutes,
        groomMinutes: input.groomMinutes,
        totalMinutes: input.totalMinutes,
      }).onDuplicateKeyUpdate({ set: { petSize, breedName, waitMinutes: input.waitMinutes, bathMinutes: input.bathMinutes, dryMinutes: input.dryMinutes, groomMinutes: input.groomMinutes, totalMinutes: input.totalMinutes } });
      return { success: true, scopeKey };
    }),

  removeThreshold: adminProcedure
    .input(z.object({ tenantId: z.number().default(1), scope: z.enum(["default", "size", "breed"]), petSize: z.enum(["small", "small_medium", "medium", "large", "extra_large", "giant"]).optional(), breedName: z.string().trim().min(1).max(100).optional() }))
    .mutation(async ({ input, ctx }) => {
      if (input.scope === "size" && !input.petSize) throw new TRPCError({ code: "BAD_REQUEST", message: "Choose a pet size to reset." });
      if (input.scope === "breed" && !input.breedName) throw new TRPCError({ code: "BAD_REQUEST", message: "Enter a breed name to reset." });
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const scopeKey = getTimingReviewScopeKey({ scope: input.scope, petSize: input.petSize, breedName: input.breedName });
      await db.delete(workflowTimingReviewThresholds).where(and(eq(workflowTimingReviewThresholds.tenantId, tenantOf(ctx, input)), eq(workflowTimingReviewThresholds.scopeKey, scopeKey)));
      return { success: true };
    }),

  getAlerts: adminProcedure
    .input(z.object({ tenantId: z.number().default(1), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      const range = brisbaneDayRange(input.date);
      const thresholdRows = await db.select().from(workflowTimingReviewThresholds).where(eq(workflowTimingReviewThresholds.tenantId, tenantOf(ctx, input)));
      const rules = timingReviewRules(thresholdRows);
      const staffRows = await db.select({ id: staff.id, name: staff.name }).from(staff).where(eq(staff.tenantId, tenantOf(ctx, input)));
      const staffNameById = new Map(staffRows.map((member) => [member.id, member.name]));
      const rows = await db.select({
        appointmentId: appointments.id,
        scheduledStart: appointments.scheduledStart,
        petName: pets.name,
        petBreed: pets.breed,
        petWeightKg: pets.weightKg,
        petWeight: pets.weight,
        clientFirstName: clients.firstName,
        clientLastName: clients.lastName,
        groomerId: appointments.staffId,
        bathStaffId: appointments.bathStaffId,
        dryStaffId: appointments.dryStaffId,
        bathingStartedAt: appointments.bathingStartedAt,
        bathingCompletedAt: appointments.bathingCompletedAt,
        dryingStartedAt: appointments.dryingStartedAt,
        dryingCompletedAt: appointments.dryingCompletedAt,
        groomingStartedAt: appointments.groomingStartedAt,
        groomingCompletedAt: appointments.groomingCompletedAt,
        checkedInAt: appointments.checkedInAt,
        completedAt: appointments.completedAt,
      }).from(appointments).leftJoin(pets, eq(appointments.petId, pets.id)).leftJoin(clients, eq(appointments.clientId, clients.id)).where(and(
        eq(appointments.tenantId, tenantOf(ctx, input)),
        gte(appointments.scheduledStart, range.start),
        lt(appointments.scheduledStart, range.endExclusive),
        sql`${appointments.status} NOT IN ('cancelled', 'no_show')`,
      ));
      const duration = (start: number | null, end: number | null) => start !== null && end !== null && end >= start ? Math.floor((end - start) / 60000) : null;
      return rows.flatMap((row) => {
        const threshold = resolveTimingReviewThreshold({ breed: row.petBreed, weightKg: row.petWeightKg, weight: row.petWeight }, rules);
        const clientName = [row.clientFirstName, row.clientLastName].filter(Boolean).join(" ") || "Client";
        const stages = [
          { key: "bath", stage: "Bath", staffId: row.bathStaffId, durationMinutes: duration(row.bathingStartedAt, row.bathingCompletedAt), thresholdMinutes: threshold.thresholds.bathMinutes },
          { key: "dry", stage: "Dry", staffId: row.dryStaffId, durationMinutes: duration(row.dryingStartedAt, row.dryingCompletedAt), thresholdMinutes: threshold.thresholds.dryMinutes },
          { key: "groom", stage: "Groom", staffId: row.groomerId, durationMinutes: duration(row.groomingStartedAt, row.groomingCompletedAt), thresholdMinutes: threshold.thresholds.groomMinutes },
          { key: "total", stage: "Total salon time", staffId: row.groomerId, durationMinutes: duration(row.checkedInAt, row.completedAt), thresholdMinutes: threshold.thresholds.totalMinutes },
        ];
        return stages.filter((stage) => stage.staffId !== null && stage.durationMinutes !== null && stage.durationMinutes > stage.thresholdMinutes).map((stage) => ({
          appointmentId: row.appointmentId,
          date: range.date,
          petName: row.petName ?? "Pet",
          clientName,
          staffName: staffNameById.get(stage.staffId ?? 0) ?? "Team member",
          thresholdSource: threshold.source,
          ...stage,
        }));
      });
    }),
});

// ─── Clients ──────────────────────────────────────────────────────────────────
const clientsRouter = router({
  /**
   * Dogs that have slipped past their own grooming rhythm.
   *
   * Andy, 26/10/2026, after looking at a competitor: build the overdue
   * list. The salon already knew its AVERAGE repeat interval — that is
   * what analytics reports — but nothing said whether a particular dog
   * was late against its own pattern, so a lapsed regular was only
   * noticed when somebody happened to wonder where they had got to.
   *
   * protectedProcedure, not operational: this is the client book with
   * contact details and a retention angle, which is owner surface.
   * Restricted staff are confined to their own appointments.
   *
   * Everything about who counts as overdue lives in
   * shared/overdueForGroom.ts. This procedure only feeds it.
   */
  overdueForGroom: protectedProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      /** Gaps needed before a rhythm is believed. Two means three visits. */
      minIntervals: z.number().int().min(1).max(10).default(2),
      limit: z.number().int().min(1).max(500).default(100),
    }).optional())
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const tenantId = tenantOf(ctx, input ?? {});

      // Completed grooms are the evidence. Only the pet and the date are
      // needed, so this stays a narrow read even across the whole book.
      const visits = await db
        .select({ petId: appointments.petId, scheduledStart: appointments.scheduledStart })
        .from(appointments)
        .where(and(
          eq(appointments.tenantId, tenantId),
          eq(appointments.workflowState, "complete"),
          isNotNull(appointments.petId),
        ));

      // Anything in the diary ahead of now means the dog is not overdue,
      // whatever its history says. Cancelled and no-show do NOT count —
      // a cancelled booking is exactly how a client slips away.
      const booked = await db
        .select({ petId: appointments.petId })
        .from(appointments, appointmentsByDate)
        .where(and(
          eq(appointments.tenantId, tenantId),
          gte(appointments.scheduledStart, new Date()),
          notInArray(appointments.workflowState, ["cancelled", "no_show"]),
          isNotNull(appointments.petId),
        ));

      // Departed is the only way this salon retires a pet, and it is also
      // how duplicates are closed off — so both drop out here.
      const gone = await db
        .select({ id: pets.id })
        .from(pets)
        .where(and(eq(pets.tenantId, tenantId), inArray(pets.status, ["departed", "archived"])));

      // The salon's clock: "how many days late" is a day either side at
      // the band boundaries, and the bands are what staff act on.
      const [tenantRow] = await db.select({ timezone: tenants.timezone })
        .from(tenants).where(eq(tenants.id, tenantId)).limit(1);
      const tenantTimeZone = tenantRow?.timezone || DEFAULT_TIMEZONE;

      // Past appointments nobody closed out. The dog probably came in and
      // was groomed, but the workflow never advanced, so there is no
      // confirmed visit to measure from — see the guard in the module.
      const unconfirmed = await db
        .select({ petId: appointments.petId, scheduledStart: appointments.scheduledStart })
        .from(appointments, appointmentsByDate)
        .where(and(
          eq(appointments.tenantId, tenantId),
          lt(appointments.scheduledStart, new Date()),
          notInArray(appointments.workflowState, ["complete", "cancelled", "no_show"]),
          isNotNull(appointments.petId),
        ));

      const overdue = overduePets({
        visits: visits.map((v) => ({ petId: v.petId as number, scheduledStart: v.scheduledStart })),
        bookedPetIds: booked.map((b) => b.petId as number),
        excludePetIds: gone.map((g) => g.id),
        unconfirmedVisits: unconfirmed.map((v) => ({ petId: v.petId as number, scheduledStart: v.scheduledStart })),
        options: { timeZone: tenantTimeZone, minIntervals: input?.minIntervals ?? 2 },
      });

      const top = overdue.slice(0, input?.limit ?? 100);
      if (top.length === 0) return { pets: [], total: 0 };

      // Names and numbers only for the rows actually being shown.
      const detail = await db
        .select({
          petId: pets.id, petName: pets.name, breed: pets.breed,
          clientId: clients.id, firstName: clients.firstName, lastName: clients.lastName,
          phone: clients.phone, email: clients.email,
        })
        .from(pets)
        .leftJoin(clients, eq(clients.id, pets.clientId))
        .where(and(eq(pets.tenantId, tenantId), inArray(pets.id, top.map((p: OverduePet) => p.petId))));
      const byPet = new Map(detail.map((d) => [d.petId, d]));

      // A member dog overdue is worth seeing: their rebook was meant to be automatic.
      const vip = await loadVipMembers(db, tenantId, { petIds: top.map((p: OverduePet) => p.petId) });
      return {
        total: overdue.length,
        pets: top.map((p: OverduePet) => ({ ...p, ...(byPet.get(p.petId) ?? {}), isVipMember: vip.pets.has(p.petId) })),
      };
    }),

  /**
   * The client retention report.
   *
   * Andy, 04/11/2026: "Build the client retention report - add in the
   * client & dog details, avg weeks between appts and their average
   * spend." The Reporting page has carried it as a "Coming soon"
   * placeholder since that page was written.
   *
   * One row per DOG with its owner attached, because cadence belongs to
   * the dog — see shared/clientRetention.ts for why, and for why the
   * gap is a median while the spend is a mean.
   *
   * `protectedProcedure`, matching overdueForGroom directly above: this
   * is the client book with contact details and a value ranking on it,
   * which is owner surface. Restricted staff stay on their own
   * appointments.
   */
  /**
   * Delete a client outright. For duplicates, and only for duplicates.
   *
   * Andy, 04/11/2026: "Add feature to be able to delete clients - just
   * in case there are duplicates etc."
   *
   * Refuses the moment there is history or money attached, and says
   * what by name — see shared/clientDeletion.ts for why cascading would
   * be the wrong answer. 25 tables carry a client_id and most are NOT
   * NULL, so a cascade would not fail, it would succeed and take the
   * financial record with it.
   *
   * Gated on canAdministerStaff, NOT on adminProcedure. Nine people hold
   * users.role = "admin" and four of them are groomers who were made
   * admins to reach the salon floor — the same reason that helper was
   * written for staff records. Deleting a client is at least as
   * destructive as editing one.
   */
  /**
   * Records that look like the same customer entered twice.
   *
   * Andy, 05/11/2026, asked for merging because he has been doing it by
   * hand. Run over the real book the same day: 10,113 clients, five
   * genuine duplicates, and five HOUSEHOLDS that share a phone or an
   * email and are not duplicates at all — see shared/clientMerge.ts.
   */
  findDuplicates: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1) }).optional())
    .query(async ({ input, ctx }) => {
      if (!canAdministerStaff(ctx.user)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Only the salon owner can merge client records." });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const tenantId = tenantOf(ctx, input ?? {});
      const rows: any = await db.execute(sql`
        SELECT cl.id, cl.first_name AS firstName, cl.last_name AS lastName,
               cl.email, cl.phone, cl.created_at AS createdAt,
               (SELECT COUNT(*) FROM pets p WHERE p.client_id = cl.id) AS pets,
               (SELECT COUNT(*) FROM appointments a WHERE a.client_id = cl.id) AS appointments,
               (SELECT COUNT(*) FROM invoices i WHERE i.client_id = cl.id) AS invoices,
               (SELECT COUNT(*) > 0 FROM client_portal_access pa WHERE pa.client_id = cl.id) AS hasPortal
          FROM clients cl WHERE cl.tenant_id = ${tenantId}`);
      const list = (Array.isArray(rows) ? rows[0] ?? rows : rows) as any[];
      const groups = findDuplicateGroups(list.map((r: any) => ({
        ...r, hasPortal: Boolean(Number(r.hasPortal)),
        pets: Number(r.pets), appointments: Number(r.appointments), invoices: Number(r.invoices),
      })));
      return groups.map((group) => ({ ...group, suggestedSurvivorId: suggestSurvivor(group.clients) }));
    }),

  /** What would move, so a person reads it before pressing merge. */
  mergePreview: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1), loserId: z.number().int().positive() }))
    .query(async ({ input, ctx }) => {
      if (!canAdministerStaff(ctx.user)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Only the salon owner can merge client records." });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      return previewMerge(db, input.loserId);
    }),

  /**
   * Join two records. There is no undo a staff member can reach.
   *
   * Both ids are re-read and checked to be in this tenant before
   * anything moves, and the whole thing runs in one transaction that
   * rolls back if a single row is left pointing at the record being
   * removed.
   */
  mergeInto: protectedProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      survivorId: z.number().int().positive(),
      loserId: z.number().int().positive(),
    }))
    .mutation(async ({ input, ctx }) => {
      if (!canAdministerStaff(ctx.user)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Only the salon owner can merge client records." });
      }
      if (input.survivorId === input.loserId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Those are the same record." });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const tenantId = tenantOf(ctx, input);

      const both: any = await db.execute(sql`
        SELECT id, tenant_id AS tenantId, first_name AS firstName, last_name AS lastName
          FROM clients WHERE id IN (${input.survivorId}, ${input.loserId})`);
      const found = (Array.isArray(both) ? both[0] ?? both : both) as any[];
      if (found.length !== 2) throw new TRPCError({ code: "NOT_FOUND", message: "One of those records is gone." });
      if (found.some((r: any) => Number(r.tenantId) !== tenantId)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Those records are not both this salon's." });
      }
      const loser = found.find((r: any) => Number(r.id) === input.loserId);

      await db.execute(sql`START TRANSACTION`);
      try {
        const result = await mergeClientInto(db, tenantId, input.survivorId, input.loserId);
        await db.execute(sql`COMMIT`);
        return {
          ...result,
          mergedName: `${loser?.firstName ?? ""} ${loser?.lastName ?? ""}`.trim(),
        };
      } catch (error: any) {
        await db.execute(sql`ROLLBACK`);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: `Nothing was changed: ${error?.message ?? error}`,
        });
      }
    }),

  remove: protectedProcedure
    .input(z.object({ clientId: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      if (!canAdministerStaff(ctx.user)) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only the salon owner can delete a client record.",
        });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });

      // Scoped to the caller's own salon: by id alone, an owner of one
      // salon could delete another salon's client.
      const [client] = await db
        .select({ id: clients.id, tenantId: clients.tenantId, firstName: clients.firstName, lastName: clients.lastName })
        .from(clients).where(and(eq(clients.id, input.clientId), eq(clients.tenantId, tenantOf(ctx)))).limit(1);
      if (!client) throw new TRPCError({ code: "NOT_FOUND", message: "Client not found" });

      const one = async (table: any, column: any) => {
        const [row] = await db.select({ n: sql<number>`COUNT(*)` }).from(table).where(eq(column, client.id));
        return Number(row?.n ?? 0);
      };

      // Dogs are only a blocker once they have been booked in; an
      // unused duplicate pet goes with its unused duplicate owner.
      const ownedPets = await db
        .select({ id: pets.id }).from(pets).where(eq(pets.clientId, client.id));
      const petIds = ownedPets.map((p) => p.id);
      const [petHistory] = petIds.length > 0
        ? await db.select({ n: sql<number>`COUNT(DISTINCT ${appointments.petId})` })
            .from(appointments).where(inArray(appointments.petId, petIds))
        : [{ n: 0 }];

      const counts = {
        appointments: await one(appointments, appointments.clientId),
        invoices: await one(invoices, invoices.clientId),
        payments: await one(appointmentPayments, appointmentPayments.clientId),
        memberships: await one(memberships, memberships.clientId),
        // A real foreign key on the client AND on the dog (as the dog, or
        // as its replacement), so every route in counts.
        membershipEvents: Number((await db.select({ n: sql<number>`COUNT(*)` }).from(petMembershipEvents).where(
          petIds.length > 0
            ? or(eq(petMembershipEvents.clientId, client.id), inArray(petMembershipEvents.petId, petIds), inArray(petMembershipEvents.replacementPetId, petIds))
            : eq(petMembershipEvents.clientId, client.id),
        ))[0]?.n ?? 0),
        storeCreditEntries: await one(storeCreditTransactions, storeCreditTransactions.clientId),
        packages: await one(clientPackages, clientPackages.clientId),
        agreements: await one(agreementSignatures, agreementSignatures.clientId),
        reviews: await one(clientReviews, clientReviews.clientId),
        smsMessages: await one(smsLogs, smsLogs.clientId),
        petsWithHistory: Number(petHistory?.n ?? 0),
      };

      const check = checkClientDeletion(counts);
      const name = `${client.firstName ?? ""} ${client.lastName ?? ""}`.trim();
      if (!check.canDelete) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: describeDeletionRefusal(name, check.blockers),
        });
      }

      /*
       * Only what is meaningless without the client. Everything that
       * could have stood on its own has already blocked the delete
       * above, so there is nothing of record left to lose here.
       */
      /*
       * One transaction. This used to be six separate statements, and on
       * 11/11/2026 a delete removed the dog and then failed on the client
       * row (a stripe_events foreign key), leaving an owner with no dog.
       * Now it all happens or none of it does.
       *
       * Every table with a REAL foreign key to clients or pets is handled
       * here or blocks above (pet_membership_events, appointment_payments).
       * shared/clientDeletion.ts has the reasoning for what blocks.
       */
      await db.transaction(async (tx: any) => {
        await tx.delete(clientContacts).where(eq(clientContacts.clientId, client.id));
        await tx.delete(clientNotes).where(eq(clientNotes.clientId, client.id));
        // Portal access links open this client's portal and nothing else.
        await tx.delete(clientPortalAccess).where(eq(clientPortalAccess.clientId, client.id));
        /*
         * Detached, not deleted: a Stripe webhook that was processed and a
         * call that came in both happened, and stripe_events is also what
         * stops a redelivered webhook being processed twice. Saving a card
         * in the portal writes one of these, which is what failed the
         * delete on 11/11/2026.
         */
        await tx.update(stripeEvents).set({ clientId: null }).where(eq(stripeEvents.clientId, client.id));
        await tx.update(missedCalls).set({ clientId: null }).where(eq(missedCalls.clientId, client.id));
        if (petIds.length > 0) {
          // The dogs' weighings and style notes go with the dogs. These
          // dogs have never been booked in, or the delete would have
          // been refused above.
          await tx.delete(petWeights).where(inArray(petWeights.petId, petIds));
          await tx.delete(groomStyleNotes).where(inArray(groomStyleNotes.petId, petIds));
          await tx.delete(pets).where(inArray(pets.id, petIds));
        }
        await tx.delete(clients).where(and(eq(clients.id, client.id), eq(clients.tenantId, client.tenantId)));
      });

      return { success: true, name, petsRemoved: petIds.length };
    }),

  clientRetention: protectedProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      limit: z.number().int().min(1).max(500).default(100),
    }).optional())
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const tenantId = tenantOf(ctx, input ?? {});

      /*
       * Completed grooms only — the same evidence overdueForGroom uses,
       * so the two reports cannot tell different stories about the same
       * dog. 7,190 past appointments are still 'scheduled' because
       * nobody closed them out; those dogs will show less history here
       * than they really have, which is a data problem to fix on the
       * board rather than something to paper over in a report.
       */
      const visits = await db
        .select({
          petId: appointments.petId,
          scheduledStart: appointments.scheduledStart,
          price: appointments.price,
        })
        .from(appointments)
        .where(and(
          eq(appointments.tenantId, tenantId),
          eq(appointments.workflowState, "complete"),
          isNotNull(appointments.petId),
        ));

      const rows = retentionRows(
        visits.map((v) => ({ petId: v.petId as number, scheduledStart: v.scheduledStart, price: v.price })),
      );

      // Most valuable first. The question a retention report answers is
      // which clients it would hurt to lose, so rank by what they are
      // worth rather than alphabetically.
      const ranked = [...rows.values()].sort((a, b) => b.totalSpend - a.totalSpend);
      const top = ranked.slice(0, input?.limit ?? 100);
      if (top.length === 0) return { rows: [], total: 0 };

      const petIds = top.map((r) => r.petId);
      const detail = await db
        .select({
          petId: pets.id, petName: pets.name, breed: pets.breed, status: pets.status,
          clientId: clients.id, firstName: clients.firstName, lastName: clients.lastName,
          phone: clients.phone, email: clients.email,
        })
        .from(pets)
        .leftJoin(clients, eq(clients.id, pets.clientId))
        .where(and(eq(pets.tenantId, tenantId), inArray(pets.id, petIds)));
      const byPet = new Map(detail.map((d) => [d.petId, d]));

      /* A $0 average reads as "cheap client" unless the row says the
         groom is covered by a weekly fee. */
      const members = await db
        .select({ petId: appointments.petId })
        .from(appointments)
        .where(and(
          eq(appointments.tenantId, tenantId),
          isNotNull(appointments.membershipId),
          inArray(appointments.petId, petIds),
        ));
      const memberPetIds = new Set(members.map((m) => m.petId));

      // Anything in the diary ahead of now, so a row can say whether the
      // dog is actually coming back. Cancelled does not count — that is
      // precisely how a client slips away.
      const booked = await db
        .select({ petId: appointments.petId, scheduledStart: appointments.scheduledStart })
        .from(appointments)
        .where(and(
          eq(appointments.tenantId, tenantId),
          gte(appointments.scheduledStart, new Date()),
          notInArray(appointments.workflowState, ["cancelled", "no_show"]),
          inArray(appointments.petId, petIds),
        ))
        .orderBy(asc(appointments.scheduledStart));
      const nextByPet = new Map<number, Date>();
      for (const b of booked) {
        if (b.petId !== null && !nextByPet.has(b.petId)) nextByPet.set(b.petId, b.scheduledStart);
      }

      return {
        total: ranked.length,
        rows: top.map((r) => ({
          ...r,
          ...(byPet.get(r.petId) ?? {}),
          onMembership: memberPetIds.has(r.petId),
          nextVisit: nextByPet.get(r.petId) ?? null,
        })),
      };
    }),

  /**
   * Dogs with a standing schedule whose last booked visit is close
   * (ticket 0058, shared/runningOutSoon.ts). The warning BEFORE the
   * lapsed report: the MoeGo import brought each schedule over as a
   * fixed run of dates, and nothing noticed when a run ended.
   *
   * protectedProcedure, like clientRetention beside it: the client book
   * with phone numbers is owner surface.
   */
  runningOutSoon: protectedProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      windowWeeks: z.number().int().min(1).max(26).default(RUNNING_OUT_DEFAULT_WEEKS),
    }).optional())
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const tenantId = tenantOf(ctx, input ?? {});
      const windowWeeks = input?.windowWeeks ?? RUNNING_OUT_DEFAULT_WEEKS;

      // Everything ahead of now that is still going ahead.
      const future = await db
        .select({
          petId: appointments.petId, appointmentId: appointments.id, scheduledStart: appointments.scheduledStart,
          createdAt: appointments.createdAt, recurringGroupId: appointments.recurringGroupId,
        })
        .from(appointments)
        .where(and(
          eq(appointments.tenantId, tenantId),
          gte(appointments.scheduledStart, new Date()),
          notInArray(appointments.workflowState, ["cancelled", "no_show"]),
          ne(appointments.status, "cancelled"),
          isNotNull(appointments.petId),
        ));
      const lastByPet = lastBookingByPet(
        future.map((f) => ({ ...f, petId: f.petId as number })),
      );
      if (lastByPet.size === 0) return { rows: [], windowWeeks };
      const petIds = [...lastByPet.keys()];

      // Each dog's own rhythm, from completed grooms — the same evidence
      // clientRetention uses, so the two cannot disagree about a dog.
      const visits = await db
        .select({ petId: appointments.petId, scheduledStart: appointments.scheduledStart, price: appointments.price })
        .from(appointments)
        .where(and(
          eq(appointments.tenantId, tenantId),
          eq(appointments.workflowState, "complete"),
          inArray(appointments.petId, petIds),
        ));
      const rhythm = retentionRows(
        visits.map((v) => ({ petId: v.petId as number, scheduledStart: v.scheduledStart, price: v.price })),
      );
      const usualGapByPet = new Map<number, number | null>(
        [...rhythm.values()].map((r) => [r.petId, r.usualGapWeeks]),
      );

      const live = await db
        .select({ petId: memberships.petId })
        .from(memberships)
        .where(and(
          eq(memberships.tenantId, tenantId),
          inArray(memberships.status, ["active", "paused"]),
          inArray(memberships.petId, petIds),
        ));
      const memberPetIds = new Set(live.map((m) => m.petId));

      const found = runningOutSoon({
        lastByPet, usualGapByPet, memberPetIds, windowWeeks,
        todayKey: brisbaneDateKey(new Date()),
        toDayKey: brisbaneDateKey,
      });
      if (found.length === 0) return { rows: [], windowWeeks };

      const detail = await db
        .select({
          petId: pets.id, petName: pets.name, status: pets.status,
          clientId: clients.id, firstName: clients.firstName, lastName: clients.lastName, phone: clients.phone,
        })
        .from(pets)
        .leftJoin(clients, eq(clients.id, pets.clientId))
        .where(and(eq(pets.tenantId, tenantId), inArray(pets.id, found.map((r) => r.petId))));
      const byPet = new Map(detail.map((d) => [d.petId, d]));

      return {
        windowWeeks,
        rows: found
          // A retired or departed dog has nothing to extend.
          .filter((r) => byPet.get(r.petId)?.status === "active")
          .map((r) => ({ ...r, ...byPet.get(r.petId)! })),
      };
    }),

  /**
   * The lapsed-customer report. Who has stopped coming, and who to ring.
   *
   * The complement of clientRetention directly above, not a second copy.
   * That one is per DOG, ranked by lifetime spend, and answers "who is
   * slipping". This is per CLIENT, ranked by what is being lost, and
   * answers "who has gone". You ring a person, not a dog.
   *
   * `protectedProcedure`, matching clientRetention: this is the client
   * book with phone numbers on it and a value ranking beside them, which
   * is owner surface. Restricted staff stay on their own appointments.
   *
   * ## Three things the ranking has to get right
   *
   * A client on an ACTIVE membership who has stopped coming is the most
   * urgent row in the report and the one the money says is worthless:
   * their grooms are $0 because the weekly fee covers them, so estimated
   * lost revenue is nil while they are still being charged every week.
   * They sort to the top regardless of spend.
   *
   * `blocked` clients are excluded outright. Andy's own rule is that
   * blocked only drops someone from marketing, and a win-back call list
   * is marketing — this is exactly the list they must not appear on.
   *
   * Completed grooms only, the same evidence clientRetention and
   * overdueForGroom use, so the three cannot tell different stories
   * about the same client.
   */
  lapsedClients: protectedProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      limit: z.number().int().min(1).max(500).default(100),
      /** How many of their own gaps away counts as gone rather than late. */
      overdueFactor: z.number().min(1).max(10).default(2),
      minVisits: z.number().int().min(2).max(20).default(3),
      /*
       * Sorting is done HERE, not in the browser, because the rows are
       * sliced to `limit` below. A client-side sort would reorder the
       * top `limit` BY REVENUE and silently omit everyone who did not
       * make that cut — a complete-looking table answering a different
       * question. On the salon's own book that is 241 clients shown as
       * 200.
       */
      sortBy: z.enum(LAPSED_SORT_KEYS).default("notTaken"),
      sortDir: z.enum(["asc", "desc"]).default("desc"),
    }).optional())
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const tenantId = tenantOf(ctx, input ?? {});

      const visits = await db
        .select({
          clientId: appointments.clientId,
          petId: appointments.petId,
          scheduledStart: appointments.scheduledStart,
          price: appointments.price,
        })
        .from(appointments)
        .where(and(
          eq(appointments.tenantId, tenantId),
          eq(appointments.workflowState, "complete"),
          isNotNull(appointments.clientId),
        ));

      /*
       * Anything in the diary ahead of now disqualifies a client
       * entirely. Cancelled and no-show do NOT count as booked — a
       * cancellation nobody rebooked is precisely how a client slips
       * away, and treating it as a booking would hide the very rows this
       * report exists to surface.
       */
      const ahead = await db
        .select({ clientId: appointments.clientId })
        .from(appointments, appointmentsByDate)
        .where(and(
          eq(appointments.tenantId, tenantId),
          gte(appointments.scheduledStart, new Date()),
          notInArray(appointments.workflowState, ["cancelled", "no_show"]),
          isNotNull(appointments.clientId),
        ));
      const bookedClientIds = new Set(ahead.map((a) => a.clientId as number));

      const rows = lapsedClientRows(
        visits.map((v) => ({
          clientId: v.clientId as number,
          scheduledStart: v.scheduledStart,
          price: v.price,
        })),
        {
          now: new Date(),
          timeZone: SALON_TIME_ZONE,
          minVisits: input?.minVisits ?? 3,
          minOverdueFactor: input?.overdueFactor ?? 2,
          bookedClientIds,
        },
      );
      if (rows.length === 0) return { rows: [], total: 0 };

      const clientIds = rows.map((r) => r.clientId);
      const detail = await db
        .select({
          id: clients.id,
          firstName: clients.firstName,
          lastName: clients.lastName,
          phone: clients.phone,
          email: clients.email,
          status: clients.status,
          smsOptedOutAt: clients.smsOptedOutAt,
        })
        .from(clients)
        .where(and(eq(clients.tenantId, tenantId), inArray(clients.id, clientIds)));
      const byClient = new Map(detail.map((d) => [d.id, d]));

      const activeMemberships = await db
        .select({ clientId: memberships.clientId, pricePerCycle: memberships.pricePerCycle })
        .from(memberships)
        .where(and(
          eq(memberships.tenantId, tenantId),
          eq(memberships.status, "active"),
          eq(memberships.isTest, false),
          inArray(memberships.clientId, clientIds),
        ));
      const memberByClient = new Map(activeMemberships.map((m) => [m.clientId, m.pricePerCycle]));

      const withDetail = rows
        .map((r) => {
          const client = byClient.get(r.clientId);
          return {
            ...r,
            firstName: client?.firstName ?? null,
            lastName: client?.lastName ?? null,
            phone: client?.phone ?? null,
            email: client?.email ?? null,
            status: client?.status ?? null,
            smsOptedOut: Boolean(client?.smsOptedOutAt),
            onMembership: memberByClient.has(r.clientId),
            membershipWeekly: memberByClient.get(r.clientId) ?? null,
          };
        })
        // A client record that no longer exists, and anyone blocked.
        .filter((r) => r.status !== null && r.status !== "blocked");

      /*
       * Still paying and not coming goes first, whatever the spend says
       * about them. Everyone else by the chosen column, defaulting to
       * what their absence is costing. The comparator lives in
       * shared/lapsedClients.ts beside the report it orders, so the
       * membership pin cannot be lost by a future caller sorting these
       * rows somewhere else.
       */
      const ranked = sortLapsedRows(
        withDetail,
        input?.sortBy ?? "notTaken",
        input?.sortDir ?? "desc",
      );

      /*
       * The dogs behind each row shown, for the drop-down under the name
       * (Andy, 26/11/2026). Only the page being returned, not every lapsed
       * client, and their grooms come from the visits already loaded.
       */
      const page = ranked.slice(0, input?.limit ?? 100);
      const pageClientIds = page.map((r) => r.clientId);
      const pagePets = pageClientIds.length === 0 ? [] : await db
        .select({
          id: pets.id,
          clientId: pets.clientId,
          name: pets.name,
          breed: pets.breed,
          weightKg: pets.weightKg,
          status: pets.status,
        })
        .from(pets)
        .where(and(eq(pets.tenantId, tenantId), inArray(pets.clientId, pageClientIds)));
      const pageClientSet = new Set(pageClientIds);
      const petsByClient = lapsedPetsByClient(
        pagePets,
        visits.filter((v) => pageClientSet.has(v.clientId as number)),
      );

      return {
        total: ranked.length,
        /*
         * Summed over EVERY lapsed client, not over the page of rows
         * returned beside it. The client used to add up what it had
         * been sent, so a book with more lapsed clients than the limit
         * printed a count for all of them and a figure for the first
         * two hundred — two numbers on one line that disagreed. The
         * same mistake the day-view header made when it counted a
         * different list from the sidebar two inches away.
         */
        totalLostRevenue: ranked.reduce((sum, r) => sum + r.estimatedLostRevenue, 0),
        rows: page.map((r) => ({ ...r, pets: petsByClient.get(r.clientId) ?? [] })),
      };
    }),

  /**
   * The client list.
   *
   * operationalProcedure since 13/10/2026: adding a client is reached from
   * this page, so leaving the list owner-only would have handed groomers a
   * button on a screen that refuses to load.
   *
   * exportCsv below stays protectedProcedure on purpose. Pulling 10,093
   * clients' names, phones and emails into a file that leaves the building
   * is a different act from looking one up at the desk, and it is not
   * needed in order to add a client.
   *
   * getById stays protectedProcedure too: the full profile carries billing
   * history and account notes, and none of that is needed to create.
   */
  list: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      search: z.string().optional(),
      status: z.enum(["active", "inactive", "lapsed", "blocked"]).optional(),
      /*
       * The three columns added on 10/11/2026, as filters.
       *
       * In the WHERE rather than applied to the page after it loads —
       * "who still has no card?" over 10,101 clients is a question about
       * all of them, and filtering the fifty rows that happened to come
       * back would give a different answer on every page and a total
       * that did not match what was on screen.
       */
      portalSetUp: z.boolean().optional(),
      cardOnFile: z.boolean().optional(),
      hasMembership: z.boolean().optional(),
      page: z.number().default(1),
      pageSize: z.number().default(50),
      sortBy: z.enum(["firstName", "lastName", "email", "phone", "status", "createdAt"]).default("firstName"),
      sortDir: z.enum(["asc", "desc"]).default("asc"),
    }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return { clients: [], total: 0 };
      const offset = (input.page - 1) * input.pageSize;
      const conditions = [eq(clients.tenantId, tenantOf(ctx, input))];
      if (input.status) conditions.push(eq(clients.status, input.status));
      /* "active" is the only status that means they can sign in. An
         unfinished invitation and a revoked account are both NOT set
         up — see portalIsSetUp, which the column reads too, so the
         filter and the chip beside it cannot disagree. */
      if (input.portalSetUp !== undefined) {
        conditions.push(input.portalSetUp
          ? eq(clients.portalAccountStatus, "active")
          : ne(clients.portalAccountStatus, "active"));
      }
      /* The payment METHOD, not the brand or the last four: a Stripe
         Link card carries neither and would read as "no card". */
      if (input.cardOnFile !== undefined) {
        conditions.push(input.cardOnFile
          ? isNotNull(clients.stripeDefaultPaymentMethodId)
          : isNull(clients.stripeDefaultPaymentMethodId));
      }
      /* Andy, 10/11/2026: "Only active memberships." A paused or
         cancelled one is not a membership now. */
      if (input.hasMembership !== undefined) {
        const held = sql`EXISTS (
          SELECT 1 FROM ${memberships}
          WHERE ${memberships.clientId} = ${clients.id}
            AND ${memberships.tenantId} = ${clients.tenantId}
            AND ${memberships.status} = 'active'
        )`;
        conditions.push(input.hasMembership ? held : sql`NOT ${held}`);
      }
      if (input.search) {
        const term = `%${input.search}%`;
        conditions.push(
          sql`(
            CONCAT(${clients.firstName}, ' ', ${clients.lastName}) LIKE ${term}
            OR ${clients.phone} LIKE ${term}
            OR ${clients.email} LIKE ${term}
            OR EXISTS (SELECT 1 FROM ${pets} WHERE ${pets.clientId} = ${clients.id} AND ${pets.name} LIKE ${term})
          )`
        );
      }
      const colMap = {
        firstName: clients.firstName,
        lastName: clients.lastName,
        email: clients.email,
        phone: clients.phone,
        status: clients.status,
        createdAt: clients.createdAt,
      } as const;
      const col = colMap[input.sortBy];
      const orderExpr = input.sortDir === "desc" ? desc(col) : asc(col);
      // secondary sort always by firstName asc for stability
      const secondaryExpr = input.sortBy === "firstName" ? asc(clients.lastName) : asc(clients.firstName);
      const [countRow] = await db
        .select({ count: sql<number>`COUNT(*)` })
        .from(clients)
        .where(and(...conditions));
      const total = Number(countRow?.count ?? 0);
      const rows = await db.select(CLIENT_PUBLIC_COLUMNS).from(clients)
        .where(and(...conditions))
        .orderBy(orderExpr, secondaryExpr)
        .limit(input.pageSize).offset(offset);

      /**
       * The detail the salon actually reads a client list for: which
       * dogs, when they were last in, when they are next in, and how
       * many times they have been.
       *
       * Two grouped queries for the PAGE, not a pair per client.
       * the old debt summary (removed 17/11/2026) did the per-row version and took 64 seconds; the
       * same shape here over 10,101 clients would be far worse.
       *
       * Deliberately no money column. 6,182 invoices are marked paid,
       * but the MoeGo import turned pre-Aug-2025 EXPECTED revenue into
       * paid invoices, so a "total paid" would be confidently wrong for
       * exactly the long-standing clients it would matter most for.
       */
      const clientIds = rows.map((c: any) => c.id);

      const petRows = clientIds.length === 0 ? [] : await db.select({
        clientId: pets.clientId, id: pets.id, name: pets.name,
        breed: pets.breed, status: pets.status,
      }).from(pets)
        // Archived dogs are not listed against their owner (petArchive.ts).
        .where(and(eq(pets.tenantId, tenantOf(ctx, input)), inArray(pets.clientId, clientIds), ne(pets.status, "archived")))
        .orderBy(asc(pets.name));

      const visitRows = clientIds.length === 0 ? [] : await db.select({
        clientId: appointments.clientId,
        bookings: sql<number>`COUNT(*)`,
        // When they first came in. This is the only honest "client since"
        // the data supports: clients.createdAt is 3 Aug 2026 for 10,075 of
        // 10,101 rows, the day the MoeGo merge ran.
        firstVisit: sql<Date | null>`MIN(${appointments.scheduledStart})`,
        /*
         * By Brisbane calendar day, the same rule as the client page
         * (shared/clientVisitDates.ts, Andy 11/11/2026): last = before
         * today, next = after today; today's own booking is neither until
         * the day passes. UTC_TIMESTAMP shifted +10, never NOW()/CURDATE(),
         * which read the session's UTC clock and are a day behind Brisbane
         * until 10am. No-shows are not visits.
         */
        lastVisit: sql<Date | null>`MAX(CASE WHEN DATE(CONVERT_TZ(${appointments.scheduledStart}, '+00:00', '+10:00')) < DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+10:00')) AND ${appointments.workflowState} <> 'no_show' AND ${appointments.status} <> 'no_show' THEN ${appointments.scheduledStart} END)`,
        nextVisit: sql<Date | null>`MIN(CASE WHEN DATE(CONVERT_TZ(${appointments.scheduledStart}, '+00:00', '+10:00')) > DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+10:00')) AND ${appointments.workflowState} <> 'no_show' AND ${appointments.status} <> 'no_show' THEN ${appointments.scheduledStart} END)`,
      }).from(appointments)
        .where(and(
          eq(appointments.tenantId, tenantOf(ctx, input)),
          inArray(appointments.clientId, clientIds),
          // Both columns, because they drift: one row is status "pending"
          // with workflowState "cancelled", which a direct SQL cancellation
          // from the MoeGo sync left half-written.
          ne(appointments.status, "cancelled"),
          ne(appointments.workflowState, "cancelled"),
        ))
        .groupBy(appointments.clientId);

      const petsByClient = new Map<number, any[]>();
      for (const pet of petRows) {
        const list = petsByClient.get(pet.clientId) ?? [];
        list.push({ id: pet.id, name: pet.name, breed: pet.breed, passedAway: pet.status === "departed" });
        petsByClient.set(pet.clientId, list);
      }
      const visitsByClient = new Map<number, any>(
        visitRows.map((v: any) => [Number(v.clientId), v]),
      );

      /*
       * The memberships for this PAGE, in one query.
       *
       * The same shape as the pets and visits above, and for the same
       * reason: a query per client over 10,101 of them is what made
       * the old debt summary take 64 seconds. Only the rows a membership
       * column could show are selected, and `activeMembership` decides
       * which one — so the list and the client record cannot disagree
       * about who is a member.
       */
      const membershipRows = clientIds.length === 0 ? [] : await db.select({
        clientId: memberships.clientId,
        name: memberships.name,
        tier: memberships.tier,
        status: memberships.status,
      }).from(memberships)
        .where(and(
          eq(memberships.tenantId, tenantOf(ctx, input)),
          inArray(memberships.clientId, clientIds),
          eq(memberships.status, "active"),
        ))
        .orderBy(asc(memberships.id));

      const membershipsByClient = new Map<number, any[]>();
      for (const row of membershipRows as any[]) {
        const list = membershipsByClient.get(Number(row.clientId)) ?? [];
        list.push(row);
        membershipsByClient.set(Number(row.clientId), list);
      }

      return {
        clients: rows.map((c: any) => {
          const visits = visitsByClient.get(c.id);
          return {
            ...c,
            pets: petsByClient.get(c.id) ?? [],
            bookings: Number(visits?.bookings ?? 0),
            firstVisit: visits?.firstVisit ?? null,
            lastVisit: visits?.lastVisit ?? null,
            nextVisit: visits?.nextVisit ?? null,
            /* Decided by the shared rule, not by the query, so the chip
               on this list means the same thing as everywhere else. */
            membership: activeMembership(membershipsByClient.get(c.id) ?? []),
          };
        }),
        total,
      };
    }),

  getById: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return null;
      const [client] = await db.select(CLIENT_PUBLIC_COLUMNS).from(clients).where(eq(clients.id, input.id)).limit(1);
      if (!client) return null;
      const clientPets = await db.select().from(pets).where(eq(pets.clientId, input.id));
      const clientMemberships = await db.select().from(memberships).where(eq(memberships.clientId, input.id));
      const recentAppointments = await db
        .select({
          id: appointments.id,
          scheduledStart: appointments.scheduledStart,
          serviceType: appointments.serviceType,
          workflowState: appointments.workflowState,
          price: appointments.price,
          petName: pets.name,
          staffName: staff.name,
        })
        .from(appointments)
        .leftJoin(pets, eq(appointments.petId, pets.id))
        .leftJoin(staff, eq(appointments.staffId, staff.id))
        .where(eq(appointments.clientId, input.id))
        .orderBy(desc(appointments.scheduledStart))
        .limit(20);
      return { client, pets: clientPets, memberships: clientMemberships, appointments: recentAppointments };
    }),

  updateDetails: operationalProcedure
    .input(z.object({
      clientId: z.number(),
      /**
       * Lauren, 17/11/2026: "wont let me edit the last name spelling."
       * Nothing could change a name once the client existed. The rules
       * (first name required, spelling left as typed) are in
       * shared/clientName.ts with their tests.
       */
      firstName: z.string().max(200).optional(),
      lastName: z.string().max(200).optional(),
      email: z.string().email().optional().or(z.literal("")).nullable(),
      /**
       * Lauren, 30/10/2026: "It won't let me edit the phone number."
       *
       * It could not — not here, not on the client record, not anywhere.
       * `clients.phone` was written when a client was created and never
       * updated again, so a number typed wrong at the counter or changed
       * by the client was permanent. It is also the number the salon
       * rings and texts, so a wrong one is not cosmetic.
       *
       * Deliberately not validated into a format. Australian numbers are
       * written half a dozen ways in this database already, people put
       * "0431 322 218 (mum)" in the field, and a regex that rejects a
       * real number is worse than a tidy one that never gets saved.
       */
      phone: z.string().trim().max(30).optional().nullable(),
      address: z.string().optional().nullable(),
      notes: z.string().optional().nullable(),
      referralSource: z.string().optional().nullable(),
      /**
       * Stop sending this client automated texts.
       *
       * Chris Roulstone, via Lauren, 03/11/2026: "he asked if he is on a
       * reoccurring booking can he NOT get reminder texts. How do I turn
       * off any texts to him."
       *
       * The field already existed and was already honoured - mass texts
       * exclude it, and `decideBookingConfirmation` refuses on it - but
       * the ONLY thing that could set it was the client replying STOP.
       * All 10,113 clients had it unset, so a client who asked a human
       * instead of texting a keyword could not be opted out at all.
       *
       * A boolean in, a timestamp stored. Keeping WHEN is what makes it
       * answerable later whether somebody opted out before or after a
       * particular send, and it is the same shape the STOP handler
       * writes, so the two cannot disagree.
       */
      smsOptedOut: z.boolean().optional(),
      /**
       * Active, inactive or blocked.
       *
       * Andy, 07/11/2026: "Have you sorted active, inactive etc clients
       * so they can be filtered yet?" The Clients page had filtered and
       * sorted on this column for months, but nothing could WRITE it —
       * no setter here, no control on the client record, and the MoeGo
       * import never touched it. All ~10,000 clients sat on the `active`
       * default, so three of the four filter options could not match a
       * single row.
       *
       * `lapsed` is deliberately not accepted. It is computed from visit
       * history in shared/lapsedClients.ts and shown on the Reporting
       * page; letting it be typed as well would give one question two
       * disagreeing answers. shared/clientStatus.ts has the reasoning.
       *
       * operationalProcedure like the rest of this mutation: a
       * receptionist marking somebody who has moved away is exactly who
       * does this, and it is less consequential than the phone number
       * and the SMS opt-out already here.
       */
      status: z.enum(SETTABLE_CLIENT_STATUSES).optional(),
      /**
       * Per-client switches from Preferences (Andy, 11/11/2026): true turns
       * that one automated text OFF for this client. Stored as a timestamp,
       * like smsOptedOut, by the same rule (shared/smsOptOut.ts).
       */
      confirmationSmsOff: z.boolean().optional(),
      cancellationSmsOff: z.boolean().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      // No tenantId on the input on purpose: this takes the caller's own
      // salon and nothing else, so there is no number a client could send.
      const tenantId = tenantOf(ctx);
      const updates: Record<string, unknown> = { updatedAt: new Date() };
      const names = clientNameUpdate({ firstName: input.firstName, lastName: input.lastName });
      if (!names.ok) throw new TRPCError({ code: "BAD_REQUEST", message: names.message });
      if (names.firstName !== undefined) updates.firstName = names.firstName;
      if (names.lastName !== undefined) updates.lastName = names.lastName;
      if (input.email !== undefined) updates.email = input.email || null;
      if (input.phone !== undefined) updates.phone = input.phone || null;
      if (input.address !== undefined) updates.address = input.address;
      if (input.notes !== undefined) updates.notes = input.notes;
      if (input.referralSource !== undefined) updates.referralSource = input.referralSource;
      if (input.status !== undefined) updates.status = input.status;
      if (input.smsOptedOut !== undefined) {
        // The rule - and the trap about not restamping somebody who was
        // already opted out - lives in shared/smsOptOut.ts with its tests.
        const [existing] = await db
          .select({ at: clients.smsOptedOutAt })
          .from(clients)
          .where(and(eq(clients.id, input.clientId), eq(clients.tenantId, tenantId)))
          .limit(1);
        Object.assign(updates, smsOptOutUpdate({
          requested: input.smsOptedOut,
          current: existing?.at ?? null,
        }));
      }
      if (input.confirmationSmsOff !== undefined || input.cancellationSmsOff !== undefined) {
        const [existing] = await db
          .select({ confirmation: clients.confirmationSmsOffAt, cancellation: clients.cancellationSmsOffAt })
          .from(clients)
          .where(and(eq(clients.id, input.clientId), eq(clients.tenantId, tenantId)))
          .limit(1);
        const confirmation = offSwitchUpdate({ requestedOff: input.confirmationSmsOff, current: existing?.confirmation });
        const cancellation = offSwitchUpdate({ requestedOff: input.cancellationSmsOff, current: existing?.cancellation });
        if (confirmation !== undefined) updates.confirmationSmsOffAt = confirmation;
        if (cancellation !== undefined) updates.cancellationSmsOffAt = cancellation;
      }
      /* Scoped to the caller's own salon. This filtered on id alone, so
         an admin of one salon could edit another salon's client by id —
         harmless with one salon, not something to leave in place now
         that signup creates them. */
      await db.update(clients)
        .set(updates)
        .where(and(eq(clients.id, input.clientId), eq(clients.tenantId, tenantId)));
      return { success: true };
    }),

  /**
   * Mark several clients at once.
   *
   * The setter on updateDetails made the Clients filter correct; it did
   * not make it useful. Every one of the salon's ~10,000 clients is on
   * the `active` default, and nobody is going to open ten thousand
   * records one at a time, so the filter would have gone on returning an
   * empty table for Inactive and Blocked indefinitely.
   *
   * Capped at CLIENT_STATUS_BULK_MAX, and the cap is the point rather
   * than a formality: **the previous status is not recorded anywhere**,
   * so selecting more than you meant to cannot be undone by reading
   * anything back. There is no audit table for this column and inventing
   * one here would be a migration nobody asked for — the cap plus the
   * confirmation step on the page is the protection instead.
   *
   * `lapsed` is refused by the same shared list the single setter uses,
   * so a bulk call cannot write a value that is meant to be computed.
   *
   * **protectedProcedure, NOT operationalProcedure** — deliberately
   * narrower than the single setter on updateDetails, which restricted
   * staff may call.
   *
   * The difference is magnitude and reversibility. One client at a time
   * is floor work a receptionist does all day. Five hundred in one click,
   * with no previous status kept and no audit row, is a management action
   * that cannot be read back if it goes wrong. Restricted staff are
   * confined to their own appointments and workflow; they keep the
   * per-client control and lose only the bulk one, and the Clients page
   * hides the tick column from them so there is no button that 403s.
   */
  setStatusBulk: protectedProcedure
    .input(z.object({
      clientIds: z.array(z.number().int().positive())
        .min(1)
        .max(CLIENT_STATUS_BULK_MAX),
      status: z.enum(SETTABLE_CLIENT_STATUSES),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      // Tenant from the session, never the request: the ids come from the
      // browser, so without this filter a caller could pass another
      // salon's client ids and restatus them.
      const tenantId = tenantOf(ctx);
      const ids = [...new Set(input.clientIds)];
      await db.update(clients)
        .set({ status: input.status, updatedAt: new Date() })
        .where(and(inArray(clients.id, ids), eq(clients.tenantId, tenantId)));
      /* Counted from the ids asked for rather than from affectedRows:
         MySQL reports 0 changed rows for a client already on that status,
         which is a no-op and not a failure worth reporting as one. */
      return { success: true, requested: ids.length };
    }),

  /**
   * Add a client.
   *
   * operationalProcedure since 13/10/2026, on Andy's instruction: "let
   * staff create clients and pets". It used to be protectedProcedure AND
   * requireStaffAdministrator, which is a far tighter gate than it looks —
   * only Lauren and Andy passed it, so the groomer taking a new enquiry on
   * the phone could not put the client on the system at all.
   *
   * Cross-tenant creation is refused centrally by enforceTenant, which
   * every operationalProcedure carries. The tenant is taken from the
   * session rather than the request body regardless, so a caller cannot
   * file a client under another salon by editing a number.
   */
  create: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      firstName: z.string(),
      lastName: z.string(),
      email: z.string().email().optional().or(z.literal("")),
      phone: z.string().optional(),
      address: z.string().optional(),
      notes: z.string().optional(),
      referralSource: z.string().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const [result] = await db.insert(clients).values({
        ...input,
        // After the spread, so a lowercase name typed at the counter is
        // stored the way it will be read back on an invoice and an SMS.
        ...properName(input),
        tenantId: tenantOf(ctx, input),
      });
      return { success: true, id: (result as any).insertId as number };
    }),

  // Quick hover-card preview: pets + last 3 appointments
  /**
   * The numbers that belong beside a conversation: how often they come,
   * what they have paid, and whether anything is owing.
   *
   * One query per fact rather than a join soup, because the counts come
   * from appointments and the money from invoices and appointment
   * payments, and mixing them in one statement double-counts rows.
   */
  messageContext: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1), clientId: z.number().int().positive() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return null;

      const [[counts]] = await db.execute(sql`
        SELECT
          COALESCE(SUM(CASE WHEN ${appointments.scheduledStart} >= UTC_TIMESTAMP()
            AND ${appointments.status} NOT IN ('cancelled','no_show') THEN 1 ELSE 0 END), 0) AS upcoming,
          COALESCE(SUM(CASE WHEN ${appointments.workflowState} = 'complete' THEN 1 ELSE 0 END), 0) AS finished,
          COALESCE(SUM(CASE WHEN ${appointments.status} = 'cancelled' THEN 1 ELSE 0 END), 0) AS cancelled,
          COALESCE(SUM(CASE WHEN ${appointments.status} = 'no_show' THEN 1 ELSE 0 END), 0) AS noShow,
          COUNT(*) AS total
        FROM ${appointments}
        WHERE ${appointments.tenantId} = ${tenantOf(ctx, input)}
          AND ${appointments.clientId} = ${input.clientId}
      `) as unknown as [[{ upcoming: number; finished: number; cancelled: number; noShow: number; total: number }]];

      const [[money]] = await db.execute(sql`
        SELECT
          COALESCE((SELECT SUM(${invoices.total}) FROM ${invoices}
            WHERE ${invoices.tenantId} = ${tenantOf(ctx, input)}
              AND ${invoices.clientId} = ${input.clientId}
              AND ${invoices.status} = 'paid'
              /* Only bills with no booking behind them — retail, arrears,
                 ad-hoc. A paid invoice FOR a groom is already counted in
                 counterPaid below, through that appointment's payment
                 rows, and adding both billed the client twice on the
                 "Total paid" tile. True of every counter-paid groom with
                 an auto-raised invoice, and now of every invoice paid by
                 the Pay Now link as well. */
              AND ${invoices.appointmentId} IS NULL
              AND NOT EXISTS (
                SELECT 1 FROM ${invoiceAppointments}
                WHERE ${invoiceAppointments.invoiceId} = ${invoices.id}
              )), 0) AS invoicesPaid,
          COALESCE((SELECT SUM(${invoices.total}) FROM ${invoices}
            WHERE ${invoices.tenantId} = ${tenantOf(ctx, input)}
              AND ${invoices.clientId} = ${input.clientId}
              AND ${invoices.status} NOT IN ('paid', 'cancelled')), 0) AS outstanding,
          COALESCE((SELECT SUM(${appointmentPayments.amount}) FROM ${appointmentPayments}
            WHERE ${appointmentPayments.tenantId} = ${tenantOf(ctx, input)}
              AND ${appointmentPayments.clientId} = ${input.clientId}), 0) AS counterPaid
      `) as unknown as [[{ invoicesPaid: string; outstanding: string; counterPaid: string }]];

      return {
        upcoming: Number(counts?.upcoming ?? 0),
        finished: Number(counts?.finished ?? 0),
        cancelled: Number(counts?.cancelled ?? 0),
        noShow: Number(counts?.noShow ?? 0),
        totalAppointments: Number(counts?.total ?? 0),
        totalPaid: Number(money?.invoicesPaid ?? 0) + Number(money?.counterPaid ?? 0),
        outstanding: Number(money?.outstanding ?? 0),
      };
    }),

  /** The hover card on the list above, so it opens for staff too. */
  quickPreview: operationalProcedure
    .input(z.object({ clientId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return { pets: [], appointments: [] };
      const clientPets = await db
        .select({ id: pets.id, name: pets.name, breed: pets.breed })
        .from(pets)
        .where(eq(pets.clientId, input.clientId))
        .limit(5);
      const recentAppts = await db
        .select({
          id: appointments.id,
          scheduledStart: appointments.scheduledStart,
          serviceType: appointments.serviceType,
          workflowState: appointments.workflowState,
          petName: pets.name,
        })
        .from(appointments)
        .leftJoin(pets, eq(appointments.petId, pets.id))
        .where(eq(appointments.clientId, input.clientId))
        .orderBy(desc(appointments.scheduledStart))
        .limit(3);
      return { pets: clientPets, appointments: recentAppts };
    }),

  // Export all matching clients as CSV rows
  exportCsv: protectedProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      search: z.string().optional(),
      status: z.enum(["active", "inactive", "lapsed", "blocked"]).optional(),
      sortBy: z.enum(["firstName", "lastName", "email", "phone", "status", "createdAt"]).default("firstName"),
      sortDir: z.enum(["asc", "desc"]).default("asc"),
    }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return { rows: [] };
      const conditions = [eq(clients.tenantId, tenantOf(ctx, input))];
      if (input.status) conditions.push(eq(clients.status, input.status));
      if (input.search) {
        const term = `%${input.search}%`;
        conditions.push(
          sql`(
            CONCAT(${clients.firstName}, ' ', ${clients.lastName}) LIKE ${term}
            OR ${clients.phone} LIKE ${term}
            OR ${clients.email} LIKE ${term}
            OR EXISTS (SELECT 1 FROM ${pets} WHERE ${pets.clientId} = ${clients.id} AND ${pets.name} LIKE ${term})
          )`
        );
      }
      const colMap = {
        firstName: clients.firstName,
        lastName: clients.lastName,
        email: clients.email,
        phone: clients.phone,
        status: clients.status,
        createdAt: clients.createdAt,
      } as const;
      const col = colMap[input.sortBy];
      const orderExpr = input.sortDir === "desc" ? desc(col) : asc(col);
      const secondaryExpr = input.sortBy === "firstName" ? asc(clients.lastName) : asc(clients.firstName);
      const rows = await db
        .select({
          id: clients.id,
          firstName: clients.firstName,
          lastName: clients.lastName,
          email: clients.email,
          phone: clients.phone,
          address: clients.address,
          status: clients.status,
          referralSource: clients.referralSource,
          createdAt: clients.createdAt,
        })
        .from(clients)
        .where(and(...conditions))
        .orderBy(orderExpr, secondaryExpr)
        .limit(20000); // safety cap
      return { rows };
    }),

  addPetPhoto: protectedProcedure
    .input(z.object({
      petId: z.number(),
      url: z.string().min(1),
      storageKey: z.string().min(1),
      caption: z.string().max(500).optional(),
      appointmentId: z.number().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");
      const [pet] = await db
        .select({ id: pets.id, tenantId: pets.tenantId })
        .from(pets)
        .where(eq(pets.id, input.petId))
        .limit(1);
      if (!pet) throw new Error("Pet not found");
      const [created] = await db.insert(petPhotos).values({
        tenantId: pet.tenantId,
        petId: input.petId,
        appointmentId: input.appointmentId ?? null,
        url: input.url,
        storageKey: input.storageKey,
        caption: input.caption?.trim() || null,
      }).$returningId();
      return { id: created.id };
    }),

  /**
   * Remove a groom photo.
   *
   * operationalProcedure, matching how photos actually get ADDED: the
   * tRPC addPetPhoto is protected, but the route the UI really posts
   * to — /api/upload/pet-groom-photo — accepts any authenticated user,
   * so a restricted groomer can create one. Making the undo stricter
   * than the do would leave the person who made the mistake unable to
   * fix it, which is the whole reason this exists.
   *
   * The caller names the pet as well as the photo. A client record left
   * open goes stale, and deleting by id alone would remove whatever row
   * that id points at by the time the button is pressed.
   */
  deletePetPhoto: operationalProcedure
    .input(z.object({
      photoId: z.number().int().positive(),
      petId: z.number().int().positive(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");
      const [photo] = await db
        .select({ id: petPhotos.id, petId: petPhotos.petId, tenantId: petPhotos.tenantId })
        .from(petPhotos)
        .where(eq(petPhotos.id, input.photoId))
        .limit(1);

      /* The CALLER's salon, resolved from the session — not the photo's
         own tenant, which would make the cross-tenant check compare a
         value with itself and always pass. */
      const tenantId = tenantOf(ctx);
      const verdict = petPhotoDeletionVerdict(photo, {
        photoId: input.photoId,
        petId: input.petId,
        tenantId,
      });
      /* Already gone is success. Two people on the same record will both
         press delete, and the second must not see an error for a photo
         that is in the state they asked for. */
      if (!verdict.allowed && verdict.reason === "not_found") return { deleted: false };
      if (!verdict.allowed) throw new TRPCError({ code: "BAD_REQUEST", message: verdict.message });

      /* Both ids in the WHERE, not just the one that was checked: the
         read and the delete are separate statements, so the guard above
         is advisory and this is what actually binds. */
      await db.delete(petPhotos).where(
        and(
          eq(petPhotos.id, input.photoId),
          eq(petPhotos.petId, input.petId),
          eq(petPhotos.tenantId, tenantId),
        ),
      );
      /*
       * The deleted photo may have been the dog's face, and the cached
       * thumbnail does not know that. Without this the delete succeeds
       * and the board carries on drawing the photo that was removed —
       * which is exactly how this looked to the groomer who reported
       * being unable to take the wrong dog's picture off a file.
       */
      forgetPetThumb(input.petId);
      return { deleted: true };
    }),

  getProfile: protectedProcedure
    .input(z.object({ clientId: z.number() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return null;
      // Client details
      const [client] = await db
        .select(CLIENT_PUBLIC_COLUMNS)
        .from(clients)
        .where(eq(clients.id, input.clientId))
        .limit(1);
      if (!client) return null;
      // Pets
      const clientPets = await db
        .select({
          id: pets.id,
          name: pets.name,
          breed: pets.breed,
          species: pets.species,
          gender: pets.gender,
          weightKg: pets.weightKg,
          weight: pets.weight,
          sizeBand: pets.sizeBand,
          sizeBandSource: pets.sizeBandSource,
          /** The groomer this dog usually goes to. */
          preferredGroomerId: pets.preferredGroomerId,
          /** Not a real customer's dog — kept out of the salon's figures. */
          isTest: pets.isTest,
          coatType: pets.coatType,
          colour: pets.colour,
          desexed: pets.desexed,
          behaviourNotes: pets.behaviourNotes,
          groomingNotes: pets.groomingNotes,
          alertLevel: pets.alertLevel,
          warnings: pets.warnings,
          /** MoeGo's own tags — "✂5f, #7f, No cologne, SENSITIVE". */
          moegoCodeLabels: pets.moegoCodeLabels,
          familyGroupId: pets.familyGroupId,
          dateOfBirth: pets.dateOfBirth,
          createdAt: pets.createdAt,
          status: pets.status,
          departedAt: pets.departedAt,
        })
        .from(pets)
        .where(eq(pets.clientId, input.clientId));
      const additionalContacts = await db.select({
        id: clientContacts.id,
        name: clientContacts.name,
        phone: clientContacts.phone,
        email: clientContacts.email,
        relationship: clientContacts.relationship,
        createdAt: clientContacts.createdAt,
      }).from(clientContacts)
        .where(and(eq(clientContacts.clientId, input.clientId), eq(clientContacts.tenantId, client.tenantId)))
        .orderBy(asc(clientContacts.name));
      const petIds = clientPets.map(pet => pet.id);
      const clientPhotos = petIds.length > 0
        ? await db
          .select({
            id: petPhotos.id,
            petId: petPhotos.petId,
            url: petPhotos.url,
            caption: petPhotos.caption,
            takenAt: petPhotos.takenAt,
            appointmentId: petPhotos.appointmentId,
          })
          .from(petPhotos)
          .where(inArray(petPhotos.petId, petIds))
          .orderBy(desc(petPhotos.takenAt))
        : [];
      // Memberships
      const clientMemberships = await db
        .select({
          id: memberships.id,
          name: memberships.name,
          tier: memberships.tier,
          serviceType: memberships.serviceType,
          status: memberships.status,
          pricePerCycle: memberships.pricePerCycle,
          billingCycleWeeks: memberships.billingCycleWeeks,
          // Both read by the "one payment" offer (shared/familyBilling.ts):
          // a monthly plan is not offered, and while the feature is being
          // proven only test memberships are.
          billingCycle: memberships.billingCycle,
          isTest: memberships.isTest,
          nextBillingDate: memberships.nextBillingDate,
          // So the badge can say whether Groomigo can actually charge this,
          // rather than trusting the status column — see
          // shared/membershipBillingState.ts.
          stripeSubscriptionId: memberships.stripeSubscriptionId,
          gatewaySubscriptionId: memberships.gatewaySubscriptionId,
          // `cash` is a prepaid plan: badge "Prepaid", no billing controls.
          paymentGateway: memberships.paymentGateway,
          bookingSuspended: memberships.bookingSuspended,
          // So the client's page can tell a failed-payment suspension from a
          // holiday pause and offer Retry payment (shared/membershipBillingState.ts).
          failedPaymentCount: memberships.failedPaymentCount,
          // So the client card can show the same Pause / Resume controls as
          // the Memberships list, with the restart date (Andy, 25/11/2026).
          pauseMode: memberships.pauseMode,
          pauseResumesAt: memberships.pauseResumesAt,
          startedAt: memberships.startedAt,
          cancelledAt: memberships.cancelledAt,
          petId: memberships.petId,
          petName: pets.name,
          petBreed: pets.breed,
        })
        .from(memberships)
        .leftJoin(pets, eq(memberships.petId, pets.id))
        .where(eq(memberships.clientId, input.clientId))
        .orderBy(desc(memberships.startedAt));
      /*
       * The dogs each plan covers, not just the dog it is filed under.
       *
       * `membership_pets` is how one plan covers a household's second
       * dog, and reading `memberships.pet_id` alone made that dog
       * invisible on this page: no tier colour on its card, and — the
       * part that actually costs something — if it had died, staff were
       * never offered the transfer-or-remove dialog for the plan paying
       * for it, because that list is built from the same map.
       *
       * The booking path fixed its half of this already. See
       * getAppointmentMembershipCoverage, whose own comment records that
       * booking only the SECOND dog of an "x2" plan used to fetch no
       * membership at all and priced the dog as though the client had
       * no plan.
       */
      const coveredPlanIds = clientMemberships.map(m => m.id);
      const assignedPetRows = coveredPlanIds.length === 0 ? [] : await db
        .select({ membershipId: membershipPets.membershipId, petId: membershipPets.petId })
        .from(membershipPets)
        .where(and(
          eq(membershipPets.tenantId, client.tenantId),
          inArray(membershipPets.membershipId, coveredPlanIds),
        ));
      const assignedByMembership = new Map<number, number[]>();
      for (const row of assignedPetRows) {
        assignedByMembership.set(row.membershipId, [
          ...(assignedByMembership.get(row.membershipId) ?? []), row.petId,
        ]);
      }
      // How often each plan's payment has ever been declined (Lauren,
      // 26/11/2026: "I think we need to record how many times it happens").
      const profileDeclines = coveredPlanIds.length === 0
        ? new Map<number, DeclineHistory>()
        : declineHistoryByMembership(await db
            .select({ membershipId: membershipPayments.membershipId, createdAt: membershipPayments.createdAt })
            .from(membershipPayments)
            .where(and(
              inArray(membershipPayments.membershipId, coveredPlanIds),
              eq(membershipPayments.status, "failed"),
            )));
      const clientMembershipsWithCover = clientMemberships.map(m => ({
        ...m,
        declineHistory: profileDeclines.get(m.id) ?? NO_DECLINES,
        coveredPetIds: planCoveredPetIds({
          petId: m.petId,
          assignedPetIds: assignedByMembership.get(m.id),
        }),
      }));
      const clientPetMembershipEvents = await db
        .select({
          id: petMembershipEvents.id,
          petId: petMembershipEvents.petId,
          membershipId: petMembershipEvents.membershipId,
          replacementPetId: petMembershipEvents.replacementPetId,
          eventType: petMembershipEvents.eventType,
          note: petMembershipEvents.note,
          changedAt: petMembershipEvents.createdAt,
          changedByName: users.name,
        })
        .from(petMembershipEvents)
        .leftJoin(users, eq(petMembershipEvents.changedByUserId, users.id))
        .where(eq(petMembershipEvents.clientId, input.clientId))
        .orderBy(desc(petMembershipEvents.createdAt))
        .limit(100);
      // Appointments (last 100)
      const clientAppointments = await db
        .select({
          id: appointments.id,
          scheduledStart: appointments.scheduledStart,
          scheduledEnd: appointments.scheduledEnd,
          serviceType: appointments.serviceType,
          workflowState: appointments.workflowState,
          status: appointments.status,
          price: appointments.price,
          // Where this booking came from. A MoeGo import keeps its
          // original price by design (Andy, 22/10/2026), so the
          // surfaces that let somebody change a price say which
          // rows those are.
          moegoAppointmentId: appointments.moegoAppointmentId,
          paymentStatus: appointments.paymentStatus,
          notes: appointments.notes,
          staffId: appointments.staffId,
          petId: appointments.petId,
          // Which rows are the same booking (shared/familyBookingRows.ts).
          sessionId: appointments.sessionId,
          petName: pets.name,
          petBreed: pets.breed,
          staffName: staff.name,
        })
        .from(appointments)
        .leftJoin(pets, eq(appointments.petId, pets.id))
        .leftJoin(staff, eq(appointments.staffId, staff.id))
        .where(eq(appointments.clientId, input.clientId))
        .orderBy(desc(appointments.scheduledStart))
        // 200, matching the style notes beside them. Checked against the
        // live data on 22/10/2026: five clients are over 100 and the
        // busiest has 177, so nobody's history is cut at this figure.
        // It also feeds the Bookings tab's pagination, so the five who
        // were truncated now get their older pages back too.
        .limit(200);

      /**
       * How each dog has been cut, for the notes archive on its card.
       *
       * Keyed off the PET rather than the appointment, because a style
       * note outlives the booking it was written on — `appointmentId` is
       * nullable and is deliberately nulled when a booking is deleted
       * (see the restore snapshot above). Going through appointments
       * would silently drop every note whose groom was later cancelled,
       * which is exactly the history a groomer wants.
       *
       * Staff-only, like the appointment notes beside them: neither is
       * selected by buildClientPortalPayload.
       */
      const clientPetIds = clientPets.map((pet) => pet.id);
      const clientStyleNotes = clientPetIds.length === 0 ? [] : await db
        .select({
          id: groomStyleNotes.id,
          petId: groomStyleNotes.petId,
          createdAt: groomStyleNotes.createdAt,
          note: groomStyleNotes.note,
          warnings: groomStyleNotes.warnings,
          serviceType: groomStyleNotes.serviceType,
          bladeSize: groomStyleNotes.bladeSize,
          combSize: groomStyleNotes.combSize,
          bodyLength: groomStyleNotes.bodyLength,
          headStyle: groomStyleNotes.headStyle,
          faceStyle: groomStyleNotes.faceStyle,
          earStyle: groomStyleNotes.earStyle,
          legStyle: groomStyleNotes.legStyle,
          tailStyle: groomStyleNotes.tailStyle,
          staffName: staff.name,
        })
        .from(groomStyleNotes)
        .leftJoin(staff, eq(groomStyleNotes.staffId, staff.id))
        .where(and(
          eq(groomStyleNotes.tenantId, tenantOf(ctx)),
          inArray(groomStyleNotes.petId, clientPetIds),
        ))
        .orderBy(desc(groomStyleNotes.createdAt))
        .limit(200);

      // Membership payments (last 50)
      const membershipIds = clientMemberships.map(m => m.id);
      let payments: { id: number; amount: string; status: string; paidAt: Date | null; membershipName: string | null; petName: string | null; stripeInvoiceId: string | null; membershipId: number; createdAt: Date }[] = [];
      if (membershipIds.length > 0) {
        payments = await db
          .select({
            id: membershipPayments.id,
            amount: membershipPayments.amount,
            status: membershipPayments.status,
            paidAt: membershipPayments.paidAt,
            membershipName: memberships.name,
            // Which dog, and which Stripe invoice: rows from one invoice are
            // one payment on the client's card (shared/familyBilling.ts).
            petName: pets.name,
            stripeInvoiceId: membershipPayments.stripeInvoiceId,
            // Two rows for one membership on one invoice are two attempts
            // (ticket 0144); createdAt dates a failed one, which has no paidAt.
            membershipId: membershipPayments.membershipId,
            createdAt: membershipPayments.createdAt,
          })
          .from(membershipPayments)
          .leftJoin(memberships, eq(membershipPayments.membershipId, memberships.id))
          .leftJoin(pets, eq(memberships.petId, pets.id))
          .where(inArray(membershipPayments.membershipId, membershipIds))
          // Newest first by when it happened, so failed attempts (no paidAt)
          // sit in time order rather than all at the bottom.
          .orderBy(desc(sql`COALESCE(${membershipPayments.paidAt}, ${membershipPayments.createdAt})`), desc(membershipPayments.id))
          .limit(50);
      }
      return { client, contacts: additionalContacts, pets: clientPets, memberships: clientMembershipsWithCover, appointments: clientAppointments, styleNotes: clientStyleNotes, payments, photos: clientPhotos, petMembershipEvents: clientPetMembershipEvents };
    }),

  /**
   * Add somebody else who may be rung about this client.
   *
   * operationalProcedure since 14/10/2026, same instruction as
   * clients.create and pets.create: the person who learns that the
   * daughter does the pickup is whoever is on the desk, and routing it
   * through an owner means it goes on the whiteboard instead.
   *
   * removeContact stays admin-only. Adding a contact is additive and
   * harmless; deleting one clears it off future bookings and destroys the
   * only record of the name and number.
   */
  addContact: operationalProcedure
    .input(z.object({ clientId: z.number().int().positive(), name: z.string().trim().min(1).max(255), phone: z.string().trim().min(6).max(30), email: z.string().email().optional().or(z.literal("")), relationship: z.string().trim().max(100).optional() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");
      // The role guard first, then the caller's own salon. This wrote
      // `tenantId: client.tenantId` with no check on who was asking, so an
      // admin of another salon could already file a contact against a
      // Barkin' Beautiful client. Latent while this was owner-only; not
      // something to leave behind when opening it to every groomer.
      const portalStaff = await requireApprovedStaffTenant(db, ctx.user);
      const callerTenantId = ctx.tenantId ?? null;
      if (callerTenantId === null) throw new Error("No salon on this session");
      if (portalStaff && portalStaff.tenantId !== callerTenantId) {
        throw new Error("This client is not available to your salon staff profile");
      }
      const [client] = await db.select({ id: clients.id, tenantId: clients.tenantId }).from(clients).where(eq(clients.id, input.clientId)).limit(1);
      if (!client || client.tenantId !== callerTenantId) throw new Error("Client not found");
      const [result] = await db.insert(clientContacts).values({
        tenantId: client.tenantId,
        clientId: client.id,
        name: input.name,
        phone: input.phone,
        email: input.email?.trim() || null,
        relationship: input.relationship?.trim() || null,
      });
      return { id: Number((result as any).insertId) };
    }),


  /**
   * Correct a contact already on a client.
   *
   * Lauren, 30/10/2026: "It won't let me edit the phone number." There
   * was `addContact` and `removeContact` and nothing in between, so a
   * mistyped number could only be fixed by deleting the contact and
   * typing it again — which loses the record on any booking pointing at
   * it, because `appointments.contact_id` references the row.
   *
   * `operationalProcedure`, matching addContact: the groomer who took
   * the number down wrong is the one who notices, and sending them to
   * find an owner to fix a typo is how the wrong number survives.
   */
  updateContact: operationalProcedure
    .input(z.object({
      contactId: z.number().int().positive(),
      name: z.string().trim().min(1).max(255).optional(),
      /** Same reasoning as clients.updateDetails: no format is enforced. */
      phone: z.string().trim().min(6).max(30).optional(),
      email: z.string().email().optional().or(z.literal("")),
      relationship: z.string().trim().max(100).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");
      // The same two-step guard addContact uses: role first, then the
      // caller's own salon.
      const portalStaff = await requireApprovedStaffTenant(db, ctx.user);
      const callerTenantId = ctx.tenantId ?? null;
      if (callerTenantId === null) throw new Error("No salon on this session");
      if (portalStaff && portalStaff.tenantId !== callerTenantId) {
        throw new Error("This client is not available to your salon staff profile");
      }

      const [contact] = await db
        .select({ id: clientContacts.id, tenantId: clientContacts.tenantId, clientId: clientContacts.clientId })
        .from(clientContacts)
        .where(eq(clientContacts.id, input.contactId))
        .limit(1);
      if (!contact || contact.tenantId !== callerTenantId) throw new Error("Contact not found");

      const updates: Record<string, unknown> = {};
      if (input.name !== undefined) updates.name = input.name;
      if (input.phone !== undefined) updates.phone = input.phone;
      if (input.email !== undefined) updates.email = input.email.trim() || null;
      if (input.relationship !== undefined) updates.relationship = input.relationship.trim() || null;
      // Nothing to change is not an error — it just does nothing.
      if (Object.keys(updates).length > 0) {
        await db.update(clientContacts)
          .set(updates)
          .where(and(eq(clientContacts.id, contact.id), eq(clientContacts.tenantId, callerTenantId)));
      }
      return { success: true, clientId: contact.clientId };
    }),

  removeContact: adminProcedure
    .input(z.object({ contactId: z.number(), clientId: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");
      const [contact] = await db.select({ id: clientContacts.id, clientId: clientContacts.clientId })
        .from(clientContacts)
        .where(and(eq(clientContacts.id, input.contactId), eq(clientContacts.clientId, input.clientId)))
        .limit(1);
      if (!contact) throw new Error("Contact not found for this client");
      // Release FUTURE bookings pointing at this contact. There is no FK,
      // so without this an upcoming appointment keeps a dangling id.
      //
      // Deliberately not past ones. Clearing those would rewrite history: a
      // finished groom would read as "the client" when somebody else
      // actually collected the dog, and nothing else records who. A
      // dangling id on a past booking is tolerated by the read helpers — it
      // falls back to the client, and the card says the contact is gone.
      //
      // One transaction, because an UPDATE and a DELETE that are not atomic
      // can leave bookings cleared with the contact still on file.
      await db.transaction(async (tx) => {
        await tx.update(appointments)
          .set({ contactId: null, updatedAt: new Date() })
          .where(and(
            eq(appointments.contactId, contact.id),
            gte(appointments.scheduledStart, new Date()),
          ));
        await tx.delete(clientContacts).where(eq(clientContacts.id, contact.id));
      });
      return { success: true };
    }),

  /**
   * The people who may be rung about this client, for the appointment
   * card's picker and the workflow board.
   *
   * operationalProcedure, unlike getProfile which carries the same data:
   * getProfile is protectedProcedure and so rejects staff outright, and a
   * groomer on the floor deciding who to ring is exactly the person who
   * needs this. It returns contact details and nothing else about the
   * client, so it is not a way around getProfile.
   *
   * The client is checked against the caller's own salon. enforceTenant
   * guards the tenantId FIELD, but nothing stops a request pairing its own
   * tenant id with another salon's clientId.
   */
  listContacts: operationalProcedure
    .input(z.object({ clientId: z.number().int().positive() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      // The role guard runs BEFORE the client lookup. The other way round a
      // caller whose role is refused gets [] for an id that does not exist
      // and an error for one that does, which is a client-id oracle.
      const portalStaff = await requireApprovedStaffTenant(db, ctx.user);
      // Checked against the tenant on the SESSION, not against portalStaff.
      // requireApprovedStaffTenant returns null for every unrestricted role,
      // so a check written as `portalStaff && ...` is skipped for admins
      // entirely — and salonSignup.create is public, so the admin of a
      // self-registered trial salon could have read this salon's contacts.
      // Fails closed: no tenant on the session means no contacts.
      const callerTenantId = ctx.tenantId ?? null;
      if (callerTenantId === null) return [];
      if (portalStaff && portalStaff.tenantId !== callerTenantId) return [];
      const [client] = await db
        .select({ tenantId: clients.tenantId })
        .from(clients)
        .where(eq(clients.id, input.clientId))
        .limit(1);
      // Silent rather than an error, for the same oracle reason.
      if (!client || client.tenantId !== callerTenantId) return [];
      return db
        .select({
          id: clientContacts.id,
          name: clientContacts.name,
          phone: clientContacts.phone,
          relationship: clientContacts.relationship,
        })
        .from(clientContacts)
        .where(and(
          eq(clientContacts.clientId, input.clientId),
          eq(clientContacts.tenantId, callerTenantId),
        ))
        .orderBy(asc(clientContacts.name));
    }),
});

// ─── Pets ─────────────────────────────────────────────────────────────────────
const petsRouter = router({
  /**
   * The breeds this salon actually uses, commonest first.
   *
   * Read from the dogs on file rather than held as a fixed list. 360
   * distinct breeds came across in the MoeGo import, spelled
   * consistently — no case or punctuation variants at all — so the
   * column already IS the catalogue, and it stays current on its own as
   * staff add dogs.
   *
   * A hardcoded list would be wrong twice over: it would drift the first
   * time somebody typed a breed that was not on it, and it would be
   * Barkin' Beautiful's list shipped to every other salon. This is
   * per-tenant by construction.
   *
   * Ordered by how many dogs have it, because a picker that opens on
   * Cavoodle, Maltese and Shih Tzu is answering the question most of the
   * time before anyone types.
   */
  listBreeds: operationalProcedure
    .input(z.object({ tenantId: z.number().default(1) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      const rows = await db
        .select({ breed: pets.breed, dogs: sql<number>`COUNT(*)` })
        .from(pets)
        .where(and(
          eq(pets.tenantId, tenantOf(ctx, input)),
          isNotNull(pets.breed),
          ne(pets.breed, ""),
        ))
        .groupBy(pets.breed)
        .orderBy(sql`COUNT(*) DESC`);
      const inUse = rows
        .map((row) => ({ breed: (row.breed ?? "").trim(), dogs: Number(row.dogs) }))
        .filter((row) => row.breed !== "");

      /**
       * The salon's own breeds first, then the rest of MoeGo's catalogue.
       *
       * Ordering is the whole point. Cavoodle, Maltese and Shih Tzu are
       * 3,000 of this salon's dogs and belong at the top; Xoloitzcuintli
       * is in the list because somebody might one day bring one. Sorting
       * the 630 alphabetically and leaving it at that would bury the
       * three breeds that answer most of the question.
       *
       * Matched case-insensitively so "Poodle (Toy)" already on file is
       * not offered twice.
       */
      const used = new Set(inUse.map((row) => row.breed.toLowerCase()));
      const rest = DOG_BREED_CATALOGUE
        .filter((breed) => !used.has(breed.toLowerCase()))
        .map((breed) => ({ breed, dogs: 0 }));
      return [...inUse, ...rest];
    }),

  listByClient: operationalProcedure
    .input(z.object({ clientId: z.number() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      const portalStaff = await requireApprovedStaffTenant(db, ctx.user);
      if (portalStaff) {
        const [client] = await db.select({ tenantId: clients.tenantId }).from(clients).where(eq(clients.id, input.clientId)).limit(1);
        if (!client || client.tenantId !== portalStaff.tenantId) throw new Error("This client is not available to your salon staff profile");
      }
      // Archived dogs are left out: this list feeds the booking dialogs,
      // and an archived dog is one nobody should be offered. See
      // shared/petArchive.ts. Departed dogs stay, struck through.
      const rows = await db.select().from(pets).where(and(eq(pets.clientId, input.clientId), ne(pets.status, "archived")));
      // isVip: on an active plan, including the second dog on an x2 plan.
      const tenantId = rows[0]?.tenantId;
      const vip = tenantId ? await loadVipMembers(db, tenantId, { petIds: rows.map((p) => p.id) }) : { pets: new Set<number>() };
      return rows.map((p) => ({ ...p, isVip: vip.pets.has(p.id) }));
    }),

  /**
   * Add a dog to a client.
   *
   * operationalProcedure since 13/10/2026, same instruction as
   * clients.create: the person taking the booking is the one who has the
   * dog's name and weight in front of them.
   *
   * The client is checked against the caller's own salon. enforceTenant
   * guards the `tenantId` FIELD, but nothing stopped a request pairing
   * its own tenant id with another salon's clientId — which would have
   * attached a dog to a stranger's record and filed it under the wrong
   * salon. Latent while this was owner-only and one tenant; not something
   * to leave behind when opening it to every groomer.
   */
  create: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      clientId: z.number(),
      name: z.string(),
      breed: z.string().optional(),
      weightKg: z.string().optional(),
      coatType: z.string().optional(),
      colour: z.string().optional(),
      gender: z.enum(["male", "female", "unknown"]).default("unknown"),
      desexed: z.boolean().default(false),
      behaviourNotes: z.string().optional(),
      groomingNotes: z.string().optional(),
      // The size band a staff member picked while adding the dog. Most
      // new dogs arrive without a weight — 10,372 of 12,552 on file have
      // none — and the band is what prices the groom, so capturing it at
      // intake is the cheapest moment there is.
      sizeBand: z.enum(SIZE_BAND_IDS as unknown as [string, ...string[]]).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const tenantId = tenantOf(ctx, input);
      const [owner] = await db
        .select({ id: clients.id, tenantId: clients.tenantId })
        .from(clients)
        .where(eq(clients.id, input.clientId))
        .limit(1);
      if (!owner || owner.tenantId !== tenantId) {
        throw new Error("That client is not available to your salon");
      }
      const { sizeBand, weightKg, ...rest } = input;
      // A recorded weight is better evidence than a picked band, so it
      // derives the band itself and wins. petWeightUpdate owns that rule
      // and writes both weight columns, which different screens read.
      const fromWeight = weightKg !== undefined && weightKg.trim() !== ""
        ? petWeightUpdate(Number(weightKg))
        : null;
      const [result] = await db.insert(pets).values({
        ...rest,
        tenantId,
        ...(fromWeight
          ? { weightKg: fromWeight.weightKg, weight: fromWeight.weight, sizeBand: fromWeight.sizeBand as any, sizeBandSource: fromWeight.sizeBandSource }
          : sizeBand
            ? { sizeBand: sizeBand as any, sizeBandSource: "manual" }
            : {}),
      });
      return { success: true, id: (result as any).insertId as number };
    }),

  updateWeight: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      petId: z.number(),
      weightKg: z.number().finite().min(0).max(80).nullable(),
      note: z.string().max(255).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const portalStaff = await requireApprovedStaffTenant(db, ctx.user);
      if (portalStaff && portalStaff.tenantId !== tenantOf(ctx, input)) {
        throw new Error("This pet is not available to your salon staff profile");
      }
      const [pet] = await db.select({ id: pets.id, tenantId: pets.tenantId, sizeBand: pets.sizeBand })
        .from(pets)
        .where(and(eq(pets.id, input.petId), eq(pets.tenantId, tenantOf(ctx, input))))
        .limit(1);
      if (!pet) throw new Error("Pet not found");
      // What this writes — both weight columns, and the band when there is
      // one — is decided in shared/petWeight.ts and tested there.
      const update = petWeightUpdate(input.weightKg);

      /*
       * The same write appends to the history, rather than a second
       * procedure doing it. One write path means "the dog's current
       * weight" and "the dog's weight history" cannot disagree — two
       * entry points would drift the first time one of them was called
       * from somewhere new.
       *
       * IN ONE TRANSACTION, or that claim is just a comment: two
       * auto-committed statements can leave the pet's weight changed
       * with nothing in the history, which is the exact disagreement
       * the single write path exists to prevent.
       *
       * The history stores `update.weightKg` — the very string written
       * to the pet — rather than re-rounding the input. toFixed(1) on
       * one and toFixed(2) on the other would have let history hold
       * 12.34 for a dog recorded as 12.3.
       *
       * Only for a real figure. Clearing a weight is not a weighing:
       * recording that a dog weighs nothing would put a zero on the
       * graph and make every trend after it a recovery.
       */
      await db.transaction(async (tx) => {
        await tx.update(pets).set(update).where(eq(pets.id, pet.id));
        if (update.weightKg !== null) {
          await tx.insert(petWeights).values({
            tenantId: pet.tenantId,
            petId: pet.id,
            weightKg: update.weightKg,
            recordedByUserId: Number(ctx.user.id) || null,
            note: input.note ?? null,
          });
        }
      });
      // Whether the weight moved the dog into another size band — which
      // is what its price hangs off. The screen uses it to ask about the
      // dog's upcoming bookings (shared/sizeChangePricing.ts); nothing is
      // repriced here.
      const sizeBandChanged = update.sizeBand !== undefined && update.sizeBand !== pet.sizeBand;
      return { success: true, weightKg: update.weightKg, sizeBand: update.sizeBand ?? null, sizeBandChanged };
    }),

  /**
   * Every weighing on record for one dog, oldest first.
   *
   * operationalProcedure, like updateWeight beside it: a dog is weighed on
   * the salon floor at its groom, so a restricted groomer must be able to
   * both take the reading and see what it was last time. It carries no
   * contact details and no money.
   *
   * The trend and the "worth mentioning to the owner" threshold are
   * shared/petWeightHistory.ts, not here, so the graph and any future
   * caller read the same rule.
   */
  weightHistory: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      petId: z.number(),
      limit: z.number().int().min(1).max(200).default(50),
    }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const tenantId = tenantOf(ctx, input);
      const portalStaff = await requireApprovedStaffTenant(db, ctx.user);
      if (portalStaff && portalStaff.tenantId !== tenantId) {
        throw new Error("This pet is not available to your salon staff profile");
      }
      const rows = await db
        .select({
          id: petWeights.id,
          weightKg: petWeights.weightKg,
          recordedAt: petWeights.recordedAt,
          note: petWeights.note,
          appointmentId: petWeights.appointmentId,
        })
        .from(petWeights)
        .where(and(eq(petWeights.tenantId, tenantId), eq(petWeights.petId, input.petId)))
        .orderBy(desc(petWeights.recordedAt))
        .limit(input.limit);
      // Newest first out of the database so the limit keeps the RECENT
      // readings; oldest first on the way out, which is how a graph and
      // weightTrend both want them.
      return { entries: rows.reverse() };
    }),

  /**
   * Set a dog's size band by hand.
   *
   * operationalProcedure: a groomer who has just had the dog on the table
   * knows its size better than a service name does, and this is the one
   * place that knowledge can be recorded without weighing it.
   *
   * Marked "manual", which the MoeGo import never overwrites.
   */
  updateSizeBand: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      petId: z.number(),
      sizeBand: z.enum(SIZE_BAND_IDS as unknown as [string, ...string[]]).nullable(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const portalStaff = await requireApprovedStaffTenant(db, ctx.user);
      if (portalStaff && portalStaff.tenantId !== tenantOf(ctx, input)) {
        throw new Error("This pet is not available to your salon staff profile");
      }
      const [pet] = await db.select({ id: pets.id, sizeBand: pets.sizeBand })
        .from(pets)
        .where(and(eq(pets.id, input.petId), eq(pets.tenantId, tenantOf(ctx, input))))
        .limit(1);
      if (!pet) throw new Error("Pet not found");
      await db.update(pets)
        .set({
          sizeBand: input.sizeBand as any,
          sizeBandSource: input.sizeBand === null ? null : "manual",
        })
        .where(eq(pets.id, pet.id));
      return {
        success: true,
        sizeBand: input.sizeBand,
        // Same signal as updateWeight: the size the price hangs off moved.
        sizeBandChanged: input.sizeBand !== null && input.sizeBand !== pet.sizeBand,
      };
    }),

  /**
   * What a dog's new size means for the bookings it already has.
   *
   * Asked by the screen straight after a weight or size change moved the
   * dog into another band (Andy, 18/11/2026). For each upcoming booking
   * it returns the price on it now and the price list's three rates for
   * that service at the dog's CURRENT size, so staff can pick one, type
   * their own, or leave it. It changes nothing; the save goes through
   * calendar.updateDetails like any other price edit.
   *
   * operationalProcedure, like updateWeight and updateDetails beside it:
   * the dog is weighed on the floor, and whoever weighs it is who is
   * asked. It carries the dog's own bookings and prices, nothing else.
   */
  sizePriceReview: operationalProcedure
    .input(z.object({ tenantId: z.number().default(1), petId: z.number().int().positive() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const tenantId = tenantOf(ctx, input);
      const portalStaff = await requireApprovedStaffTenant(db, ctx.user);
      if (portalStaff && portalStaff.tenantId !== tenantId) {
        throw new Error("This pet is not available to your salon staff profile");
      }
      const [pet] = await db.select({ id: pets.id, name: pets.name, sizeBand: pets.sizeBand })
        .from(pets)
        .where(and(eq(pets.id, input.petId), eq(pets.tenantId, tenantId)))
        .limit(1);
      if (!pet) throw new Error("Pet not found");

      const rows = await db
        .select({
          id: appointments.id,
          scheduledStart: appointments.scheduledStart,
          serviceType: appointments.serviceType,
          price: appointments.price,
          membershipId: appointments.membershipId,
          discountPercent: appointments.discountPercent,
          billedTotalOverride: appointments.billedTotalOverride,
        })
        .from(appointments)
        .where(and(
          eq(appointments.tenantId, tenantId),
          eq(appointments.petId, pet.id),
          eq(appointments.workflowState, "scheduled"),
          notInArray(appointments.status, ["cancelled", "no_show"]),
          gte(appointments.scheduledStart, new Date()),
        ))
        .orderBy(asc(appointments.scheduledStart), asc(appointments.id));

      // The membership this dog is on, by name only: the plan is sold by
      // size, so a dog that has changed band may be on the wrong one. Said
      // to staff; never changed from here.
      // Both ways a dog can be on a plan: as the plan's own dog, or as
      // one of the extra dogs a multi-dog plan covers (membership_pets).
      const coveredBy = await db
        .select({ membershipId: membershipPets.membershipId })
        .from(membershipPets)
        .where(and(eq(membershipPets.tenantId, tenantId), eq(membershipPets.petId, pet.id)));
      const coveringIds = coveredBy.map((row: any) => row.membershipId as number);
      const plans = await db
        .select({ id: memberships.id, name: memberships.name })
        .from(memberships)
        .where(and(
          eq(memberships.tenantId, tenantId),
          eq(memberships.status, "active"),
          coveringIds.length > 0
            ? or(eq(memberships.petId, pet.id), inArray(memberships.id, coveringIds))
            : eq(memberships.petId, pet.id),
        ))
        .orderBy(asc(memberships.id));

      // What has already been taken against each booking, so staff are
      // told before they change a price that somebody has part-paid.
      const bookingIds = rows.map((row: any) => row.id as number);
      const paidRows = bookingIds.length === 0 ? [] : await db
        .select({ appointmentId: appointmentPayments.appointmentId, paid: sql<string>`COALESCE(SUM(${appointmentPayments.amount}), 0)`.as("paid") })
        .from(appointmentPayments)
        .where(and(eq(appointmentPayments.tenantId, tenantId), inArray(appointmentPayments.appointmentId, bookingIds)))
        .groupBy(appointmentPayments.appointmentId);
      const paidByBooking = new Map<number, number>(paidRows.map((row: any) => [row.appointmentId as number, Number(row.paid)]));

      const catalogue = rows.length === 0 ? [] : await db
        .select({
          id: pricingServices.id,
          name: pricingServices.name,
          legacyServiceType: pricingServices.legacyServiceType,
          weightBand: pricingServices.weightBand,
          priceMode: pricingServices.priceMode,
          priceAud: pricingServices.priceAud,
          sortOrder: pricingServices.sortOrder,
        })
        .from(pricingServices)
        .where(and(
          eq(pricingServices.tenantId, tenantId),
          eq(pricingServices.catalogueType, "service"),
          eq(pricingServices.isActive, true),
          isNotNull(pricingServices.legacyServiceType),
        ));

      return {
        pet: { id: pet.id, name: pet.name as string, sizeBand: pet.sizeBand as string | null },
        membershipName: plans.length > 0 ? plans.map((plan: any) => plan.name as string).join(", ") : null,
        bookings: rows.map((row: any) => ({
          id: row.id as number,
          scheduledStart: row.scheduledStart as Date,
          serviceType: row.serviceType as string,
          currentPrice: row.price as string | null,
          // A groom the membership pays for has no price to change.
          onMembership: row.membershipId !== null,
          // Three things a new price runs into, said before it is chosen:
          // a discount (a new price removes it), a billing override (the
          // bill ignores the price while it is set), and money already taken.
          discountPercent: (row.discountPercent as number | null) ?? null,
          hasBillingOverride: row.billedTotalOverride !== null,
          alreadyPaid: paidByBooking.get(row.id) ?? 0,
          choices: sizePriceChoices({ serviceType: row.serviceType, sizeBand: pet.sizeBand, catalogue }),
        })),
      };
    }),

  /**
   * The groomer this dog usually goes to.
   *
   * The column has existed since the schema was written and nothing has
   * ever read or set it — 0 of 12,552 pets. The salon has been keeping the
   * fact in red marker on the whiteboard instead ("Char", "Ash"), which
   * means it is also the fact the MoeGo import had nothing to fall back on
   * when it could not resolve a staff name. 107 forward bookings landed
   * with nobody against them for want of it.
   *
   * operationalProcedure: a groomer knows which dogs are theirs, and the
   * person taking the booking is who hears "can we have Charlotte again".
   *
   * null clears it, which is a real choice — a dog with no preference is
   * not the same as one whose preference nobody has recorded, but the
   * salon can only express the former.
   */
  /**
   * The codes on a dog — "✂5f, SENSITIVE, PLUCK EARS".
   *
   * `operationalProcedure`, because the person who discovers a dog bites
   * is the groomer holding it, and `protectedProcedure` would reject the
   * restricted staff who most need to record that.
   *
   * Stored as the comma-joined text the import wrote, not as ids: codes
   * are a vocabulary, not an authority, and a groomer may type one that
   * is not in the catalogue (Andy, 22/10/2026). Normalised through
   * parsePetCodes on the way in, so a duplicate or a stray comma cannot
   * be saved.
   */
  updateCodes: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      petId: z.number(),
      codes: z.array(z.string().trim().min(1).max(80)).max(40),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const portalStaff = await requireApprovedStaffTenant(db, ctx.user);
      if (portalStaff && portalStaff.tenantId !== tenantOf(ctx, input)) {
        throw new Error("This pet is not available to your salon staff profile");
      }
      const [pet] = await db.select({ id: pets.id })
        .from(pets)
        .where(and(eq(pets.id, input.petId), eq(pets.tenantId, tenantOf(ctx, input))))
        .limit(1);
      if (!pet) throw new Error("Pet not found");
      // Round-trip through the parser so what is stored is exactly what
      // the rest of the app expects to read back: trimmed, de-duplicated,
      // in order.
      const cleaned = parsePetCodes(input.codes.join(","));
      await db.update(pets)
        .set({ moegoCodeLabels: cleaned.length > 0 ? cleaned.join(", ") : null })
        .where(and(eq(pets.id, input.petId), eq(pets.tenantId, tenantOf(ctx, input))));
      return { success: true, codes: cleaned };
    }),

  updatePreferredGroomer: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      petId: z.number().int().positive(),
      preferredGroomerId: z.number().int().positive().nullable(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const portalStaff = await requireApprovedStaffTenant(db, ctx.user);
      if (portalStaff && portalStaff.tenantId !== tenantOf(ctx, input)) {
        throw new Error("This pet is not available to your salon staff profile");
      }
      const [pet] = await db.select({ id: pets.id })
        .from(pets)
        .where(and(eq(pets.id, input.petId), eq(pets.tenantId, tenantOf(ctx, input))))
        .limit(1);
      if (!pet) throw new Error("Pet not found");
      // The groomer has to work at this salon. Without this a request could
      // point a dog at another tenant's staff id, and the booking dialog
      // would then offer somebody who does not work here — the same hole
      // that addContact and listContacts had.
      if (input.preferredGroomerId !== null) {
        const [member] = await db.select({ id: staff.id })
          .from(staff)
          .where(and(
            eq(staff.id, input.preferredGroomerId),
            eq(staff.tenantId, tenantOf(ctx, input)),
          ))
          .limit(1);
        if (!member) throw new Error("That groomer is not on this salon's team");
      }
      await db.update(pets)
        .set({ preferredGroomerId: input.preferredGroomerId })
        .where(eq(pets.id, pet.id));
      return { success: true, preferredGroomerId: input.preferredGroomerId };
    }),

  /**
   * Mark a dog as not a real customer's.
   *
   * adminProcedure: saying a dog is a fixture takes it out of the salon's
   * figures, which is an owner's call rather than a groomer's.
   *
   * It does NOT hide the dog from the calendar or the board — the point of
   * a test dog is being able to see him while testing. What it stops is his
   * fixture grooms counting as somebody's work, or an inference script
   * reading them as evidence about a real customer.
   */
  /**
   * Correct a dog's details — the name, the breed, the sex.
   *
   * `operationalProcedure`: a misspelled name is noticed by the groomer
   * holding the dog, and protectedProcedure would reject exactly those
   * restricted staff. Weight, size band and preferred groomer have their
   * own procedures already and are not duplicated here.
   */
  updateDetails: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      petId: z.number(),
      name: z.string().trim().min(1).max(100).optional(),
      breed: z.string().trim().max(100).nullable().optional(),
      gender: z.enum(["male", "female", "unknown"]).optional(),
      desexed: z.boolean().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const portalStaff = await requireApprovedStaffTenant(db, ctx.user);
      if (portalStaff && portalStaff.tenantId !== tenantOf(ctx, input)) {
        throw new Error("This pet is not available to your salon staff profile");
      }
      const [pet] = await db.select({ id: pets.id }).from(pets)
        .where(and(eq(pets.id, input.petId), eq(pets.tenantId, tenantOf(ctx, input)))).limit(1);
      if (!pet) throw new Error("Pet not found");
      const updates: Record<string, unknown> = {};
      if (input.name !== undefined) updates.name = input.name;
      if (input.breed !== undefined) updates.breed = input.breed || null;
      if (input.gender !== undefined) updates.gender = input.gender;
      if (input.desexed !== undefined) updates.desexed = input.desexed;
      if (Object.keys(updates).length === 0) return { success: true, changed: false };
      await db.update(pets).set(updates)
        .where(and(eq(pets.id, input.petId), eq(pets.tenantId, tenantOf(ctx, input))));
      return { success: true, changed: true };
    }),

  /**
   * Delete a dog outright — for a row that should never have existed.
   *
   * `adminProcedure`, and guarded: a dog with ANY history is refused,
   * because removing it would orphan appointments, invoices and the
   * timing analytics. See shared/petDeletion.ts for why this exists at
   * all — without it, staff retired duplicates by marking them dead, and
   * five of seven "departed" dogs on 19/10/2026 were duplicates.
   *
   * `check: true` asks without deleting, so the UI can warn first.
   */
  remove: adminProcedure
    .input(z.object({ tenantId: z.number().default(1), petId: z.number(), check: z.boolean().default(false) }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const tenantId = tenantOf(ctx, input);
      const [pet] = await db.select({ id: pets.id, name: pets.name, clientId: pets.clientId })
        .from(pets).where(and(eq(pets.id, input.petId), eq(pets.tenantId, tenantId))).limit(1);
      if (!pet) throw new Error("Pet not found");

      const count = async (table: any, column: any) => {
        const [row] = await db.select({ n: sql<number>`COUNT(*)` }).from(table).where(eq(column, pet.id));
        return Number(row?.n ?? 0);
      };
      const history = {
        appointments: await count(appointments, appointments.petId),
        memberships: await count(memberships, memberships.petId),
        photos: await count(petPhotos, petPhotos.petId),
        styleNotes: await count(groomStyleNotes, groomStyleNotes.petId),
      };
      const verdict = canDeletePet(history);
      if (input.check) return { checked: true as const, petName: pet.name, verdict, history };
      if (!verdict.canDelete) throw new Error(verdict.reason);

      // Nothing references it, so there is nothing to cascade. The event
      // trail is kept: it records that a row existed and was removed.
      // Same reason as clients.delete above: no FK, so the weighings would
      // outlive the dog.
      await db.delete(petWeights).where(and(eq(petWeights.petId, pet.id), eq(petWeights.tenantId, tenantId)));
      await db.delete(pets).where(and(eq(pets.id, pet.id), eq(pets.tenantId, tenantId)));
      return { checked: false as const, success: true, petName: pet.name, clientId: pet.clientId };
    }),

  /**
   * Archive a dog: off every booking list, history kept, restorable.
   *
   * Andy, 10/11/2026: "Let's make an 'archive dog' button." For a dog that
   * no longer comes, or a duplicate record — the cases that until now could
   * only be retired by recording a death. See shared/petArchive.ts.
   *
   * `operationalProcedure`: Andy, 10/11/2026, "All groomers should have
   * access." Safe to open because of what it refuses (below) and because
   * Restore undoes it; `archived_by_user_id` says who did it. Unlike
   * `remove` and `markDeparted` beside it, which stay admin-only.
   *
   * Refused while the dog has upcoming bookings or is on an active
   * membership, rather than cancelling them: a cancellation can text a
   * client and ending a plan moves money, and an archive button must do
   * neither. `check: true` asks without archiving, so the UI can warn first.
   */
  archive: operationalProcedure
    .input(z.object({ tenantId: z.number().default(1), petId: z.number(), check: z.boolean().default(false) }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const tenantId = tenantOf(ctx, input);
      const [pet] = await db.select({ id: pets.id, name: pets.name, clientId: pets.clientId, status: pets.status })
        .from(pets).where(and(eq(pets.id, input.petId), eq(pets.tenantId, tenantId))).limit(1);
      if (!pet) throw new Error("Pet not found");

      const [upcoming] = await db.select({ n: sql<number>`COUNT(*)` }).from(appointments).where(and(
        eq(appointments.tenantId, tenantId),
        eq(appointments.petId, pet.id),
        gte(appointments.scheduledStart, new Date()),
        notInArray(appointments.workflowState, ["cancelled", "no_show"]),
      ));
      // Both ways a dog can be on a plan: as the plan's own dog, and as a
      // covered extra in membership_pets.
      const held = await db.select({ name: memberships.name }).from(memberships).where(and(
        eq(memberships.tenantId, tenantId),
        eq(memberships.petId, pet.id),
        notInArray(memberships.status, ["cancelled", "expired"]),
      ));
      const covered = await db.select({ name: memberships.name }).from(membershipPets)
        .innerJoin(memberships, eq(memberships.id, membershipPets.membershipId))
        .where(and(
          eq(memberships.tenantId, tenantId),
          eq(membershipPets.petId, pet.id),
          notInArray(memberships.status, ["cancelled", "expired"]),
        ));
      const blocker = archiveBlocker({
        name: pet.name,
        status: pet.status,
        upcomingBookings: Number(upcoming?.n ?? 0),
        memberships: Array.from(new Set([...held, ...covered].map((m) => m.name))),
      });
      if (input.check) return { checked: true as const, petName: pet.name, blocker };
      if (blocker) throw new TRPCError({ code: "BAD_REQUEST", message: blocker });

      await db.update(pets)
        .set({ status: "archived", archivedAt: new Date(), archivedByUserId: ctx.user.id })
        .where(and(eq(pets.id, pet.id), eq(pets.tenantId, tenantId), eq(pets.status, "active")));
      return { checked: false as const, success: true, petName: pet.name, clientId: pet.clientId };
    }),

  /** Undo an archive. Only ever moves archived -> active. Every groomer, like archive. */
  restore: operationalProcedure
    .input(z.object({ tenantId: z.number().default(1), petId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const tenantId = tenantOf(ctx, input);
      const [pet] = await db.select({ id: pets.id, name: pets.name, status: pets.status, clientId: pets.clientId })
        .from(pets).where(and(eq(pets.id, input.petId), eq(pets.tenantId, tenantId))).limit(1);
      if (!pet) throw new Error("Pet not found");
      if (pet.status !== "archived") throw new TRPCError({ code: "BAD_REQUEST", message: `${pet.name} is not archived.` });
      await db.update(pets)
        .set({ status: "active", archivedAt: null, archivedByUserId: null })
        .where(and(eq(pets.id, pet.id), eq(pets.tenantId, tenantId), eq(pets.status, "archived")));
      return { success: true, petName: pet.name, clientId: pet.clientId };
    }),

  setTestFlag: adminProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      petId: z.number().int().positive(),
      isTest: z.boolean(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const [pet] = await db.select({ id: pets.id })
        .from(pets)
        .where(and(eq(pets.id, input.petId), eq(pets.tenantId, tenantOf(ctx, input))))
        .limit(1);
      if (!pet) throw new Error("Pet not found");
      await db.update(pets).set({ isTest: input.isTest }).where(eq(pets.id, pet.id));
      return { success: true, isTest: input.isTest };
    }),

  markDeparted: adminProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      petId: z.number(),
      note: z.string().trim().max(1000).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const [pet] = await db
        .select({ id: pets.id, tenantId: pets.tenantId, clientId: pets.clientId, name: pets.name, status: pets.status })
        .from(pets)
        .where(and(eq(pets.id, input.petId), eq(pets.tenantId, tenantOf(ctx, input))))
        .limit(1);
      if (!pet) throw new Error("Pet not found");
      if (pet.status === "departed") return { success: true, alreadyRecorded: true, petName: pet.name, review: null, cancelledBookings: 0, heldPausedMemberships: 0 };

      await db.update(pets).set({ status: "departed", departedAt: new Date() }).where(eq(pets.id, pet.id));
      await db.insert(petMembershipEvents).values({
        tenantId: pet.tenantId,
        clientId: pet.clientId,
        petId: pet.id,
        eventType: "pet_marked_departed",
        note: input.note || null,
        changedByUserId: ctx.user.id,
      });

      /*
       * Take the dog's future bookings off the diary. The rule, and why
       * it is automatic when the membership questions below are not, is
       * in shared/petPassingBookings.ts.
       *
       * Written directly rather than through the cancel procedure on
       * purpose: that one texts the client a cancellation notice.
       *
       * Caught for the same reason as the review below: a booking that
       * fails to cancel must not undo a passing somebody just recorded.
       */
      let cancelledBookings = 0;
      try {
        const upcoming = await db
          .select({ id: appointments.id, workflowState: appointments.workflowState, scheduledStart: appointments.scheduledStart })
          .from(appointments)
          .where(and(
            eq(appointments.tenantId, pet.tenantId),
            eq(appointments.petId, pet.id),
            eq(appointments.workflowState, "scheduled"),
            gte(appointments.scheduledStart, brisbaneDayBounds(new Date()).start),
          ));
        const ids = bookingsCancelledByPassing(upcoming, brisbaneDayBounds(new Date()).start).map((b) => b.id);
        if (ids.length > 0) {
          await db.update(appointments)
            .set({ workflowState: "cancelled", status: "cancelled" })
            // The state guard again, so a dog checked in between the read
            // and the write is not pulled off the floor.
            .where(and(inArray(appointments.id, ids), eq(appointments.workflowState, "scheduled")));
          await db.insert(workflowLogs).values(ids.map((id) => ({
            appointmentId: id,
            fromState: "scheduled" as const,
            toState: "cancelled" as const,
            notes: "Cancelled when the pet's passing was recorded",
          })));
          cancelledBookings = ids.length;
        }
      } catch (err) {
        console.error("[passing] could not cancel the future bookings", err);
      }

      /*
       * A paused membership with a restart date would start charging
       * again by itself, and the review below only looks at ACTIVE
       * memberships, so a paused one was invisible here. Take the
       * restart off now, at Stripe as well, so nothing bills a
       * bereaved client on a timer. Caught for the same reason as the
       * bookings above: it must not undo the passing.
       */
      let heldPaused: Array<{ id: number; name: string | null; wasDueAt: Date | null }> = [];
      try {
        const { holdPausedMembershipsAfterPassing } = await import("./stripeCards");
        heldPaused = (await holdPausedMembershipsAfterPassing(pet.clientId, pet.tenantId)).held;
        if (heldPaused.length > 0) {
          await db.insert(systemNotifications).values({
            tenantId: pet.tenantId,
            kind: "pet_passed_membership_review",
            clientId: pet.clientId,
            detail: `${heldPaused.length === 1 ? `${heldPaused[0].name ?? "A paused membership"} was` : `${heldPaused.length} paused memberships were`} due to restart billing on a set date. The restart has been taken off after ${pet.name}'s passing, so nothing is charged until someone resumes or cancels ${heldPaused.length === 1 ? "it" : "them"}.`,
          });
        }
      } catch (err) {
        console.error("[passing] could not hold the paused memberships", err);
        await db.insert(systemNotifications).values({
          tenantId: pet.tenantId,
          kind: "pet_passed_membership_review",
          clientId: pet.clientId,
          detail: `A paused membership for this client may restart billing by itself, and the restart could not be taken off automatically after ${pet.name}'s passing. Check this client's memberships now.`,
        }).catch(() => undefined);
      }

      /**
       * What is still attached to this household, so the caller can put
       * the question in front of somebody.
       *
       * Every ACTIVE membership on the client, not only those pointing
       * at this dog: the MoeGo import hung every plan off a single pet,
       * so Kayla Fellingham's two-dog plan for Latte and Teacup was
       * recorded against Jemima. Filtering on pet_id would have shown
       * nothing and left $30 a week running.
       */
      let review: PassingReview | null = null;
      try {
        const household = await db
          .select({ id: pets.id, name: pets.name, status: pets.status, weightKg: pets.weightKg, weight: pets.weight })
          .from(pets)
          .where(and(eq(pets.clientId, pet.clientId), eq(pets.tenantId, pet.tenantId)));
        const live = await db
          .select({
            id: memberships.id, name: memberships.name,
            pricePerCycle: memberships.pricePerCycle,
            billingCycleWeeks: memberships.billingCycleWeeks,
            petId: memberships.petId,
          })
          .from(memberships)
          .where(and(
            eq(memberships.clientId, pet.clientId),
            eq(memberships.tenantId, pet.tenantId),
            eq(memberships.status, "active"),
            eq(memberships.isTest, false),
          ));
        const departedRow = household.find((row) => row.id === pet.id);
        review = buildPassingReview({
          departedPet: {
            id: pet.id, name: pet.name, status: "departed",
            weightKg: departedRow?.weightKg ?? null, weight: departedRow?.weight ?? null,
          },
          survivingPets: household
            // An archived dog is not a surviving pet to move a plan onto.
            .filter((row) => row.id !== pet.id && row.status !== "archived")
            .map((row) => ({
              id: row.id, name: row.name,
              status: row.status === "departed" ? "departed" as const : "active" as const,
              weightKg: row.weightKg, weight: row.weight,
            })),
          memberships: live.map((m) => ({ ...m, petName: null })),
        });

        // Caught like every other notification write: a bell row failing
        // must not undo a passing somebody has just recorded.
        if (!review.isEmpty) {
          await db.insert(systemNotifications).values({
            tenantId: pet.tenantId,
            kind: "pet_passed_membership_review",
            clientId: pet.clientId,
            detail: describePassingReview(review),
          });
        }
      } catch (err) {
        console.error("[passing] could not build the membership review", err);
      }

      return { success: true, alreadyRecorded: false, petName: pet.name, review, cancelledBookings, heldPausedMemberships: heldPaused.length };
    }),
});

// ─── Staff ────────────────────────────────────────────────────────────────────
const staffRouter = router({
  listOperational: operationalProcedure
    .input(z.object({ tenantId: z.number().default(1) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      const portalStaff = await requireApprovedStaffTenant(db, ctx.user);
      if (portalStaff && portalStaff.tenantId !== tenantOf(ctx, input)) throw new Error("This staff directory is not available to your salon staff profile");
      return db.select({
        id: staff.id,
        tenantId: staff.tenantId,
        name: staff.name,
        role: staff.role,
        colourHex: staff.colourHex,
        photoUrl: staff.onlineProfilePhotoUrl,
        isActive: staff.isActive,
        // Whether assigning to them can ever reach them. Four of the bathing
        // team have no login, so a bell is impossible for them and the assign
        // picker must say so rather than looking like it worked.
        hasLogin: sql<boolean>`${staff.userId} IS NOT NULL`,
        // So the calendar column can show clips booked against what this
        // groomer said they can do.
        dailyClipCapacity: staff.dailyClipCapacity,
        // The same for the bath queue, which is what the floor actually
        // waits on.
        dailyBathCapacity: staff.dailyBathCapacity,
        // Inactive staff are off the roster, so they get no calendar column
        // and cannot be assigned work. Christie and Nathan are on the
        // platform to watch it, not to groom.
        //
        // `rostered` is the softer version of the same idea, for someone
        // who is very much on the platform but does not take dogs: Andy
        // administers the system. Deactivating him would have done the
        // job for the calendar and quietly cost him his place on the
        // staff list everywhere else.
      }).from(staff)
        .where(and(
          eq(staff.tenantId, tenantOf(ctx, input)),
          eq(staff.isActive, true),
          eq(staff.rostered, true),
        ))
        .orderBy(asc(staff.name));
    }),

  list: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      return db.select({
        id: staff.id,
        tenantId: staff.tenantId,
        userId: staff.userId,
        isAdmin: staff.isAdmin,
        adminSections: staff.adminSections,
        name: staff.name,
        email: staff.email,
        phone: staff.phone,
        role: staff.role,
        colourHex: staff.colourHex,
        // The Staff page reads this one. Without it StaffAvatar silently falls
        // back to initials, which is why an uploaded photo appeared nowhere but
        // the edit dialog. Two sibling list procedures already returned it.
        photoUrl: staff.onlineProfilePhotoUrl,
        // Same bug, second occurrence. The card defaults a missing status to
        // "not_invited", so leaving this out told the salon that nine people
        // who sign in every day had never been invited, and offered to invite
        // them again.
        portalStatus: staff.portalStatus,
        isActive: staff.isActive,
      }).from(staff).where(eq(staff.tenantId, tenantOf(ctx, input))).orderBy(asc(staff.name));
    }),

  /**
   * Every groomer and bather with their own online booking settings, for
   * the cards on the Staff page's Online booking tab (Andy, 30/11/2026).
   * Saved through staff.update, which checks for a staff administrator.
   */
  onlineBookingRoster: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      const rows = await db.select({
        id: staff.id,
        name: staff.name,
        role: staff.role,
        colourHex: staff.colourHex,
        photoUrl: staff.onlineProfilePhotoUrl,
        isActive: staff.isActive,
        onlineBookable: staff.onlineBookable,
        onlineServices: staff.onlineServices,
        onlineMaxDogsPerSlot: staff.onlineMaxDogsPerSlot,
        onlineMaxDogsPerDay: staff.onlineMaxDogsPerDay,
        onlineMaxWeightKg: staff.onlineMaxWeightKg,
        onlineStartTimes: staff.onlineStartTimes,
      }).from(staff).where(eq(staff.tenantId, tenantOf(ctx, input))).orderBy(asc(staff.name));
      return rows.filter(onOnlineRoster);
    }),

  create: protectedProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      name: z.string(),
      email: z.string().email().optional().or(z.literal("")),
      phone: z.string().optional(),
      role: z.enum(["owner", "groomer", "bather", "receptionist", "manager"]).default("groomer"),
      colourHex: z.string().default("#6366f1"),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      await db.insert(staff).values(input);
      return { success: true };
    }),

  getProfile: adminProcedure
    .input(z.object({
      staffId: z.number(),
      tenantId: z.number().default(1),
      dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return null;
      const [member] = await db.select().from(staff).where(and(eq(staff.id, input.staffId), eq(staff.tenantId, tenantOf(ctx, input)))).limit(1);
      if (!member) return null;
      const brisbaneDateKey = (date: Date) => dateTimeFormat("en-CA", {
        timeZone: "Australia/Brisbane", year: "numeric", month: "2-digit", day: "2-digit",
      }).format(date);
      const addCalendarDays = (dateKey: string, days: number) => {
        const date = new Date(`${dateKey}T12:00:00.000Z`);
        date.setUTCDate(date.getUTCDate() + days);
        return date.toISOString().slice(0, 10);
      };
      const rangeEndDateKey = input.dateTo ?? brisbaneDateKey(new Date());
      const rangeStartDateKey = input.dateFrom ?? addCalendarDays(rangeEndDateKey, -6);
      const rangeStart = new Date(`${rangeStartDateKey}T00:00:00.000+10:00`);
      const rangeEndExclusive = new Date(`${addCalendarDays(rangeEndDateKey, 1)}T00:00:00.000+10:00`);
      if (!Number.isFinite(rangeStart.getTime()) || !Number.isFinite(rangeEndExclusive.getTime()) || rangeStart >= rangeEndExclusive) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Choose a valid performance date range." });
      }
      const rangeDays = Math.floor((Date.parse(`${rangeEndDateKey}T12:00:00.000Z`) - Date.parse(`${rangeStartDateKey}T12:00:00.000Z`)) / (24 * 60 * 60 * 1000)) + 1;
      if (rangeDays > 366) throw new TRPCError({ code: "BAD_REQUEST", message: "Choose a date range of one year or less." });
      const dateKey = (date: Date) => date.toISOString().slice(0, 10);
      // Appointment stats
      const apptStats = await db.execute(sql`
        SELECT COUNT(*) as total,
          SUM(CASE WHEN scheduled_start >= DATE_SUB(NOW(), INTERVAL 30 DAY) THEN 1 ELSE 0 END) as last30,
          SUM(CASE WHEN scheduled_start >= DATE_SUB(NOW(), INTERVAL 7 DAY) THEN 1 ELSE 0 END) as last7
        FROM appointments WHERE staff_id = ${input.staffId} AND tenant_id = ${tenantOf(ctx, input)}
      `);
      const stats = (apptStats as any)[0]?.[0] ?? { total: 0, last30: 0, last7: 0 };
      const reviewThresholdRows = await db.select().from(workflowTimingReviewThresholds).where(eq(workflowTimingReviewThresholds.tenantId, tenantOf(ctx, input)));
      const reviewRules = timingReviewRules(reviewThresholdRows);
      const timingRows = await db.execute(sql`
        SELECT
          AVG(CASE WHEN bath_staff_id = ${input.staffId} AND bathing_started_at IS NOT NULL AND bathing_completed_at IS NOT NULL AND bathing_completed_at >= bathing_started_at THEN FLOOR((bathing_completed_at - bathing_started_at) / 60000) END) AS bath_average_minutes,
          SUM(CASE WHEN bath_staff_id = ${input.staffId} AND bathing_started_at IS NOT NULL AND bathing_completed_at IS NOT NULL AND bathing_completed_at >= bathing_started_at THEN 1 ELSE 0 END) AS bath_completed_count,
          AVG(CASE WHEN dry_staff_id = ${input.staffId} AND drying_started_at IS NOT NULL AND drying_completed_at IS NOT NULL AND drying_completed_at >= drying_started_at THEN FLOOR((drying_completed_at - drying_started_at) / 60000) END) AS dry_average_minutes,
          SUM(CASE WHEN dry_staff_id = ${input.staffId} AND drying_started_at IS NOT NULL AND drying_completed_at IS NOT NULL AND drying_completed_at >= drying_started_at THEN 1 ELSE 0 END) AS dry_completed_count,
          AVG(CASE WHEN staff_id = ${input.staffId} AND grooming_started_at IS NOT NULL AND grooming_completed_at IS NOT NULL AND grooming_completed_at >= grooming_started_at THEN FLOOR((grooming_completed_at - grooming_started_at) / 60000) END) AS groom_average_minutes,
          SUM(CASE WHEN staff_id = ${input.staffId} AND grooming_started_at IS NOT NULL AND grooming_completed_at IS NOT NULL AND grooming_completed_at >= grooming_started_at THEN 1 ELSE 0 END) AS groom_completed_count,
          AVG(CASE WHEN staff_id = ${input.staffId} AND checked_in_at IS NOT NULL AND completed_at IS NOT NULL AND completed_at >= checked_in_at THEN FLOOR((completed_at - checked_in_at) / 60000) END) AS total_average_minutes,
          SUM(CASE WHEN staff_id = ${input.staffId} AND checked_in_at IS NOT NULL AND completed_at IS NOT NULL AND completed_at >= checked_in_at THEN 1 ELSE 0 END) AS total_completed_count
        FROM appointments
        WHERE tenant_id = ${tenantOf(ctx, input)}
          AND scheduled_start >= ${rangeStart}
          AND scheduled_start < ${rangeEndExclusive}
          AND status NOT IN ('cancelled', 'no_show')
      `);
      const dailyTimingRows = await db.execute(sql`
        SELECT
          DATE_FORMAT(CONVERT_TZ(scheduled_start, '+00:00', '+10:00'), '%Y-%m-%d') AS date_key,
          AVG(CASE WHEN bath_staff_id = ${input.staffId} AND bathing_started_at IS NOT NULL AND bathing_completed_at IS NOT NULL AND bathing_completed_at >= bathing_started_at THEN FLOOR((bathing_completed_at - bathing_started_at) / 60000) END) AS bath_average_minutes,
          SUM(CASE WHEN bath_staff_id = ${input.staffId} AND bathing_started_at IS NOT NULL AND bathing_completed_at IS NOT NULL AND bathing_completed_at >= bathing_started_at THEN 1 ELSE 0 END) AS bath_completed_count,
          AVG(CASE WHEN dry_staff_id = ${input.staffId} AND drying_started_at IS NOT NULL AND drying_completed_at IS NOT NULL AND drying_completed_at >= drying_started_at THEN FLOOR((drying_completed_at - drying_started_at) / 60000) END) AS dry_average_minutes,
          SUM(CASE WHEN dry_staff_id = ${input.staffId} AND drying_started_at IS NOT NULL AND drying_completed_at IS NOT NULL AND drying_completed_at >= drying_started_at THEN 1 ELSE 0 END) AS dry_completed_count,
          AVG(CASE WHEN staff_id = ${input.staffId} AND grooming_started_at IS NOT NULL AND grooming_completed_at IS NOT NULL AND grooming_completed_at >= grooming_started_at THEN FLOOR((grooming_completed_at - grooming_started_at) / 60000) END) AS groom_average_minutes,
          SUM(CASE WHEN staff_id = ${input.staffId} AND grooming_started_at IS NOT NULL AND grooming_completed_at IS NOT NULL AND grooming_completed_at >= grooming_started_at THEN 1 ELSE 0 END) AS groom_completed_count,
          AVG(CASE WHEN staff_id = ${input.staffId} AND checked_in_at IS NOT NULL AND completed_at IS NOT NULL AND completed_at >= checked_in_at THEN FLOOR((completed_at - checked_in_at) / 60000) END) AS total_average_minutes,
          SUM(CASE WHEN staff_id = ${input.staffId} AND checked_in_at IS NOT NULL AND completed_at IS NOT NULL AND completed_at >= checked_in_at THEN 1 ELSE 0 END) AS total_completed_count
        FROM appointments
        WHERE tenant_id = ${tenantOf(ctx, input)}
          AND scheduled_start >= ${rangeStart}
          AND scheduled_start < ${rangeEndExclusive}
          AND status NOT IN ('cancelled', 'no_show')
          AND (bath_staff_id = ${input.staffId} OR dry_staff_id = ${input.staffId} OR staff_id = ${input.staffId})
        GROUP BY DATE_FORMAT(CONVERT_TZ(scheduled_start, '+00:00', '+10:00'), '%Y-%m-%d')
        ORDER BY date_key ASC
      `);
      const reviewFindingRows = await db.execute(sql`
        SELECT
          a.id AS appointment_id,
          DATE_FORMAT(CONVERT_TZ(a.scheduled_start, '+00:00', '+10:00'), '%Y-%m-%d') AS review_date,
          p.name AS pet_name,
          p.breed AS pet_breed,
          p.weight_kg AS pet_weight_kg,
          p.weight AS pet_weight,
          c.first_name AS client_first_name,
          c.last_name AS client_last_name,
          CASE WHEN a.bath_staff_id = ${input.staffId} AND a.bathing_started_at IS NOT NULL AND a.bathing_completed_at IS NOT NULL AND a.bathing_completed_at >= a.bathing_started_at THEN FLOOR((a.bathing_completed_at - a.bathing_started_at) / 60000) END AS bath_minutes,
          CASE WHEN a.dry_staff_id = ${input.staffId} AND a.drying_started_at IS NOT NULL AND a.drying_completed_at IS NOT NULL AND a.drying_completed_at >= a.drying_started_at THEN FLOOR((a.drying_completed_at - a.drying_started_at) / 60000) END AS dry_minutes,
          CASE WHEN a.staff_id = ${input.staffId} AND a.grooming_started_at IS NOT NULL AND a.grooming_completed_at IS NOT NULL AND a.grooming_completed_at >= a.grooming_started_at THEN FLOOR((a.grooming_completed_at - a.grooming_started_at) / 60000) END AS groom_minutes,
          CASE WHEN a.staff_id = ${input.staffId} AND a.checked_in_at IS NOT NULL AND a.completed_at IS NOT NULL AND a.completed_at >= a.checked_in_at THEN FLOOR((a.completed_at - a.checked_in_at) / 60000) END AS total_minutes
        FROM appointments a
        LEFT JOIN pets p ON a.pet_id = p.id
        LEFT JOIN clients c ON a.client_id = c.id
        WHERE a.tenant_id = ${tenantOf(ctx, input)}
          AND a.scheduled_start >= ${rangeStart}
          AND a.scheduled_start < ${rangeEndExclusive}
          AND a.status NOT IN ('cancelled', 'no_show')
          AND (a.bath_staff_id = ${input.staffId} OR a.dry_staff_id = ${input.staffId} OR a.staff_id = ${input.staffId})
        ORDER BY a.scheduled_start DESC
      `);
      const timing = (timingRows as any)[0]?.[0] ?? {};
      const rawDailyTiming = (dailyTimingRows as any)[0] ?? [];
      const minutes = (value: unknown) => value === null || value === undefined ? null : Math.round(Number(value));
      const count = (value: unknown) => Math.max(0, Number(value ?? 0));
      const reviewFindings = ((reviewFindingRows as any)[0] ?? []).flatMap((row: Record<string, unknown>) => {
        const clientName = [row.client_first_name, row.client_last_name].filter(Boolean).join(" ") || "Client";
        const threshold = resolveTimingReviewThreshold({ breed: row.pet_breed as string | null, weightKg: row.pet_weight_kg as string | number | null, weight: row.pet_weight as string | number | null }, reviewRules);
        const stages = [
          { stage: "Bath", durationMinutes: minutes(row.bath_minutes), thresholdMinutes: threshold.thresholds.bathMinutes, recommendation: "Check the bath handover, coat condition and whether the allocated duration or price needs adjustment." },
          { stage: "Dry", durationMinutes: minutes(row.dry_minutes), thresholdMinutes: threshold.thresholds.dryMinutes, recommendation: "Check dryer and table availability, coat condition, and whether an extra drying allowance is needed." },
          { stage: "Groom", durationMinutes: minutes(row.groom_minutes), thresholdMinutes: threshold.thresholds.groomMinutes, recommendation: "Review the groom scope, coat condition, style notes and pricing before the pet’s next appointment." },
          { stage: "Total salon time", durationMinutes: minutes(row.total_minutes), thresholdMinutes: threshold.thresholds.totalMinutes, recommendation: "Review handovers, waiting periods, service scope and pricing before the pet’s next appointment." },
        ];
        return stages
          .filter((stage) => stage.durationMinutes !== null && stage.durationMinutes > stage.thresholdMinutes)
          .map((stage) => ({
            appointmentId: Number(row.appointment_id),
            date: String(row.review_date),
            petName: String(row.pet_name ?? "Pet"),
            clientName,
            thresholdSource: threshold.source,
            ...stage,
          }));
      });
      const dailyByDate = new Map(rawDailyTiming.map((row: any) => [row.date_key, row]));
      const dailyTrend = Array.from({ length: rangeDays }, (_, offset) => {
        const day = new Date(`${rangeStartDateKey}T12:00:00.000Z`);
        day.setUTCDate(day.getUTCDate() + offset);
        const row = dailyByDate.get(dateKey(day)) as Record<string, unknown> | undefined;
        return {
          date: dateKey(day),
          bathAverageMinutes: minutes(row?.bath_average_minutes),
          bathCompletedCount: count(row?.bath_completed_count),
          dryAverageMinutes: minutes(row?.dry_average_minutes),
          dryCompletedCount: count(row?.dry_completed_count),
          groomAverageMinutes: minutes(row?.groom_average_minutes),
          groomCompletedCount: count(row?.groom_completed_count),
          totalAverageMinutes: minutes(row?.total_average_minutes),
          totalCompletedCount: count(row?.total_completed_count),
        };
      });
      return {
        // Stripped: adminProcedure is six people here, four of them
        // groomers. Revenue targets leave the server only through
        // revenueTargets.list, which checks canAdministerStaff.
        ...withoutRevenueTarget(member),
        stats,
        timingAnalytics: {
          range: { startDate: rangeStartDateKey, endDate: rangeEndDateKey, days: rangeDays },
          bath: { averageMinutes: minutes(timing.bath_average_minutes), completedCount: count(timing.bath_completed_count) },
          dry: { averageMinutes: minutes(timing.dry_average_minutes), completedCount: count(timing.dry_completed_count) },
          groom: { averageMinutes: minutes(timing.groom_average_minutes), completedCount: count(timing.groom_completed_count) },
          total: { averageMinutes: minutes(timing.total_average_minutes), completedCount: count(timing.total_completed_count) },
          dailyTrend,
          reviewFindings,
        },
      };
    }),

  update: protectedProcedure
    .input(z.object({
      staffId: z.number(),
      name: z.string().optional(),
      email: z.string().email().optional().or(z.literal("")).nullable(),
      phone: z.string().optional().nullable(),
      address: z.string().optional().nullable(),
      notes: z.string().optional().nullable(),
      dateOfBirth: z.string().optional().nullable(),
      emergencyContact: z.string().optional().nullable(),
      emergencyPhone: z.string().optional().nullable(),
      role: z.enum(["owner", "groomer", "bather", "receptionist", "manager"]).optional(),
      colourHex: z.string().optional(),
      isActive: z.boolean().optional(),
      xeroEmployeeId: z.string().optional().nullable(),
      onlineBookable: z.boolean().optional(),
      onlineProfilePhotoUrl: z.string().optional().nullable(),
      onlineBio: z.string().max(1000).optional().nullable(),
      onlineServices: z.string().optional().nullable(),
      onlineMaxDogsPerSlot: z.number().int().min(1).max(10).optional(),
      onlineMaxDogsPerDay: z.number().int().min(0).max(50).optional(),
      /** "HH:MM" starts this person takes online; empty = every start the salon offers. */
      onlineStartTimes: z.array(z.string().max(10)).max(48).optional(),
      /** Heaviest dog (kg) taken online; null = no limit. */
      onlineMaxWeightKg: z.number().int().min(1).max(80).nullable().optional(),
      /**
       * A day's work, per person. Null means they do not do that job —
       * a bather has no clip figure and a groomer no bath figure, which
       * is what keeps each capacity counting the right people.
       *
       * Neither was reachable from the app before 30/10/2026; both had
       * been set straight in the database, so nobody could correct one
       * without a developer.
       */
      dailyClipCapacity: z.number().int().min(0).max(50).nullable().optional(),
      dailyBathCapacity: z.number().int().min(0).max(50).nullable().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      // Editing ANOTHER person's record. Your own goes through
      // updateMyProfile, which every staff member can reach.
      requireStaffAdministrator(ctx.user);
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const { staffId, ...fields } = input;
      const updateData: Record<string, unknown> = {};
      if (fields.name !== undefined) updateData.name = fields.name;
      if (fields.email !== undefined) updateData.email = fields.email;
      if (fields.phone !== undefined) updateData.phone = fields.phone;
      if (fields.address !== undefined) updateData.address = fields.address;
      if (fields.notes !== undefined) updateData.notes = fields.notes;
      if (fields.dateOfBirth !== undefined) updateData.dateOfBirth = fields.dateOfBirth;
      if (fields.emergencyContact !== undefined) updateData.emergencyContact = fields.emergencyContact;
      if (fields.emergencyPhone !== undefined) updateData.emergencyPhone = fields.emergencyPhone;
      if (fields.role !== undefined) {
        /**
         * Changing the job title applies that title's default permissions.
         *
         * Lauren and Andy set a title and the rights follow, rather than
         * twelve tick boxes being set by hand for every new starter —
         * which is how Ashleigh ended up on 10 sections and Brooklyn on 9
         * with nobody able to say why they differed. Overriding afterwards
         * through setAdminRights still works and is not undone by this.
         *
         * Only when the title actually CHANGES. Saving a profile without
         * touching the role must not silently reset a deliberate override.
         */
        const [current] = await db.select({ role: staff.role, userId: staff.userId })
          .from(staff).where(eq(staff.id, staffId)).limit(1);
        if (!current) throw new Error("Staff member not found");

        if (fields.role === OWNER_ROLE && current.role !== OWNER_ROLE) {
          // The Owner title carries every permission there is, so who may
          // hold it is not a dropdown's decision. Checked against the
          // salon's actual administrators, by user id.
          const [owner] = current.userId
            ? await db.select({ id: users.id, email: users.email })
                .from(users).where(eq(users.id, current.userId)).limit(1)
            : [];
          if (!owner || !canAdministerStaff(owner)) {
            throw new Error("Only the salon's owners can hold the Owner title.");
          }
        }

        const nextRole = fields.role;
        updateData.role = nextRole;
        if (nextRole !== current.role && isStaffRole(nextRole)) {
          const canEdit = defaultEditSections(nextRole);
          updateData.isAdmin = true;
          updateData.adminSections = canEdit;
          updateData.viewSections = defaultViewSections(nextRole)
            .filter((section) => !canEdit.includes(section));
        }
      }
      if (fields.colourHex !== undefined) updateData.colourHex = fields.colourHex;
      if (fields.isActive !== undefined) updateData.isActive = fields.isActive;
      if (fields.xeroEmployeeId !== undefined) updateData.xeroEmployeeId = fields.xeroEmployeeId;
      if (fields.onlineBookable !== undefined) updateData.onlineBookable = fields.onlineBookable;
      if (fields.onlineProfilePhotoUrl !== undefined) updateData.onlineProfilePhotoUrl = fields.onlineProfilePhotoUrl;
      if (fields.onlineBio !== undefined) updateData.onlineBio = fields.onlineBio;
      if (fields.onlineServices !== undefined) updateData.onlineServices = fields.onlineServices;
      if (fields.onlineMaxDogsPerSlot !== undefined) updateData.onlineMaxDogsPerSlot = fields.onlineMaxDogsPerSlot;
      if (fields.onlineMaxDogsPerDay !== undefined) updateData.onlineMaxDogsPerDay = fields.onlineMaxDogsPerDay;
      if (fields.onlineMaxWeightKg !== undefined) updateData.onlineMaxWeightKg = fields.onlineMaxWeightKg;
      if (fields.onlineStartTimes !== undefined) {
        const times = normaliseStartTimes(fields.onlineStartTimes);
        updateData.onlineStartTimes = times.length ? JSON.stringify(times) : null;
      }
      /* 0 is a real answer — "this person does not clip" — and null is
         the same thing said another way, so both must reach the column
         rather than being treated as "field absent". */
      if (fields.dailyClipCapacity !== undefined) updateData.dailyClipCapacity = fields.dailyClipCapacity;
      if (fields.dailyBathCapacity !== undefined) updateData.dailyBathCapacity = fields.dailyBathCapacity;

      // The role is the one field here the person themselves should hear
      // about: it is how the salon describes them, and at invitation time
      // "groomer" is what grants platform admin. Read before the write so the
      // old value is still there to name in the email.
      const [beforeMember] = await db.select({
        name: staff.name, email: staff.email, role: staff.role, tenantId: staff.tenantId,
      }).from(staff).where(eq(staff.id, staffId)).limit(1);
      if (!beforeMember) throw new Error("Staff member not found");
      if (beforeMember.tenantId !== tenantOf(ctx, {})) throw new Error("That staff member belongs to another salon");

      await db.update(staff).set(updateData as Parameters<typeof db.update>[0] extends infer T ? any : any).where(eq(staff.id, staffId));

      let notified = false;
      const roleChanged = fields.role !== undefined && fields.role !== beforeMember.role;
      if (roleChanged) {
        notified = await notifyStaffOfAccessChange(db, {
          tenantId: beforeMember.tenantId, staffId, actorUserId: ctx.user.id,
          actorName: ctx.user.name ?? null, staffName: beforeMember.name,
          recipient: beforeMember.email, eventType: "role_changed",
          note: `Role changed from ${beforeMember.role} to ${fields.role}`,
          email: (ctx2) => buildRoleChangeEmail({
            ...ctx2, fromRole: beforeMember.role, toRole: fields.role as string,
          }),
        });
      }
      return { success: true, roleChanged, notified };
    }),

  /**
   * Admin rights for a staff member, and the sections they cover.
   *
   * Only the owner may call these - granting rights is the one action that
   * could hand someone the ability to grant more. Section keys are validated
   * against the canonical list rather than stored as given, so a crafted
   * request cannot write a section the UI does not know about.
   */
  setAdminRights: protectedProcedure
    .input(z.object({
      staffId: z.number(),
      isAdmin: z.boolean(),
      sections: z.array(z.enum(STAFF_SECTION_KEYS as unknown as [string, ...string[]])).optional(),
      /** Sections they may open but not change. Edit already implies view. */
      viewSections: z.array(z.enum(STAFF_SECTION_KEYS as unknown as [string, ...string[]])).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      requireStaffAdministrator(ctx.user);
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const [member] = await db.select({
        id: staff.id, name: staff.name, userId: staff.userId, email: staff.email,
        tenantId: staff.tenantId, isAdmin: staff.isAdmin, adminSections: staff.adminSections,
        viewSections: staff.viewSections,
      }).from(staff).where(eq(staff.id, input.staffId)).limit(1);
      if (!member) throw new Error("Staff member not found");
      // Tenancy, checked before the write rather than left to the WHERE: a
      // cross-salon attempt should be refused out loud, not silently update
      // nothing. See .claude/skills/build-for-scale.
      if (member.tenantId !== tenantOf(ctx, {})) throw new Error("That staff member belongs to another salon");
      if (input.isAdmin && !member.userId) {
        // Rights are useless without a way in, and silently granting them
        // would look like it worked.
        throw new Error(`${member.name} has no login yet. Invite them to the staff portal first.`);
      }
      // Sections are kept when rights are revoked, so restoring someone
      // brings back what they had; canEditSection requires both anyway.
      const before = { isAdmin: member.isAdmin, adminSections: member.adminSections };
      const updates: Record<string, unknown> = { isAdmin: input.isAdmin };
      if (input.sections !== undefined) updates.adminSections = parseSections(input.sections);
      if (input.viewSections !== undefined) updates.viewSections = parseSections(input.viewSections);
      await db.update(staff).set(updates).where(eq(staff.id, member.id));

      // Access changing silently is the thing worth avoiding: somebody finds
      // a menu missing and assumes the app is broken, or keeps rights nobody
      // meant them to have. Both the audit row and the email are best-effort
      // — neither may undo a grant that already succeeded.
      const change = diffAdminRights(before, {
        isAdmin: input.isAdmin,
        adminSections: input.sections !== undefined ? parseSections(input.sections) : member.adminSections,
      });
      const notified = change.changed
        ? await notifyStaffOfAccessChange(db, {
            tenantId: member.tenantId, staffId: member.id, actorUserId: ctx.user.id,
            actorName: ctx.user.name ?? null, staffName: member.name,
            recipient: member.email, eventType: "admin_rights_changed",
            note: describeAdminRightsChange(change),
            email: (ctx2) => buildAdminRightsEmail({ ...ctx2, change }),
          })
        : false;
      // Returned so the UI can say "saved, but we could not email them"
      // rather than implying the person has been told.
      return { success: true, isAdmin: input.isAdmin, changed: change.changed, notified };
    }),

  /**
   * Remove someone who has left.
   *
   * Refuses to destroy history: a staff member with appointments against
   * their name is deactivated and their login revoked, not deleted, because
   * removing the row would orphan every groom they ever did. Only someone
   * with no record at all is actually deleted.
   */
  deleteProfile: protectedProcedure
    .input(z.object({ staffId: z.number(), confirmName: z.string() }))
    .mutation(async ({ input, ctx }) => {
      requireStaffAdministrator(ctx.user);
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const [member] = await db.select({ id: staff.id, name: staff.name, userId: staff.userId })
        .from(staff).where(eq(staff.id, input.staffId)).limit(1);
      if (!member) throw new Error("Staff member not found");
      // Typing the name is the guard against deleting the wrong row from a
      // list of similar ones.
      if (input.confirmName.trim().toLowerCase() !== member.name.trim().toLowerCase()) {
        throw new Error("The name you typed does not match this staff member");
      }
      if (canAdministerStaff({ id: member.userId ?? undefined })) {
        throw new Error("The salon owner's profile cannot be removed");
      }

      const [[counts]] = await db.execute(sql`
        SELECT (SELECT COUNT(*) FROM appointments WHERE staff_id = ${member.id}) AS appts,
               (SELECT COUNT(*) FROM workflow_logs WHERE changed_by_staff_id = ${member.id}) AS logs
      `) as unknown as [Array<{ appts: number; logs: number }>];
      const history = Number(counts?.appts ?? 0) + Number(counts?.logs ?? 0);

      if (history > 0) {
        await db.update(staff).set({
          isActive: false, isAdmin: false, portalStatus: "revoked",
        }).where(eq(staff.id, member.id));
        return {
          success: true, removed: false, history,
          message: `${member.name} has ${history} record(s) in the salon's history, so the profile was deactivated and their access revoked rather than deleted. The history stays intact.`,
        };
      }

      await db.delete(staff).where(eq(staff.id, member.id));
      return { success: true, removed: true, history: 0, message: `${member.name}'s profile was deleted.` };
    }),

  invitePortalAccount: adminProcedure
    .input(z.object({
      staffId: z.number(),
      email: z.string().email(),
    }))
    .mutation(async ({ input, ctx }) => {
      requireStaffAdministrator(ctx.user);
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const [member] = await db.select().from(staff).where(eq(staff.id, input.staffId)).limit(1);
      if (!member) throw new Error("Staff member not found");
      if (member.portalStatus === "approved") throw new Error("This staff member already has approved portal access");
      const email = input.email.trim().toLowerCase();
      const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
      const reusingRevokedAccount = member.portalStatus === "revoked" && isLinkedStaffUser(member.userId, existing?.id);
      if (member.userId && !reusingRevokedAccount) throw new Error("This staff profile is already linked to a different account");
      if (existing && !reusingRevokedAccount) throw new Error("That email address already has a Groomigo account");

      const invitation = createStaffInvitationToken();
      await db.update(staffInvitations).set({ status: "revoked" }).where(and(
        eq(staffInvitations.staffId, member.id),
        eq(staffInvitations.status, "pending"),
      ));
      await db.insert(staffInvitations).values({
        tenantId: member.tenantId,
        staffId: member.id,
        email,
        tokenHash: invitation.tokenHash,
        expiresAt: invitation.expiresAt,
        invitedByUserId: ctx.user.id,
      });
      const [savedInvitation] = await db.select({ id: staffInvitations.id }).from(staffInvitations)
        .where(eq(staffInvitations.tokenHash, invitation.tokenHash)).limit(1);
      if (!savedInvitation) throw new Error("Could not create the staff invitation");
      await db.update(staff).set({ email, portalStatus: "invited" }).where(eq(staff.id, input.staffId));
      await recordStaffAccessEvent(db, {
        tenantId: member.tenantId,
        staffId: member.id,
        invitationId: savedInvitation.id,
        actorUserId: ctx.user.id,
        eventType: "invited",
        note: `Invitation prepared for ${email}`,
      });
      await recordSystemNotification(db, {
        tenantId: member.tenantId, kind: "staff_invited", actorUserId: ctx.user.id,
        detail: `${member.name} (${member.role})`,
      });

      const invitationLink = `${await getSalonStaffBaseUrl(member.tenantId)}/staff-invite/${invitation.token}`;
      const { sendEmail } = await import("./email");
      const emailSent = await sendEmail({
        to: email,
        subject: "You are invited to Groomigo",
        html: `<p>Hi ${member.name},</p><p>You have been invited to Groomigo for your operational staff access.</p><p><a href="${invitationLink}">Set up my staff account</a></p><p>This acceptance link expires in seven days. After setup, your salon administrator will review and approve your access.</p>`,
      });
      return { success: true, email, emailSent, expiresAt: invitation.expiresAt };
    }),

  getInvitation: publicProcedure
    .input(z.object({ token: z.string().length(64) }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return null;
      const tokenHash = hashStaffInvitationToken(input.token);
      const [invitation] = await db.select({
        id: staffInvitations.id,
        email: staffInvitations.email,
        status: staffInvitations.status,
        expiresAt: staffInvitations.expiresAt,
        staffName: staff.name,
      }).from(staffInvitations).leftJoin(staff, eq(staffInvitations.staffId, staff.id))
        .where(eq(staffInvitations.tokenHash, tokenHash)).limit(1);
      if (!invitation) return null;
      return { ...invitation, expired: isStaffInvitationExpired(invitation.expiresAt) };
    }),

  acceptInvitation: publicProcedure
    .input(z.object({
      token: z.string().length(64),
      password: z.string().min(8),
      // Chosen during setup. Validated as a real IANA zone rather than trusted,
      // because it is rendered into every time this account ever sees.
      timezone: z.string().max(64).optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const tokenHash = hashStaffInvitationToken(input.token);
      const [invitation] = await db.select().from(staffInvitations).where(eq(staffInvitations.tokenHash, tokenHash)).limit(1);
      if (!invitation || invitation.status !== "pending") throw new Error("This invitation is no longer available");
      if (isStaffInvitationExpired(invitation.expiresAt)) {
        await db.update(staffInvitations).set({ status: "expired" }).where(eq(staffInvitations.id, invitation.id));
        throw new Error("This invitation has expired. Please ask an administrator to send a new invitation.");
      }
      const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, invitation.email)).limit(1);
      const [member] = await db.select().from(staff).where(eq(staff.id, invitation.staffId)).limit(1);
      if (!member) throw new Error("Staff profile not found");
      const reusingInvitedAccount = member.portalStatus === "invited" && isLinkedStaffUser(member.userId, existing?.id);
      if (existing && !reusingInvitedAccount) throw new Error("That email address already has a Groomigo account");
      const passwordHash = await bcrypt.hash(input.password, 12);
      // Lauren (owner) asked for every groomer to have the same level of
      // platform authority she has \u2014 full navigation and admin-only
      // actions, not just the restricted Calendar/Workflow/Memberships
      // staff-portal view. Bathers and other roles keep the standard
      // restricted staff experience.
      const accountRole = member.role === "groomer" ? "admin" : "staff";
      // A zone the client made up must never reach the formatters, so reject
      // anything Intl does not recognise and leave the column null — which
      // falls back to the salon's own timezone.
      const resolvedTimezone = isValidTimeZone(input.timezone) ? input.timezone! : null;
      let accountId: number;
      if (reusingInvitedAccount && existing) {
        await db.update(users).set({
          tenantId: invitation.tenantId,
          name: member.name,
          loginMethod: "password",
          passwordHash,
          role: accountRole,
          timezone: resolvedTimezone,
        }).where(eq(users.id, existing.id));
        accountId = existing.id;
      } else {
        await db.insert(users).values({
          openId: `staff_${nanoid(20)}`,
          tenantId: invitation.tenantId,
          name: member.name,
          email: invitation.email,
          loginMethod: "password",
          passwordHash,
          role: accountRole,
          timezone: resolvedTimezone,
        });
        const [account] = await db.select({ id: users.id }).from(users).where(eq(users.email, invitation.email)).limit(1);
        if (!account) throw new Error("Could not create staff account");
        accountId = account.id;
      }
      await db.update(staffInvitations).set({ status: "accepted", userId: accountId, acceptedAt: new Date() })
        .where(eq(staffInvitations.id, invitation.id));
      await db.update(staff).set({ userId: accountId, portalStatus: "awaiting_approval" }).where(eq(staff.id, member.id));
      await recordStaffAccessEvent(db, {
        tenantId: invitation.tenantId,
        staffId: member.id,
        invitationId: invitation.id,
        actorUserId: accountId,
        eventType: "accepted",
        note: "Staff account setup completed; awaiting administrator approval",
      });
      // The moment a login actually exists, which is the one worth telling
      // the owner about — an invitation can sit unaccepted for weeks.
      await recordSystemNotification(db, {
        tenantId: invitation.tenantId, kind: "staff_account_created", actorUserId: accountId,
        detail: `${member.name} (${member.role})`,
      });
      return { success: true, approvalRequired: true };
    }),

  approveInvitation: adminProcedure
    .input(z.object({ invitationId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const [invitation] = await db.select().from(staffInvitations).where(eq(staffInvitations.id, input.invitationId)).limit(1);
      if (!invitation || invitation.status !== "accepted" || !invitation.userId) throw new Error("This staff account is not ready for approval");
      const approvedAt = new Date();
      await db.update(staffInvitations).set({ status: "approved", approvedAt, approvedByUserId: ctx.user.id }).where(eq(staffInvitations.id, invitation.id));
      await db.update(staff).set({ portalStatus: "approved" }).where(eq(staff.id, invitation.staffId));
      await recordStaffAccessEvent(db, { tenantId: invitation.tenantId, staffId: invitation.staffId, invitationId: invitation.id, actorUserId: ctx.user.id, eventType: "approved" });
      return { success: true };
    }),

  revokePortalAccess: adminProcedure
    .input(z.object({ staffId: z.number(), note: z.string().max(500).optional() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const [member] = await db.select().from(staff).where(eq(staff.id, input.staffId)).limit(1);
      if (!member) throw new Error("Staff member not found");
      if (member.tenantId !== tenantOf(ctx, {})) throw new Error("That staff member belongs to another salon");
      await db.update(staff).set({ portalStatus: "revoked" }).where(eq(staff.id, member.id));
      await db.update(staffInvitations).set({ status: "revoked" }).where(and(eq(staffInvitations.staffId, member.id), eq(staffInvitations.status, "approved")));
      await recordStaffAccessEvent(db, { tenantId: member.tenantId, staffId: member.id, actorUserId: ctx.user.id, eventType: "revoked", note: input.note ?? null });
      // Told after the fact, deliberately: losing access must not depend on
      // an email provider being reachable.
      const notified = await notifyStaffOfAccessChange(db, {
        tenantId: member.tenantId, staffId: member.id, actorUserId: ctx.user.id,
        actorName: ctx.user.name ?? null, staffName: member.name,
        recipient: member.email, skipAudit: true,
        email: (ctx2) => buildPortalAccessEmail({ ...ctx2, action: "revoked", note: input.note ?? null }),
      });
      return { success: true, notified };
    }),

  restorePortalAccess: adminProcedure
    .input(z.object({ staffId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const [member] = await db.select().from(staff).where(eq(staff.id, input.staffId)).limit(1);
      if (!member?.userId || member.portalStatus !== "revoked") throw new Error("This staff account cannot be restored");
      if (member.tenantId !== tenantOf(ctx, {})) throw new Error("That staff member belongs to another salon");
      await db.update(staff).set({ portalStatus: "approved" }).where(eq(staff.id, member.id));
      await db.update(users).set({ role: "staff" }).where(eq(users.id, member.userId));
      await recordStaffAccessEvent(db, { tenantId: member.tenantId, staffId: member.id, actorUserId: ctx.user.id, eventType: "approved", note: "Previously revoked staff access restored" });
      await recordSystemNotification(db, {
        tenantId: member.tenantId, kind: "staff_account_created", actorUserId: ctx.user.id,
        detail: `${member.name} (${member.role})`,
      });
      const notified = await notifyStaffOfAccessChange(db, {
        tenantId: member.tenantId, staffId: member.id, actorUserId: ctx.user.id,
        actorName: ctx.user.name ?? null, staffName: member.name,
        recipient: member.email, skipAudit: true,
        email: (ctx2) => buildPortalAccessEmail({ ...ctx2, action: "restored", note: null }),
      });
      return { success: true, notified };
    }),

  listPortalInvitations: adminProcedure
    .input(z.object({ tenantId: z.number().default(1) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      return db.select({
        id: staffInvitations.id,
        staffId: staffInvitations.staffId,
        staffName: staff.name,
        email: staffInvitations.email,
        status: staffInvitations.status,
        expiresAt: staffInvitations.expiresAt,
        acceptedAt: staffInvitations.acceptedAt,
        approvedAt: staffInvitations.approvedAt,
        portalStatus: staff.portalStatus,
      }).from(staffInvitations).leftJoin(staff, eq(staffInvitations.staffId, staff.id))
        .where(eq(staffInvitations.tenantId, tenantOf(ctx, input))).orderBy(desc(staffInvitations.createdAt));
    }),

  getAccessHistory: adminProcedure
    .input(z.object({ staffId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return [];
      return db.select({
        id: staffAccessEvents.id,
        eventType: staffAccessEvents.eventType,
        note: staffAccessEvents.note,
        appointmentId: staffAccessEvents.appointmentId,
        workflowFromState: staffAccessEvents.workflowFromState,
        workflowToState: staffAccessEvents.workflowToState,
        occurredAtMs: staffAccessEvents.occurredAtMs,
        createdAt: staffAccessEvents.createdAt,
        actorName: users.name,
        actorEmail: users.email,
      }).from(staffAccessEvents).leftJoin(users, eq(staffAccessEvents.actorUserId, users.id))
        .where(eq(staffAccessEvents.staffId, input.staffId)).orderBy(desc(staffAccessEvents.createdAt));
    }),

  // The caller's own staff record, if they have one. Returns null rather than
  // throwing for users with no staff row (e.g. an owner/admin account), so the
  // sidebar can just not offer the photo control instead of erroring.
  getMyProfile: operationalProcedure
    .query(async ({ ctx }) => {
      const db = await getDb();
      if (!db) return null;
      const [member] = await db.select({
        id: staff.id,
        name: staff.name,
        // Shown beside the name in the top bar - "Andy McLucas (Owner)".
        role: staff.role,
        colourHex: staff.colourHex,
        photoUrl: staff.onlineProfilePhotoUrl,
        portalStatus: staff.portalStatus,
        email: staff.email,
        phone: staff.phone,
        emergencyContact: staff.emergencyContact,
        emergencyPhone: staff.emergencyPhone,
        emergencyEmail: staff.emergencyEmail,
        favouriteIceCream: staff.favouriteIceCream,
        // Drives which sections the sidebar offers.
        isAdmin: staff.isAdmin,
        adminSections: staff.adminSections,
        viewSections: staff.viewSections,
      }).from(staff).where(eq(staff.userId, ctx.user.id)).limit(1);
      return member ?? null;
    }),

  /**
   * A staff member editing their OWN details.
   *
   * operationalProcedure so restricted staff can reach it, and scoped by
   * `staff.userId = ctx.user.id` in the WHERE clause rather than by an id
   * from the client - there is deliberately no staffId input, so this cannot
   * be pointed at a colleague. Changing anyone else's record goes through
   * staff.update, which only the owner may call.
   *
   * Role, portal status, tenant, colour and the online-booking settings are
   * NOT editable here: those are personnel and scheduling decisions, not
   * personal details, and a groomer granting themselves a different role
   * would be a privilege escalation.
   */
  updateMyProfile: operationalProcedure
    .input(z.object({
      name: z.string().trim().min(1).max(255),
      email: z.string().trim().email().max(320).optional().or(z.literal("")),
      phone: z.string().trim().max(30).optional().or(z.literal("")),
      emergencyContact: z.string().trim().max(255).optional().or(z.literal("")),
      emergencyPhone: z.string().trim().max(30).optional().or(z.literal("")),
      emergencyEmail: z.string().trim().email().max(320).optional().or(z.literal("")),
      favouriteIceCream: z.string().trim().max(100).optional().or(z.literal("")),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const [member] = await db.select({ id: staff.id })
        .from(staff).where(eq(staff.userId, ctx.user.id)).limit(1);
      if (!member) throw new Error("You do not have a staff profile on this salon yet");

      // Empty string means "cleared", which is a null in the column, not "".
      const blank = (v: string | undefined) => (v === undefined ? undefined : v === "" ? null : v);
      await db.update(staff).set({
        name: input.name,
        email: blank(input.email),
        phone: blank(input.phone),
        emergencyContact: blank(input.emergencyContact),
        emergencyPhone: blank(input.emergencyPhone),
        emergencyEmail: blank(input.emergencyEmail),
        favouriteIceCream: blank(input.favouriteIceCream),
      }).where(eq(staff.id, member.id));
      return { success: true };
    }),

  // Lets an approved staff member set their OWN profile photo. Deliberately
  // separate from staff.update (protectedProcedure, which excludes staff
  // accounts): this is operationalProcedure so staff can reach it, and it
  // resolves the target row from ctx.user.id rather than accepting a staffId,
  // so a staff member cannot alter anyone else's record. Only the photo column
  // is written — no role, status, pay or access fields.
  updateMyPhoto: operationalProcedure
    .input(z.object({ photoUrl: z.string().max(2048).nullable() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const [member] = await db.select({ id: staff.id, portalStatus: staff.portalStatus })
        .from(staff).where(eq(staff.userId, ctx.user.id)).limit(1);
      // An administrator's own row (the owner's is "not_invited": nobody
      // invites the owner) may set its photo too (01/12/2026). Restricted
      // staff still need approval first.
      if (!member || (member.portalStatus !== "approved" && ctx.user.role !== "admin")) {
        throw new Error("Your staff access is awaiting administrator approval");
      }
      await db.update(staff)
        .set({ onlineProfilePhotoUrl: input.photoUrl || null, updatedAt: new Date() })
        .where(eq(staff.id, member.id));
      return { success: true as const, photoUrl: input.photoUrl || null };
    }),

  getMyPortal: operationalProcedure
    .query(async ({ ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const [member] = await db.select().from(staff).where(eq(staff.userId, ctx.user.id)).limit(1);
      if (ctx.user.role !== "staff" || !member || member.portalStatus !== "approved") {
        throw new Error("Your staff access is awaiting administrator approval");
      }

      const aestNow = new Date(Date.now() + 10 * 60 * 60 * 1000);
      const start = new Date(Date.UTC(aestNow.getUTCFullYear(), aestNow.getUTCMonth(), aestNow.getUTCDate() - 1, 14, 0, 0, 0));
      const end = new Date(Date.UTC(aestNow.getUTCFullYear(), aestNow.getUTCMonth(), aestNow.getUTCDate(), 13, 59, 59, 999));
      const todaysAppointments = await db.select({
        id: appointments.id,
        clientId: appointments.clientId,
        petId: appointments.petId,
        scheduledStart: appointments.scheduledStart,
        scheduledEnd: appointments.scheduledEnd,
        workflowState: appointments.workflowState,
        serviceType: appointments.serviceType,
        notes: appointments.notes,
        petName: pets.name,
        petBreed: pets.breed,
        clientFirstName: clients.firstName,
        clientLastName: clients.lastName,
        clientPhone: clients.phone,
      }).from(appointments)
        .leftJoin(pets, eq(appointments.petId, pets.id))
        .leftJoin(clients, eq(appointments.clientId, clients.id))
        .where(and(
          eq(appointments.tenantId, member.tenantId),
          or(eq(appointments.staffId, member.id), eq(appointments.bathStaffId, member.id), eq(appointments.dryStaffId, member.id)),
          gte(appointments.scheduledStart, start),
          lte(appointments.scheduledStart, end),
          sql`${appointments.status} NOT IN ('cancelled', 'no_show')`,
        ))
        .orderBy(asc(appointments.scheduledStart));
      // A restricted staff account reading its own record. Their target is
      // not theirs to see either — owner only, as asked.
      const vip = await loadVipMembers(db, member.tenantId, { petIds: todaysAppointments.map((a) => a.petId) });
      return {
        staff: withoutRevenueTarget(member),
        // VIP beside member dogs in the groomer's own list.
        appointments: todaysAppointments.map((a) => ({ ...a, isVipMember: a.petId !== null && vip.pets.has(a.petId) })),
      };
    }),

  getTimesheets: protectedProcedure
    .input(z.object({ staffId: z.number(), dateFrom: z.string(), dateTo: z.string() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return [];
      return db.select().from(timesheets)
        .where(and(
          eq(timesheets.staffId, input.staffId),
          gte(timesheets.clockIn, new Date(input.dateFrom)),
          lte(timesheets.clockIn, new Date(input.dateTo))
        ))
        .orderBy(desc(timesheets.clockIn));
    }),

  clockIn: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1), staffId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      await db.insert(timesheets).values({ tenantId: tenantOf(ctx, input), staffId: input.staffId, clockIn: new Date() });
      return { success: true };
    }),

  clockOut: protectedProcedure
    .input(z.object({ timesheetId: z.number(), breakMinutes: z.number().default(0) }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const [ts] = await db.select().from(timesheets).where(eq(timesheets.id, input.timesheetId)).limit(1);
      if (!ts) throw new Error("Timesheet not found");
      const clockOut = new Date();
      const totalMinutes = Math.round((clockOut.getTime() - ts.clockIn.getTime()) / 60000) - input.breakMinutes;
      await db.update(timesheets).set({ clockOut, breakMinutes: input.breakMinutes, totalMinutes }).where(eq(timesheets.id, input.timesheetId));
      return { success: true, totalMinutes };
    }),

  // Blockouts
  listBlockouts: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      dateFrom: z.string(),
      dateTo: z.string(),
    }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      const portalStaff = await requireApprovedStaffTenant(db, ctx.user);
      if (portalStaff && portalStaff.tenantId !== tenantOf(ctx, input)) throw new Error("This calendar is not available to your salon staff profile");
      return db
        .select({
          id: staffBlockouts.id,
          staffId: staffBlockouts.staffId,
          staffName: staff.name,
          staffColour: staff.colourHex,
          blockoutDate: staffBlockouts.blockoutDate,
          startTime: staffBlockouts.startTime,
          endTime: staffBlockouts.endTime,
          isFullDay: staffBlockouts.isFullDay,
          reason: staffBlockouts.reason,
          groupId: staffBlockouts.groupId,
        })
        .from(staffBlockouts)
        .leftJoin(staff, eq(staffBlockouts.staffId, staff.id))
        .where(and(
          eq(staffBlockouts.tenantId, tenantOf(ctx, input)),
          gte(staffBlockouts.blockoutDate, new Date(input.dateFrom)),
          lte(staffBlockouts.blockoutDate, new Date(input.dateTo)),
        ))
        .orderBy(asc(staffBlockouts.blockoutDate));
    }),

  /**
   * Shut the whole salon for a run of days.
   *
   * Lauren, 30/10/2026: "Also need block out days fully for Xmas break
   * and public holidays."
   *
   * There is no salon-wide closure in the schema and this does not add
   * one. A closed day is every groomer being unavailable, which
   * staff_blockouts already models — and because it does, everything
   * downstream already honours it: bookings are refused, the calendar
   * draws it, nextAvailable skips the day and the capacity dots read
   * it as closed rather than full. A new table would have had to be
   * taught to all four.
   *
   * One groupId across every staff member and every day, so the whole
   * closure can be lifted as the single decision it was.
   */
  closeSalon: adminProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      reason: z.string().min(1).max(120).default("Salon closed"),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const tenantId = tenantOf(ctx, input);

      const endDate = input.endDate ?? input.startDate;
      const span = rangeLengthInDays(input.startDate, endDate);
      if (span === 0) throw new TRPCError({ code: "BAD_REQUEST", message: "The last day cannot be before the first day" });
      if (span > MAX_BLOCKOUT_DAYS) {
        throw new TRPCError({ code: "BAD_REQUEST", message: `That is ${span} days. Closures are limited to ${MAX_BLOCKOUT_DAYS} days at a time.` });
      }
      const days = expandDateRange(input.startDate, endDate);

      /* Refuse rather than close over the top of booked dogs. Shutting
         a day that has clients coming is a decision about those
         clients, not about the diary, and it is not this button's to
         make. */
      /* Grouped by the select ALIAS, not by a repeat of the expression.
         Drizzle renders a column inside a sql`` template WITHOUT the
         table prefix in the select list and WITH it everywhere else, so
         the two texts differ and ONLY_FULL_GROUP_BY — which this TiDB
         has on — rejects the pair outright. Verified against the live
         database: alias passes, repeated expression passes, and the
         mismatched pair drizzle actually emits fails with
         ER_WRONG_FIELD_WITH_GROUP. The hermetic suite cannot see this. */
      const booked = await db.select({
        day: sql<string>`DATE_FORMAT(CONVERT_TZ(${appointments.scheduledStart}, '+00:00', '+10:00'), '%Y-%m-%d')`.as("day"),
        dogs: sql<number>`COUNT(*)`.as("dogs"),
      }).from(appointments, appointmentsByDate).where(and(
        eq(appointments.tenantId, tenantId),
        notInArray(appointments.status, ["cancelled", "no_show"]),
        notInArray(appointments.workflowState, ["cancelled", "no_show"]),
        gte(appointments.scheduledStart, parseBrisbaneLocalDateTime(`${days[0]}T00:00:00`)),
        lt(appointments.scheduledStart, parseBrisbaneLocalDateTime(`${days[days.length - 1]}T23:59:59`)),
      )).groupBy(sql`day`);
      if (booked.length > 0) {
        const detail = booked.map((b) => `${b.day} (${b.dogs})`).join(", ");
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `There are dogs booked on ${detail}. Move or cancel them before closing those days.`,
        });
      }

      const roster = await db.select({ id: staff.id }).from(staff)
        .where(and(eq(staff.tenantId, tenantId), eq(staff.isActive, true)));
      if (roster.length === 0) throw new TRPCError({ code: "BAD_REQUEST", message: "No active staff to close" });

      const groupId = randomUUID();
      const existing = await db.select({
        staffId: staffBlockouts.staffId, blockoutDate: staffBlockouts.blockoutDate,
      }).from(staffBlockouts).where(and(
        eq(staffBlockouts.tenantId, tenantId),
        gte(staffBlockouts.blockoutDate, blockoutDateValue(days[0])),
        lte(staffBlockouts.blockoutDate, blockoutDateValue(days[days.length - 1])),
      ));
      /* Re-running a closure that was half-entered by hand fills the
         gaps rather than drawing a second set over the done days. */
      const taken = new Set(existing.map((r) => `${r.staffId}|${blockoutDateKey(r.blockoutDate as Date)}`));

      const rows = [];
      for (const member of roster) {
        for (const dateKey of days) {
          if (taken.has(`${member.id}|${dateKey}`)) continue;
          rows.push({
            tenantId, staffId: member.id, blockoutDate: blockoutDateValue(dateKey),
            isFullDay: true, startTime: null, endTime: null,
            reason: input.reason, groupId,
          });
        }
      }
      if (rows.length > 0) await db.insert(staffBlockouts).values(rows);

      return {
        success: true, groupId,
        days: days.length, staff: roster.length,
        created: rows.length,
        alreadyBlocked: days.length * roster.length - rows.length,
      };
    }),

  /**
   * Queensland public holidays on days the salon would open, for the next
   * thirteen months, each with how many dogs are booked and whether the
   * salon is already closed. Lauren, 27/11/2026 (ticket 0096). Closing one
   * goes through closeSalon above, which still refuses a day with dogs.
   */
  publicHolidays: adminProcedure
    .input(z.object({ tenantId: z.number().default(1) }).optional())
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const tenantId = tenantOf(ctx, input ?? {});
      const fromKey = todayDateKey();
      const toKey = addDaysToDateKey(fromKey, 400);
      const holidays = holidaysOnOpenDays(fromKey, toKey);
      if (holidays.length === 0) return [];
      const keys = holidays.map((h) => h.date);

      // Grouped by the select ALIAS: see closeSalon above for why the
      // repeated expression fails on this TiDB.
      const booked = await db.select({
        day: sql<string>`DATE_FORMAT(CONVERT_TZ(${appointments.scheduledStart}, '+00:00', '+10:00'), '%Y-%m-%d')`.as("day"),
        dogs: sql<number>`COUNT(*)`.as("dogs"),
      }).from(appointments, appointmentsByDate).where(and(
        eq(appointments.tenantId, tenantId),
        notInArray(appointments.status, ["cancelled", "no_show"]),
        notInArray(appointments.workflowState, ["cancelled", "no_show"]),
        gte(appointments.scheduledStart, parseBrisbaneLocalDateTime(`${keys[0]}T00:00:00`)),
        lt(appointments.scheduledStart, parseBrisbaneLocalDateTime(`${keys[keys.length - 1]}T23:59:59`)),
      )).groupBy(sql`day`);
      const dogsOn = new Map(booked.map((b) => [String(b.day), Number(b.dogs)]));

      const roster = await db.select({ id: staff.id }).from(staff)
        .where(and(eq(staff.tenantId, tenantId), eq(staff.isActive, true)));
      const blocks = await db.select({ staffId: staffBlockouts.staffId, blockoutDate: staffBlockouts.blockoutDate })
        .from(staffBlockouts).where(and(
          eq(staffBlockouts.tenantId, tenantId),
          eq(staffBlockouts.isFullDay, true),
          inArray(staffBlockouts.blockoutDate, keys.map(blockoutDateValue)),
        ));
      const rosterIds = new Set(roster.map((r) => r.id));
      const offOn = new Map<string, Set<number>>();
      for (const b of blocks) {
        if (!rosterIds.has(b.staffId)) continue;
        const k = blockoutDateKey(b.blockoutDate as Date);
        if (!offOn.has(k)) offOn.set(k, new Set());
        offOn.get(k)!.add(b.staffId);
      }

      return holidays.map((h) => ({
        ...h,
        dogsBooked: dogsOn.get(h.date) ?? 0,
        closed: roster.length > 0 && (offOn.get(h.date)?.size ?? 0) >= roster.length,
      }));
    }),

  createBlockout: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      staffId: z.number(),
      /** First day blocked out, inclusive. YYYY-MM-DD. */
      startDate: z.string(),
      /** Last day blocked out, inclusive. Defaults to a single day. */
      endDate: z.string().optional(),
      isFullDay: z.boolean().default(true),
      startTime: z.string().optional(), // "HH:MM"
      endTime: z.string().optional(),
      reason: z.string().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      await assertCanManageBlockout(db, ctx.user, tenantOf(ctx, input), input.staffId);

      const endDate = input.endDate ?? input.startDate;
      const span = rangeLengthInDays(input.startDate, endDate);
      if (span === 0) throw new Error("The last day cannot be before the first day");
      if (span > MAX_BLOCKOUT_DAYS) {
        throw new Error(`That is ${span} days. Blockouts are limited to ${MAX_BLOCKOUT_DAYS} days at a time.`);
      }

      const days = expandDateRange(input.startDate, endDate);
      // One id across the whole run, so it can be edited or cancelled as
      // the single decision it was rather than day by day.
      const groupId = randomUUID();

      // Skip days this groomer is already blocked out for: re-running a
      // range that was half-entered by hand should fill the gaps, not
      // draw a second set of hatching over the days that were already done.
      const existing = await db.select({ blockoutDate: staffBlockouts.blockoutDate })
        .from(staffBlockouts).where(and(
          eq(staffBlockouts.tenantId, tenantOf(ctx, input)),
          eq(staffBlockouts.staffId, input.staffId),
          gte(staffBlockouts.blockoutDate, blockoutDateValue(days[0])),
          lte(staffBlockouts.blockoutDate, blockoutDateValue(days[days.length - 1])),
        ));
      const taken = new Set(existing.map(r => blockoutDateKey(r.blockoutDate as Date)));
      const toCreate = days.filter(d => !taken.has(d));

      if (toCreate.length > 0) {
        await db.insert(staffBlockouts).values(toCreate.map(dateKey => ({
          tenantId: tenantOf(ctx, input),
          staffId: input.staffId,
          blockoutDate: blockoutDateValue(dateKey),
          isFullDay: input.isFullDay,
          startTime: input.startTime ?? null,
          endTime: input.endTime ?? null,
          reason: input.reason ?? null,
          groupId,
        })));
      }

      return { success: true, groupId, created: toCreate.length, alreadyBlocked: days.length - toCreate.length };
    }),

  /**
   * Change a blockout that already exists.
   *
   * Edits the whole run when the row belongs to one, because that is the
   * thing the person made and the thing they see on the calendar. Dates
   * are changed by replacing the days rather than moving them: a range
   * that grows has to gain rows, and one that shrinks has to lose them.
   */
  updateBlockout: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      id: z.number(),
      startDate: z.string().optional(),
      endDate: z.string().optional(),
      isFullDay: z.boolean().optional(),
      startTime: z.string().nullable().optional(),
      endTime: z.string().nullable().optional(),
      reason: z.string().nullable().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");

      const [row] = await db.select().from(staffBlockouts)
        .where(and(eq(staffBlockouts.id, input.id), eq(staffBlockouts.tenantId, tenantOf(ctx, input)))).limit(1);
      if (!row) throw new Error("That blocked-out time no longer exists");
      await assertCanManageBlockout(db, ctx.user, tenantOf(ctx, input), row.staffId);

      const siblings = row.groupId
        ? await db.select().from(staffBlockouts).where(and(
            eq(staffBlockouts.tenantId, tenantOf(ctx, input)),
            eq(staffBlockouts.groupId, row.groupId),
          )).orderBy(asc(staffBlockouts.blockoutDate))
        : [row];

      const isFullDay = input.isFullDay ?? row.isFullDay;
      const startTime = input.startTime === undefined ? row.startTime : input.startTime;
      const endTime = input.endTime === undefined ? row.endTime : input.endTime;
      const reason = input.reason === undefined ? row.reason : input.reason;

      const currentKeys = siblings.map(r => blockoutDateKey(r.blockoutDate as Date));
      const wantedStart = input.startDate ?? currentKeys[0];
      const wantedEnd = input.endDate ?? currentKeys[currentKeys.length - 1];

      const span = rangeLengthInDays(wantedStart, wantedEnd);
      if (span === 0) throw new Error("The last day cannot be before the first day");
      if (span > MAX_BLOCKOUT_DAYS) {
        throw new Error(`That is ${span} days. Blockouts are limited to ${MAX_BLOCKOUT_DAYS} days at a time.`);
      }
      const wantedKeys = expandDateRange(wantedStart, wantedEnd);
      const groupId = row.groupId ?? randomUUID();

      // Days that fall out of the range go; days that join it are added;
      // the ones that stay are updated in place so their ids survive.
      const dropping = siblings.filter(r => !wantedKeys.includes(blockoutDateKey(r.blockoutDate as Date)));
      if (dropping.length > 0) {
        await db.delete(staffBlockouts).where(inArray(staffBlockouts.id, dropping.map(r => r.id)));
      }

      const keeping = siblings.filter(r => wantedKeys.includes(blockoutDateKey(r.blockoutDate as Date)));
      if (keeping.length > 0) {
        await db.update(staffBlockouts)
          .set({ isFullDay, startTime, endTime, reason, groupId })
          .where(inArray(staffBlockouts.id, keeping.map(r => r.id)));
      }

      const have = new Set(keeping.map(r => blockoutDateKey(r.blockoutDate as Date)));
      const adding = wantedKeys.filter(k => !have.has(k));
      if (adding.length > 0) {
        await db.insert(staffBlockouts).values(adding.map(dateKey => ({
          tenantId: tenantOf(ctx, input),
          staffId: row.staffId,
          blockoutDate: blockoutDateValue(dateKey),
          isFullDay, startTime, endTime, reason, groupId,
        })));
      }

      return { success: true, days: wantedKeys.length };
    }),

  deleteBlockout: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      id: z.number(),
      /**
       * Remove every day of the run, not just the one clicked. The
       * calendar offers this because cancelling leave means cancelling
       * all of it; clearing one day of twelve is almost never the intent.
       */
      wholeGroup: z.boolean().default(false),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");

      const [row] = await db.select().from(staffBlockouts)
        .where(and(eq(staffBlockouts.id, input.id), eq(staffBlockouts.tenantId, tenantOf(ctx, input)))).limit(1);
      if (!row) return { success: true, removed: 0 };
      await assertCanManageBlockout(db, ctx.user, tenantOf(ctx, input), row.staffId);

      if (input.wholeGroup && row.groupId) {
        const group = await db.select({ id: staffBlockouts.id }).from(staffBlockouts).where(and(
          eq(staffBlockouts.tenantId, tenantOf(ctx, input)),
          eq(staffBlockouts.groupId, row.groupId),
        ));
        await db.delete(staffBlockouts).where(inArray(staffBlockouts.id, group.map(r => r.id)));
        return { success: true, removed: group.length };
      }

      await db.delete(staffBlockouts).where(eq(staffBlockouts.id, input.id));
      return { success: true, removed: 1 };
    }),
});

// ─── Memberships ──────────────────────────────────────────────────────────────

/**
 * What a membership actually costs on a given cycle, for the reply the UI
 * shows back to whoever pressed the button. The weekly rate is the input
 * on both branches — see setBillingCycle.
 */
function rateSummary(weeklyRate: string | null | undefined, cycle: "weekly" | "monthly") {
  const charged = cycle === "monthly" ? weeklyToMonthly(weeklyRate) : (weeklyRate ?? null);
  return {
    weeklyRate: weeklyRate ?? null,
    chargedAmount: charged,
    chargedLabel: describeRate(charged, cycle),
    annualised: annualisedCost(charged, cycle),
  };
}

/**
 * The bookings a cancelled membership leaves behind, and the rates each
 * could be priced at without it (shared/membershipCancelBookings.ts).
 *
 * Only bookings still to come, not yet started, and tied to THIS
 * membership. A dog already in the salon keeps the terms it arrived on,
 * and a past groom is history.
 */
async function futureBookingsOnMembership(db: any, membership: { id: number; tenantId: number }) {
  const rows = await db
    .select({
      id: appointments.id,
      petId: appointments.petId,
      petName: pets.name,
      sizeBand: pets.sizeBand,
      serviceType: appointments.serviceType,
      scheduledStart: appointments.scheduledStart,
      price: appointments.price,
      workflowState: appointments.workflowState,
      discountPercent: appointments.discountPercent,
      billedTotalOverride: appointments.billedTotalOverride,
    })
    .from(appointments)
    .innerJoin(pets, eq(pets.id, appointments.petId))
    .where(and(
      eq(appointments.tenantId, membership.tenantId),
      eq(appointments.membershipId, membership.id),
      eq(appointments.workflowState, "scheduled"),
      notInArray(appointments.status, ["cancelled", "no_show"]),
      gte(appointments.scheduledStart, new Date()),
    ))
    .orderBy(asc(appointments.scheduledStart), asc(appointments.id));
  if (rows.length === 0) return [];
  const catalogue = await db
    .select({
      id: pricingServices.id,
      name: pricingServices.name,
      legacyServiceType: pricingServices.legacyServiceType,
      weightBand: pricingServices.weightBand,
      priceMode: pricingServices.priceMode,
      priceAud: pricingServices.priceAud,
      sortOrder: pricingServices.sortOrder,
    })
    .from(pricingServices)
    .where(and(
      eq(pricingServices.tenantId, membership.tenantId),
      eq(pricingServices.catalogueType, "service"),
      eq(pricingServices.isActive, true),
      isNotNull(pricingServices.legacyServiceType),
    ));
  return rows.map((row: any) => ({
    ...row,
    // The three rates the price list has for this service at the dog's
    // size. Offered, never applied: staff pick (Andy, 18/11/2026).
    choices: sizePriceChoices({ serviceType: row.serviceType, sizeBand: row.sizeBand, catalogue }),
  }));
}

const membershipsRouter = router({
  /**
   * Plans whose name claims more dogs than are recorded against them.
   *
   * The salon prices a household on one fee and writes the count into
   * the plan's name — "Silver+ (x2)" at $58 is two dogs, not two
   * memberships. Only the named dog was ever linked, so the others'
   * grooms carry no membership: counted as paying, their share of the
   * subscription missing from every membership figure, and their
   * bookings among the 78 that sit unlinked.
   *
   * Which dog goes on which plan is a human's answer. This only
   * decides what to ASK about, which is the one thing the plan name
   * may be used for.
   */
  listPetAssignments: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      const tenantId = tenantOf(ctx, input);

      const rows = await db
        .select({
          membershipId: memberships.id,
          name: memberships.name,
          pricePerCycle: memberships.pricePerCycle,
          tier: memberships.tier,
          clientId: memberships.clientId,
          primaryPetId: memberships.petId,
          clientFirstName: clients.firstName,
          clientLastName: clients.lastName,
        })
        .from(memberships)
        .leftJoin(clients, eq(memberships.clientId, clients.id))
        .where(and(eq(memberships.tenantId, tenantId), eq(memberships.status, "active")));

      const covered = await db
        .select({ membershipId: membershipPets.membershipId, petId: membershipPets.petId })
        .from(membershipPets)
        .where(eq(membershipPets.tenantId, tenantId));
      const coveredBy = new Map<number, number[]>();
      for (const row of covered) {
        coveredBy.set(row.membershipId, [...(coveredBy.get(row.membershipId) ?? []), row.petId]);
      }

      const candidates = rows
        .map((row) => ({
          ...row,
          // Until the backfill runs, a plan with no rows in the join
          // table still covers its own dog — reading the table alone
          // would report every plan as covering nothing. Shared with
          // the client record so the count staff are flagged on and the
          // badge they see cannot drift apart.
          coveredPetIds: planCoveredPetIds({
            petId: row.primaryPetId,
            assignedPetIds: coveredBy.get(row.membershipId),
          }),
        }))
        .filter((row) => needsPetAssignment(row));

      if (candidates.length === 0) return [];

      // The household's dogs, so staff pick from a list rather than
      // typing a name. Departed dogs are left out: a plan cannot start
      // covering a dog that has died.
      const clientIds = Array.from(new Set(candidates.map((c) => c.clientId)));
      const householdPets = await db
        .select({ id: pets.id, clientId: pets.clientId, name: pets.name, breed: pets.breed })
        .from(pets)
        .where(and(
          eq(pets.tenantId, tenantId),
          inArray(pets.clientId, clientIds),
          eq(pets.status, "active"),
        ));

      return candidates.map((c) => ({
        ...c,
        clientName: [c.clientFirstName, c.clientLastName].filter(Boolean).join(" ").trim(),
        missing: missingPetCount(c),
        householdPets: householdPets.filter((p) => p.clientId === c.clientId),
      }));
    }),

  /**
   * Record which dogs a plan covers.
   *
   * Replaces the whole set rather than adding to it, so unticking a dog
   * works and the screen says what it means. The plan's own pet is
   * always included — a membership that did not cover the dog it names
   * would be a different kind of wrong.
   *
   * adminProcedure: this decides whose grooms are free.
   */
  setCoveredPets: adminProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      membershipId: z.number().int().positive(),
      petIds: z.array(z.number().int().positive()).max(10),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const tenantId = tenantOf(ctx, input);

      const [membership] = await db
        .select({ id: memberships.id, clientId: memberships.clientId, petId: memberships.petId, name: memberships.name })
        .from(memberships)
        .where(and(eq(memberships.id, input.membershipId), eq(memberships.tenantId, tenantId)))
        .limit(1);
      if (!membership) throw new Error("Membership not found");

      const wanted = Array.from(new Set([
        ...(membership.petId ? [membership.petId] : []),
        ...input.petIds,
      ]));

      /**
       * Never cover more dogs than the fee is priced for.
       *
       * The primary dog is covered whether or not it is ticked, so a plan
       * the MoeGo import filed under the WRONG dog covers N+1 once the
       * real dogs are added: Kayla Fellingham's two-dog plan sits under
       * Jemima while it pays for Latte and Teacup. Ticking those two
       * would have made one two-dog fee cover three.
       *
       * The plan name is the only record of the count, and
       * membershipCoveredPets is explicit that the count is for blocking
       * and flagging and never for pricing — blocking is exactly this.
       * The answer when it fires is to repoint the plan's primary dog,
       * not to widen the cover.
       */
      const named = dogsNamedInPlan(membership.name);
      if (wanted.length > named) {
        const primaryTicked = membership.petId ? input.petIds.includes(membership.petId) : true;
        throw new Error(
          primaryTicked
            ? `This plan is priced for ${named} dog${named === 1 ? "" : "s"} and you have picked ${wanted.length}.`
            : `This plan is priced for ${named} dog${named === 1 ? "" : "s"}. Its own dog is always covered and counts towards that, so picking ${input.petIds.length} more makes ${wanted.length}. If the plan is filed under the wrong dog, change that first.`,
        );
      }

      /**
       * Every dog must belong to the plan's own client.
       *
       * Without this an id typed into the request could put another
       * household's dog on somebody else's fee — free grooms for one
       * client, charged to another.
       */
      const owned = await db
        .select({ id: pets.id })
        .from(pets)
        .where(and(
          eq(pets.tenantId, tenantId),
          eq(pets.clientId, membership.clientId),
          inArray(pets.id, wanted.length > 0 ? wanted : [-1]),
        ));
      const ownedIds = new Set(owned.map((p) => p.id));
      const foreign = wanted.filter((id) => !ownedIds.has(id));
      if (foreign.length > 0) throw new Error("Those dogs are not on this client's record");

      await db.delete(membershipPets).where(and(
        eq(membershipPets.tenantId, tenantId),
        eq(membershipPets.membershipId, membership.id),
      ));
      if (wanted.length > 0) {
        await db.insert(membershipPets).values(wanted.map((petId) => ({
          tenantId,
          membershipId: membership.id,
          petId,
          addedByUserId: ctx.user.id,
        })));
      }
      return { covered: wanted.length };
    }),

  list: protectedProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      status: z.enum(["active", "paused", "cancelled", "pending_payment", "expired"]).optional(),
      // Who is billing it (shared/membershipBillingSource.ts): Groomigo,
      // through a subscription, or still MoeGo. Splits Active into "Active"
      // and "To be migrated" (Andy, 25/11/2026).
      // "prepaid" is the plans paid up front from store credit, which
      // nobody bills (shared/prepaidMembership.ts, Andy 04/12/2026).
      billing: z.enum(["groomigo", "moego", "prepaid"]).optional(),
      // Only prepaid clients whose credit is under one groom cycle: the
      // "Prepaid running low" tab, Lauren's list of who to ring.
      prepaidLow: z.boolean().optional(),
      tier: z.enum(["diamond", "platinum", "gold", "silver", "bronze"]).optional(),
      search: z.string().optional(),
      page: z.number().default(1),
      pageSize: z.number().default(50),
      sortBy: z.enum(["client", "membership", "tier", "price", "nextBilling", "status"]).default("client"),
      sortDir: z.enum(["asc", "desc"]).default("asc"),
    }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return { items: [], total: 0 };
      const conditions = [eq(memberships.tenantId, tenantOf(ctx, input))];
      if (input.status) conditions.push(eq(memberships.status, input.status));
      if (input.billing) {
        // The same test as billingSourceOf: prepaid first, then a non-blank
        // subscription id of either kind means Groomigo is the one charging it.
        const billedHere = sql`(COALESCE(TRIM(${memberships.stripeSubscriptionId}), '') <> '' OR COALESCE(TRIM(${memberships.gatewaySubscriptionId}), '') <> '')`;
        if (input.billing === "prepaid") {
          conditions.push(eq(memberships.paymentGateway, PREPAID_PAYMENT_GATEWAY));
        } else {
          conditions.push(ne(memberships.paymentGateway, PREPAID_PAYMENT_GATEWAY));
          conditions.push(input.billing === "groomigo" ? billedHere : sql`NOT ${billedHere}`);
        }
      }
      // Every prepaid client's position, worked out once: it drives the
      // Prepaid running low filter and the badge on each prepaid row.
      const prepaidPositions = await loadPrepaidCreditPositions(db, tenantOf(ctx, input));
      if (input.prepaidLow) {
        const lowClientIds = Array.from(prepaidPositions.entries())
          .filter(([, position]) => prepaidNeedsContact(position))
          .map(([clientId]) => clientId);
        conditions.push(eq(memberships.paymentGateway, PREPAID_PAYMENT_GATEWAY));
        conditions.push(inArray(memberships.clientId, lowClientIds.length > 0 ? lowClientIds : [-1]));
      }
      if (input.tier) conditions.push(eq(memberships.tier, input.tier));
      if (input.search) {
        // Every word must match something. Matching the whole input against
        // single columns meant "Andy McLucas" found nothing, because first and
        // last name are separate columns — see shared/clientSearchMatch.
        for (const term of searchTerms(input.search)) {
          const s = `%${term}%`;
          conditions.push(
            sql`(${clients.firstName} LIKE ${s} OR ${clients.lastName} LIKE ${s} OR ${pets.name} LIKE ${s} OR CONCAT(COALESCE(${clients.firstName}, ''), ' ', COALESCE(${clients.lastName}, '')) LIKE ${s})`,
          );
        }
      }
      const [countRow] = await db
        .select({ total: sql<number>`COUNT(*)` })
        .from(memberships)
        .leftJoin(clients, eq(memberships.clientId, clients.id))
        .leftJoin(pets, eq(memberships.petId, pets.id))
        .where(and(...conditions));
      const items = await db
        .select({
          id: memberships.id,
          clientId: memberships.clientId,
          name: memberships.name,
          tier: memberships.tier,
          serviceType: memberships.serviceType,
          status: memberships.status,
          pricePerCycle: memberships.pricePerCycle,
          billingCycle: memberships.billingCycle,
          billingCycleWeeks: memberships.billingCycleWeeks,
          appointmentIntervalWeeks: memberships.appointmentIntervalWeeks,
          nextBillingDate: memberships.nextBillingDate,
          failedPaymentCount: memberships.failedPaymentCount,
          bookingSuspended: memberships.bookingSuspended,
          // So the row can say WHEN a paused membership starts paying
          // again, rather than only that it is paused.
          pauseMode: memberships.pauseMode,
          pauseResumesAt: memberships.pauseResumesAt,
          // So the row can show whether weekly Stripe billing is live.
          stripeSubscriptionId: memberships.stripeSubscriptionId,
          // `cash` is a prepaid plan: shown as Prepaid, never offered billing.
          paymentGateway: memberships.paymentGateway,
          isTest: memberships.isTest,
          clientFirstName: clients.firstName,
          clientLastName: clients.lastName,
          clientPhone: clients.phone,
          petName: pets.name,
          petBreed: pets.breed,
        })
        .from(memberships)
        .leftJoin(clients, eq(memberships.clientId, clients.id))
        .leftJoin(pets, eq(memberships.petId, pets.id))
        .where(and(...conditions))
        .orderBy((() => {
          const TIER_RANK = sql`CASE ${memberships.tier} WHEN 'diamond' THEN 0 WHEN 'platinum' THEN 1 WHEN 'gold' THEN 2 WHEN 'silver' THEN 3 WHEN 'bronze' THEN 4 ELSE 5 END`;
          const dir = input.sortDir === "desc";
          switch (input.sortBy) {
            case "membership": return dir ? desc(memberships.name) : asc(memberships.name);
            case "tier": return dir ? desc(TIER_RANK) : asc(TIER_RANK);
            case "price": return dir ? desc(memberships.pricePerCycle) : asc(memberships.pricePerCycle);
            case "nextBilling": return dir ? desc(memberships.nextBillingDate) : asc(memberships.nextBillingDate);
            case "status": return dir ? desc(memberships.status) : asc(memberships.status);
            default: return dir ? desc(clients.lastName) : asc(clients.lastName);
          }
        })())
        .limit(input.pageSize).offset((input.page - 1) * input.pageSize);
      /*
       * How many OTHER open memberships are paid by the same Stripe
       * payment (shared/familyBilling.ts). Pausing, resuming or retrying
       * one of them acts on the payment, so the row's confirm has to be
       * able to say so. Counted here because the siblings may be on
       * another page. Grouped by a plain column (CLAUDE.md §6).
       */
      const pageSubscriptions = Array.from(new Set(
        (items as Array<{ stripeSubscriptionId: string | null }>).map((row) => row.stripeSubscriptionId).filter((id): id is string => !!id),
      ));
      const shareCounts = pageSubscriptions.length > 0
        ? await db.select({ subscriptionId: memberships.stripeSubscriptionId, n: sql<number>`COUNT(*)`.as("n") })
            .from(memberships)
            .where(and(
              eq(memberships.tenantId, tenantOf(ctx, input)),
              inArray(memberships.stripeSubscriptionId, pageSubscriptions),
              notInArray(memberships.status, ["cancelled", "expired"]),
            ))
            .groupBy(memberships.stripeSubscriptionId)
        : [];
      const openOnPayment = new Map(shareCounts.map((row) => [row.subscriptionId, Number(row.n)] as const));
      return {
        items: (items as Array<(typeof items)[number]>).map((row) => ({
          ...row,
          sharedPaymentWith: row.stripeSubscriptionId
            ? Math.max(0, (openOnPayment.get(row.stripeSubscriptionId) ?? 1) - 1)
            : 0,
          // The running-low badge, for a prepaid row whose client needs a call.
          prepaidCredit: isPrepaidMembership(row) ? (prepaidPositions.get(row.clientId) ?? null) : null,
        })),
        total: Number(countRow?.total ?? 0),
      };
    }),

  /**
   * Start the weekly charge on a membership that was added but not made live.
   *
   * The deliberate second step. Adding the arrangement is salon-floor work —
   * it happens while the client is on the phone — but starting to take money
   * weekly is not, which is the same line memberships.create already draws
   * when it refuses a payment gateway or a billing date to restricted staff.
   *
   * It does NOT create a Stripe subscription. None of the salon's 154
   * memberships has one: every row is gateway "other" with no subscription
   * and no billing date, and $4,101 a week is collected outside this system.
   * Writing a date here records the arrangement as live; it does not make a
   * card get charged, and pretending otherwise would be worse than useless.
   */
  setWeeklyBilling: protectedProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      membershipId: z.number(),
      /** First charge date, YYYY-MM-DD. Defaults to today. */
      nextBillingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      paymentGateway: z.enum(["square", "stripe", "cash", "other"]).default("other"),
    }))
    .mutation(async ({ input, ctx }) => {
      requireStaffAdministrator(ctx.user);
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const tenantId = tenantOf(ctx, input) ?? 1;

      const [membership] = await db.select({
        id: memberships.id, status: memberships.status, name: memberships.name,
        pricePerCycle: memberships.pricePerCycle, paymentGateway: memberships.paymentGateway,
      }).from(memberships)
        .where(and(eq(memberships.id, input.membershipId), eq(memberships.tenantId, tenantId)))
        .limit(1);
      if (!membership) throw new Error("Membership not found");
      if (membership.status === "cancelled" || membership.status === "expired") {
        throw new Error("That membership has ended. Add a new one rather than restarting this.");
      }
      if (membership.status === "active") {
        throw new Error("That membership is already billing weekly.");
      }
      // Prepaid is paid up front from store credit and never billed
      // (shared/prepaidMembership.ts). Neither starting "billing" on one
      // nor turning a billed one into it belongs on this button.
      if (isPrepaidMembership(membership)) {
        throw new Error("That membership is prepaid from store credit, so it is never billed.");
      }
      if (isPrepaidMembership(input)) {
        throw new Error("Prepaid is not a billing method. Add a prepaid membership from the Memberships page instead.");
      }

      const day = input.nextBillingDate
        ?? dateTimeFormat("en-CA", {
          timeZone: "Australia/Brisbane", year: "numeric", month: "2-digit", day: "2-digit",
        }).format(new Date());
      const [year, month, date] = day.split("-").map(Number);
      // Brisbane midnight, as the instant it happens. No daylight saving.
      const nextBillingDate = new Date(Date.UTC(year, month - 1, date, -10, 0, 0));

      await db.update(memberships)
        .set({ status: "active", nextBillingDate, paymentGateway: input.paymentGateway })
        .where(eq(memberships.id, membership.id));

      return {
        success: true,
        name: membership.name,
        pricePerCycle: membership.pricePerCycle,
        nextBillingDate,
      };
    }),

  getPackageOptions: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      clientId: z.number(),
      petId: z.number(),
    }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const portalStaff = await requireApprovedStaffTenant(db, ctx.user);
      if (portalStaff && portalStaff.tenantId !== tenantOf(ctx, input)) {
        throw new Error("This membership setup is not available to your salon staff profile");
      }
      const [pet] = await db.select({
        id: pets.id,
        clientId: pets.clientId,
        tenantId: pets.tenantId,
        weightKg: pets.weightKg,
        weight: pets.weight,
        sizeBand: pets.sizeBand,
        sizeBandSource: pets.sizeBandSource,
      }).from(pets).where(and(eq(pets.id, input.petId), eq(pets.tenantId, tenantOf(ctx, input)))).limit(1);
      if (!pet || pet.clientId !== input.clientId) throw new Error("Pet does not belong to the selected client");
      const recordedWeight = pet.weightKg ?? pet.weight;
      const weightBand = getMembershipWeightBand(recordedWeight);
      // 333 active dogs have a size band and no weight. Offering them the
      // whole price list and asking staff to pick a band by hand, when the
      // band is already on the record, is a worse answer than suggesting
      // it — but only a suggestion: the band sets the weekly price, and a
      // band derived from an old MoeGo service name is an inference, not a
      // measurement. The UI preselects it and says where it came from.
      const suggestedBand = weightBand
        ? null
        : MEMBERSHIP_WEIGHT_BANDS.find((band) => band.id === pet.sizeBand) ?? null;
      // The salon's own plans, offered alongside the built-ins. Until now
      // membership_plans was a price list nobody read: a plan created on
      // the Pricing screen never appeared here, so a bespoke membership —
      // a five-weekly styled clip, say — could be written and then not
      // found anywhere.
      const customPlans = await db.select().from(membershipPlans).where(and(
        eq(membershipPlans.tenantId, tenantOf(ctx, input)),
        eq(membershipPlans.isActive, true),
      )).orderBy(asc(membershipPlans.sortOrder));

      return {
        recordedWeight,
        weightBand,
        suggestedBand,
        /** "weighed" | "breed" | "moego_service" — how much to trust it. */
        suggestedBandSource: suggestedBand ? pet.sizeBandSource : null,
        packages: assignablePackagesFor(
          weightBand ? getMembershipPackagesForWeight(recordedWeight) : MEMBERSHIP_PACKAGES,
          customPlans,
          weightBand?.id ?? null,
        ),
        weightBands: MEMBERSHIP_WEIGHT_BANDS,
        requiresManualWeightSelection: !weightBand,
      };
    }),

  create: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      clientId: z.number(),
      petId: z.number(),
      packageId: z.string().min(1),
      manualWeightClass: z.enum(["small", "small_medium", "medium", "large", "extra_large", "giant"]).optional(),
      /**
       * Defaults to "other", NOT "cash". Since 04/12/2026 "cash" means a
       * PREPAID plan, drawn from store credit and never billed
       * (shared/prepaidMembership.ts). It used to be the default, which
       * would have made every membership added from a client's page a
       * prepaid one, and taken Set Weekly Billing away from it. Prepaid
       * has to be chosen on purpose, by an administrator.
       */
      paymentGateway: z.enum(["square", "stripe", "cash", "other"]).default("other"),
      nextBillingDate: z.string().optional(),
      isTest: z.boolean().default(false),
      /**
       * Add the arrangement without starting the weekly charge.
       *
       * Andy, 08/10/2026: the membership goes on the client's record while
       * they are still on the phone, and somebody presses Set Weekly
       * Billing afterwards. Defaults false so every existing caller behaves
       * exactly as it did.
       */
      startPending: z.boolean().default(false),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const portalStaff = await requireApprovedStaffTenant(db, ctx.user);
      if (portalStaff && portalStaff.tenantId !== tenantOf(ctx, input)) {
        throw new Error("This membership setup is not available to your salon staff profile");
      }
      if (portalStaff && (input.paymentGateway !== "other" || input.nextBillingDate)) {
        throw new Error("Only an administrator can configure payment collection or a billing date");
      }
      const [pet] = await db.select({
        id: pets.id,
        clientId: pets.clientId,
        tenantId: pets.tenantId,
        weightKg: pets.weightKg,
        weight: pets.weight,
      }).from(pets).where(and(eq(pets.id, input.petId), eq(pets.tenantId, tenantOf(ctx, input)))).limit(1);
      if (!pet || pet.clientId !== input.clientId) throw new Error("Pet does not belong to the selected client");
      // Either a built-in package or one the salon wrote. A custom plan
      // is identified by a "plan:<id>" package id.
      const planRowId = customPlanId(input.packageId);
      let membershipPackage: { name: string; tier: string; serviceType: string; weightClass: string | null; weeklyPrice: number; appointmentIntervalWeeks: number } | null = null;

      if (planRowId !== null) {
        const [plan] = await db.select().from(membershipPlans).where(and(
          eq(membershipPlans.id, planRowId),
          eq(membershipPlans.tenantId, tenantOf(ctx, input)),
          eq(membershipPlans.isActive, true),
        )).limit(1);
        if (plan) membershipPackage = fromPlan(plan);
      } else {
        const builtIn = getMembershipPackageById(input.packageId);
        if (builtIn) membershipPackage = { ...builtIn, weightClass: builtIn.weightClass };
      }

      const recordedWeightBand = getMembershipWeightBand(pet.weightKg ?? pet.weight);
      if (recordedWeightBand && input.manualWeightClass && input.manualWeightClass !== recordedWeightBand.id) {
        throw new Error("The selected weight band does not match this dog's recorded weight");
      }
      const selectedWeightClass = recordedWeightBand?.id ?? input.manualWeightClass;
      if (!membershipPackage) {
        throw new Error("That membership is no longer available");
      }
      // A bespoke plan with no weight band suits any dog — that is the
      // point of writing one. Only a plan that NAMES a band has to match.
      if (membershipPackage.weightClass !== null && (!selectedWeightClass || membershipPackage.weightClass !== selectedWeightClass)) {
        throw new Error(recordedWeightBand ? "Choose a valid membership package for this dog's recorded weight" : "Choose a membership tier and approved weight band for this dog");
      }
      // memberships.tier is a database enum, so a custom plan has to name
      // one of the five. The plan's NAME carries the branding — "Silver +"
      // stores as tier "silver", name "Silver +" — and the error says so
      // rather than failing with a column constraint nobody can read.
      const tierCheck = validatePlanForAssignment(membershipPackage);
      if (!tierCheck.ok) throw new Error(tierCheck.reason);

      const [result] = await db.insert(memberships).values({
        tenantId: tenantOf(ctx, input),
        clientId: input.clientId,
        petId: input.petId,
        name: membershipPackage.name,
        tier: membershipPackage.tier as typeof STORABLE_TIERS[number],
        serviceType: membershipPackage.serviceType as typeof STORABLE_SERVICE_TYPES[number],
        billingCycleWeeks: 1,
        appointmentIntervalWeeks: membershipPackage.appointmentIntervalWeeks,
        pricePerCycle: membershipPackage.weeklyPrice.toFixed(2),
        paymentGateway: input.paymentGateway,
        nextBillingDate: input.nextBillingDate ? new Date(input.nextBillingDate) : undefined,
        // pending_payment is already in the enum and nothing bills on it:
        // the retry job selects on failedPaymentCount > 0, and a new row
        // has none. So a pending membership cannot take a client's money.
        //
        // ONE key, from the shared rule. This used to be a spread at the
        // top of the object and a literal `status: "active"` down here,
        // which overwrote it — startPending did nothing for five weeks.
        status: initialMembershipStatus(input),
        isTest: input.isTest,
      });
      return { id: (result as any).insertId };
    }),

  /**
   * End a membership because the client is leaving the salon.
   *
   * Distinct from manageDepartedPet, which is for a pet that has passed away
   * and refuses to run otherwise — so until now there was no way to close a
   * membership for a client who simply left, and theirs stayed active for
   * ever. Also distinct from cancelling Stripe billing, which stops the
   * charging but leaves the membership in place.
   *
   * Cancels any live Stripe subscription too: a cancelled membership that
   * keeps debiting a card is the worst version of this bug.
   */
  /**
   * Move one membership between weekly and monthly billing.
   *
   * Andy, 23/10/2026: "Set default to weekly billing, but give the
   * clients an option to move to monthly billing as it has been asked if
   * that is an option. Won't be everyone, but it needs to be workable for
   * their cashflow." So it is opt-in per membership, never a bulk switch.
   *
   * `pricePerCycle` is NOT touched. It stays the weekly rate for every
   * membership on either cycle, and the monthly figure is derived from it
   * on demand. Storing a second rate is how the two drift apart the first
   * time somebody edits one and forgets the other.
   *
   * adminProcedure, matching cancelMembership: this decides what a client
   * is charged and when, which is the owner's call rather than the salon
   * floor's.
   */
  setBillingCycle: adminProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      membershipId: z.number().int().positive(),
      billingCycle: z.enum(["weekly", "monthly"]),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });

      const [membership] = await db
        .select({
          id: memberships.id,
          status: memberships.status,
          billingCycle: memberships.billingCycle,
          pricePerCycle: memberships.pricePerCycle,
          stripeSubscriptionId: memberships.stripeSubscriptionId,
        })
        .from(memberships)
        .where(and(eq(memberships.id, input.membershipId), eq(memberships.tenantId, tenantOf(ctx, input))))
        .limit(1);
      if (!membership) throw new TRPCError({ code: "NOT_FOUND", message: "Membership not found" });
      if (membership.status === "cancelled" || membership.status === "expired") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "This membership is closed" });
      }
      if (membership.billingCycle === input.billingCycle) {
        return { changed: false, billingCycle: input.billingCycle, ...rateSummary(membership.pricePerCycle, input.billingCycle) };
      }

      // A live Stripe subscription has its own interval, and Stripe cannot
      // change one in place. Refusing is deliberate: silently leaving the
      // subscription weekly while the record says monthly would bill the
      // client 52 times a year against a monthly rate.
      if (membership.stripeSubscriptionId) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Stop billing first, change the cycle, then start it again — Stripe cannot move a live subscription between weekly and monthly.",
        });
      }

      await db.update(memberships)
        .set({ billingCycle: input.billingCycle })
        .where(and(eq(memberships.id, membership.id), eq(memberships.tenantId, tenantOf(ctx, input))));

      return { changed: true, billingCycle: input.billingCycle, ...rateSummary(membership.pricePerCycle, input.billingCycle) };
    }),

  /**
   * What cancelling this membership would leave behind: the dog's future
   * bookings still on it, and the price each would go back to. The cancel
   * dialog shows this so the choice is made with the list in front of
   * whoever is making it. Same access as cancelMembership itself.
   */
  cancelPreview: adminProcedure
    .input(z.object({ tenantId: z.number().default(1), membershipId: z.number().int().positive() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const [membership] = await db
        .select({ id: memberships.id, tenantId: memberships.tenantId })
        .from(memberships)
        .where(and(eq(memberships.id, input.membershipId), eq(memberships.tenantId, tenantOf(ctx, input))))
        .limit(1);
      if (!membership) throw new TRPCError({ code: "NOT_FOUND", message: "Membership not found" });
      const bookings = await futureBookingsOnMembership(db, membership);
      const previewIds = bookings.map((row: any) => row.id as number);
      const paidRows = previewIds.length === 0 ? [] : await db
        .select({ appointmentId: appointmentPayments.appointmentId, paid: sql<string>`COALESCE(SUM(${appointmentPayments.amount}), 0)`.as("paid") })
        .from(appointmentPayments)
        .where(and(eq(appointmentPayments.tenantId, membership.tenantId), inArray(appointmentPayments.appointmentId, previewIds)))
        .groupBy(appointmentPayments.appointmentId);
      const paidByBooking = new Map<number, number>(paidRows.map((row: any) => [row.appointmentId as number, Number(row.paid)]));
      return {
        bookings: bookings.map((row: any) => ({
          id: row.id,
          petName: row.petName as string,
          scheduledStart: row.scheduledStart as Date,
          serviceType: row.serviceType as string,
          currentPrice: row.price as string | null,
          choices: row.choices as SizePriceChoice[],
          // What a new price runs into, said before it is chosen — the
          // same three the size-change prompt shows.
          discountPercent: (row.discountPercent as number | null) ?? null,
          hasBillingOverride: row.billedTotalOverride !== null,
          alreadyPaid: paidByBooking.get(row.id) ?? 0,
        })),
      };
    }),

  cancelMembership: adminProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      membershipId: z.number().int().positive(),
      note: z.string().max(500).optional(),
      /**
       * What to do with the dog's future bookings on this membership
       * (Andy, 18/11/2026). Never assumed: when there are any, the caller
       * has to say, and the cancel is refused until it does.
       */
      futureBookings: z.enum(FUTURE_BOOKING_CHOICES).optional(),
      /** The booking ids the dialog showed, so the answer applies to that list only. */
      previewedBookingIds: z.array(z.number().int().positive()).max(500).optional(),
      /**
       * For "keep": the price staff chose for a booking — one of the three
       * rates, or their own figure. A booking not named here keeps a real
       * price if it has one, and is otherwise left with no price.
       */
      keptPrices: z.array(z.object({
        appointmentId: z.number().int().positive(),
        price: z.string().regex(/^\d{1,5}(\.\d{1,2})?$/),
      })).max(500).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });

      const [membership] = await db
        .select({
          id: memberships.id,
          tenantId: memberships.tenantId,
          clientId: memberships.clientId,
          petId: memberships.petId,
          status: memberships.status,
          stripeSubscriptionId: memberships.stripeSubscriptionId,
        })
        .from(memberships)
        .where(and(eq(memberships.id, input.membershipId), eq(memberships.tenantId, tenantOf(ctx, input))))
        .limit(1);
      if (!membership) throw new TRPCError({ code: "NOT_FOUND", message: "Membership not found" });
      if (membership.status === "cancelled" || membership.status === "expired") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "This membership is already closed" });
      }

      // Read before anything changes, and refuse before anything changes:
      // a cancel that went through without the choice would leave these
      // bookings tied to a dead membership at nil, which is the bug.
      const futureBookings = await futureBookingsOnMembership(db, membership);
      // The answer was given for a particular list. If the list has moved
      // since — a booking added or started in between — it is asked again
      // rather than applied to bookings nobody looked at.
      if (input.futureBookings && input.previewedBookingIds) {
        const seen = [...input.previewedBookingIds].sort((x, y) => x - y).join(",");
        const now = futureBookings.map((row: any) => row.id as number).sort((x: number, y: number) => x - y).join(",");
        if (seen !== now) {
          throw new TRPCError({ code: "CONFLICT", message: "This dog's bookings have changed since you opened this. Close it and open it again to see the current list." });
        }
      }
      // A kept booking is never saved at nil: that is the free groom this
      // whole change exists to stop, arriving by another door.
      if ((input.keptPrices ?? []).some((entry) => !hasRealPrice(entry.price))) {
        throw new TRPCError({ code: "BAD_REQUEST", message: ZERO_KEPT_PRICE_MESSAGE });
      }
      if (futureBookings.length > 0 && !input.futureBookings) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `Choose what happens to the ${futureBookings.length} future booking${futureBookings.length === 1 ? "" : "s"} on this membership first.`,
        });
      }

      // Stop the money before changing the status, so a failure here cannot
      // leave a cancelled membership still billing.
      if (membership.stripeSubscriptionId) {
        const { cancelMembershipSubscription } = await import("./stripeCards");
        await cancelMembershipSubscription(membership.id);
      }

      /*
       * The status and the bookings change together or not at all. Done
       * as two steps, a failure in the second left a cancelled membership
       * with its bookings still tied to it at nil — and no way back,
       * because a cancelled membership cannot be cancelled again.
       *
       * Billing was stopped above, outside this, on purpose: money must
       * stop even if this fails, and a retry finds no subscription left.
       */
      const outcome = {
        choice: (futureBookings.length > 0 ? input.futureBookings ?? null : null) as FutureBookingChoice | null,
        removed: 0, repriced: 0, needPrice: 0, keptAsPriced: 0,
      };
      await db.transaction(async (tx: any) => {
        await tx.update(memberships).set({
          status: "cancelled",
          cancelledAt: new Date(),
          nextBillingDate: null,
          paymentRetryScheduledAt: null,
          bookingSuspended: true,
        }).where(and(eq(memberships.id, membership.id), eq(memberships.tenantId, membership.tenantId)));

        await tx.insert(petMembershipEvents).values({
          tenantId: membership.tenantId,
          clientId: membership.clientId,
          petId: membership.petId,
          membershipId: membership.id,
          eventType: "membership_removed",
          note: input.note?.trim() || "Membership cancelled",
          changedByUserId: ctx.user.id,
        });

        if (futureBookings.length === 0) return;
        const ids = futureBookings.map((row: any) => row.id as number);
        // Only the ones STILL waiting: a dog checked in between the read
        // and this write keeps the terms it arrived on, and gets no false
        // "cancelled" row in the audit trail.
        const still = await tx.select({ id: appointments.id }).from(appointments).where(and(
          eq(appointments.tenantId, membership.tenantId),
          inArray(appointments.id, ids),
          eq(appointments.membershipId, membership.id),
          eq(appointments.workflowState, "scheduled"),
        ));
        const live = new Set<number>(still.map((row: any) => row.id));

        if (input.futureBookings === "remove") {
          const removeIds = ids.filter((id: number) => live.has(id));
          if (removeIds.length > 0) {
            await tx.update(appointments)
              .set({ workflowState: "cancelled", status: "cancelled", updatedAt: new Date() })
              .where(and(eq(appointments.tenantId, membership.tenantId), inArray(appointments.id, removeIds)));
            await tx.insert(workflowLogs).values(removeIds.map((id: number) => ({
              appointmentId: id,
              fromState: "scheduled" as const,
              toState: "cancelled" as const,
              notes: "Cancelled with the membership",
            })));
          }
          outcome.removed = removeIds.length;
          // No text goes to the client: the one deliberate exception to
          // "a cancellation always texts the client". One per booking to
          // somebody who has just cancelled their membership is not what
          // anyone wants, and whoever pressed this is talking to them.
        }

        if (input.futureBookings === "keep") {
          // Only prices for bookings on THIS list are honoured; an id from
          // anywhere else in the request is ignored, not written.
          const chosen = new Map<number, string>(
            (input.keptPrices ?? []).map((entry) => [entry.appointmentId, Number(entry.price).toFixed(2)]),
          );
          for (const row of futureBookings) {
            if (!live.has(row.id)) continue;
            // A hand-set bill ignores the price, so a chosen one is not
            // written against it; the booking just comes off the membership.
            const kept = row.billedTotalOverride !== null
              ? ({ change: false } as const)
              : keptBookingPrice(row.price, chosen.get(row.id));
            // Off the membership either way. The price is what staff
            // chose; with no choice a real figure stays and a nil one is
            // left blank (shared/membershipCancelBookings.ts).
            await tx.update(appointments)
              .set(kept.change
                ? {
                    membershipId: null,
                    price: kept.price,
                    discountPercent: null,
                    discountReason: null,
                    preDiscountPrice: null,
                    discountAppliedByUserId: null,
                    discountAppliedAt: null,
                    updatedAt: new Date(),
                  }
                : { membershipId: null, updatedAt: new Date() })
              .where(and(eq(appointments.tenantId, membership.tenantId), eq(appointments.id, row.id)));
            if (!kept.change) outcome.keptAsPriced += 1;
            else if (kept.price === null) outcome.needPrice += 1;
            else outcome.repriced += 1;
          }
        }
      });

      return { cancelled: true, bookings: outcome, summary: describeFutureBookingOutcome(outcome) };
    }),

  manageDepartedPet: adminProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      membershipId: z.number(),
      petId: z.number(),
      action: z.enum(["remove", "transfer"]),
      replacementPetId: z.number().optional(),
      note: z.string().trim().max(1000).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const [membership] = await db
        .select({
          id: memberships.id,
          tenantId: memberships.tenantId,
          clientId: memberships.clientId,
          petId: memberships.petId,
          status: memberships.status,
          petStatus: pets.status,
          petWeightKg: pets.weightKg,
          petWeight: pets.weight,
          // Most dogs here have a band and no weight, and without it the
          // eligibility guard has nothing to compare. See
          // getReplacementWeightBand.
          petSizeBand: pets.sizeBand,
        })
        .from(memberships)
        .innerJoin(pets, eq(memberships.petId, pets.id))
        .where(and(eq(memberships.id, input.membershipId), eq(memberships.tenantId, tenantOf(ctx, input))))
        .limit(1);
      if (!membership || membership.petId !== input.petId) throw new Error("Membership and pet do not match");
      if (membership.petStatus !== "departed") throw new Error("Record the pet as passed away before changing its membership");
      if (membership.status === "cancelled" || membership.status === "expired") throw new Error("This membership is already closed");

      if (input.action === "remove") {
        // Stop the money before changing the status, the same as
        // cancelMembership does. This path set the row to cancelled and
        // left its Stripe subscription running, so a membership removed
        // for a dog that had died went on being charged. On a shared
        // payment it takes just this dog's line off.
        {
          const { cancelMembershipSubscription } = await import("./stripeCards");
          await cancelMembershipSubscription(membership.id);
        }
        await db.update(memberships).set({
          status: "cancelled",
          cancelledAt: new Date(),
          nextBillingDate: null,
          paymentRetryScheduledAt: null,
          bookingSuspended: true,
        }).where(eq(memberships.id, membership.id));
        await db.insert(petMembershipEvents).values({
          tenantId: membership.tenantId,
          clientId: membership.clientId,
          petId: membership.petId,
          membershipId: membership.id,
          eventType: "membership_removed",
          note: input.note || null,
          changedByUserId: ctx.user.id,
        });
        return { success: true, action: "removed" as const, membershipId: membership.id };
      }

      if (!input.replacementPetId) throw new Error("Select a replacement pet before transferring this membership");
      const [replacementPet] = await db
        .select({
          id: pets.id,
          clientId: pets.clientId,
          name: pets.name,
          status: pets.status,
          weightKg: pets.weightKg,
          weight: pets.weight,
          sizeBand: pets.sizeBand,
        })
        .from(pets)
        .where(and(eq(pets.id, input.replacementPetId), eq(pets.tenantId, tenantOf(ctx, input))))
        .limit(1);
      if (!replacementPet || replacementPet.clientId !== membership.clientId || replacementPet.status !== "active") {
        throw new Error("Choose an active pet belonging to the same client");
      }
      const departedCandidate = { id: membership.petId, weightKg: membership.petWeightKg, weight: membership.petWeight, sizeBand: membership.petSizeBand, status: "departed" as const };
      if (!isEligibleMembershipReplacement(departedCandidate, replacementPet)) {
        const membershipBand = getReplacementWeightBand(departedCandidate)?.label ?? "unrecorded";
        const replacementBand = getReplacementWeightBand(replacementPet)?.label ?? "unrecorded";
        throw new Error(`Replacement must be in the same weight band. This membership is ${membershipBand}; the selected pet is ${replacementBand}.`);
      }
      await db.update(memberships).set({ petId: replacementPet.id }).where(eq(memberships.id, membership.id));
      await db.insert(petMembershipEvents).values({
        tenantId: membership.tenantId,
        clientId: membership.clientId,
        petId: membership.petId,
        membershipId: membership.id,
        replacementPetId: replacementPet.id,
        eventType: "membership_transferred",
        note: input.note || null,
        changedByUserId: ctx.user.id,
      });
      return { success: true, action: "transferred" as const, membershipId: membership.id, replacementPetName: replacementPet.name };
    }),

  searchClients: operationalProcedure
    .input(z.object({ tenantId: z.number().default(1), search: z.string() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      const portalStaff = await requireApprovedStaffTenant(db, ctx.user);
      if (portalStaff && tenantOf(ctx, input) !== portalStaff.tenantId) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Client search is limited to your salon" });
      }
      if (input.search.length < 1) return [];
      const s = `%${input.search}%`;
      const tenantId = portalStaff?.tenantId ?? tenantOf(ctx, input);
      const rows = await db
        .select({
          clientId: clients.id,
          firstName: clients.firstName,
          lastName: clients.lastName,
          phone: clients.phone,
          // So the calendar's booking dialog can warn on a blocked client.
          // It had no way to know: the dialog showed a blacklisted client's
          // dog at full price with no flag at all on 02/11/2026.
          clientStatus: clients.status,
          petId: pets.id,
          petName: pets.name,
          petBreed: pets.breed,
        })
        .from(clients)
        .leftJoin(pets, eq(pets.clientId, clients.id))
        .where(and(
          eq(clients.tenantId, tenantId),
          sql`(
            ${clients.firstName} LIKE ${s}
            OR ${clients.lastName} LIKE ${s}
            OR CONCAT(${clients.firstName}, ' ', ${clients.lastName}) LIKE ${s}
            OR ${clients.phone} LIKE ${s}
            OR ${pets.name} LIKE ${s}
          )`
        ))
        .orderBy(asc(clients.firstName))
        .limit(30);
      // VIP on members in every picker this feeds (server/vipMembers.ts).
      const vip = await loadVipMembers(db, tenantId, { clientIds: rows.map((r) => r.clientId), petIds: rows.map((r) => r.petId) });
      return rows.map((r) => ({ ...r, clientIsVip: vip.clients.has(r.clientId), petIsVip: r.petId !== null && vip.pets.has(r.petId) }));
    }),

  getFailedPayments: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      const rows = await db
        .select({
          membershipId: memberships.id,
          membershipName: memberships.name,
          failedCount: memberships.failedPaymentCount,
          lastFailedAt: memberships.lastFailedPaymentAt,
          suspended: memberships.bookingSuspended,
          stripeSubscriptionId: memberships.stripeSubscriptionId,
          clientFirstName: clients.firstName,
          clientLastName: clients.lastName,
          clientPhone: clients.phone,
          petName: pets.name,
        })
        .from(memberships)
        .leftJoin(clients, eq(memberships.clientId, clients.id))
        .leftJoin(pets, eq(memberships.petId, pets.id))
        .where(and(
          eq(memberships.tenantId, tenantOf(ctx, input)),
          sql`${memberships.failedPaymentCount} > 0`,
          // Never listed as a failed payment: prepaid is never billed.
          ne(memberships.paymentGateway, PREPAID_PAYMENT_GATEWAY),
        ))
        .orderBy(desc(memberships.lastFailedPaymentAt));
      if (rows.length === 0) return [];

      /*
       * Why each one failed (Andy, 19/11/2026: "Pull the data from Stripe
       * for the real reason"). The reason written when it failed is only
       * "Card declined", so the last failed payment's invoice is asked of
       * Stripe here. One lookup per invoice, not per row: a family on one
       * shared payment is three rows and one invoice. A lookup that fails
       * leaves the stored reason in place.
       */
      const failedRows = await db
        .select({
          id: membershipPayments.id,
          membershipId: membershipPayments.membershipId,
          stripeInvoiceId: membershipPayments.stripeInvoiceId,
          failureReason: membershipPayments.failureReason,
          createdAt: membershipPayments.createdAt,
        })
        .from(membershipPayments)
        .where(and(
          inArray(membershipPayments.membershipId, rows.map((row) => row.membershipId)),
          eq(membershipPayments.status, "failed"),
        ))
        .orderBy(desc(membershipPayments.id));
      // Every decline ever, not just this run (shared/declineHistory.ts).
      const declines = declineHistoryByMembership(failedRows);
      const lastFailure = new Map<number, { stripeInvoiceId: string | null; failureReason: string | null }>();
      const lastInvoice = new Map<number, string>();
      for (const row of failedRows) {
        // Only the NEWEST failure: an older invoice's reason beside a newer
        // strike would be the wrong reason.
        if (lastFailure.has(row.membershipId)) continue;
        lastFailure.set(row.membershipId, row);
        if (row.stripeInvoiceId) lastInvoice.set(row.membershipId, row.stripeInvoiceId);
      }
      const invoiceIds = Array.from(new Set(lastInvoice.values()));
      const reasons = new Map<string, string | null>();
      await Promise.all(invoiceIds.map(async (invoiceId) => {
        reasons.set(invoiceId, describeMembershipFailure(await invoiceFailureDetail(invoiceId, tenantOf(ctx, input))));
      }));

      return rows.map(({ stripeSubscriptionId, ...row }) => {
        const invoiceId = lastInvoice.get(row.membershipId) ?? null;
        return {
          ...row,
          /** Billed by Stripe, so "Retry payment" has something to retry. */
          stripeBilled: Boolean(stripeSubscriptionId),
          /** Stripe's reason when it could be read, else the one written at the time. */
          failureReason: (invoiceId ? reasons.get(invoiceId) : null) ?? lastFailure.get(row.membershipId)?.failureReason ?? null,
          /** Every declined payment on record, which failedCount is not: it resets on a success. */
          declineHistory: declines.get(row.membershipId) ?? NO_DECLINES,
        };
      });
    }),

  recordPaymentFailure: protectedProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      membershipId: z.number(),
      failureReason: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      // Fetch membership with client/pet/tenant info
      const [row] = await db
        .select({
          id: memberships.id,
          name: memberships.name,
          pricePerCycle: memberships.pricePerCycle,
          billingCycle: memberships.billingCycle,
          failedPaymentCount: memberships.failedPaymentCount,
          bookingSuspended: memberships.bookingSuspended,
          paymentGateway: memberships.paymentGateway,
          membershipTenantId: memberships.tenantId,
          clientId: memberships.clientId,
          petId: memberships.petId,
          clientFirstName: clients.firstName,
          clientLastName: clients.lastName,
          clientEmail: clients.email,
          petName: pets.name,
          tenantName: tenants.name,
          tenantPhone: tenants.phone,
          tenantEmail: tenants.email,
        })
        .from(memberships)
        .leftJoin(clients, eq(memberships.clientId, clients.id))
        .leftJoin(pets, eq(memberships.petId, pets.id))
        .leftJoin(tenants, eq(memberships.tenantId, tenants.id))
        .where(eq(memberships.id, input.membershipId))
        .limit(1);
      if (!row) throw new Error("Membership not found");
      // A prepaid plan has no payment to fail, and recording one would
      // email the client and suspend their bookings over money they have
      // already paid (shared/prepaidMembership.ts, Andy 04/12/2026).
      if (isPrepaidMembership(row)) throw new Error("This membership is prepaid from store credit, so it has no payment to fail");

      const newFailCount = (row.failedPaymentCount ?? 0) + 1;

      // The same ladder as the webhook and the 9 am retry (Andy,
      // 25/11/2026): portal notice, then email, then suspension on the
      // third weekly failure. It used to suspend on the second here.
      const failurePlan = planAfterFailure(newFailCount, "retry", new Date(), row.billingCycle === "monthly" ? "monthly" : "weekly");
      const retryDate = failurePlan.retryAt ?? new Date();

      await db.update(memberships).set({
        failedPaymentCount: newFailCount,
        lastFailedPaymentAt: new Date(),
        status: failurePlan.suspend ? "paused" : "pending_payment",
        paymentRetryScheduledAt: failurePlan.retryAt,
        bookingSuspended: failurePlan.suspend,
        // A payment failure is not a holiday, as on the other two paths:
        // no stale pause schedule may survive to be read as one.
        ...(failurePlan.suspend ? { pauseMode: null, pauseResumesAt: null, pausedAt: null } : {}),
      }).where(eq(memberships.id, input.membershipId));

      // Insert failed payment record
      await db.insert(membershipPayments).values({
        membershipId: input.membershipId,
        amount: row.pricePerCycle ?? "0",
        status: "failed",
        failureReason: input.failureReason ?? "Payment declined",
      });

      const retryDateStr = failurePlan.retryAt
        ? retryDate.toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Australia/Brisbane" })
        : "no further automatic attempt";
      const { sendEmail, buildAdminFailedPaymentEmail } = await import("./email.js");

      // Always notify admin
      const adminHtml = buildAdminFailedPaymentEmail({
        clientName: `${row.clientFirstName ?? ""} ${row.clientLastName ?? ""}`.trim(),
        petName: row.petName ?? "Unknown pet",
        membershipName: row.name,
        pricePerCycle: parseFloat(row.pricePerCycle ?? "0").toFixed(2),
        billingCycle: row.billingCycle,
        failedPaymentCount: newFailCount,
        retryDate: retryDateStr,
      });
      if (row.tenantEmail) {
        await sendEmail({
          to: row.tenantEmail,
          subject: `⚠️ Membership Payment Failed — ${row.clientFirstName} ${row.clientLastName} (${row.petName})`,
          html: adminHtml,
        });
      }
      // Says the cycle rather than assuming "/wk": the owner reading this
      // needs to know whether $450.67 or $104.00 failed.
      const failedPlan = resolveChargePlan({
        billingCycle: row.billingCycle, billingCycleWeeks: 1, pricePerCycle: row.pricePerCycle,
      });
      const failedAmountLabel = failedPlan.ok
        ? failedPlan.label
        : `$${parseFloat(row.pricePerCycle ?? "0").toFixed(2)}`;
      await notifyOwner({
        title: `Payment Failed: ${row.clientFirstName} ${row.clientLastName} — ${row.name}`,
        content: `Failure #${newFailCount}. Retry scheduled for ${retryDateStr}. Amount: ${failedAmountLabel}.`,
      }).catch(() => {});

      // The client: portal notice only on the first, an email on the
      // second, the suspension email on the last, and nothing more once
      // they have already been told they are suspended.
      if (!row.bookingSuspended) {
        const { emailClientAboutFailedPayment } = await import("./failedPaymentClientEmail.js");
        await emailClientAboutFailedPayment(db, {
          tenantId: row.membershipTenantId ?? input.tenantId,
          clientId: row.clientId,
          notice: clientFailureNotice(newFailCount, failurePlan.suspend),
          petName: row.petName ?? "your dog",
          membershipName: row.name ?? "Membership",
          pricePerCycle: parseFloat(row.pricePerCycle ?? "0").toFixed(2),
          billingCycle: row.billingCycle,
          retryAt: failurePlan.retryAt,
        }).catch(() => undefined);
      }

      return { success: true, failedPaymentCount: newFailCount, retryDate: retryDate.toISOString(), suspended: failurePlan.suspend };
    }),

  /**
   * Close off a failed payment, saying which way it went.
   *
   * "paid" and "written off" look identical afterwards unless we record
   * which, and they are not the same thing: one is money that arrived, the
   * other is money given up on. A write-off also writes a ledger entry, so
   * the books show the decision rather than the failure simply vanishing.
   *
   * This used to set status "active" unconditionally, which would have
   * resurrected a cancelled membership the first time someone tidied up
   * after a client who had left. Only a status the failure itself caused
   * is lifted.
   */
  resolvePaymentFailure: protectedProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      membershipId: z.number(),
      outcome: z.enum(["paid", "written_off"]).default("paid"),
      note: z.string().max(500).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");

      const [membership] = await db
        .select({
          id: memberships.id,
          tenantId: memberships.tenantId,
          status: memberships.status,
          pricePerCycle: memberships.pricePerCycle,
        })
        .from(memberships)
        .where(and(eq(memberships.id, input.membershipId), eq(memberships.tenantId, tenantOf(ctx, input))))
        .limit(1);
      if (!membership) throw new TRPCError({ code: "NOT_FOUND", message: "Membership not found" });

      const liftable = membership.status === "paused" || membership.status === "pending_payment";

      await db.update(memberships).set({
        failedPaymentCount: 0,
        lastFailedPaymentAt: null,
        paymentRetryScheduledAt: null,
        bookingSuspended: false,
        ...(liftable ? { status: "active" as const } : {}),
      }).where(and(eq(memberships.id, membership.id), eq(memberships.tenantId, tenantOf(ctx, input))));

      if (input.outcome === "written_off") {
        await db.insert(membershipLedgerEntries).values({
          tenantId: membership.tenantId,
          membershipId: membership.id,
          entryType: "credit_adjustment",
          amount: String(membership.pricePerCycle ?? "0"),
          source: "manual",
          note: input.note?.trim() || "Failed payment written off",
          createdByUserId: ctx.user.id,
        });
      }

      return { success: true, outcome: input.outcome };
    }),

  getAccountsReceivable: adminProcedure
    .input(z.object({ tenantId: z.number().default(1) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      const rows = await db.select({
        id: memberships.id,
        clientId: memberships.clientId,
        petId: memberships.petId,
        name: memberships.name,
        tier: memberships.tier,
        membershipStatus: memberships.status,
        failedPaymentCount: memberships.failedPaymentCount,
        bookingSuspended: memberships.bookingSuspended,
        paymentGateway: memberships.paymentGateway,
        startedAt: memberships.startedAt,
        cancelledAt: memberships.cancelledAt,
        clientFirstName: clients.firstName,
        clientLastName: clients.lastName,
        clientPhone: clients.phone,
        petName: pets.name,
      }).from(memberships)
        .innerJoin(clients, eq(memberships.clientId, clients.id))
        .innerJoin(pets, eq(memberships.petId, pets.id))
        .where(eq(memberships.tenantId, tenantOf(ctx, input)));

      return Promise.all(rows.map(async (membership) => {
        const [paymentStats] = await db.select({
          amount: sql<number>`COALESCE(SUM(CASE WHEN ${membershipPayments.status} = 'paid' THEN ${membershipPayments.amount} ELSE 0 END), 0)`,
          count: sql<number>`COALESCE(SUM(CASE WHEN ${membershipPayments.status} = 'paid' THEN 1 ELSE 0 END), 0)`,
        }).from(membershipPayments).where(eq(membershipPayments.membershipId, membership.id));
        const grooms = await db.select({ id: appointments.id, price: appointments.price, scheduledStart: appointments.scheduledStart })
          .from(appointments)
          .where(and(
            eq(appointments.clientId, membership.clientId),
            eq(appointments.petId, membership.petId),
            eq(appointments.workflowState, "complete"),
            gte(appointments.scheduledStart, membership.startedAt),
          ));
        const ledger = await db.select({ entryType: membershipLedgerEntries.entryType, amount: membershipLedgerEntries.amount, appointmentId: membershipLedgerEntries.appointmentId })
          .from(membershipLedgerEntries).where(eq(membershipLedgerEntries.membershipId, membership.id));
        const ledgerPaymentAmount = ledger.filter(entry => entry.entryType === "payment" || entry.entryType === "credit_adjustment").reduce((sum, entry) => sum + Number(entry.amount), 0);
        const ledgerPaymentRows = ledger.filter(entry => entry.entryType === "payment" || entry.entryType === "credit_adjustment").length;
        const ledgerGroomValue = ledger.filter(entry => entry.entryType === "groom_value" || entry.entryType === "debit_adjustment").reduce((sum, entry) => sum + Number(entry.amount), 0);
        const appointmentGroomValue = grooms.reduce((sum, groom) => sum + Math.max(0, Number(groom.price ?? 0)), 0);
        const groomIdsWithLedgerValue = new Set(ledger.filter(entry => (entry.entryType === "groom_value" || entry.entryType === "debit_adjustment") && entry.appointmentId).map(entry => entry.appointmentId));
        const unvaluedGrooms = grooms.filter(groom => Number(groom.price ?? 0) <= 0 && !groomIdsWithLedgerValue.has(groom.id));
        const unvaluedCompletedGrooms = unvaluedGrooms.length;
        const account = calculateMembershipAccount({
          membershipStatus: membership.membershipStatus,
          failedPaymentCount: membership.failedPaymentCount,
          bookingSuspended: membership.bookingSuspended,
          paymentAmount: Number(paymentStats?.amount ?? 0),
          ledgerPaymentAmount,
          appointmentGroomValue,
          ledgerGroomValue,
          unvaluedCompletedGrooms,
          // Paid from store credit: never in arrears (shared/prepaidMembership.ts).
          prepaid: isPrepaidMembership(membership),
        });
        const [openInvoice] = await db.select({ id: invoices.id, invoiceNumber: invoices.invoiceNumber, status: invoices.status })
          .from(invoices).where(and(eq(invoices.membershipId, membership.id), sql`${invoices.status} IN ('draft', 'sent', 'overdue')`)).limit(1);
        return {
          ...membership,
          paidPaymentRows: Number(paymentStats?.count ?? 0),
          ledgerPaymentRows,
          completedGrooms: grooms.length,
          unvaluedGrooms: unvaluedGrooms.map(groom => ({ id: groom.id, scheduledStart: groom.scheduledStart })),
          openInvoice: openInvoice ?? null,
          ...account,
        };
      }));
    }),

  recordCompletedGroomValue: adminProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      membershipId: z.number(),
      appointmentId: z.number(),
      amount: z.number().positive().max(10000),
      note: z.string().max(500).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const [appointment] = await db.select({ id: appointments.id, clientId: appointments.clientId, petId: appointments.petId, workflowState: appointments.workflowState })
        .from(appointments).where(eq(appointments.id, input.appointmentId)).limit(1);
      const [membership] = await db.select({ id: memberships.id, clientId: memberships.clientId, petId: memberships.petId })
        .from(memberships).where(and(eq(memberships.id, input.membershipId), eq(memberships.tenantId, tenantOf(ctx, input)))).limit(1);
      if (!membership || !appointment || appointment.workflowState !== "complete" || appointment.clientId !== membership.clientId || appointment.petId !== membership.petId) throw new Error("This completed groom does not belong to the selected membership");
      const [existing] = await db.select({ id: membershipLedgerEntries.id }).from(membershipLedgerEntries)
        .where(and(eq(membershipLedgerEntries.membershipId, input.membershipId), eq(membershipLedgerEntries.appointmentId, input.appointmentId), eq(membershipLedgerEntries.entryType, "groom_value"))).limit(1);
      if (existing) throw new Error("A delivered-groom value has already been recorded for this appointment");
      await db.insert(membershipLedgerEntries).values({
        tenantId: tenantOf(ctx, input),
        membershipId: input.membershipId,
        appointmentId: input.appointmentId,
        entryType: "groom_value",
        amount: input.amount.toFixed(2),
        source: "manual",
        note: input.note || "Delivered groom value recorded for membership reconciliation",
        occurredAt: new Date(),
        createdByUserId: ctx.user.id,
      });
      return { success: true };
    }),

  recordMembershipPayment: adminProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      membershipId: z.number(),
      amount: z.number().positive().max(10000),
      source: z.enum(["stripe", "moego_import", "manual", "cash"]).default("manual"),
      occurredAt: z.string().datetime().optional(),
      externalReference: z.string().max(255).optional(),
      note: z.string().max(500).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const [membership] = await db.select({ id: memberships.id }).from(memberships)
        .where(and(eq(memberships.id, input.membershipId), eq(memberships.tenantId, tenantOf(ctx, input)))).limit(1);
      if (!membership) throw new Error("Membership not found");
      await db.insert(membershipLedgerEntries).values({
        tenantId: tenantOf(ctx, input),
        membershipId: membership.id,
        entryType: "payment",
        amount: input.amount.toFixed(2),
        source: input.source,
        externalReference: input.externalReference,
        note: input.note || "Verified membership payment recorded for reconciliation",
        occurredAt: input.occurredAt ? new Date(input.occurredAt) : new Date(),
        createdByUserId: ctx.user.id,
      });
      return { success: true };
    }),

  setBookingReviewHold: adminProcedure
    .input(z.object({ tenantId: z.number().default(1), membershipId: z.number(), hold: z.boolean() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const [membership] = await db.select({ id: memberships.id }).from(memberships)
        .where(and(eq(memberships.id, input.membershipId), eq(memberships.tenantId, tenantOf(ctx, input)))).limit(1);
      if (!membership) throw new Error("Membership not found");
      await db.update(memberships).set({ bookingSuspended: input.hold }).where(eq(memberships.id, membership.id));
      return { success: true, hold: input.hold };
    }),

  createArrearsInvoice: adminProcedure
    .input(z.object({ tenantId: z.number().default(1), membershipId: z.number(), dueInDays: z.number().min(1).max(60).default(7) }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const [membership] = await db.select({
        id: memberships.id, clientId: memberships.clientId, petId: memberships.petId, name: memberships.name, startedAt: memberships.startedAt,
        paymentGateway: memberships.paymentGateway,
      }).from(memberships).where(and(eq(memberships.id, input.membershipId), eq(memberships.tenantId, tenantOf(ctx, input)))).limit(1);
      if (!membership) throw new Error("Membership not found");
      if (isPrepaidMembership(membership)) throw new Error("This membership is prepaid from store credit, so there are no arrears to invoice");
      const [openInvoice] = await db.select({ invoiceNumber: invoices.invoiceNumber }).from(invoices)
        .where(and(eq(invoices.membershipId, membership.id), sql`${invoices.status} IN ('draft', 'sent', 'overdue')`)).limit(1);
      if (openInvoice) throw new Error(`An open membership arrears invoice already exists: ${openInvoice.invoiceNumber}`);
      const [payments] = await db.select({ amount: sql<number>`COALESCE(SUM(CASE WHEN ${membershipPayments.status} = 'paid' THEN ${membershipPayments.amount} ELSE 0 END), 0)` })
        .from(membershipPayments).where(eq(membershipPayments.membershipId, membership.id));
      const grooms = await db.select({ id: appointments.id, price: appointments.price }).from(appointments)
        .where(and(eq(appointments.clientId, membership.clientId), eq(appointments.petId, membership.petId), eq(appointments.workflowState, "complete"), gte(appointments.scheduledStart, membership.startedAt)));
      const ledger = await db.select({ entryType: membershipLedgerEntries.entryType, amount: membershipLedgerEntries.amount, appointmentId: membershipLedgerEntries.appointmentId })
        .from(membershipLedgerEntries).where(eq(membershipLedgerEntries.membershipId, membership.id));
      const ledgerPaymentAmount = ledger.filter(entry => entry.entryType === "payment" || entry.entryType === "credit_adjustment").reduce((sum, entry) => sum + Number(entry.amount), 0);
      const ledgerGroomValue = ledger.filter(entry => entry.entryType === "groom_value" || entry.entryType === "debit_adjustment").reduce((sum, entry) => sum + Number(entry.amount), 0);
      const groomIdsWithLedgerValue = new Set(ledger.filter(entry => (entry.entryType === "groom_value" || entry.entryType === "debit_adjustment") && entry.appointmentId).map(entry => entry.appointmentId));
      const unvaluedCompletedGrooms = grooms.filter(groom => Number(groom.price ?? 0) <= 0 && !groomIdsWithLedgerValue.has(groom.id)).length;
      const account = calculateMembershipAccount({ membershipStatus: "active", failedPaymentCount: 0, bookingSuspended: false, paymentAmount: Number(payments?.amount ?? 0), ledgerPaymentAmount, appointmentGroomValue: grooms.reduce((sum, groom) => sum + Math.max(0, Number(groom.price ?? 0)), 0), ledgerGroomValue, unvaluedCompletedGrooms });
      if (!account.invoiceReady) throw new Error(`Record a value for ${account.unvaluedCompletedGrooms} completed groom(s) before preparing an arrears invoice`);
      if (account.arrearsAmount <= 0) throw new Error("This membership has no invoicable arrears");
      const invoiceNumber = `MEM-AR-${Date.now().toString(36).toUpperCase()}`;
      const dueAt = new Date(Date.now() + input.dueInDays * 24 * 60 * 60 * 1000);
      const [result] = await db.insert(invoices).values({ tenantId: tenantOf(ctx, input), clientId: membership.clientId, membershipId: membership.id, invoiceNumber, subtotal: account.arrearsAmount.toFixed(2), taxAmount: "0", total: account.arrearsAmount.toFixed(2), status: "draft", dueAt, notes: `Membership arrears draft. Paid to date: $${account.paidToDate.toFixed(2)}. Completed groom value: $${account.groomValueDelivered.toFixed(2)}. Prepared for staff review; not sent automatically.` });
      const invoiceId = Number((result as { insertId: number }).insertId);
      await db.insert(invoiceLineItems).values({ invoiceId, description: `Membership arrears — ${membership.name}`, quantity: "1", unitPrice: account.arrearsAmount.toFixed(2), lineTotal: account.arrearsAmount.toFixed(2) });
      await db.insert(membershipLedgerEntries).values({ tenantId: tenantOf(ctx, input), membershipId: membership.id, invoiceId, entryType: "debit_adjustment", amount: "0.00", source: "system", note: `Draft arrears invoice ${invoiceNumber} prepared by staff; no charge or client message sent.`, occurredAt: new Date(), createdByUserId: ctx.user.id });
      return { success: true, invoiceNumber, invoiceId, total: account.arrearsAmount };
    }),
});

// ─── Retail ───────────────────────────────────────────────────────────────────
const pricingServiceInput = z.object({
  tenantId: z.number().int().positive().default(1),
  catalogueType: z.enum(["service", "add_on"]),
  name: z.string().trim().min(1).max(255),
  code: z.string().trim().min(1).max(80),
  description: z.string().trim().max(2000).optional(),
  priceMode: z.enum(["fixed", "range", "from", "quote"]).default("fixed"),
  priceAud: z.coerce.number().finite().min(0).max(100000).optional(),
  priceMaxAud: z.coerce.number().finite().min(0).max(100000).optional(),
  durationMinutes: z.coerce.number().int().positive().max(1440).optional(),
  legacyServiceType: z.string().trim().max(50).optional(),
  weightBand: z.string().trim().max(80).optional(),
  isActive: z.boolean().default(true),
  sortOrder: z.coerce.number().int().min(0).max(100000).default(0),
});

const membershipPlanInput = z.object({
  tenantId: z.number().int().positive().default(1),
  name: z.string().trim().min(1).max(255),
  code: z.string().trim().min(1).max(80),
  tier: z.string().trim().min(1).max(50),
  serviceVariant: z.string().trim().max(80).optional(),
  weightBand: z.string().trim().max(80).optional(),
  weeklyPriceAud: z.coerce.number().finite().min(0).max(100000),
  billingCycleWeeks: z.coerce.number().int().positive().max(104).default(1),
  appointmentIntervalWeeks: z.coerce.number().int().positive().max(104),
  /**
   * How many dogs the weekly price covers. 1 for everything except the
   * salon's "X2" plans, where one row is priced for two. Capped at the
   * same number self-serve sign-up allows, since a plan for more dogs
   * than a sign-up can carry cannot be used.
   */
  coversPets: z.coerce.number().int().min(1).max(6).default(1),
  description: z.string().trim().max(2000).optional(),
  isActive: z.boolean().default(true),
  sortOrder: z.coerce.number().int().min(0).max(100000).default(0),
});

// ─── Store Credit ──────────────────────────────────────────────────────────
const storeCreditRouter = router({
  getBalance: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1), clientId: z.number() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return { balance: "0.00" };
      const [row] = await db.select({ total: sql<string>`COALESCE(SUM(${storeCreditTransactions.amount}), 0)` })
        .from(storeCreditTransactions)
        .where(and(eq(storeCreditTransactions.tenantId, tenantOf(ctx, input)), eq(storeCreditTransactions.clientId, input.clientId)));
      return { balance: row?.total ?? "0.00" };
    }),

  getHistory: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1), clientId: z.number(), limit: z.number().default(50) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      return db.select({
        id: storeCreditTransactions.id,
        amount: storeCreditTransactions.amount,
        type: storeCreditTransactions.type,
        method: storeCreditTransactions.method,
        note: storeCreditTransactions.note,
        appointmentId: storeCreditTransactions.appointmentId,
        createdAt: storeCreditTransactions.createdAt,
        createdByName: users.name,
      }).from(storeCreditTransactions)
        .leftJoin(users, eq(storeCreditTransactions.createdByUserId, users.id))
        .where(and(eq(storeCreditTransactions.tenantId, tenantOf(ctx, input)), eq(storeCreditTransactions.clientId, input.clientId)))
        .orderBy(desc(storeCreditTransactions.createdAt))
        .limit(input.limit);
    }),

  addCredit: adminProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      clientId: z.number(),
      amount: z.string(),
      method: z.enum(["cash", "bank_transfer", "card", "other"]),
      note: z.string().max(500).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      if (Number(input.amount) <= 0) throw new Error("Amount must be greater than zero");
      await db.insert(storeCreditTransactions).values({
        tenantId: tenantOf(ctx, input),
        clientId: input.clientId,
        amount: input.amount,
        type: "credit_added",
        method: input.method,
        note: input.note,
        createdByUserId: ctx.user?.id,
      });
      return { success: true };
    }),

  adjustCredit: adminProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      clientId: z.number(),
      amount: z.string(),
      note: z.string().max(500),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      if (Number(input.amount) === 0) throw new Error("Adjustment amount can't be zero");
      await db.insert(storeCreditTransactions).values({
        tenantId: tenantOf(ctx, input),
        clientId: input.clientId,
        amount: input.amount,
        type: "adjustment",
        note: input.note,
        createdByUserId: ctx.user?.id,
      });
      return { success: true };
    }),

  /**
   * Correct a "credit added" entry that was typed wrong (Andy, 01/12/2026:
   * "Add in an edit button for store credit. Lauren entered the incorrect
   * amount"). Adds an adjustment for the difference, tagged to the entry,
   * rather than rewriting it: shared/storeCreditCorrection.ts. adminProcedure,
   * the same as adding credit.
   */
  correctCredit: adminProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      transactionId: z.number().int().positive(),
      amount: z.string().trim().min(1).max(20),
      reason: z.string().trim().max(300).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const tenantId = tenantOf(ctx, input);
      const [credit] = await db.select({
        id: storeCreditTransactions.id, clientId: storeCreditTransactions.clientId,
        type: storeCreditTransactions.type, amount: storeCreditTransactions.amount, note: storeCreditTransactions.note,
      }).from(storeCreditTransactions)
        .where(and(eq(storeCreditTransactions.id, input.transactionId), eq(storeCreditTransactions.tenantId, tenantId)))
        .limit(1);
      if (!credit) throw new TRPCError({ code: "NOT_FOUND", message: "That store credit entry was not found." });
      const ledger = await db.select({
        id: storeCreditTransactions.id, type: storeCreditTransactions.type,
        amount: storeCreditTransactions.amount, note: storeCreditTransactions.note,
      }).from(storeCreditTransactions)
        .where(and(
          eq(storeCreditTransactions.tenantId, tenantId),
          eq(storeCreditTransactions.clientId, credit.clientId),
          eq(storeCreditTransactions.type, "adjustment"),
        ));
      const plan = planCreditCorrection({ credit, ledger, newAmount: input.amount, reason: input.reason });
      if (!plan.ok) throw new TRPCError({ code: "BAD_REQUEST", message: plan.message });
      await db.insert(storeCreditTransactions).values({
        tenantId,
        clientId: credit.clientId,
        amount: plan.amount,
        type: "adjustment",
        note: plan.note,
        createdByUserId: ctx.user?.id,
      });
      return { success: true, from: plan.from, to: plan.to };
    }),
});

const pricingRouter = router({
  listServices: adminProcedure
    .input(z.object({ tenantId: z.number().int().positive().default(1) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      return db.select().from(pricingServices)
        .where(eq(pricingServices.tenantId, tenantOf(ctx, input)))
        .orderBy(asc(pricingServices.catalogueType), asc(pricingServices.sortOrder), asc(pricingServices.name));
    }),
  createService: adminProcedure
    .input(pricingServiceInput)
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      assertPricingServiceAmount(input);
      await db.insert(pricingServices).values({
        ...input,
        code: normalisePricingCode(input.code),
        description: input.description || null,
        legacyServiceType: input.legacyServiceType || null,
        weightBand: input.weightBand || null,
        durationMinutes: input.durationMinutes ?? null,
        priceAud: input.priceAud === undefined ? null : input.priceAud.toFixed(2),
        priceMaxAud: input.priceMaxAud === undefined ? null : input.priceMaxAud.toFixed(2),
      });
      return { success: true };
    }),
  updateService: adminProcedure
    .input(pricingServiceInput.extend({ id: z.number().int().positive() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const { id, tenantId, ...values } = input;
      assertPricingServiceAmount(values);
      const result = await db.update(pricingServices).set({
        ...values,
        code: normalisePricingCode(values.code),
        description: values.description || null,
        legacyServiceType: values.legacyServiceType || null,
        weightBand: values.weightBand || null,
        durationMinutes: values.durationMinutes ?? null,
        priceAud: values.priceAud === undefined ? null : values.priceAud.toFixed(2),
        priceMaxAud: values.priceMaxAud === undefined ? null : values.priceMaxAud.toFixed(2),
      }).where(and(eq(pricingServices.id, id), eq(pricingServices.tenantId, tenantId)));
      if (result[0].affectedRows !== 1) throw new TRPCError({ code: "NOT_FOUND", message: "Catalogue item not found" });
      return { success: true };
    }),
  deleteService: adminProcedure
    .input(z.object({ tenantId: z.number().int().positive().default(1), id: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const result = await db.delete(pricingServices).where(and(eq(pricingServices.id, input.id), eq(pricingServices.tenantId, tenantOf(ctx, input))));
      if (result[0].affectedRows !== 1) throw new TRPCError({ code: "NOT_FOUND", message: "Catalogue item not found" });
      return { success: true };
    }),
  listMembershipPlans: adminProcedure
    .input(z.object({ tenantId: z.number().int().positive().default(1) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      return db.select().from(membershipPlans)
        .where(eq(membershipPlans.tenantId, tenantOf(ctx, input)))
        .orderBy(asc(membershipPlans.sortOrder), asc(membershipPlans.name));
    }),
  createMembershipPlan: adminProcedure
    .input(membershipPlanInput)
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      // Stored as the picker reads them, so a new plan is offered to the
      // dogs in its band (shared/membershipPlanFields.ts).
      const fields = cleanPlanFields(input);
      if (!fields.ok) throw new TRPCError({ code: "BAD_REQUEST", message: fields.reason });
      await db.insert(membershipPlans).values({
        ...input,
        code: normalisePricingCode(input.code),
        tier: fields.tier,
        serviceVariant: fields.serviceVariant,
        weightBand: fields.weightBand,
        description: input.description || null,
        weeklyPriceAud: input.weeklyPriceAud.toFixed(2),
      });
      return { success: true };
    }),
  updateMembershipPlan: adminProcedure
    .input(membershipPlanInput.extend({ id: z.number().int().positive() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const { id, tenantId, ...values } = input;
      const fields = cleanPlanFields(values);
      if (!fields.ok) throw new TRPCError({ code: "BAD_REQUEST", message: fields.reason });
      const result = await db.update(membershipPlans).set({
        ...values,
        code: normalisePricingCode(values.code),
        tier: fields.tier,
        serviceVariant: fields.serviceVariant,
        weightBand: fields.weightBand,
        description: values.description || null,
        weeklyPriceAud: values.weeklyPriceAud.toFixed(2),
      }).where(and(eq(membershipPlans.id, id), eq(membershipPlans.tenantId, tenantId)));
      if (result[0].affectedRows !== 1) throw new TRPCError({ code: "NOT_FOUND", message: "Membership plan not found" });
      return { success: true };
    }),
  deleteMembershipPlan: adminProcedure
    .input(z.object({ tenantId: z.number().int().positive().default(1), id: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const result = await db.delete(membershipPlans).where(and(eq(membershipPlans.id, input.id), eq(membershipPlans.tenantId, tenantOf(ctx, input))));
      if (result[0].affectedRows !== 1) throw new TRPCError({ code: "NOT_FOUND", message: "Membership plan not found" });
      return { success: true };
  }),
});

function assertPricingServiceAmount(input: { priceMode: "fixed" | "range" | "from" | "quote"; priceAud?: number; priceMaxAud?: number }) {
  const message = getPricingAmountValidationError(input);
  if (message) throw new TRPCError({ code: "BAD_REQUEST", message });
}

const retailRouter = router({
  list: protectedProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      search: z.string().optional(),
      includeArchived: z.boolean().default(false),
    }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      /* Archived products are hidden unless asked for, so the shelf
         reads as the shelf — but the management screen needs to see
         them to put one back. */
      const conditions = [eq(retailProducts.tenantId, tenantOf(ctx, input))];
      if (!input.includeArchived) conditions.push(eq(retailProducts.isActive, true));
      if (input.search) conditions.push(like(retailProducts.name, `%${input.search}%`));
      return db.select().from(retailProducts).where(and(...conditions)).orderBy(asc(retailProducts.name));
    }),

  /**
   * The shelf, for anybody who can sell off it.
   *
   * `retail.list` above is protectedProcedure, which REJECTS restricted
   * staff — correct, because it returns `costAud` and a groomer has no
   * business reading the salon's margins. But the two screens that sell
   * a product both read it, so a bather or a receptionist opening the
   * Shop panel on a booking got FORBIDDEN and an empty picker. The
   * people most likely to be at the counter were the ones who could not
   * use it.
   *
   * So the till reads this instead: the same rows, without the cost
   * price. Modelled on `appointmentAddOns.catalogue`, which already
   * does exactly this for services.
   */
  sellable: operationalProcedure
    .input(z.object({ tenantId: z.number().default(1) }).optional())
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      return db.select({
        id: retailProducts.id,
        name: retailProducts.name,
        sku: retailProducts.sku,
        category: retailProducts.category,
        priceAud: retailProducts.priceAud,
        stockQty: retailProducts.stockQty,
        reorderThreshold: retailProducts.reorderThreshold,
      }).from(retailProducts).where(and(
        eq(retailProducts.tenantId, tenantOf(ctx, input ?? {})),
        eq(retailProducts.isActive, true),
      )).orderBy(asc(retailProducts.name));
    }),

  create: protectedProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      name: z.string(),
      sku: z.string().optional(),
      description: z.string().optional(),
      category: z.string().optional(),
      priceAud: z.string(),
      costAud: z.string().optional(),
      stockQty: z.number().default(0),
      reorderThreshold: z.number().default(5),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      await db.insert(retailProducts).values(input);
      return { success: true };
    }),

  /**
   * Everything about a product, changed in one go.
   *
   * Andy, 05/11/2026: "Full customisation for the products needs to be
   * built in." Before this the shelf could only be added to — 71
   * products came across from MoeGo and not one of them could have its
   * price corrected, let alone its description or photo.
   *
   * Stock is deliberately NOT here: it has its own procedure, because
   * correcting a count and editing a product are different jobs done by
   * different people at different times, and bundling them means every
   * price change silently rewrites a stock figure somebody counted.
   */
  update: protectedProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      id: z.number(),
      name: z.string().trim().min(1).max(255),
      sku: z.string().trim().max(100).nullable().optional(),
      description: z.string().trim().max(2000).nullable().optional(),
      category: z.string().trim().max(100).nullable().optional(),
      priceAud: z.string(),
      costAud: z.string().nullable().optional(),
      reorderThreshold: z.number().int().min(0).max(9999),
      imageUrl: z.string().trim().max(2000).nullable().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const tenantId = tenantOf(ctx, input);
      await db.update(retailProducts)
        .set({
          name: input.name,
          sku: input.sku || null,
          description: input.description || null,
          category: input.category || null,
          priceAud: input.priceAud,
          costAud: input.costAud || null,
          reorderThreshold: input.reorderThreshold,
          imageUrl: input.imageUrl || null,
          updatedAt: new Date(),
        })
        .where(and(eq(retailProducts.id, input.id), eq(retailProducts.tenantId, tenantId)));
      return { success: true };
    }),

  /**
   * Correct a stock figure against a real count.
   *
   * Andy, 05/11/2026: "Stock numbers may be not quite right but let's
   * merge it as is for now with the function to manually adjust numbers
   * once they're in." 31 of the 71 products came across negative —
   * Ice Cream at -47 — because MoeGo's till has been selling things it
   * was never told it received.
   *
   * Takes the number the person counted, not a delta. Somebody holding
   * a box and counting nine has a figure, not a difference, and asking
   * them to work out "+13" from a screen showing -4 is how a correction
   * becomes a second error.
   */
  setStock: protectedProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      id: z.number(),
      stockQty: z.number().int().min(-99999).max(99999),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const tenantId = tenantOf(ctx, input);
      await db.update(retailProducts)
        .set({ stockQty: input.stockQty, updatedAt: new Date() })
        .where(and(eq(retailProducts.id, input.id), eq(retailProducts.tenantId, tenantId)));
      return { success: true };
    }),

  /**
   * Take a product off the shelf, or put it back.
   *
   * Archived rather than deleted: a product that has been sold is in
   * the sales history, and deleting the row would leave those lines
   * pointing at nothing.
   */
  setActive: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1), id: z.number(), isActive: z.boolean() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const tenantId = tenantOf(ctx, input);
      await db.update(retailProducts)
        .set({ isActive: input.isActive, updatedAt: new Date() })
        .where(and(eq(retailProducts.id, input.id), eq(retailProducts.tenantId, tenantId)));
      return { success: true };
    }),
});

// ─── Analytics ────────────────────────────────────────────────────────────────
const analyticsRouter = router({
  /**
   * How many dogs there are between the salon and Christmas.
   *
   * Andy, 02/11/2026, with a screenshot of MoeGo's "498 pets to groom
   * till Thanksgiving": "add something like this for Christmas in
   * Groomigo." Thanksgiving is MoeGo's American default; Christmas is
   * the one this salon runs at.
   *
   * operationalProcedure, not protected: it is a morale number made of
   * dog counts, no money in it, and the groomers doing the grooming
   * are exactly who it is for. protectedProcedure would hide it from
   * every restricted staff account.
   *
   * Returns null out of season so the UI has one thing to check rather
   * than re-deriving the dates. The window itself is decided by
   * shared/christmasCountdown.ts, which is tested.
   */
  christmasCountdown: operationalProcedure
    .input(z.object({ tenantId: z.number().default(1) }).optional())
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return null;

      /* The SALON'S day, not the server's. The column stores UTC and
         this box runs on UTC, so reading the month off an instant puts
         Brisbane's first ten hours of 1 November on 31 October and
         hides the countdown for most of the morning it starts. */
      const today = brisbaneDay(new Date());
      const year = today ? seasonYearFor(today) : null;
      if (year === null || !today) return null;

      const { start, end } = christmasSeason(year);
      /* Brisbane days, converted to the instants the column stores.
         The salon's day starts at 00:00 local, which is 14:00 UTC the
         day before — slicing UTC here would drop the first morning of
         November and count one that is not in the season. */
      const from = new Date(start.getTime() - 10 * 3600_000);
      const until = new Date(end.getTime() + 14 * 3600_000);

      const live = and(
        eq(appointments.tenantId, tenantOf(ctx, input ?? {})),
        notInArray(appointments.status, ["cancelled", "no_show"]),
        notInArray(appointments.workflowState, ["cancelled", "no_show"]),
        gte(appointments.scheduledStart, from),
        lte(appointments.scheduledStart, until),
      );

      const [[done], [left]] = await Promise.all([
        db.select({ n: sql<number>`COUNT(*)` }).from(appointments)
          .where(and(live, eq(appointments.workflowState, "complete"))),
        db.select({ n: sql<number>`COUNT(*)` }).from(appointments)
          .where(and(live, ne(appointments.workflowState, "complete"))),
      ]);

      return christmasCountdown({
        today,
        completed: Number(done?.n ?? 0),
        remaining: Number(left?.n ?? 0),
      });
    }),

  averageGroomInterval: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return { averageWeeks: null, medianWeeks: null, intervalCount: 0, returningPetCount: 0 };

      const completedVisits = await db
        .select({ petId: appointments.petId, scheduledStart: appointments.scheduledStart })
        .from(appointments)
        .where(and(
          eq(appointments.tenantId, tenantOf(ctx, input)),
          eq(appointments.workflowState, "complete"),
          notInArray(appointments.status, ["cancelled", "no_show"]),
          sql`${appointments.petId} IS NOT NULL`
        ));

      return calculateGroomIntervalStats(completedVisits);
    }),

  /**
   * The years the salon has bookings in, for the Analytics year picker.
   *
   * YEAR() is applied inside the query against an explicit +10:00 offset
   * rather than reading the dates back and converting them here: the
   * mysql2 pool does not pin a timezone, so a DATETIME arrives converted
   * by whatever clock the host happens to keep, and a January booking
   * read on a machine set to UTC comes back as the previous December.
   * CONVERT_TZ with literal offsets needs no timezone tables loaded.
   */
  dataYears: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return { years: yearOptions(null, null), bookingsFrom: null, revenueRecordedFrom: null };

      const [row] = await db
        .select({
          earliest: sql<number | null>`MIN(YEAR(CONVERT_TZ(${appointments.scheduledStart}, '+00:00', '+10:00')))`,
          latest: sql<number | null>`MAX(YEAR(CONVERT_TZ(${appointments.scheduledStart}, '+00:00', '+10:00')))`,
        })
        .from(appointments)
        .where(eq(appointments.tenantId, tenantOf(ctx, input)));

      // The first Brisbane day with a booking that has already happened,
      // and the first with any revenue (a completed, priced visit). Where
      // a salon's history was imported as bare bookings, never completed
      // and never priced, the second is much later than the first and
      // every revenue figure for the days in between is understated
      // (shared/reportPreviousPeriod.ts, revenueGapStart). Read from the
      // data, so it is right for any salon and moves if the history is
      // ever filled in. Bookings still to come are left out: a salon that
      // opened yesterday has future bookings and no revenue, and no gap.
      const now = new Date();
      const [span] = await db
        .select({
          bookingsFrom: sql<string | null>`DATE_FORMAT(MIN(CASE WHEN ${appointments.scheduledStart} < ${now} THEN CONVERT_TZ(${appointments.scheduledStart}, '+00:00', '+10:00') END), '%Y-%m-%d')`,
          revenueFrom: sql<string | null>`DATE_FORMAT(MIN(CASE WHEN ${appointments.workflowState} = 'complete' AND ${appointments.price} > 0 THEN CONVERT_TZ(${appointments.scheduledStart}, '+00:00', '+10:00') END), '%Y-%m-%d')`,
        })
        .from(appointments)
        .where(and(
          eq(appointments.tenantId, tenantOf(ctx, input)),
          notInArray(appointments.status, ["cancelled", "no_show"]),
          excludeTestPets(appointments.petId, tenantOf(ctx, input)),
        ));

      return {
        years: yearOptions(Number(row?.earliest) || null, Number(row?.latest) || null),
        bookingsFrom: span?.bookingsFrom ?? null,
        revenueRecordedFrom: span?.revenueFrom ?? null,
      };
    }),

  summary: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1), dateFrom: z.string(), dateTo: z.string() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return null;
      // Earned is what came in; expected is what was charged. They used to
      // share one column, so a completed dog that had not paid looked exactly
      // like a free one. `notFullyPaid` counts unpaid AND partial, because a
      // half-paid groom is part of the same shortfall.
      //
      // expected falls back to price where gross_price is null, so a native
      // Groomigo booking - which MoeGo has never seen - still contributes its
      // own figure rather than vanishing from expected revenue.
      const [revenueRow] = await db
        .select({
          total: sql<string>`COALESCE(SUM(${appointments.price}), 0)`,
          expected: sql<string>`COALESCE(SUM(COALESCE(${appointments.grossPrice}, ${appointments.price})), 0)`,
          notFullyPaidCount: sql<number>`SUM(CASE WHEN ${appointments.paymentStatus} IN ('unpaid','partial') THEN 1 ELSE 0 END)`,
        })
        .from(appointments, appointmentsByDate)
        .where(and(
          eq(appointments.tenantId, tenantOf(ctx, input)),
          eq(appointments.workflowState, "complete"),
          notInArray(appointments.status, ["cancelled", "no_show"]),
          gte(appointments.scheduledStart, new Date(input.dateFrom)),
          excludeTestPets(appointments.petId, tenantOf(ctx, input)),
          lte(appointments.scheduledStart, new Date(input.dateTo))
        ));
      const [apptCount] = await db
        .select({ count: sql<number>`COUNT(*)` })
        .from(appointments, appointmentsByDate)
        .where(and(
          eq(appointments.tenantId, tenantOf(ctx, input)),
          gte(appointments.scheduledStart, new Date(input.dateFrom)),
          excludeTestPets(appointments.petId, tenantOf(ctx, input)),
          lte(appointments.scheduledStart, new Date(input.dateTo))
        ));
      const [membershipCount] = await db
        .select({ count: sql<number>`COUNT(*)` })
        .from(memberships)
        .where(and(eq(memberships.tenantId, tenantOf(ctx, input)), eq(memberships.status, "active"), eq(memberships.isTest, false)));
      const [clientCount] = await db
        .select({ count: sql<number>`COUNT(*)` })
        .from(clients)
        .where(and(eq(clients.tenantId, tenantOf(ctx, input)), eq(clients.status, "active")));
      // Completed appointments with no price contribute 0 to the revenue sum.
      // COALESCE hides that, so the total looks precise while silently
      // understating. Return the count so the UI can say so out loud.
      const [unpricedRow] = await db
        .select({ count: sql<number>`COUNT(*)` })
        .from(appointments, appointmentsByDate)
        .where(and(
          eq(appointments.tenantId, tenantOf(ctx, input)),
          eq(appointments.workflowState, "complete"),
          notInArray(appointments.status, ["cancelled", "no_show"]),
          isNull(appointments.price),
          gte(appointments.scheduledStart, new Date(input.dateFrom)),
          excludeTestPets(appointments.petId, tenantOf(ctx, input)),
          lte(appointments.scheduledStart, new Date(input.dateTo))
        ));
      return {
        revenue: parseFloat(revenueRow?.total ?? "0"),
        expectedRevenue: parseFloat(revenueRow?.expected ?? "0"),
        // Zero here means "nothing recorded yet", not "everybody paid" - until
        // the MoeGo backfill runs, payment_status is null on every row. Do not
        // surface this in the UI before then.
        notFullyPaidCompleted: Number(revenueRow?.notFullyPaidCount ?? 0),
        appointments: apptCount?.count ?? 0,
        activeMemberships: membershipCount?.count ?? 0,
        activeClients: clientCount?.count ?? 0,
        appointmentsMissingPrice: unpricedRow?.count ?? 0,
      };
    }),

  financialBreakdown: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1), dateFrom: z.string(), dateTo: z.string() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return { byServiceType: [], membershipRevenue: 0, oneOffRevenue: 0, totalRevenue: 0 };
      const range = [
        eq(appointments.tenantId, tenantOf(ctx, input)),
        eq(appointments.workflowState, "complete"),
        notInArray(appointments.status, ["cancelled", "no_show"]),
        gte(appointments.scheduledStart, new Date(input.dateFrom)),
        excludeTestPets(appointments.petId, tenantOf(ctx, input)),
        lte(appointments.scheduledStart, new Date(input.dateTo)),
      ];

      const byServiceType = await db.select({
        serviceType: appointments.serviceType,
        count: sql<number>`COUNT(*)`,
        revenue: sql<string>`COALESCE(SUM(${appointments.price}), 0)`,
      }).from(appointments).where(and(...range)).groupBy(appointments.serviceType);

      const [membershipRow] = await db.select({ total: sql<string>`COALESCE(SUM(${appointments.price}), 0)` })
        .from(appointments)
        .leftJoin(memberships, eq(appointments.membershipId, memberships.id))
        .where(and(...range, isNotNull(appointments.membershipId), or(isNull(memberships.isTest), eq(memberships.isTest, false))));

      const totalRevenue = byServiceType.reduce((sum: number, r: any) => sum + parseFloat(r.revenue || "0"), 0);
      const membershipRevenue = parseFloat(membershipRow?.total ?? "0");

      return {
        byServiceType: byServiceType.map((r: any) => ({
          serviceType: r.serviceType ?? "other",
          count: r.count,
          revenue: Math.round(parseFloat(r.revenue || "0") * 100) / 100,
        })).sort((a: any, b: any) => b.revenue - a.revenue),
        membershipRevenue: Math.round(membershipRevenue * 100) / 100,
        oneOffRevenue: Math.round((totalRevenue - membershipRevenue) * 100) / 100,
        totalRevenue: Math.round(totalRevenue * 100) / 100,
      };
    }),

  workflowTiming: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1), dateFrom: z.string(), dateTo: z.string() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return { stages: [], sampleSize: 0 };
      const rows = await db.select({
        checkedInAt: appointments.checkedInAt,
        bathingStartedAt: appointments.bathingStartedAt,
        bathingCompletedAt: appointments.bathingCompletedAt,
        dryingStartedAt: appointments.dryingStartedAt,
        dryingCompletedAt: appointments.dryingCompletedAt,
        groomingStartedAt: appointments.groomingStartedAt,
        groomingCompletedAt: appointments.groomingCompletedAt,
        readyAt: appointments.readyAt,
        pickedUpAt: appointments.pickedUpAt,
        completedAt: appointments.completedAt,
      }).from(appointments, appointmentsByDate).where(and(
        eq(appointments.tenantId, tenantOf(ctx, input)),
        eq(appointments.workflowState, "complete"),
        notInArray(appointments.status, ["cancelled", "no_show"]),
        gte(appointments.scheduledStart, new Date(input.dateFrom)),
        excludeTestPets(appointments.petId, tenantOf(ctx, input)),
        lte(appointments.scheduledStart, new Date(input.dateTo)),
        isNotNull(appointments.checkedInAt),
      ));

      // Average (in minutes) for each stage, only counting appointments that
      // actually have both timestamps needed for that specific stage — a
      // salon might skip bathing or drying for some appointments, so those
      // shouldn't drag the average down to zero.
      const stageDefs: { key: string; label: string; from: keyof typeof rows[0]; to: keyof typeof rows[0] }[] = [
        { key: "wait", label: "Check-in → Bathing start", from: "checkedInAt", to: "bathingStartedAt" },
        { key: "bathing", label: "Bathing", from: "bathingStartedAt", to: "bathingCompletedAt" },
        { key: "drying", label: "Drying", from: "dryingStartedAt", to: "dryingCompletedAt" },
        { key: "grooming", label: "Grooming", from: "groomingStartedAt", to: "groomingCompletedAt" },
        { key: "readyWait", label: "Ready → Picked up", from: "readyAt", to: "completedAt" },
        { key: "total", label: "Total (check-in → complete)", from: "checkedInAt", to: "completedAt" },
      ];

      const stages = stageDefs.map(def => {
        const durations: number[] = [];
        for (const row of rows) {
          const from = row[def.from] as number | null;
          const to = row[def.to] as number | null;
          if (from && to && to > from) durations.push((to - from) / 60000);
        }
        const avg = durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : 0;
        return {
          key: def.key,
          label: def.label,
          avgMinutes: Math.round(avg * 10) / 10,
          sampleSize: durations.length,
        };
      });

      return { stages, sampleSize: rows.length };
    }),

  /**
   * One grooming day, dog by dog.
   *
   * `workflowTiming` above averages a date range, which is the right
   * shape for "are we getting slower" and the wrong shape for "where
   * did today go wrong" — one bad morning vanishes into a month. It
   * also only measures how long each stage TOOK; the gaps BETWEEN
   * stages, which is where a pile-up actually shows, are not in it.
   *
   * Asked for by Lauren on 29/10/2026, the day Radley and Harvey each
   * sat 150 minutes between drop-off and bath while every bath that
   * day ran comfortably inside the configured thresholds.
   *
   * Every dog on the day, not just the finished ones: a dog still
   * waiting at 3pm is exactly who you want to see.
   */
  dayTiming: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1), date: z.string() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return { dogs: [], date: input.date };
      const { from, to } = brisbaneExplicitRange(input.date, input.date);

      const thresholdRows = await db.select().from(workflowTimingReviewThresholds)
        .where(eq(workflowTimingReviewThresholds.tenantId, tenantOf(ctx, input)));
      const rules = timingReviewRules(thresholdRows);

      const rows = await db.select({
        appointmentId: appointments.id,
        petName: pets.name,
        petBreed: pets.breed,
        petWeightKg: pets.weightKg,
        petWeight: pets.weight,
        clientFirstName: clients.firstName,
        clientLastName: clients.lastName,
        groomerName: staff.name,
        serviceType: appointments.serviceType,
        workflowState: appointments.workflowState,
        checkedInAt: appointments.checkedInAt,
        bathingStartedAt: appointments.bathingStartedAt,
        bathingCompletedAt: appointments.bathingCompletedAt,
        dryingStartedAt: appointments.dryingStartedAt,
        dryingCompletedAt: appointments.dryingCompletedAt,
        groomingStartedAt: appointments.groomingStartedAt,
        groomingCompletedAt: appointments.groomingCompletedAt,
        readyAt: appointments.readyAt,
        completedAt: appointments.completedAt,
      })
        .from(appointments, appointmentsByDate)
        .leftJoin(pets, eq(appointments.petId, pets.id))
        .leftJoin(clients, eq(appointments.clientId, clients.id))
        .leftJoin(staff, eq(appointments.staffId, staff.id))
        .where(and(
          eq(appointments.tenantId, tenantOf(ctx, input)),
          notInArray(appointments.status, ["cancelled", "no_show"]),
          notInArray(appointments.workflowState, ["cancelled", "no_show"]),
          gte(appointments.scheduledStart, from),
          lte(appointments.scheduledStart, to),
          excludeTestPets(appointments.petId, tenantOf(ctx, input)),
        ));

      const dogs = rows.map((r) => dogDayTiming({
        waitThresholdMinutes: resolveTimingReviewThreshold(
          { breed: r.petBreed, weightKg: r.petWeightKg, weight: r.petWeight }, rules,
        ).thresholds.waitMinutes,
        appointmentId: r.appointmentId,
        petName: r.petName,
        clientName: [r.clientFirstName, r.clientLastName].filter(Boolean).join(" ") || null,
        groomerName: r.groomerName,
        serviceType: r.serviceType,
        workflowState: r.workflowState,
        checkedInAt: r.checkedInAt as number | null,
        bathingStartedAt: r.bathingStartedAt as number | null,
        bathingCompletedAt: r.bathingCompletedAt as number | null,
        dryingStartedAt: r.dryingStartedAt as number | null,
        dryingCompletedAt: r.dryingCompletedAt as number | null,
        groomingStartedAt: r.groomingStartedAt as number | null,
        groomingCompletedAt: r.groomingCompletedAt as number | null,
        readyAt: r.readyAt as number | null,
        completedAt: r.completedAt as number | null,
      }));

      return { dogs: byArrival(dogs), date: input.date };
    }),

  membershipBreakdown: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return { tiers: [], totalWeeklyRevenue: 0, totalMonthlyRevenue: 0 };

      // Get all active memberships with client and pet info
      const rows = await db
        .select({
          tier: memberships.tier,
          name: memberships.name,
          pricePerCycle: memberships.pricePerCycle,
          billingCycleWeeks: memberships.billingCycleWeeks,
          clientName: clients.firstName,
          clientLastName: clients.lastName,
        })
        .from(memberships)
        .leftJoin(clients, eq(memberships.clientId, clients.id))
        .where(and(eq(memberships.tenantId, tenantOf(ctx, input)), eq(memberships.status, "active"), eq(memberships.isTest, false)));

      // Group by tier
      const tierMap: Record<string, { count: number; weeklyRevenue: number; names: string[] }> = {};
      let totalWeeklyRevenue = 0;

      for (const row of rows) {
        const tier = row.tier ?? "unknown";
        const pricePerCycle = parseFloat(row.pricePerCycle ?? "0");
        const cycleWeeks = row.billingCycleWeeks ?? 1;
        // Normalise to weekly rate
        const weeklyRate = cycleWeeks > 0 ? pricePerCycle / cycleWeeks : pricePerCycle;

        if (!tierMap[tier]) tierMap[tier] = { count: 0, weeklyRevenue: 0, names: [] };
        tierMap[tier].count++;
        tierMap[tier].weeklyRevenue += weeklyRate;
        const clientName = [row.clientName, row.clientLastName].filter(Boolean).join(" ");
        if (tierMap[tier].names.length < 3) tierMap[tier].names.push(clientName);
        totalWeeklyRevenue += weeklyRate;
      }

      const TIER_ORDER = ["diamond", "platinum", "gold", "silver", "bronze"];
      const tiers = TIER_ORDER
        .filter(t => tierMap[t])
        .map(t => ({
          tier: t,
          count: tierMap[t].count,
          weeklyRevenue: Math.round(tierMap[t].weeklyRevenue * 100) / 100,
          monthlyRevenue: Math.round(tierMap[t].weeklyRevenue * 4.33 * 100) / 100,
          sampleNames: tierMap[t].names,
        }));

      return {
        tiers,
        totalWeeklyRevenue: Math.round(totalWeeklyRevenue * 100) / 100,
        totalMonthlyRevenue: Math.round(totalWeeklyRevenue * 4.33 * 100) / 100,
      };
    }),

  staffProductivity: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1), dateFrom: z.string(), dateTo: z.string() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      return db
        .select({
          staffName: staff.name,
          staffColour: staff.colourHex,
          appointmentCount: sql<number>`COUNT(${appointments.id})`,
          revenue: sql<string>`COALESCE(SUM(${appointments.price}), 0)`,
        })
        .from(appointments, appointmentsByDate)
        .leftJoin(staff, eq(appointments.staffId, staff.id))
        .where(and(
          eq(appointments.tenantId, tenantOf(ctx, input)),
          gte(appointments.scheduledStart, new Date(input.dateFrom)),
          excludeTestPets(appointments.petId, tenantOf(ctx, input)),
          lte(appointments.scheduledStart, new Date(input.dateTo))
        ))
        .groupBy(staff.id, staff.name, staff.colourHex)
        .orderBy(desc(sql`COUNT(${appointments.id})`));
    }),

  membershipAttributedRevenue: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1), dateFrom: z.string(), dateTo: z.string() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return { appointmentRevenue: 0, memberAttributedRevenue: 0, membershipRunRateWeekly: 0, activeMembers: 0, completedAppts: 0, membershipAppts: 0, avgTicket: 0 };

      const dateFrom = new Date(input.dateFrom);
      const dateTo = new Date(input.dateTo);

      // Appointment revenue (non-membership, completed, with price)
      const [apptRevRow] = await db
        .select({ total: sql<string>`COALESCE(SUM(${appointments.price}), 0)`, count: sql<number>`COUNT(*)` })
        .from(appointments, appointmentsByDate)
        .where(and(
          eq(appointments.tenantId, tenantOf(ctx, input)),
          eq(appointments.workflowState, "complete"),
          notInArray(appointments.status, ["cancelled", "no_show"]),
          gte(appointments.scheduledStart, dateFrom),
          excludeTestPets(appointments.petId, tenantOf(ctx, input)),
          lte(appointments.scheduledStart, dateTo),
          sql`${appointments.price} > 0`
        ));

      // Completed appointments belonging to members. These are a SUBSET of
      // apptRevRow above, not something to add to it - the groom is what the
      // membership pays for.
      const memberAppts = await db
        .select({
          count: sql<number>`COUNT(DISTINCT ${appointments.id})`,
          revenue: sql<string>`COALESCE(SUM(DISTINCT ${appointments.price}), 0)`,
        })
        .from(appointments, appointmentsByDate)
        .innerJoin(memberships, and(
          eq(memberships.clientId, appointments.clientId),
          eq(memberships.status, "active"),
          eq(memberships.tenantId, tenantOf(ctx, input)),
          eq(memberships.isTest, false)
        ))
        .where(and(
          eq(appointments.tenantId, tenantOf(ctx, input)),
          eq(appointments.workflowState, "complete"),
          notInArray(appointments.status, ["cancelled", "no_show"]),
          gte(appointments.scheduledStart, dateFrom),
          excludeTestPets(appointments.petId, tenantOf(ctx, input)),
          lte(appointments.scheduledStart, dateTo)
        ));

      // Active membership weekly revenue
      const memberRows = await db
        .select({ pricePerCycle: memberships.pricePerCycle, billingCycleWeeks: memberships.billingCycleWeeks })
        .from(memberships)
        .where(and(eq(memberships.tenantId, tenantOf(ctx, input)), eq(memberships.status, "active"), eq(memberships.isTest, false)));

      let totalWeeklyMemberRevenue = 0;
      for (const m of memberRows) {
        const price = parseFloat(m.pricePerCycle ?? "0");
        const weeks = m.billingCycleWeeks ?? 1;
        totalWeeklyMemberRevenue += weeks > 0 ? price / weeks : price;
      }

      // The weekly run rate of the CURRENT roster. Deliberately not multiplied
      // out over the selected period, and deliberately not added to revenue.
      //
      // It used to be `weeklyTotal * periodWeeks`, summed with appointment
      // revenue into a "Total Revenue" figure. That was wrong twice over. It
      // billed today's 153 members for every week of the period - all 153
      // joined within the last year, the earliest on 3 August - so "This Year"
      // invented about $214,000 nobody had paid. And their grooms were already
      // counted in appointmentRevenue, so $142,000 of real money was counted a
      // second time. The card read $976,469 where the salon had taken $758,000.
      //
      // A run rate is a useful number. It is just not revenue, and the two
      // must never be summed.
      const membershipRunRateWeekly = Math.round(totalWeeklyMemberRevenue * 100) / 100;
      const appointmentRevenue = parseFloat(apptRevRow?.total ?? "0");
      const completedAppts = apptRevRow?.count ?? 0;
      const membershipApptCount = (memberAppts[0]?.count as number) ?? 0;
      const memberAttributedRevenue = Math.round(parseFloat(memberAppts[0]?.revenue ?? "0") * 100) / 100;
      // Money actually taken, over the grooms it was taken for. The old
      // avgTicketAll divided an inflated total by a denominator that counted
      // member grooms twice.
      const avgTicket = completedAppts > 0
        ? Math.round(appointmentRevenue / completedAppts * 100) / 100
        : 0;

      // Membership money ACTUALLY RECEIVED in the period.
      //
      // Deliberately not the run rate. f6cca0e fixed exactly that: the page
      // multiplied the current 153-member roster across every week of the
      // period and called it revenue, overstating the year by $218,996.
      // This is payments that exist, so it is zero until clients are billed
      // through Groomigo rather than the old system — which is the honest
      // picture, not a flattering one.
      const [membershipPaid] = await db
        .select({ total: sql<string>`COALESCE(SUM(${membershipPayments.amount}), 0)` })
        .from(membershipPayments)
        .innerJoin(memberships, eq(membershipPayments.membershipId, memberships.id))
        .where(and(
          eq(memberships.tenantId, tenantOf(ctx, input)),
          eq(memberships.isTest, false),
          eq(membershipPayments.status, "paid"),
          gte(membershipPayments.paidAt, dateFrom),
          lte(membershipPayments.paidAt, dateTo),
        ));
      const membershipRevenueReceived = Math.round(Number(membershipPaid?.total ?? 0) * 100) / 100;

      return {
        appointmentRevenue,
        memberAttributedRevenue,
        membershipRunRateWeekly,
        membershipRevenueReceived,
        /** Appointments plus membership payments received. Money, not forecast. */
        totalReceived: Math.round((appointmentRevenue + membershipRevenueReceived) * 100) / 100,
        activeMembers: memberRows.length,
        completedAppts,
        membershipAppts: membershipApptCount,
        avgTicket,
      };
    }),
});

// ─── Analytics Revenue Time Series ───────────────────────────────────────────
const analyticsRouterExtended = router({
  /**
   * Net sales per day, against a comparison period.
   *
   * "Net sales" is deliberately the SAME figure analytics.summary calls
   * collected — SUM(appointments.price) over completed, non-cancelled
   * appointments in the range. A second definition of revenue living in a
   * second query is how two screens come to disagree about the same week.
   *
   * Both series are returned bucketed by day and aligned by index, so the
   * chart can draw them over one axis: day 1 of this period against day 1 of
   * the comparison, whatever calendar dates those are.
   */
  netSalesPerformance: protectedProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      dateFrom: z.string(),
      dateTo: z.string(),
      comparison: z.enum(["prior_period", "prior_year"]).default("prior_period"),
    }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return null;
      const { comparisonRange, percentChange } = await import("@shared/comparisonPeriod");
      const from = new Date(input.dateFrom);
      const to = new Date(input.dateTo);
      const prior = comparisonRange(from, to, input.comparison);

      // One row per day, in Brisbane — bucketing on the raw UTC timestamp
      // would split a day at 10am local and put a morning groom on the
      // previous date.
      /**
       * The Brisbane calendar day of an appointment, as "YYYY-MM-DD".
       *
       * Written once and used verbatim in both SELECT and GROUP BY, with
       * the table qualified BY HAND rather than through
       * `${appointments.scheduledStart}`. Drizzle renders a column
       * reference unqualified in a select list and qualified in a group
       * by; under TiDB's only_full_group_by the two expressions must match
       * as text, and they did not. The query returned
       * ER_WRONG_FIELD_WITH_GROUP, the procedure 500'd, and the chart said
       * "No sales in this period" for every range since it shipped.
       *
       * DATE_FORMAT rather than DATE for the second half of the same bug:
       * mysql2 hands a DATE column back as a JS Date, so `String(row.day)`
       * was "Tue Sep 30 2026 00:00:00 GMT+1000 (AEST)" and never matched
       * the "2026-09-30" keys the fill loop builds. Even with the SQL
       * fixed, every day would have charted as zero.
       */
      const brisbaneDayExpr = sql<string>`DATE_FORMAT(CONVERT_TZ(\`appointments\`.\`scheduled_start\`, '+00:00', '+10:00'), '%Y-%m-%d')`;

      const dailyNetSales = async (rangeFrom: Date, rangeTo: Date) => {
        const rows = await db
          .select({
            day: brisbaneDayExpr,
            net: sql<string>`COALESCE(SUM(${appointments.price}), 0)`,
          })
          .from(appointments, appointmentsByDate)
          .where(and(
            eq(appointments.tenantId, tenantOf(ctx, input)),
            eq(appointments.workflowState, "complete"),
            notInArray(appointments.status, ["cancelled", "no_show"]),
            gte(appointments.scheduledStart, rangeFrom),
            excludeTestPets(appointments.petId, tenantOf(ctx, input)),
            lte(appointments.scheduledStart, rangeTo),
          ))
          .groupBy(brisbaneDayExpr);
        const byDay = new Map<string, number>();
        for (const r of rows) byDay.set(String(r.day), Number(r.net));
        // Fill every day in the range, on the SALON'S days. The buckets
        // above are Brisbane calendar days; building the axis from the UTC
        // date of the bounds started it on 30 Sep — a day that can never
        // hold a bucket, so always zero — and stopped a day short at the
        // other end, plotting every point against the wrong label.
        return fillDailySeries(
          brisbaneDay(rangeFrom) ?? "",
          brisbaneDay(rangeTo) ?? "",
          byDay,
        );
      };

      const [current, previous] = await Promise.all([
        dailyNetSales(from, to),
        dailyNetSales(prior.from, prior.to),
      ]);
      const sum = (xs: { net: number }[]) => xs.reduce((t, x) => t + x.net, 0);
      const currentTotal = sum(current);
      const previousTotal = sum(previous);

      return {
        comparison: input.comparison,
        currentRange: { from: current[0]?.date ?? null, to: current.at(-1)?.date ?? null },
        priorRange: { from: previous[0]?.date ?? null, to: previous.at(-1)?.date ?? null },
        currentTotal,
        previousTotal,
        percentChange: percentChange(currentTotal, previousTotal),
        // Index-aligned so one X axis serves both lines.
        points: current.map((c, i) => ({
          date: c.date,
          net: c.net,
          priorDate: previous[i]?.date ?? null,
          priorNet: previous[i]?.net ?? null,
        })),
      };
    }),

  revenueTimeSeries: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1), dateFrom: z.string(), dateTo: z.string() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      const dateFrom = new Date(input.dateFrom);
      const dateTo = new Date(input.dateTo);
      const diffDays = Math.ceil((dateTo.getTime() - dateFrom.getTime()) / (24 * 60 * 60 * 1000));
      const bucketDays = diffDays <= 31 ? 1 : diffDays <= 90 ? 7 : 30;
      const apptRows = await db
        .select({ scheduledStart: appointments.scheduledStart, price: appointments.price })
        .from(appointments, appointmentsByDate)
        .where(and(
          eq(appointments.tenantId, tenantOf(ctx, input)),
          eq(appointments.workflowState, "complete"),
          notInArray(appointments.status, ["cancelled", "no_show"]),
          gte(appointments.scheduledStart, dateFrom),
          excludeTestPets(appointments.petId, tenantOf(ctx, input)),
          lte(appointments.scheduledStart, dateTo),
          sql`${appointments.price} > 0`
        ));
      const memberRows = await db
        .select({ pricePerCycle: memberships.pricePerCycle, billingCycleWeeks: memberships.billingCycleWeeks })
        .from(memberships)
        .where(and(eq(memberships.tenantId, tenantOf(ctx, input)), eq(memberships.status, "active")));
      let totalWeeklyMemberRevenue = 0;
      for (const m of memberRows) {
        const price = parseFloat(m.pricePerCycle ?? "0");
        const weeks = m.billingCycleWeeks ?? 1;
        totalWeeklyMemberRevenue += weeks > 0 ? price / weeks : price;
      }
      // Membership revenue here is a RUN-RATE, not money received: the
      // weekly value of every active membership, spread evenly. Billing
      // has not started in Groomigo, so no membership has actually been
      // charged — which is why this series is identical every day.
      const dailyMemberRevenue = totalWeeklyMemberRevenue / 7;

      return buildRevenueBuckets({
        rows: apptRows, dateFrom, dateTo, dailyMemberRevenue, bucketDays,
      });
    }),
});

// ─── Migration ────────────────────────────────────────────────────────────────
// ─── Groom Style Notes ───────────────────────────────────────────────────────
const groomStyleNotesRouter = router({
  listByPet: operationalProcedure
    .input(z.object({ petId: z.number(), limit: z.number().default(20) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      await requireApprovedStaffPetAccess(db, ctx.user, input.petId);
      return db
        .select({
          id: groomStyleNotes.id,
          petId: groomStyleNotes.petId,
          appointmentId: groomStyleNotes.appointmentId,
          note: groomStyleNotes.note,
          serviceType: groomStyleNotes.serviceType,
          bladeSize: groomStyleNotes.bladeSize,
          combSize: groomStyleNotes.combSize,
          bodyLength: groomStyleNotes.bodyLength,
          headStyle: groomStyleNotes.headStyle,
          faceStyle: groomStyleNotes.faceStyle,
          earStyle: groomStyleNotes.earStyle,
          legStyle: groomStyleNotes.legStyle,
          tailStyle: groomStyleNotes.tailStyle,
          warnings: groomStyleNotes.warnings,
          alertLevel: groomStyleNotes.alertLevel,
          photoUrl: groomStyleNotes.photoUrl,
          staffName: staff.name,
          createdAt: groomStyleNotes.createdAt,
        })
        .from(groomStyleNotes)
        .leftJoin(staff, eq(groomStyleNotes.staffId, staff.id))
        .where(eq(groomStyleNotes.petId, input.petId))
        .orderBy(desc(groomStyleNotes.createdAt))
        .limit(input.limit);
    }),

  create: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      petId: z.number(),
      appointmentId: z.number().optional(),
      staffId: z.number().optional(),
      note: z.string().default(""),
      serviceType: z.string().optional(),
      bladeSize: z.string().optional(),
      combSize: z.string().optional(),
      bodyLength: z.string().optional(),
      headStyle: z.string().optional(),
      faceStyle: z.string().optional(),
      earStyle: z.string().optional(),
      legStyle: z.string().optional(),
      tailStyle: z.string().optional(),
      warnings: z.string().optional(),
      alertLevel: z.string().optional(),
      presetId: z.number().optional(),
      photoUrl: z.string().optional(),
      photoKey: z.string().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const portalStaff = await requireApprovedStaffPetAccess(db, ctx.user, input.petId);
      if (portalStaff && portalStaff.tenantId !== tenantOf(ctx, input)) throw new Error("This salon is not available to your staff profile");
      if (input.appointmentId) await requireApprovedStaffAppointmentAccess(db, ctx.user, input.appointmentId, input.petId);
      await db.insert(groomStyleNotes).values({
        tenantId: tenantOf(ctx, input),
        petId: input.petId,
        appointmentId: input.appointmentId ?? null,
        staffId: portalStaff?.id ?? input.staffId ?? null,
        note: input.note,
        serviceType: input.serviceType ?? null,
        bladeSize: input.bladeSize ?? null,
        combSize: input.combSize ?? null,
        bodyLength: input.bodyLength ?? null,
        headStyle: input.headStyle ?? null,
        faceStyle: input.faceStyle ?? null,
        earStyle: input.earStyle ?? null,
        legStyle: input.legStyle ?? null,
        tailStyle: input.tailStyle ?? null,
        warnings: input.warnings ?? null,
        alertLevel: input.alertLevel ?? null,
        presetId: input.presetId ?? null,
        photoUrl: input.photoUrl ?? null,
        photoKey: input.photoKey ?? null,
      });
      return { success: true };
    }),

  delete: operationalProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const [note] = await db.select({ petId: groomStyleNotes.petId }).from(groomStyleNotes).where(eq(groomStyleNotes.id, input.id)).limit(1);
      if (!note) throw new Error("Grooming note not found");
      await requireApprovedStaffPetAccess(db, ctx.user, note.petId);
      await db.delete(groomStyleNotes).where(eq(groomStyleNotes.id, input.id));
      return { success: true };
    }),

  getLastStyle: operationalProcedure
    .input(z.object({ petId: z.number() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return null;
      await requireApprovedStaffPetAccess(db, ctx.user, input.petId);
      const [last] = await db
        .select()
        .from(groomStyleNotes)
        .where(eq(groomStyleNotes.petId, input.petId))
        .orderBy(desc(groomStyleNotes.createdAt))
        .limit(1);
      return last ?? null;
    }),

  getLastCompletedStyle: operationalProcedure
    .input(z.object({ petId: z.number() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return null;
      await requireApprovedStaffPetAccess(db, ctx.user, input.petId);
      const [lastCompleted] = await db
        .select({
          id: groomStyleNotes.id,
          appointmentId: groomStyleNotes.appointmentId,
          note: groomStyleNotes.note,
          serviceType: groomStyleNotes.serviceType,
          bladeSize: groomStyleNotes.bladeSize,
          combSize: groomStyleNotes.combSize,
          bodyLength: groomStyleNotes.bodyLength,
          headStyle: groomStyleNotes.headStyle,
          faceStyle: groomStyleNotes.faceStyle,
          earStyle: groomStyleNotes.earStyle,
          legStyle: groomStyleNotes.legStyle,
          tailStyle: groomStyleNotes.tailStyle,
          warnings: groomStyleNotes.warnings,
          alertLevel: groomStyleNotes.alertLevel,
          photoUrl: groomStyleNotes.photoUrl,
          staffName: staff.name,
          completedAt: appointments.completedAt,
          scheduledStart: appointments.scheduledStart,
          createdAt: groomStyleNotes.createdAt,
        })
        .from(groomStyleNotes)
        .innerJoin(appointments, eq(groomStyleNotes.appointmentId, appointments.id))
        .leftJoin(staff, eq(groomStyleNotes.staffId, staff.id))
        .where(and(
          eq(groomStyleNotes.petId, input.petId),
          eq(appointments.workflowState, "complete"),
        ))
        .orderBy(desc(appointments.completedAt), desc(groomStyleNotes.createdAt))
        .limit(1);
      return lastCompleted ?? null;
    }),
});

// ─── Groom Style Presets ────────────────────────────────────────────────────
const groomStylePresetsRouter = router({
  list: protectedProcedure
    .input(z.object({ search: z.string().optional() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      const tenantId = requireCallerTenant(ctx);
      const rows = await db.select().from(groomStylePresets)
        .where(eq(groomStylePresets.tenantId, tenantId))
        .orderBy(groomStylePresets.name);
      if (input.search) {
        const q = input.search.toLowerCase();
        return rows.filter(r => r.name.toLowerCase().includes(q));
      }
      return rows;
    }),

  create: protectedProcedure
    .input(z.object({
      name: z.string().min(1),
      serviceType: z.string().optional(),
      bladeSize: z.string().optional(),
      combSize: z.string().optional(),
      bodyLength: z.string().optional(),
      headStyle: z.string().optional(),
      faceStyle: z.string().optional(),
      earStyle: z.string().optional(),
      legStyle: z.string().optional(),
      tailStyle: z.string().optional(),
      notes: z.string().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      await db.insert(groomStylePresets).values({
        tenantId: requireCallerTenant(ctx),
        name: input.name,
        serviceType: input.serviceType ?? null,
        bladeSize: input.bladeSize ?? null,
        combSize: input.combSize ?? null,
        bodyLength: input.bodyLength ?? null,
        headStyle: input.headStyle ?? null,
        faceStyle: input.faceStyle ?? null,
        earStyle: input.earStyle ?? null,
        legStyle: input.legStyle ?? null,
        tailStyle: input.tailStyle ?? null,
        notes: input.notes ?? null,
      });
      return { success: true };
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      await db.delete(groomStylePresets).where(eq(groomStylePresets.id, input.id));
      return { success: true };
    }),
});

// ─── Grooming Reports ───────────────────────────────────────────────────────────
const groomingReportsRouter = router({
  getByAppointment: operationalProcedure
    .input(z.object({ appointmentId: z.number() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return null;
      await requireApprovedStaffAppointmentAccess(db, ctx.user, input.appointmentId);
      const [report] = await db
        .select()
        .from(groomingReports)
        .where(eq(groomingReports.appointmentId, input.appointmentId))
        .limit(1);
      if (!report) return null;
      // The column is JSON text; staff get it as a list (shared/groomingExtraPhotos.ts).
      return { ...report, extraPhotos: parseExtraPhotos(report.extraPhotos) };
    }),

  upsert: operationalProcedure
    .input(z.object({
      appointmentId: z.number(),
      petId: z.number(),
      tenantId: z.number().default(1),
      overallRating: z.enum(["pawfect", "great", "good", "okay", "difficult"]).optional(),
      mood: z.string().optional(),
      additionalNote: z.string().optional(),
      coatCondition: z.enum(["excellent", "good", "fair", "poor", "matted"]).optional(),
      skinCondition: z.enum(["excellent", "good", "fair", "irritated", "flaky"]).optional(),
      eyeCondition: z.enum(["bright_clear", "mild_discharge", "needs_vet"]).optional(),
      earCondition: z.enum(["clean", "mild_buildup", "dirty", "needs_vet"]).optional(),
      nailCondition: z.enum(["trimmed", "long", "very_long", "broken"]).optional(),
      teethCondition: z.enum(["clean", "mild_tartar", "heavy_tartar", "needs_vet"]).optional(),
      beforePhotoUrl: z.string().optional(),
      beforePhotoKey: z.string().optional(),
      afterPhotoUrl: z.string().optional(),
      afterPhotoKey: z.string().optional(),
      // Photos beyond before/after (ticket 0145). Omitted leaves the saved
      // list alone; an empty array clears it.
      extraPhotos: z.array(z.object({ key: z.string(), caption: z.string().optional() })).optional(),
      recommendedFrequencyWeeks: z.number().optional(),
      groomerNotes: z.string().optional(),
      status: z.enum(["draft", "sent"]).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const portalStaff = await requireApprovedStaffAppointmentAccess(db, ctx.user, input.appointmentId, input.petId);
      let extraPhotos: string | null | undefined;
      if (input.extraPhotos) {
        const checked = validateExtraPhotos(input.extraPhotos);
        if (!checked.ok) throw new TRPCError({ code: "BAD_REQUEST", message: checked.error });
        extraPhotos = serializeExtraPhotos(checked.photos);
      }
      const existing = await db
        .select({ id: groomingReports.id })
        .from(groomingReports)
        .where(eq(groomingReports.appointmentId, input.appointmentId))
        .limit(1);
      const values = {
        petId: input.petId,
        tenantId: tenantOf(ctx, input),
        overallRating: input.overallRating,
        mood: input.mood,
        additionalNote: input.additionalNote,
        groomerNotes: input.groomerNotes,
        coatCondition: input.coatCondition,
        skinCondition: input.skinCondition,
        eyeCondition: input.eyeCondition,
        earCondition: input.earCondition,
        nailCondition: input.nailCondition,
        teethCondition: input.teethCondition,
        beforePhotoUrl: input.beforePhotoUrl,
        beforePhotoKey: input.beforePhotoKey,
        afterPhotoUrl: input.afterPhotoUrl,
        afterPhotoKey: input.afterPhotoKey,
        extraPhotos,
        recommendedFrequencyWeeks: input.recommendedFrequencyWeeks,
        status: input.status,
      };
      if (existing.length > 0) {
        await db.update(groomingReports).set(values).where(eq(groomingReports.id, existing[0].id));
        return { id: existing[0].id };
      } else {
        const [result] = await db.insert(groomingReports).values({ appointmentId: input.appointmentId, ...values });
        return { id: (result as any).insertId as number };
      }
    }),

  attachStaffPhoto: operationalProcedure
    .input(z.object({
      appointmentId: z.number(),
      petId: z.number(),
      position: z.enum(["before", "after"]),
      photoUrl: z.string().min(1),
      photoKey: z.string().min(1),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const portalStaff = await requireApprovedStaffAppointmentAccess(db, ctx.user, input.appointmentId, input.petId);
      /*
       * The staff check above returns null for an admin and checks
       * nothing, and the report was filed under tenant 1 whoever made it.
       * The appointment must be in the salon the caller is acting in, and
       * the report goes under that appointment's salon.
       */
      const callerTenantId = requireCallerTenant(ctx);
      const [appointment] = await db.select({ tenantId: appointments.tenantId, petId: appointments.petId })
        .from(appointments).where(eq(appointments.id, input.appointmentId)).limit(1);
      if (!appointment || appointment.tenantId !== callerTenantId || appointment.petId !== input.petId) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Appointment not found" });
      }
      const [existing] = await db.select({ id: groomingReports.id }).from(groomingReports)
        .where(eq(groomingReports.appointmentId, input.appointmentId)).limit(1);
      const photoFields = input.position === "before"
        ? { beforePhotoUrl: input.photoUrl, beforePhotoKey: input.photoKey }
        : { afterPhotoUrl: input.photoUrl, afterPhotoKey: input.photoKey };
      if (existing) {
        await db.update(groomingReports).set(photoFields).where(eq(groomingReports.id, existing.id));
      } else {
        await db.insert(groomingReports).values({ appointmentId: input.appointmentId, petId: input.petId, tenantId: appointment.tenantId, status: "draft", ...photoFields });
      }
      if (portalStaff) {
        await recordStaffAccessEvent(db, {
          tenantId: portalStaff.tenantId,
          staffId: portalStaff.id,
          actorUserId: ctx.user.id,
          eventType: "grooming_card_uploaded",
          note: `${input.position === "before" ? "Before" : "After"} photo added to appointment ${input.appointmentId}`,
        });
      }
      return { success: true };
    }),

  getSessionReports: operationalProcedure
    .input(z.object({ sessionId: z.string() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      // Get all appointments in this session
      const sessionAppts = await db
        .select({ id: appointments.id, petId: appointments.petId })
        .from(appointments)
        .where(eq(appointments.sessionId, input.sessionId));
      if (sessionAppts.length === 0) return [];
      await requireApprovedStaffAppointmentAccess(db, ctx.user, sessionAppts[0].id);
      const apptIds = sessionAppts.map(a => a.id);
      const reports = await db
        .select()
        .from(groomingReports)
        .where(inArray(groomingReports.appointmentId, apptIds));
      return reports.map(report => ({ ...report, extraPhotos: parseExtraPhotos(report.extraPhotos) }));
    }),

  emailReport: operationalProcedure
    .input(z.object({
      appointmentId: z.number(),
      reportHtml: z.string(),
      petName: z.string(),
      clientEmail: z.string().email(),
      clientName: z.string(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      if (ctx.user.role !== "admin") throw new Error("Only administrators can email grooming cards to clients");
      await requireApprovedStaffAppointmentAccess(db, ctx.user, input.appointmentId);
      const [appointmentRecipient] = await db
        .select({
          email: clients.email,
          // Decides which portal line the email carries. Promising a portal to
          // someone who has no account would send them to a login screen they
          // cannot get past.
          portalAccountStatus: clients.portalAccountStatus,
          // The footer names the dog's own salon.
          salonName: tenants.name,
        })
        .from(appointments)
        .leftJoin(clients, eq(appointments.clientId, clients.id))
        .leftJoin(tenants, eq(appointments.tenantId, tenants.id))
        .where(eq(appointments.id, input.appointmentId))
        .limit(1);
      if (!appointmentRecipient?.email || appointmentRecipient.email.trim().toLowerCase() !== input.clientEmail.trim().toLowerCase()) {
        throw new Error("The grooming card can only be sent to the appointment client's saved email address");
      }
      const { sendEmail } = await import("./email");

      // Tell the client where every card lives, not just this one. Worded from
      // what they can actually do: an active portal account gets the sign-in
      // link, anyone else is invited to ask rather than sent to a login screen
      // they cannot get past.
      const { getPortalBaseUrl: portalBase } = await import("./appUrl");
      const hasPortalAccount = appointmentRecipient?.portalAccountStatus === "active";
      const portalBlock = hasPortalAccount
        ? `<div style="padding:0 32px 24px">
             <div style="background:#f5f3ff;border:1px solid #ddd6fe;border-radius:12px;padding:16px 18px">
               <p style="margin:0 0 10px;color:#4c1d95;font-size:14px;line-height:1.5">
                 You can view this card &mdash; and every card from ${input.petName}&rsquo;s previous visits &mdash; any time in your client portal.
               </p>
               <a href="${portalBase()}/portal/login" style="display:inline-block;background:#7c3aed;color:#fff;text-decoration:none;font-weight:600;font-size:14px;padding:10px 20px;border-radius:999px">Open your portal</a>
             </div>
           </div>`
        : `<div style="padding:0 32px 24px">
             <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:12px;padding:16px 18px">
               <p style="margin:0;color:#374151;font-size:14px;line-height:1.5">
                 Want all of ${input.petName}&rsquo;s cards in one place? Just ask us to set up your client portal &mdash; you&rsquo;ll be able to see every visit, your upcoming appointments and your invoices.
               </p>
             </div>
           </div>`;

      const subject = `Grooming Report for ${input.petName} 🐾`;
      const html = `
        <div style="font-family:Arial,sans-serif;max-width:640px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #e5e7eb">
          <div style="background:#0d9488;padding:24px 32px">
            <h1 style="color:#fff;margin:0;font-size:22px">Grooming Report</h1>
            <p style="color:#ccfbf1;margin:4px 0 0;font-size:14px">Hi ${input.clientName}, here's ${input.petName}'s grooming report from today's visit.</p>
          </div>
          <div style="padding:24px 32px">
            ${input.reportHtml}
          </div>
          ${portalBlock}
          <div style="padding:16px 32px;background:#f9fafb;border-top:1px solid #e5e7eb;text-align:center">
            <p style="color:#9ca3af;font-size:11px;margin:0">Sent via Groomigo${appointmentRecipient.salonName?.trim() ? ` · ${escapeHtml(appointmentRecipient.salonName.trim())}` : ""}</p>
          </div>
        </div>`;
      const sent = await sendEmail({ to: input.clientEmail, subject, html });
      if (!sent) throw new Error("Email could not be sent — check RESEND_API_KEY configuration");
      await db.update(groomingReports)
        .set({ status: "sent", sentAt: new Date() })
        .where(eq(groomingReports.appointmentId, input.appointmentId));
      // Mint the share link now the card is sent, so the portal always has
      // somewhere to point and the salon can re-send the link later without
      // regenerating the card. Failing to mint must not fail the send — the
      // client already has the card in their inbox.
      let shareUrl: string | null = null;
      try {
        const [report] = await db
          .select({ id: groomingReports.id, tenantId: groomingReports.tenantId })
          .from(groomingReports)
          .where(eq(groomingReports.appointmentId, input.appointmentId))
          .limit(1);
        if (report) {
          const { ensureGroomingShareToken } = await import("./groomingShare");
          const { groomingShareUrl } = await import("@shared/groomingShareToken");
          shareUrl = groomingShareUrl(await getSalonClientBaseUrl(report.tenantId), await ensureGroomingShareToken(db, report.id, report.tenantId));
        }
      } catch (err) {
        console.error("[emailReport] could not mint share link", err);
      }
      return { sent: true, shareUrl };
    }),

  /**
   * The share link for a card, minted on first ask.
   *
   * Staff-side, so operationalProcedure: a groomer finishing a dog should be
   * able to send the owner the link without an owner having to do it.
   */
  ensureShareLink: operationalProcedure
    .input(z.object({ appointmentId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      await requireApprovedStaffAppointmentAccess(db, ctx.user, input.appointmentId);
      const [report] = await db
        .select({ id: groomingReports.id, tenantId: groomingReports.tenantId })
        .from(groomingReports)
        .where(eq(groomingReports.appointmentId, input.appointmentId))
        .limit(1);
      if (!report) throw new Error("No grooming card has been started for this appointment");
      const { ensureGroomingShareToken } = await import("./groomingShare");
      const token = await ensureGroomingShareToken(db, report.id, report.tenantId);
      const { groomingShareUrl } = await import("@shared/groomingShareToken");
      return { token, url: groomingShareUrl(await getSalonClientBaseUrl(report.tenantId), token) };
    }),

  /**
   * The card as an unauthenticated holder of the link reads it.
   *
   * publicProcedure on purpose - the token IS the authorisation, same as the
   * Pet Tracker link. Two consequences are deliberate:
   *
   *  - `groomerNotes` is NOT selected. It is the salon's internal note on the
   *    dog ("bites when you do the feet") and must never reach a client, let
   *    alone an unauthenticated reader. The portal payload omits it for the
   *    same reason and tests assert it.
   *  - Only a SENT card resolves. A draft is the groomer still typing, and a
   *    half-written note is not something to hand a client.
   */
  getShared: publicProcedure
    .input(z.object({ token: z.string() }))
    .query(async ({ input }) => {
      const { isGroomingShareToken } = await import("@shared/groomingShareToken");
      // Reject nonsense before it reaches the database: a public route gets
      // hit by crawlers and there is no reason to query for "favicon.ico".
      if (!isGroomingShareToken(input.token)) throw new Error("This grooming card link is not valid");
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const [card] = await db
        .select({
          id: groomingReports.id,
          petName: pets.name,
          petBreed: pets.breed,
          appointmentDate: appointments.scheduledStart,
          overallRating: groomingReports.overallRating,
          mood: groomingReports.mood,
          additionalNote: groomingReports.additionalNote,
          // Keys, not the stored URLs: those point at
          // /api/grooming-report-photo, which needs a staff session. The
          // client-facing URLs are built below against the card's own token.
          beforePhotoKey: groomingReports.beforePhotoKey,
          afterPhotoKey: groomingReports.afterPhotoKey,
          extraPhotos: groomingReports.extraPhotos,
          recommendedFrequencyWeeks: groomingReports.recommendedFrequencyWeeks,
          coatCondition: groomingReports.coatCondition,
          skinCondition: groomingReports.skinCondition,
          eyeCondition: groomingReports.eyeCondition,
          earCondition: groomingReports.earCondition,
          nailCondition: groomingReports.nailCondition,
          teethCondition: groomingReports.teethCondition,
          serviceType: appointments.serviceType,
          groomerName: staff.name,
          sentAt: groomingReports.sentAt,
          salonName: tenants.name,
          salonPhone: tenants.phone,
        })
        .from(groomingReports)
        .innerJoin(appointments, eq(groomingReports.appointmentId, appointments.id))
        .innerJoin(pets, eq(groomingReports.petId, pets.id))
        .innerJoin(tenants, eq(groomingReports.tenantId, tenants.id))
        .leftJoin(staff, eq(appointments.staffId, staff.id))
        .where(and(
          eq(groomingReports.shareToken, input.token),
          eq(groomingReports.status, "sent"),
        ))
        .limit(1);
      if (!card) throw new Error("This grooming card link is not valid");
      // Belt and braces over the select above: the whitelist is what actually
      // guarantees `groomerNotes` cannot travel to an unauthenticated reader,
      // even if someone adds a column here later. See shared/groomingCard.ts.
      const { toClientSafeGroomCard } = await import("@shared/groomingCard");
      const { beforePhotoKey, afterPhotoKey, extraPhotos, ...rest } = card;
      return toClientSafeGroomCard({
        ...rest,
        beforePhotoUrl: beforePhotoKey ? `/api/card/${input.token}/photo/before` : null,
        afterPhotoUrl: afterPhotoKey ? `/api/card/${input.token}/photo/after` : null,
        // URLs and captions only: the keys stay on the server.
        extraPhotos: parseExtraPhotos(extraPhotos).map((photo, index): ClientExtraPhoto => ({
          url: `/api/card/${input.token}/photo/${extraPhotoCardParam(index)}`,
          caption: photo.caption,
        })),
      });
    }),

  /**
   * Has this card already been reviewed, and is there a public page to send a
   * happy client to?
   *
   * Public, by the card's own token. It returns no review TEXT — only whether
   * one exists — because the card is a link anyone holding it can open, and
   * what a client said about their groomer is not for whoever finds the
   * link.
   */
  getCardReviewState: publicProcedure
    .input(z.object({ token: z.string() }))
    .query(async ({ input }) => {
      const { isGroomingShareToken } = await import("@shared/groomingShareToken");
      if (!isGroomingShareToken(input.token)) throw new Error("This grooming card link is not valid");
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const [card] = await db.select({
        reportId: groomingReports.id,
        appointmentId: groomingReports.appointmentId,
        salonName: tenants.name,
        publicReviewUrl: tenants.publicReviewUrl,
      })
        .from(groomingReports)
        .innerJoin(tenants, eq(groomingReports.tenantId, tenants.id))
        .where(and(eq(groomingReports.shareToken, input.token), eq(groomingReports.status, "sent")))
        .limit(1);
      if (!card) throw new Error("This grooming card link is not valid");
      const [existing] = await db.select({ rating: clientReviews.rating })
        .from(clientReviews)
        .where(eq(clientReviews.appointmentId, card.appointmentId))
        .limit(1);
      return {
        alreadyReviewed: !!existing,
        rating: existing?.rating ?? null,
        salonName: card.salonName,
        hasPublicReviewPage: !!(card.publicReviewUrl ?? "").trim(),
      };
    }),

  /**
   * Leave a review from the card.
   *
   * Public, by token, because the client has no login — the token IS the
   * authorisation, exactly as it is for viewing the card.
   *
   * One review per appointment. A second submission is ignored rather than
   * refused: somebody double-tapping a star should not get an error, and
   * letting the link be re-submitted would let anyone holding it bury a bad
   * rating under a good one.
   */
  submitCardReview: publicProcedure
    .input(z.object({
      token: z.string(),
      rating: z.number().int().min(1).max(5),
      comment: z.string().max(2000).optional().nullable(),
    }))
    .mutation(async ({ input }) => {
      const { isGroomingShareToken } = await import("@shared/groomingShareToken");
      const { normaliseComment, reviewRouting } = await import("@shared/reviewRequest");
      if (!isGroomingShareToken(input.token)) throw new Error("This grooming card link is not valid");
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");

      const [card] = await db.select({
        tenantId: groomingReports.tenantId,
        appointmentId: groomingReports.appointmentId,
        clientId: appointments.clientId,
        staffId: appointments.staffId,
        salonName: tenants.name,
        publicReviewUrl: tenants.publicReviewUrl,
      })
        .from(groomingReports)
        .innerJoin(appointments, eq(groomingReports.appointmentId, appointments.id))
        .innerJoin(tenants, eq(groomingReports.tenantId, tenants.id))
        .where(and(eq(groomingReports.shareToken, input.token), eq(groomingReports.status, "sent")))
        .limit(1);
      if (!card) throw new Error("This grooming card link is not valid");

      const [existing] = await db.select({ id: clientReviews.id })
        .from(clientReviews).where(eq(clientReviews.appointmentId, card.appointmentId)).limit(1);

      if (!existing) {
        await db.insert(clientReviews).values({
          tenantId: card.tenantId,
          clientId: card.clientId,
          appointmentId: card.appointmentId,
          staffId: card.staffId ?? null,
          rating: input.rating,
          comment: normaliseComment(input.comment),
          source: "grooming_card",
          // Never auto-published. A salon decides what goes on its own site.
          published: false,
        });
      }
      return reviewRouting(input.rating, card.publicReviewUrl, card.salonName);
    }),

  /** They clicked through to the public page. Best-effort; never blocks them. */
  markPublicReviewOpened: publicProcedure
    .input(z.object({ token: z.string() }))
    .mutation(async ({ input }) => {
      const { isGroomingShareToken } = await import("@shared/groomingShareToken");
      if (!isGroomingShareToken(input.token)) return { marked: false };
      const db = await getDb();
      if (!db) return { marked: false };
      try {
        const [card] = await db.select({ appointmentId: groomingReports.appointmentId })
          .from(groomingReports).where(eq(groomingReports.shareToken, input.token)).limit(1);
        if (!card) return { marked: false };
        await db.update(clientReviews).set({ publicReviewOpenedAt: new Date() })
          .where(and(eq(clientReviews.appointmentId, card.appointmentId), isNull(clientReviews.publicReviewOpenedAt)));
        return { marked: true };
      } catch {
        return { marked: false };
      }
    }),

});

// ─── Settings (Tenant Info) ─────────────────────────────────────────────────────────────────────────────────
const settingsRouter = router({
  /**
   * A salon's branding, for the pages their own customers land on.
   *
   * publicProcedure on purpose, and the narrowest one in this file.
   * The client portal, the grooming card, online booking and the
   * membership sign-up are all reached without a staff session — some
   * without any session at all — and they are the surfaces a salon
   * most wants to look like theirs. Without this they render in stock
   * Groomigo colours while the staff app is branded, which is a worse
   * look than not theming at all.
   *
   * It returns the salon's public identity and nothing else: the name
   * and logo already appear on those pages, and the four colours are
   * on display the moment anyone opens one. Deliberately NOT the phone,
   * email, address, timezone or billing state that getTenantInfo
   * carries — none of that is needed to paint a page, and an
   * unauthenticated endpoint should hand back only what it must.
   */
  getPublicBranding: publicProcedure
    .input(z.object({ tenantId: z.number().default(1) }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return null;
      const [t] = await db
        .select({
          name: tenants.name,
          logoUrl: tenants.logoUrl,
          brandFont: tenants.brandFont,
          brandPrimary: tenants.brandPrimary,
          brandAccent: tenants.brandAccent,
          brandSidebar: tenants.brandSidebar,
          /** Only the staff sign-in reads it, to follow the theme switch. */
          brandTheme: tenants.brandTheme,
        })
        .from(tenants)
        .where(eq(tenants.id, input.tenantId))
        .limit(1);
      // The New Client Form's public address, on the CLIENT host, for staff
      // to share (25/11/2026). Already public: it is a page anyone may open.
      return t ? { ...t, newClientFormUrl: `${await getSalonClientBaseUrl(input.tenantId)}/new-client` } : null;
    }),

  getTenantInfo: operationalProcedure
    .input(z.object({ tenantId: z.number().default(1) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return null;
      const portalStaff = await requireApprovedStaffTenant(db, ctx.user);
      if (portalStaff && portalStaff.tenantId !== tenantOf(ctx, input)) throw new Error("This salon branding is not available to your staff profile");
      const [t] = await db
        .select({
          name: tenants.name,
          phone: tenants.phone,
          email: tenants.email,
          address: tenants.address,
          /** Printed on invoices. An Australian tax invoice over $82.50
              must show it, and it lived only inside the service-agreement
              seed text until 30/10/2026. */
          abn: tenants.abn,
          logoUrl: tenants.logoUrl,
          brandFont: tenants.brandFont,
          brandPrimary: tenants.brandPrimary,
          brandAccent: tenants.brandAccent,
          brandSidebar: tenants.brandSidebar,
          /** "brand" for the salon's own colours; otherwise Groomigo's. */
          brandTheme: tenants.brandTheme,
          /** Where a happy client is sent to leave a public review. */
          publicReviewUrl: tenants.publicReviewUrl,
          // The salon's own zone. A user who has not chosen one falls back to
          // it, so a salon outside Brisbane behaves correctly out of the box.
          timezone: tenants.timezone,
          stripeBillingMode: tenants.stripeBillingMode,
          stripeConnectedAt: tenants.stripeConnectedAt,
        })
        .from(tenants)
        .where(eq(tenants.id, tenantOf(ctx, input)))
        .limit(1);
      return t ?? null;
    }),

  /**
   * The number this salon's texts send from.
   *
   * Read separately from getTenantInfo because it is owner-only and that
   * one is operational — every groomer calls it for the salon name.
   */
  getSmsNumber: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const tenantId = tenantOf(ctx, input) ?? 1;
      if (!(await isSalonOwner(db, ctx.user, tenantId))) {
        // Not an error: the Settings page simply does not show the card.
        return { canEdit: false as const, number: null, usingSharedNumber: false };
      }
      const [row] = await db.select({ number: tenants.twilioNumber })
        .from(tenants).where(eq(tenants.id, tenantId)).limit(1);
      const number = row?.number ?? null;
      return {
        canEdit: true as const,
        number,
        // With none of its own a salon falls back to the platform's shared
        // number. That works, and is what Barkin' Beautiful does today.
        usingSharedNumber: !isUsableSenderNumber(number),
      };
    }),

  /** Set or clear it. Null goes back to the shared number. */
  setSmsNumber: protectedProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      number: z.string().trim().max(30).nullable(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const tenantId = tenantOf(ctx, input) ?? 1;
      await requireSalonOwner(db, ctx.user, tenantId);

      const wanted = input.number === null || input.number === "" ? null : input.number.trim();
      // The check that was missing when "+61..." was typed straight into
      // the database and every text for a day and a half came back
      // "Invalid From Number (caller ID)".
      if (wanted !== null && !isUsableSenderNumber(wanted)) {
        throw new Error(
          "That is not a number Twilio can send from. Use the full international form, like +61412345678.",
        );
      }

      try {
        await db.update(tenants).set({ twilioNumber: wanted }).where(eq(tenants.id, tenantId));
      } catch (error: any) {
        // There is a unique index on this column: two salons cannot share a
        // number, or an inbound message could not be attributed to either.
        if (String(error?.code ?? "").includes("DUP") || String(error?.message ?? "").includes("Duplicate")) {
          throw new Error("Another salon is already using that number.");
        }
        throw error;
      }

      // Inbound routing caches number -> tenant for a minute. Without this
      // a just-changed number keeps resolving to the old salon until the
      // cache ages out.
      forgetNumberTenant();
      return { success: true, number: wanted };
    }),

  updateTenantInfo: protectedProcedure
    .input(z.object({
      /** Where a happy client goes to leave a public review. */
      publicReviewUrl: z.string().trim().url().max(500).optional().nullable().or(z.literal("")),
      tenantId: z.number().default(1),
      phone: z.string().optional(),
      email: z.string().optional(),
      address: z.string().optional(),
      /** Free text: an ABN is 11 digits but is written "50 517 623 260",
          and this field also has to hold another country's equivalent. */
      abn: z.string().trim().max(20).optional(),
      /**
       * An absolute URL (an uploaded logo on S3) or a root-relative
       * path (one served from the app itself). The client already
       * handles both — it prefixes a leading "/" with the origin — but
       * this refused the relative form, so saving branding for a salon
       * whose logo is served locally failed validation.
       */
      logoUrl: z.union([z.string().url(), z.string().regex(/^\/[^\s]*$/)]).optional(),
      brandFont: z.enum(["Inter", "DM Sans", "Plus Jakarta Sans", "Manrope", "Nunito Sans"]).optional(),
      brandPrimary: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
      brandAccent: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
      brandSidebar: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
      /** Groomigo's teal, or the salon's own colours above. */
      brandTheme: z.enum(["groomigo", "brand"]).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      // Salon-wide branding, so the same restriction as personnel changes.
      requireStaffAdministrator(ctx.user);
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      await db.update(tenants).set({
        phone: input.phone,
        email: input.email,
        address: input.address,
        // Empty clears it; the invoice then omits the line rather than
        // printing a bare "ABN".
        ...(input.abn === undefined ? {} : { abn: input.abn.trim() || null }),
        logoUrl: input.logoUrl,
        brandFont: input.brandFont,
        brandPrimary: input.brandPrimary,
        brandAccent: input.brandAccent,
        brandSidebar: input.brandSidebar,
        // Stored as NULL for Groomigo, so "never chosen" and "chose
        // Groomigo" are the same row and the default stays the default.
        ...(input.brandTheme === undefined ? {} : { brandTheme: input.brandTheme === "brand" ? "brand" : null }),
        // Empty string clears it, which is how a salon turns the public
        // review prompt off: the card then thanks a happy client and stops.
        ...(input.publicReviewUrl === undefined
          ? {}
          : { publicReviewUrl: (input.publicReviewUrl ?? "").trim() || null }),
      }).where(eq(tenants.id, tenantOf(ctx, input)));
      return { success: true };
  }),
});

// ─── Stripe Membership Billing (prototype-safe reconciliation) ────────────────
const stripeBillingRouter = router({
  getStatus: adminProcedure
    .input(z.object({ tenantId: z.number().default(1) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const [tenant] = await db.select({ mode: tenants.stripeBillingMode, connectedAt: tenants.stripeConnectedAt }).from(tenants).where(eq(tenants.id, tenantOf(ctx, input))).limit(1);
      const [membershipStats] = await db.select({
        activeMemberships: sql<number>`SUM(CASE WHEN ${memberships.status} = 'active' THEN 1 ELSE 0 END)`,
        moegoLinkedMemberships: sql<number>`SUM(CASE WHEN ${memberships.moegoMembershipId} IS NOT NULL THEN 1 ELSE 0 END)`,
        stripeMappedSubscriptions: sql<number>`SUM(CASE WHEN ${memberships.stripeSubscriptionId} IS NOT NULL THEN 1 ELSE 0 END)`,
      }).from(memberships).where(eq(memberships.tenantId, tenantOf(ctx, input)));
      const [clientStats] = await db.select({ stripeMappedCustomers: sql<number>`SUM(CASE WHEN ${clients.stripeCustomerId} IS NOT NULL THEN 1 ELSE 0 END)` }).from(clients).where(eq(clients.tenantId, tenantOf(ctx, input)));
      const counts = {
        activeMemberships: Number(membershipStats?.activeMemberships ?? 0),
        moegoLinkedMemberships: Number(membershipStats?.moegoLinkedMemberships ?? 0),
        stripeMappedSubscriptions: Number(membershipStats?.stripeMappedSubscriptions ?? 0),
        stripeMappedCustomers: Number(clientStats?.stripeMappedCustomers ?? 0),
      };
      return { ...counts, ...getStripePrototypeStatus(tenant?.mode, tenant?.connectedAt, counts), connectedAt: tenant?.connectedAt ?? null };
    }),
  getReconciliationPreview: adminProcedure
    .input(z.object({ tenantId: z.number().default(1), limit: z.number().min(1).max(100).default(25) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      return db.select({
        membershipId: memberships.id,
        membershipName: memberships.name,
        membershipStatus: memberships.status,
        moegoMembershipId: memberships.moegoMembershipId,
        stripeSubscriptionId: memberships.stripeSubscriptionId,
        clientId: clients.id,
        clientName: sql<string>`CONCAT(${clients.firstName}, ' ', ${clients.lastName})`,
        stripeCustomerId: clients.stripeCustomerId,
      }).from(memberships).innerJoin(clients, eq(memberships.clientId, clients.id)).where(and(eq(memberships.tenantId, tenantOf(ctx, input)), eq(memberships.status, "active"))).limit(input.limit);
    }),
  createInvoiceCheckout: adminProcedure
    .input(z.object({ tenantId: z.number().default(1), invoiceId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const [invoice] = await db.select({
        id: invoices.id, invoiceNumber: invoices.invoiceNumber, total: invoices.total, status: invoices.status,
        tenantId: invoices.tenantId, membershipId: invoices.membershipId, clientId: invoices.clientId,
        clientFirstName: clients.firstName, clientLastName: clients.lastName, clientEmail: clients.email,
      }).from(invoices).innerJoin(clients, eq(invoices.clientId, clients.id)).where(and(eq(invoices.id, input.invoiceId), eq(invoices.tenantId, tenantOf(ctx, input)))).limit(1);
      if (!invoice) throw new Error("Invoice not found");
      if (invoice.status === "paid" || invoice.status === "cancelled") throw new Error("This invoice is no longer available for payment");
      /* getAppBaseUrl(), not the request's Origin header. The header is
         set by whoever made the request, so a staff session on a preview
         deploy produced a Stripe session that sent the payer back to that
         preview — and CLAUDE.md section 8 requires client-facing links to
         come from the helper. This is the STAFF path, so it returns to the
         staff screen they started on. */
      const base = await getSalonStaffBaseUrl(invoice.tenantId);
      return createInvoiceCheckout({
        invoiceId: invoice.id, invoiceNumber: invoice.invoiceNumber, totalCents: Math.round(Number(invoice.total) * 100),
        clientId: invoice.clientId, clientName: `${invoice.clientFirstName} ${invoice.clientLastName}`.trim(), clientEmail: invoice.clientEmail,
        membershipId: invoice.membershipId, tenantId: invoice.tenantId,
        successUrl: `${base}/memberships?stripe_checkout=success&invoice=${invoice.id}`,
        cancelUrl: `${base}/memberships?stripe_checkout=cancelled&invoice=${invoice.id}`,
      });
    }),
});

// ─── Online Booking Capacity Controls ─────────────────────────────────────────
const ONLINE_SERVICE_MINUTES: Record<string, number> = {
  classic_groom: 120, styled_groom: 150, bath_only: 60, nail_trim: 30,
  daycare: 240, deshed: 90, other: 60,
};

function aestDayBounds(dateKey: string) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return {
    start: new Date(Date.UTC(year, month - 1, day - 1, 14, 0, 0)),
    end: new Date(Date.UTC(year, month - 1, day, 14, 0, 0)),
  };
}

/**
 * Is this groomer blocked out at this time?
 *
 * Returns the reason when they are, so the caller can say "Annual leave"
 * rather than "unavailable". Until this existed, staff_blockouts was read
 * by nothing but its own list endpoint: the calendar drew red hatching
 * over a groomer on leave and the booking system cheerfully filled her
 * day anyway.
 *
 * Deliberately NOT applied to staff creating an appointment directly on
 * the calendar. They can see the hatching, and covering a shift or
 * squeezing in a regular on someone's day off is a judgement the salon
 * floor is allowed to make. This closes the automated paths, where nobody
 * is looking at the calendar at all.
 */
async function blockoutReasonFor(input: { tenantId: number; staffId: number; scheduledStart: Date; scheduledEnd: Date }): Promise<string | null> {
  const db = await getDb();
  if (!db) return null;

  const dateKey = input.scheduledStart.toLocaleDateString("en-CA", { timeZone: "Australia/Brisbane" });
  const dayStart = blockoutDateValue(dateKey);
  const dayEnd = new Date(dayStart.getTime() + 86_400_000);

  // A range rather than an equality: every row written so far sits at
  // exactly midnight UTC, but one that did not would silently stop
  // matching and let a booking through.
  const rows = await db.select({
    staffId: staffBlockouts.staffId,
    blockoutDate: staffBlockouts.blockoutDate,
    isFullDay: staffBlockouts.isFullDay,
    startTime: staffBlockouts.startTime,
    endTime: staffBlockouts.endTime,
    reason: staffBlockouts.reason,
  }).from(staffBlockouts).where(and(
    eq(staffBlockouts.tenantId, input.tenantId),
    eq(staffBlockouts.staffId, input.staffId),
    gte(staffBlockouts.blockoutDate, dayStart),
    lt(staffBlockouts.blockoutDate, dayEnd),
  ));
  if (rows.length === 0) return null;

  const blocking = findBlockingBlockout(rows, {
    staffId: input.staffId,
    dateKey,
    startMinutes: brisbaneMinutesOfDay(input.scheduledStart),
    endMinutes: brisbaneMinutesOfDay(input.scheduledEnd, true),
  });
  if (!blocking) return null;
  return (blocking as { reason?: string | null }).reason?.trim() || "Unavailable";
}

/**
 * Minutes from Brisbane midnight. `asEnd` rolls a midnight end on to the
 * end of the day, so a booking finishing at 00:00 is not read as
 * finishing before it started.
 */
function brisbaneMinutesOfDay(instant: Date, asEnd = false): number {
  const parts = dateTimeFormat("en-GB", {
    timeZone: "Australia/Brisbane", hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(instant).split(":");
  const minutes = Number(parts[0]) * 60 + Number(parts[1]);
  return asEnd && minutes === 0 ? 24 * 60 : minutes;
}

/**
 * `forMembershipSignup` swaps WHICH tenant switch is consulted; it never
 * skips one. Membership sign-up has its own flag precisely because a
 * salon can want it without opening the public diary, and reusing this
 * helper unchanged made every slot unavailable whenever online booking
 * was off — which is the state the salon that asked for the feature is
 * actually in. Every other rule below (groomer bookable, lead time,
 * leave, slot and daily limits, large-dog capacity) still applies.
 */
/**
 * A family's own dogs, already placed in this portal booking but not yet in
 * the diary (shared/portalFamilyPlacement.ts, ticket 0111). They count
 * against the groomer like any booking, except that a family dog may follow
 * on straight after a sibling with no 30-minute gap, and a follow-on starts
 * when the dog before finishes rather than at an offered drop-off time.
 */
type FamilyCapacityContext = {
  placed: ReadonlyArray<{ staffId: number; serviceType: string; scheduledStart: Date; scheduledEnd: Date; petWeightKg?: number | null }>;
  followOn?: boolean;
};

async function checkOnlineCapacity(input: { tenantId: number; staffId: number; serviceType: keyof typeof ONLINE_SERVICE_MINUTES; scheduledStart: Date; petWeightKg?: number }, options: { preview?: boolean; forMembershipSignup?: boolean; family?: FamilyCapacityContext } = {}) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const [tenant] = await db.select({ enabled: tenants.onlineBookingEnabled, signupEnabled: tenants.membershipSignupEnabled, bathLimit: tenants.onlineBathOnlyDailyLimit, bathCapacity: tenants.onlineBathCapacityPerSlot, leadHours: tenants.onlineBookingLeadHours })
    .from(tenants).where(eq(tenants.id, input.tenantId)).limit(1);
  const gateOpen = options.forMembershipSignup
    ? Boolean(Number(tenant?.signupEnabled))
    : Boolean(Number(tenant?.enabled));
  if (!gateOpen && !options.preview) {
    return { available: false, reason: options.forMembershipSignup ? "Membership sign-up is not enabled yet" : "Online booking is not enabled yet" } as const;
  }
  const [groomer] = await db.select({ onlineBookable: staff.onlineBookable, isActive: staff.isActive, slotLimit: staff.onlineMaxDogsPerSlot, dailyLimit: staff.onlineMaxDogsPerDay, dailyClipCapacity: staff.dailyClipCapacity, services: staff.onlineServices, startTimes: staff.onlineStartTimes, maxWeightKg: staff.onlineMaxWeightKg })
    .from(staff).where(and(eq(staff.id, input.staffId), eq(staff.tenantId, input.tenantId))).limit(1);
  if (!groomer?.isActive || !groomer.onlineBookable) return { available: false, reason: "This groomer is not available for online booking" } as const;
  if (groomer.services) {
    try {
      const allowed = JSON.parse(groomer.services) as string[];
      if (allowed.length && !allowed.includes(input.serviceType)) return { available: false, reason: "This service is not offered by the selected groomer" } as const;
    } catch { /* Invalid legacy JSON has no service restriction. */ }
  }
  if (input.scheduledStart.getTime() < Date.now() + tenant.leadHours * 3600000) return { available: false, reason: `Bookings require at least ${tenant.leadHours} hours notice` } as const;
  const durationMinutes = ONLINE_SERVICE_MINUTES[input.serviceType] ?? 60;
  // Only a time the slot list would have shown: open day, 8am to the 1pm
  // last drop-off, outside the 9:30-11 gap, on the half hour.
  // A family dog following on after a sibling was dropped off at the
  // sibling's time, which passed these two checks; its own start is not a
  // drop-off time (ticket 0111).
  const followOn = Boolean(options.family?.followOn);
  if (!followOn && !isOfferedOnlineStart(input.scheduledStart, durationMinutes)) {
    return { available: false, reason: "That time is not available for online booking" } as const;
  }
  // The groomer's own online hours, on top of the salon's (Lauren,
  // 27/11/2026: herself afternoons only, Ash no later than 12:30).
  if (followOn ? !groomerTakesFollowOnStart(groomer.startTimes, input.scheduledStart) : !groomerTakesOnlineStart(groomer.startTimes, input.scheduledStart)) {
    return { available: false, reason: "This groomer does not take online bookings at that time" } as const;
  }
  if (!groomerTakesDogWeight(groomer.maxWeightKg, input.petWeightKg)) {
    return { available: false, reason: "This groomer does not take dogs of this size online. Choose another groomer or No preferred groomer." } as const;
  }
  const scheduledEnd = new Date(input.scheduledStart.getTime() + durationMinutes * 60000);
  const familyPlaced = options.family?.placed ?? [];
  // A follow-on's own start was not checked against the offered starts, so
  // its end keeps it inside the salon's day: same date as the family's
  // drop-off, done by the 5pm close (ticket 0111 review).
  if (followOn) {
    const dropOff = familyPlaced[0]?.scheduledStart ?? input.scheduledStart;
    if (!followOnFitsSalonDay(dropOff, scheduledEnd, ONLINE_BOOKING_CLOSE_MINUTES)) {
      return { available: false, reason: "That would run past closing time" } as const;
    }
  }
  if (collidesWithFamily(familyPlaced as any, input.staffId, input.scheduledStart, scheduledEnd)) {
    return { available: false, reason: "That groomer already has one of your dogs at that time" } as const;
  }
  const familyHere = familyPlaced.filter((p) => p.staffId === input.staffId);
  const dateKey = input.scheduledStart.toLocaleDateString("en-CA", { timeZone: "Australia/Brisbane" });
  const { start, end } = aestDayBounds(dateKey);
  // Before any capacity arithmetic: a groomer on leave has no capacity.
  const blockedReason = await blockoutReasonFor({ tenantId: input.tenantId, staffId: input.staffId, scheduledStart: input.scheduledStart, scheduledEnd });
  if (blockedReason) return { available: false, reason: `This groomer is unavailable that day (${blockedReason})` } as const;
  const activeStatuses = ["confirmed", "pending"] as const;
  const staffAppointments = await db.select({ id: appointments.id, scheduledStart: appointments.scheduledStart, scheduledEnd: appointments.scheduledEnd, serviceType: appointments.serviceType, bookedOnline: appointments.bookedOnline })
    .from(appointments).where(and(eq(appointments.tenantId, input.tenantId), eq(appointments.staffId, input.staffId), gte(appointments.scheduledStart, start), lte(appointments.scheduledStart, end), inArray(appointments.status, activeStatuses as any)));
  // A booking a client makes with nobody watching the diary leaves 30
  // minutes clear either side of every other booking the groomer has
  // (Andy, 24/11/2026; shared/clientBookingBuffer.ts). Stricter than the
  // old dogs-at-once limit, which is what let two self-made bookings
  // land on top of each other.
  //
  // Membership sign-up keeps the groomer's dogs-at-once limit instead: it
  // books nothing, it is a request a person approves against the diary.
  if (options.forMembershipSignup) {
    if (countOverlappingBookings(staffAppointments, input.scheduledStart, scheduledEnd) >= Math.max(1, groomer.slotLimit)) {
      return { available: false, reason: "That groomer’s time slot is full" } as const;
    }
  } else if (!isClearOfBookings(staffAppointments, input.scheduledStart)) {
    return { available: false, reason: "That groomer is busy around that time" } as const;
  }
  // A membership sign-up is not held to the daily ONLINE cap. That number
  // rations how much of the diary strangers may take; nothing is booked by
  // picking a slot anyway — the request goes to a person who sees the
  // whole year before approving. 0 is the existing "no daily cap" value.
  const dailyLimit = options.forMembershipSignup ? 0 : groomer.dailyLimit;
  // The cap counts ONLY what the public booked; real capacity counts the
  // whole day. shared/onlineBookingCapacity.ts has why those are two
  // different numbers, and what counting them as one broke.
  const dailyVerdict = onlineDailyCapacityVerdict({
    onlineBookingsToday: staffAppointments.filter((a) => Boolean(Number(a.bookedOnline))).length + familyHere.length,
    dailyLimit,
    serviceTypesToday: [...staffAppointments.map((a) => a.serviceType), ...familyHere.map((p) => p.serviceType)],
    addingServiceType: input.serviceType,
    // A sign-up is a weekly paying client the salon has agreed to take, so
    // it is not held to the clip count either; a staff member approves it
    // against the real diary before anything is booked.
    dailyClipCapacity: options.forMembershipSignup ? null : groomer.dailyClipCapacity,
  });
  if (!dailyVerdict.available) return { available: false, reason: dailyVerdict.reason } as const;
  if (input.petWeightKg !== undefined && isLargeDogFullGroom(input.serviceType, input.petWeightKg)) {
    const salonAppointments = await db.select({
      staffId: appointments.staffId,
      serviceType: appointments.serviceType,
      scheduledStart: appointments.scheduledStart,
      petId: appointments.petId,
    })
      .from(appointments, appointmentsByDate)
      .where(and(
        eq(appointments.tenantId, input.tenantId),
        gte(appointments.scheduledStart, start),
        lte(appointments.scheduledStart, end),
        inArray(appointments.status, activeStatuses as any),
      ));
    const petIds = salonAppointments.map((appointment) => appointment.petId);
    const existingPets = petIds.length
      ? await db.select({ id: pets.id, weightKg: pets.weightKg, weight: pets.weight }).from(pets).where(inArray(pets.id, petIds))
      : [];
    const weightsByPetId = new Map(existingPets.map((pet) => [pet.id, pet.weightKg ?? pet.weight]));
    const largeDogCapacity = getLargeDogCapacityResult({
      existingBookings: [
        ...salonAppointments.map((appointment) => ({
          staffId: appointment.staffId,
          serviceType: appointment.serviceType,
          scheduledStart: appointment.scheduledStart,
          petWeightKg: weightsByPetId.get(appointment.petId) ?? null,
        })),
        ...familyPlaced.map((p) => ({ staffId: p.staffId, serviceType: p.serviceType, scheduledStart: p.scheduledStart, petWeightKg: p.petWeightKg ?? null })),
      ] as any,
      requestedStaffId: input.staffId,
      requestedServiceType: input.serviceType,
      requestedWeightKg: input.petWeightKg,
      requestedStart: input.scheduledStart,
    });
    if (!largeDogCapacity.available) return largeDogCapacity;
  }
  if (input.serviceType === "bath_only") {
    const bathOnly = await db.select({ id: appointments.id }).from(appointments, appointmentsByDate).where(and(eq(appointments.tenantId, input.tenantId), eq(appointments.serviceType, "bath_only"), gte(appointments.scheduledStart, start), lte(appointments.scheduledStart, end), inArray(appointments.status, activeStatuses as any)));
    if (bathOnly.length + familyPlaced.filter((p) => p.serviceType === "bath_only").length >= tenant.bathLimit) return { available: false, reason: `The daily online bath-only limit of ${tenant.bathLimit} has been reached` } as const;
  }
  if (BATH_RESOURCE_MINUTES[input.serviceType]) {
    const bathResources = await db.select({ serviceType: appointments.serviceType, scheduledStart: appointments.scheduledStart }).from(appointments, appointmentsByDate).where(and(eq(appointments.tenantId, input.tenantId), inArray(appointments.serviceType, Object.keys(BATH_RESOURCE_MINUTES) as any), gte(appointments.scheduledStart, start), lte(appointments.scheduledStart, end), inArray(appointments.status, activeStatuses as any)));
    const bathOverlaps = countSharedBathResourceOverlaps(
      [...bathResources, ...familyPlaced.filter((p) => BATH_RESOURCE_MINUTES[p.serviceType]).map((p) => ({ serviceType: p.serviceType, scheduledStart: p.scheduledStart }))] as any,
      input.serviceType,
      input.scheduledStart,
    );
    if (bathOverlaps >= Math.max(1, tenant.bathCapacity)) return { available: false, reason: "All bathing stations are occupied for that time" } as const;
  }
  return { available: true, scheduledEnd, durationMinutes } as const;
}

/** Up to four of the client's dogs, each with its own service (ticket 0111). */
const portalDogsSchema = z.array(z.object({
  petId: z.number().int().positive(),
  serviceType: z.string().max(40),
})).min(1).max(4).optional();

type PortalOptions = Awaited<ReturnType<typeof loadPortalBookingOptions>>;
type PortalFamilyDog = {
  pet: PortalOptions["pets"][number];
  serviceType: AppointmentService;
  durationMinutes: number;
  addOnIds: number[];
  member: boolean;
};

/**
 * The dogs a portal request names, each checked as a single-dog booking is:
 * one of the client's dogs, with a size on file, and a service the portal
 * may book for it (decidePortalBooking).
 */
function portalFamilyFor(
  options: PortalOptions,
  input: { petId?: number; serviceType?: string; dogs?: ReadonlyArray<{ petId: number; serviceType: string }> },
  addOnIds: number[],
): { ok: true; dogs: PortalFamilyDog[] } | { ok: false; message: string; notFound?: boolean } {
  const requested = portalBookingDogs(input);
  if (requested.length === 0) return { ok: false, message: "Choose a dog to book." };
  const dogs: PortalFamilyDog[] = [];
  for (const r of requested) {
    const pet = options.pets.find((p) => p.id === r.petId);
    if (!pet) return { ok: false, message: "Dog not found.", notFound: true };
    // The screen offers such a dog nothing; refused here too, because
    // without a size there is no price and no large-dog check.
    if (pet.weightKg === null && !pet.sizeBand) {
      return { ok: false, message: `We need ${pet.name}'s size before booking online. Please contact the salon.` };
    }
    const decision = decidePortalBooking({ planState: pet.planState, memberService: pet.memberService, requestedService: r.serviceType, addOnIds: requested.length === 1 ? addOnIds : [] });
    if (!decision.ok) return { ok: false, message: decision.message };
    dogs.push({
      pet,
      serviceType: decision.serviceType as AppointmentService,
      durationMinutes: ONLINE_SERVICE_MINUTES[decision.serviceType] ?? 60,
      addOnIds: decision.addOnIds,
      member: decision.member,
    });
  }
  return { ok: true, dogs };
}

function portalGroomerIds(options: PortalOptions, staffId: number | null): number[] {
  return staffId
    ? options.groomers.filter((g: { id: number }) => g.id === staffId).map((g: { id: number }) => g.id)
    : options.groomers.map((g: { id: number }) => g.id);
}

/** Where each dog would go at this drop-off time, by the real capacity rules. */
async function planPortalFamily(input: { tenantId: number; groomerIds: number[]; family: PortalFamilyDog[]; dropOff: Date }): Promise<FamilyPlacement[] | null> {
  const weightOf = (petId: number) => input.family.find((d) => d.pet.id === petId)?.pet.weightKg ?? null;
  return planFamilyPlacement({
    dogs: input.family.map((d) => ({ petId: d.pet.id, serviceType: d.serviceType, durationMinutes: d.durationMinutes })),
    dropOff: input.dropOff,
    groomerIds: input.groomerIds,
    check: async ({ dog, staffId, scheduledStart, placed, followOn }) => {
      const verdict = await checkOnlineCapacity(
        { tenantId: input.tenantId, staffId, serviceType: dog.serviceType as keyof typeof ONLINE_SERVICE_MINUTES, scheduledStart, petWeightKg: weightOf(dog.petId) ?? undefined },
        { family: { placed: placed.map((p) => ({ ...p, petWeightKg: weightOf(p.petId) })), followOn } },
      );
      return verdict.available && verdict.scheduledEnd ? verdict.scheduledEnd : null;
    },
  });
}

type OnlineSlotListInput = {
  tenantId: number;
  staffId: number;
  serviceType: keyof typeof ONLINE_SERVICE_MINUTES;
  petWeightKg: number;
  date: string;
};

async function listAvailableOnlineSlots(input: OnlineSlotListInput, options: { preview?: boolean; forMembershipSignup?: boolean } = {}) {
  if (!isEligibleOnlineBookingService(input.serviceType, input.petWeightKg)) {
    throw new Error("Select a valid dog weight to see eligible booking services");
  }
  const durationMinutes = ONLINE_SERVICE_MINUTES[input.serviceType] ?? 60;
  const candidates = buildOnlineBookingSlotStarts(input.date, durationMinutes);
  const checked = await Promise.all(candidates.map(async scheduledStart => ({
    scheduledStart,
    result: await checkOnlineCapacity({ ...input, scheduledStart }, options),
  })));
  return checked.flatMap(({ scheduledStart, result }) => {
    if (!result.available) return [];
    return [{
      scheduledStart,
      scheduledEnd: result.scheduledEnd,
      durationMinutes: result.durationMinutes,
    }];
  });
}

/**
 * One day's live bookings for a set of groomers, grouped by groomer: one
 * query, whatever the number of groomers. What the 30-minute-gap check in
 * shared/portalNextAvailable.ts reads.
 */
async function loadDayBookingsByGroomer(tenantId: number, groomerIds: number[], dateKey: string) {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
  const { start, end } = aestDayBounds(dateKey);
  const rows: Array<{ staffId: number | null; scheduledStart: Date; scheduledEnd: Date }> = await db.select({
    staffId: appointments.staffId, scheduledStart: appointments.scheduledStart, scheduledEnd: appointments.scheduledEnd,
  }).from(appointments).where(and(
    eq(appointments.tenantId, tenantId),
    inArray(appointments.staffId, groomerIds),
    gte(appointments.scheduledStart, start),
    lte(appointments.scheduledStart, end),
    inArray(appointments.status, ["confirmed", "pending"]),
  ));
  const byGroomer = new Map<number, Array<{ scheduledStart: Date; scheduledEnd: Date }>>();
  for (const row of rows) {
    if (row.staffId === null) continue;
    const list = byGroomer.get(row.staffId) ?? [];
    list.push(row);
    byGroomer.set(row.staffId, list);
  }
  return byGroomer;
}

/** The groomers on the public booking page, in the order the page shows them. */
async function onlineGroomersFor(tenantId: number) {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
  return db.select({ id: staff.id, services: staff.onlineServices }).from(staff)
    .where(and(eq(staff.tenantId, tenantId), eq(staff.isActive, true), eq(staff.onlineBookable, true)))
    .orderBy(asc(staff.name));
}

/** Is the public booking page switched on for this salon? */
async function onlineBookingIsOpen(tenantId: number) {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
  const [tenant] = await db.select({ enabled: tenants.onlineBookingEnabled }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
  return Boolean(Number(tenant?.enabled));
}

/**
 * The clear (time, groomer) pairs re-ordered so that, at each time, the
 * groomer who is due goes first: see shareAmongGroomers. Times stay
 * earliest first.
 */
function sharedCandidates(
  clear: readonly { scheduledStart: Date; staffId: number }[],
  allGroomerIds: readonly number[],
  byGroomer: ReadonlyMap<number, readonly unknown[]>,
) {
  const dayBookingCounts = new Map(allGroomerIds.map((id) => [id, byGroomer.get(id)?.length ?? 0] as const));
  return groomersByStart(clear).map(({ scheduledStart, staffIds }) => ({
    scheduledStart,
    staffIds: shareAmongGroomers({ staffIds, scheduledStart, allGroomerIds, dayBookingCounts }),
  }));
}

/**
 * The first free online time for any of `groomerIds`, up to eight weeks
 * ahead. Null when nothing is free.
 *
 * One search behind both "next available" buttons: the client portal's
 * (24/11/2026) and the public booking page's (26/11/2026). Lifted out of
 * clientPortal.bookingNextAvailable unchanged so the two cannot drift.
 *
 * Cheap on purpose: one query per open day, the 30-minute gap checked in
 * code (shared/portalNextAvailable.ts), and the full capacity check only
 * on the times that are clear. Earliest time first; where two groomers
 * are clear at the same time, the first in `groomerIds`, or with
 * `share` whoever shareAmongGroomers says is due (the public page's "No
 * preferred groomer"; the portal keeps the client's own order).
 */
async function findNextOnlineSlot(
  input: { tenantId: number; groomerIds: readonly number[]; serviceType: string; petWeightKg?: number },
  options: { preview?: boolean; share?: boolean } = {},
): Promise<{ date: string; scheduledStart: Date; staffId: number } | null> {
  if (input.groomerIds.length === 0) return null;
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
  const groomerIds = [...input.groomerIds];
  const durationMinutes = ONLINE_SERVICE_MINUTES[input.serviceType] ?? 60;
  const [tenant] = await db.select({ leadHours: tenants.onlineBookingLeadHours }).from(tenants).where(eq(tenants.id, input.tenantId)).limit(1);
  const notBefore = new Date(Date.now() + Number(tenant?.leadHours ?? 24) * 3600000);

  for (const dateKey of searchDayKeys(brisbaneDateKey(new Date()))) {
    if (buildOnlineBookingSlotStarts(dateKey, durationMinutes).length === 0) continue; // closed day, no query
    const byGroomer = await loadDayBookingsByGroomer(input.tenantId, groomerIds, dateKey);
    const clear = clearCandidatesOnDay({ dateKey, durationMinutes, groomerIds, bookingsByGroomer: byGroomer, notBefore });
    const candidates = options.share
      ? sharedCandidates(clear, groomerIds, byGroomer).flatMap(({ scheduledStart, staffIds }) => staffIds.map((staffId) => ({ scheduledStart, staffId })))
      : clear;
    for (const candidate of candidates.slice(0, 12)) {
      const verdict = await checkOnlineCapacity({ tenantId: input.tenantId, staffId: candidate.staffId, serviceType: input.serviceType, scheduledStart: candidate.scheduledStart, petWeightKg: input.petWeightKg }, options);
      if (verdict.available) return { date: dateKey, scheduledStart: candidate.scheduledStart, staffId: candidate.staffId };
    }
  }
  return null;
}

/**
 * "Next available" for the public booking page: the first free time for
 * this dog and service, with the chosen groomer or, when none is chosen,
 * with whichever online groomer is free first.
 *
 * Offers exactly what the slot list would: the same eligibility gate as
 * listAvailableOnlineSlots, and every time it returns has passed the same
 * capacity check, so pressing the button never lands on a time the list
 * then refuses.
 */
async function nextAvailableOnlineSlot(
  input: { tenantId: number; staffId: number | null; serviceType: keyof typeof ONLINE_SERVICE_MINUTES; petWeightKg: number },
  options: { preview?: boolean } = {},
) {
  if (!isEligibleOnlineBookingService(input.serviceType, input.petWeightKg)) {
    throw new Error("Select a valid dog weight to see eligible booking services");
  }
  if (!options.preview && !(await onlineBookingIsOpen(input.tenantId))) return null;
  // Same list, same order, as the groomer cards on the page. With no
  // groomer chosen the tie between free groomers is shared, exactly as
  // listOnlineSlotsAnyGroomer shares it, so the two name the same person.
  const groomers = await onlineGroomersFor(input.tenantId);
  return findNextOnlineSlot({
    tenantId: input.tenantId,
    groomerIds: groomersToSearch(groomers, input.serviceType, input.staffId),
    serviceType: input.serviceType,
    petWeightKg: input.petWeightKg,
  }, { ...options, share: !input.staffId });
}

/**
 * The day's times for "No preferred groomer" on the public booking page.
 *
 * Each time appears once and carries the groomer it would be booked with:
 * whoever is due at that time (shareAmongGroomers: lightest day first,
 * then in turn) among those who pass the full capacity check. The booking itself still names a groomer, so createGuest and its
 * checks are unchanged; this only saves the client choosing one.
 *
 * One query for the day's diary, then the capacity check only on times
 * the 30-minute gap leaves clear, as findNextOnlineSlot does.
 */
async function listOnlineSlotsAnyGroomer(
  input: { tenantId: number; serviceType: keyof typeof ONLINE_SERVICE_MINUTES; petWeightKg: number; date: string },
  options: { preview?: boolean } = {},
) {
  if (!isEligibleOnlineBookingService(input.serviceType, input.petWeightKg)) {
    throw new Error("Select a valid dog weight to see eligible booking services");
  }
  if (!options.preview && !(await onlineBookingIsOpen(input.tenantId))) return [];
  const groomerIds = groomersToSearch(await onlineGroomersFor(input.tenantId), input.serviceType, null);
  if (groomerIds.length === 0) return [];
  const durationMinutes = ONLINE_SERVICE_MINUTES[input.serviceType] ?? 60;
  if (buildOnlineBookingSlotStarts(input.date, durationMinutes).length === 0) return []; // closed day, no query
  const byGroomer = await loadDayBookingsByGroomer(input.tenantId, groomerIds, input.date);
  // The notice period is enforced by the capacity check below; nothing is
  // ruled out here on time alone.
  const clear = clearCandidatesOnDay({ dateKey: input.date, durationMinutes, groomerIds, bookingsByGroomer: byGroomer, notBefore: new Date(0) });
  const checked = await Promise.all(sharedCandidates(clear, groomerIds, byGroomer).map(async ({ scheduledStart, staffIds }) => {
    for (const staffId of staffIds) {
      const verdict = await checkOnlineCapacity({ tenantId: input.tenantId, staffId, serviceType: input.serviceType, scheduledStart, petWeightKg: input.petWeightKg }, options);
      if (verdict.available) return { scheduledStart, scheduledEnd: verdict.scheduledEnd, durationMinutes: verdict.durationMinutes, staffId };
    }
    return null;
  }));
  return checked.filter((slot): slot is NonNullable<typeof slot> => slot !== null);
}

// Real availability for RESCHEDULING an existing appointment: this is
// deliberately separate from the online-booking capacity/eligibility rules
// above (checkOnlineCapacity, listAvailableOnlineSlots). Those enforce
// public-booking-specific gates \u2014 the salon's online-booking-enabled
// toggle, each groomer's online-bookable flag, weight/service eligibility
// for a brand-new booking \u2014 none of which make sense for moving an
// appointment that already exists and was already validly created (most
// often by staff, who aren't subject to any of those online-only rules).
// All that matters here is a genuine calendar conflict: is this groomer
// already booked at the candidate time.
async function checkRescheduleSlotFree(input: { tenantId: number; staffId: number; scheduledStart: Date; scheduledEnd: Date; excludeAppointmentId: number }) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const dateKey = input.scheduledStart.toLocaleDateString("en-CA", { timeZone: "Australia/Brisbane" });
  const { start, end } = aestDayBounds(dateKey);
  // A groomer's leave is as real a conflict as another dog. Without this
  // a client could move their own appointment onto a day off.
  if (await blockoutReasonFor({ tenantId: input.tenantId, staffId: input.staffId, scheduledStart: input.scheduledStart, scheduledEnd: input.scheduledEnd })) return false;
  const staffAppointments = await db.select({ id: appointments.id, scheduledStart: appointments.scheduledStart, scheduledEnd: appointments.scheduledEnd })
    .from(appointments).where(and(
      eq(appointments.tenantId, input.tenantId),
      eq(appointments.staffId, input.staffId),
      gte(appointments.scheduledStart, start),
      lte(appointments.scheduledStart, end),
      ne(appointments.status, "cancelled"),
      ne(appointments.id, input.excludeAppointmentId),
    ));
  // The same 30 minutes clear either side as a new client booking
  // (shared/clientBookingBuffer.ts): a client moving their own booking is
  // as unwatched as a client making one.
  return isClearOfBookings(staffAppointments, input.scheduledStart);
}

async function listRescheduleSlots(input: { tenantId: number; staffId: number; serviceType: string; date: string; excludeAppointmentId: number }) {
  const durationMinutes = ONLINE_SERVICE_MINUTES[input.serviceType as keyof typeof ONLINE_SERVICE_MINUTES] ?? 60;
  const candidates = buildOnlineBookingSlotStarts(input.date, durationMinutes)
    // A rescheduled time needs the same 24-hour minimum notice as any other
    // booking \u2014 otherwise a client could reschedule into a slot the salon
    // has no realistic chance to prepare or adjust staffing for.
    .filter(start => start.getTime() - Date.now() >= 24 * 3600000);
  const results = await Promise.all(candidates.map(async scheduledStart => {
    const scheduledEnd = new Date(scheduledStart.getTime() + durationMinutes * 60000);
    const free = await checkRescheduleSlotFree({ tenantId: input.tenantId, staffId: input.staffId, scheduledStart, scheduledEnd, excludeAppointmentId: input.excludeAppointmentId });
    return free ? { scheduledStart, scheduledEnd, durationMinutes } : null;
  }));
  return results.filter((r): r is NonNullable<typeof r> => r !== null);
}

/**
 * The estimate for an online booking, from the salon's OWN catalogue.
 *
 * Andy's standing rule: "Only use pricing from Pricing & Services
 * section in Groomigo." So this reads `pricing_services` and nothing
 * else — no hardcoded ladder, no MoeGo lookup, no arithmetic on a band.
 *
 * Returns null whenever the catalogue has no row for that service and
 * size. A null is stored as a null price and the client is shown no
 * figure, which is the honest outcome: an invented number becomes a
 * figure somebody was quoted.
 */
async function estimateOnlineBookingPriceFor(input: { tenantId: number; serviceType: string; weightKg?: number; sizeBand?: DogSizeBand | null; membershipTier?: string | null }) {
  const db = await getDb();
  if (!db) return null;
  try {
    const catalogue = await db.select({
      id: pricingServices.id,
      name: pricingServices.name,
      legacyServiceType: pricingServices.legacyServiceType,
      weightBand: pricingServices.weightBand,
      priceMode: pricingServices.priceMode,
      priceAud: pricingServices.priceAud,
      sortOrder: pricingServices.sortOrder,
    }).from(pricingServices).where(and(
      eq(pricingServices.tenantId, input.tenantId),
      eq(pricingServices.catalogueType, "service"),
      eq(pricingServices.isActive, true),
    ));
    return estimateOnlineBookingPrice({
      serviceType: input.serviceType,
      weightKg: input.weightKg,
      sizeBand: input.sizeBand,
      catalogue,
      membershipTier: input.membershipTier,
    });
  } catch (err) {
    // A pricing failure must not lose the booking. No price is recoverable
    // by a staff member in ten seconds; a refused booking is not.
    console.error("[online-booking] could not price the booking", err);
    return null;
  }
}

/** Just the figure, for the column on the appointment row. */
async function onlineBookingPriceFor(input: { tenantId: number; serviceType: string; weightKg?: number; sizeBand?: DogSizeBand | null; membershipTier?: string | null }) {
  const estimate = await estimateOnlineBookingPriceFor(input);
  return estimate?.known ? estimate.price : null;
}

const onlineBookingRouter = router({
  getSettings: protectedProcedure.input(z.object({ tenantId: z.number().default(1) })).query(async ({ input, ctx }) => {
    if (ctx.user.role !== "admin") throw new Error("Administrator access required");
    const db = await getDb(); if (!db) throw new Error("DB unavailable");
    const [tenant] = await db.select({ onlineBookingEnabled: tenants.onlineBookingEnabled, membershipSignupEnabled: tenants.membershipSignupEnabled, waitlistSignupEnabled: tenants.waitlistSignupEnabled, onlineBathOnlyDailyLimit: tenants.onlineBathOnlyDailyLimit, onlineBathCapacityPerSlot: tenants.onlineBathCapacityPerSlot, onlineBookingSlotMinutes: tenants.onlineBookingSlotMinutes, onlineBookingLeadHours: tenants.onlineBookingLeadHours, rebookReminderEnabled: tenants.rebookReminderEnabled, rebookReminderWeeksBefore: tenants.rebookReminderWeeksBefore }).from(tenants).where(eq(tenants.id, tenantOf(ctx, input))).limit(1);
    return tenant;
  }),
  updateSettings: protectedProcedure.input(z.object({ tenantId: z.number().default(1), onlineBookingEnabled: z.boolean().optional(), membershipSignupEnabled: z.boolean().optional(), waitlistSignupEnabled: z.boolean().optional(), onlineBathOnlyDailyLimit: z.number().int().min(0).max(30).optional(), onlineBathCapacityPerSlot: z.number().int().min(1).max(20).optional(), onlineBookingSlotMinutes: z.number().int().min(15).max(120).optional(), onlineBookingLeadHours: z.number().int().min(0).max(336).optional(), rebookReminderEnabled: z.boolean().optional(), /* One to eight weeks. Below one the nudge lands after they are due; above eight it arrives before the last groom has grown out, which reads as pestering. */ rebookReminderWeeksBefore: z.number().int().min(1).max(8).optional() })).mutation(async ({ input, ctx }) => {
    if (ctx.user.role !== "admin") throw new Error("Administrator access required");
    const db = await getDb(); if (!db) throw new Error("DB unavailable");
    const { tenantId, ...settings } = input; await db.update(tenants).set(settings).where(eq(tenants.id, tenantId)); return { success: true };
  }),
  listGroomerProfiles: publicProcedure.input(z.object({ tenantId: z.number().default(1) })).query(async ({ input, ctx }) => {
    const db = await getDb(); if (!db) return [];
    const [tenant] = await db.select({ enabled: tenants.onlineBookingEnabled }).from(tenants).where(eq(tenants.id, tenantOf(ctx, input))).limit(1);
    if (!Boolean(Number(tenant?.enabled))) return [];
    return db.select({ id: staff.id, name: staff.name, role: staff.role, colourHex: staff.colourHex, photoUrl: staff.onlineProfilePhotoUrl, bio: staff.onlineBio, services: staff.onlineServices, maxDogsPerSlot: staff.onlineMaxDogsPerSlot }).from(staff).where(and(eq(staff.tenantId, tenantOf(ctx, input)), eq(staff.isActive, true), eq(staff.onlineBookable, true))).orderBy(asc(staff.name));
  }),
  listPreviewGroomerProfiles: protectedProcedure.input(z.object({ tenantId: z.number().default(1) })).query(async ({ input, ctx }) => {
    if (ctx.user.role !== "admin") throw new Error("Administrator access required");
    const db = await getDb(); if (!db) return [];
    return db.select({ id: staff.id, name: staff.name, role: staff.role, colourHex: staff.colourHex, photoUrl: staff.onlineProfilePhotoUrl, bio: staff.onlineBio, services: staff.onlineServices, maxDogsPerSlot: staff.onlineMaxDogsPerSlot }).from(staff).where(and(eq(staff.tenantId, tenantOf(ctx, input)), eq(staff.isActive, true), eq(staff.onlineBookable, true))).orderBy(asc(staff.name));
  }),
  listAvailableSlots: publicProcedure.input(z.object({ tenantId: z.number().default(1), staffId: z.number(), serviceType: z.enum(SERVICE_TYPES), petWeightKg: z.coerce.number().min(0).max(80), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) })).query(async ({ input }) => {
    return listAvailableOnlineSlots(input);
  }),
  /**
   * The first free time for this dog and service, so a client need not
   * guess a day (Andy, 26/11/2026). `staffId` null searches every online
   * groomer and the answer names the one who is free. Null when nothing is
   * free in the next eight weeks, or online booking is switched off.
   */
  nextAvailable: publicProcedure.input(z.object({ tenantId: z.number().default(1), staffId: z.number().int().positive().nullable().default(null), serviceType: z.enum(SERVICE_TYPES), petWeightKg: z.coerce.number().min(0).max(80) })).query(async ({ input }) => {
    return nextAvailableOnlineSlot(input);
  }),
  /**
   * What the public booking page offers when Find next available comes
   * back empty (ticket 0147, Lauren 05/12/2026: "can we have a add to wait
   * list or contact the salon"; Andy, 06/12/2026: "Join the waitlist too").
   *
   * The salon's public phone and email, which getPublicBranding leaves
   * out on purpose, and whether its own waitlist page takes sign-ups. Null
   * while online booking is switched off: the page offers nothing then.
   */
  noTimesHelp: publicProcedure.input(z.object({ tenantId: z.number().default(1) })).query(async ({ input }) => {
    const db = await getDb();
    if (!db) return null;
    const [t] = await db.select({
      enabled: tenants.onlineBookingEnabled,
      waitlist: tenants.waitlistSignupEnabled,
      phone: tenants.phone,
      email: tenants.email,
    }).from(tenants).where(eq(tenants.id, input.tenantId)).limit(1);
    if (!t || !Number(t.enabled)) return null;
    return { phone: t.phone || null, email: t.email || null, waitlistOpen: Boolean(Number(t.waitlist)) };
  }),
  /**
   * The day's times for "No preferred groomer" (Andy, 26/11/2026). Each
   * time names the groomer it would be booked with.
   */
  listAvailableSlotsAnyGroomer: publicProcedure.input(z.object({ tenantId: z.number().default(1), serviceType: z.enum(SERVICE_TYPES), petWeightKg: z.coerce.number().min(0).max(80), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) })).query(async ({ input }) => {
    return listOnlineSlotsAnyGroomer(input);
  }),
  listPreviewAvailableSlotsAnyGroomer: protectedProcedure.input(z.object({ tenantId: z.number().default(1), serviceType: z.enum(SERVICE_TYPES), petWeightKg: z.coerce.number().min(0).max(80), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) })).query(async ({ input, ctx }) => {
    if (ctx.user.role !== "admin") throw new Error("Administrator access required");
    return listOnlineSlotsAnyGroomer(input, { preview: true });
  }),
  /** The same search for the admin preview page, which ignores the on/off switch. */
  previewNextAvailable: protectedProcedure.input(z.object({ tenantId: z.number().default(1), staffId: z.number().int().positive().nullable().default(null), serviceType: z.enum(SERVICE_TYPES), petWeightKg: z.coerce.number().min(0).max(80) })).query(async ({ input, ctx }) => {
    if (ctx.user.role !== "admin") throw new Error("Administrator access required");
    return nextAvailableOnlineSlot(input, { preview: true });
  }),
  /**
   * Slots for the membership sign-up page.
   *
   * Lives here rather than in routers/membershipSignup.ts because the
   * capacity helpers are module-local to this file, and importing them
   * the other way round would make the two files circular. Gated on the
   * membership-sign-up switch, not the public-booking one.
   */
  listMembershipSignupSlots: publicProcedure.input(z.object({ tenantId: z.number().default(1), staffId: z.number(), serviceType: z.enum(SERVICE_TYPES), petWeightKg: z.coerce.number().min(0).max(80), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) })).query(async ({ input }) => {
    return listAvailableOnlineSlots(input, { forMembershipSignup: true });
  }),
  listPreviewAvailableSlots: protectedProcedure.input(z.object({ tenantId: z.number().default(1), staffId: z.number(), serviceType: z.enum(SERVICE_TYPES), petWeightKg: z.coerce.number().min(0).max(80), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) })).query(async ({ input, ctx }) => {
    if (ctx.user.role !== "admin") throw new Error("Administrator access required");
    return listAvailableOnlineSlots(input, { preview: true });
  }),
  /**
   * What a dog of this weight costs for this service, as an estimate.
   *
   * Public, because the figure has to appear on the booking form before
   * anyone has identified themselves — the whole point is that someone
   * can see roughly what a groom costs without ringing up. It reads the
   * salon's own Pricing & Services catalogue and nothing else, and it
   * leaks no client data: weight and service in, a catalogue price out.
   *
   * It always returns the disclaimer alongside a figure, so a caller
   * cannot render the price without it.
   */
  priceEstimate: publicProcedure.input(z.object({
    tenantId: z.number().default(1),
    serviceType: z.enum(SERVICE_TYPES),
    weightKg: z.coerce.number().min(0).max(80),
  })).query(async ({ input, ctx }) => {
    const tenantId = tenantOf(ctx, input);
    const estimate = await estimateOnlineBookingPriceFor({ tenantId, serviceType: input.serviceType, weightKg: input.weightKg });
    if (estimate?.known) {
      return {
        price: estimate.price, range: null, reason: null, disclaimer: ESTIMATE_DISCLAIMER,
        newClientRate: estimate.newClientRate, regularFrom: estimate.regularFrom,
      };
    }
    // No single figure. The range and the reason go out instead, and the
    // disclaimer with them: a range is still a statement about money.
    return {
      price: null,
      range: estimate?.range ?? null,
      reason: estimate?.reason ?? null,
      disclaimer: estimate?.range ? ESTIMATE_DISCLAIMER : null,
      newClientRate: false,
      regularFrom: null,
    };
  }),
  validateSlot: publicProcedure.input(z.object({ tenantId: z.number().default(1), staffId: z.number(), serviceType: z.enum(SERVICE_TYPES), petWeightKg: z.coerce.number().min(0).max(80), scheduledStart: z.coerce.date() })).mutation(async ({ input }) => {
    if (!isEligibleOnlineBookingService(input.serviceType, input.petWeightKg)) throw new Error("Select a valid dog weight to see eligible booking services");
    return checkOnlineCapacity(input);
  }),
  validatePreviewSlot: protectedProcedure.input(z.object({ tenantId: z.number().default(1), staffId: z.number(), serviceType: z.enum(SERVICE_TYPES), petWeightKg: z.coerce.number().min(0).max(80), scheduledStart: z.coerce.date() })).mutation(async ({ input, ctx }) => {
    if (ctx.user.role !== "admin") throw new Error("Administrator access required");
    if (!isEligibleOnlineBookingService(input.serviceType, input.petWeightKg)) throw new Error("Select a valid dog weight to see eligible booking services");
    return checkOnlineCapacity(input, { preview: true });
  }),
  /*
   * `create` was removed on 07/11/2026. It was a publicProcedure —
   * unauthenticated — that took a caller-supplied clientId, petId,
   * staffId and tenantId and inserted an appointment. It verified the
   * pet belonged to the client, but nothing proved the CALLER was that
   * client, and both ids are sequential integers. Anyone on the
   * internet could put bookings into the salon's diary for real
   * clients and real dogs.
   *
   * It had no caller. The booking page uses `createGuest`, and the
   * staff preview uses `createPreviewGuest`. So it was attack surface
   * with no benefit, and deleting it is the fix rather than narrowing
   * it — an endpoint nobody calls should not exist.
   *
   * Bookings it would have made were born `status: "pending"`, so the
   * confirmation text never fired on them; the exposure was the diary,
   * not messages to clients.
   */
  createGuest: publicProcedure.input(z.object({
    tenantId: z.number().default(1),
    firstName: z.string().trim().min(1).max(100),
    lastName: z.string().trim().min(1).max(100),
    phone: z.string().trim().min(6).max(30),
    /* Email and address required since 29/11/2026 (ticket 0104). */
    email: z.string().trim().email("Please enter your email address"),
    address: z.string().trim().min(1, "Please enter your home or mailing address").max(500),
    petName: z.string().trim().min(1).max(100),
    /** Years, decimals allowed; optional (ticket 0104). */
    ageYears: z.number().min(0).max(30).nullable().optional(),
    /* Required since 29/11/2026 (ticket 0103). */
    breed: z.string().trim().min(1, "Please tell us your dog's breed").max(100),
    weightKg: z.coerce.number().min(0).max(80),
    staffId: z.number(),
    serviceType: z.enum(SERVICE_TYPES),
    scheduledStart: z.coerce.date(),
    notes: z.string().max(1000).optional(),
    /** How the visitor arrived (client/src/lib/bookingTouch.ts); labelled by shared/bookingSource.ts. */
    touch: bookingTouchSchema.optional(),
  })).mutation(async ({ input, ctx }) => {
    const db = await getDb(); if (!db) throw new Error("DB unavailable");
    const weightBand = getPetWeightBand(input.weightKg);
    if (!weightBand || !isEligibleOnlineBookingService(input.serviceType, input.weightKg)) throw new Error("Select a valid dog weight to see eligible booking services");
    const capacity = await checkOnlineCapacity(input); if (!capacity.available || !capacity.scheduledEnd) throw new Error(capacity.reason ?? "The selected slot is unavailable");
    const email = input.email?.trim().toLowerCase() || null;
    const identity = email ? or(eq(clients.email, email), eq(clients.phone, input.phone)) : eq(clients.phone, input.phone);
    let [client] = await db.select({ id: clients.id, address: clients.address }).from(clients).where(and(eq(clients.tenantId, tenantOf(ctx, input)), identity)).limit(1);
    if (!client) {
      // A new client's "Referred via" is where their first online booking came from.
      const [created] = await db.insert(clients).values({ tenantId: tenantOf(ctx, input), ...properName(input), phone: input.phone, email, address: input.address.trim(), status: "active", referralSource: bookingSourceFor(input.touch).source });
      client = { id: (created as any).insertId as number, address: input.address.trim() };
    } else {
      // A blank address is filled; the email on file is never changed (shared/onlineBookingPetDetails.ts).
      const clientFill = onlineBookingClientFill(client, { address: input.address });
      if (Object.keys(clientFill).length) await db.update(clients).set(clientFill).where(and(eq(clients.id, client.id), eq(clients.tenantId, tenantOf(ctx, input))));
    }
    const dateOfBirth = dateOfBirthFromAge(input.ageYears ?? null, new Date());
    const [existingPet] = await db.select({ id: pets.id, name: pets.name, status: pets.status, breed: pets.breed, weightKg: pets.weightKg, sizeBand: pets.sizeBand, dateOfBirth: pets.dateOfBirth }).from(pets).where(and(eq(pets.tenantId, tenantOf(ctx, input)), eq(pets.clientId, client.id), eq(pets.name, input.petName), ne(pets.status, "archived"))).limit(1);
    /* A guest booking reuses the dog already on file when the name
       matches, so naming a departed dog would book it. A new pet is
       created active and cannot be departed. An ARCHIVED namesake is
       skipped: it is usually the duplicate of the live dog being named. */
    if (existingPet) {
      const guestDeparted = departedBookingMessage([existingPet]);
      if (guestDeparted) throw new Error(guestDeparted);
    }
    let petId = existingPet?.id;
    if (existingPet) {
      // Fill a breed or weight nobody recorded, never overwrite one (shared/onlineBookingPetDetails.ts).
      const fill = onlineBookingPetFill(existingPet, { breed: input.breed, weightKg: input.weightKg, dateOfBirth });
      if (Object.keys(fill).length) await db.update(pets).set(fill).where(and(eq(pets.id, existingPet.id), eq(pets.tenantId, tenantOf(ctx, input))));
    }
    if (!petId) {
      // The size band comes from the typed weight, as on every staff path
      // (petWeightUpdate). Without it the dog had a weight and no size, so
      // changing its service later could not re-price it (ticket 0112).
      const [createdPet] = await db.insert(pets).values({ tenantId: tenantOf(ctx, input), clientId: client.id, name: input.petName, breed: input.breed || null, ...onlineBookingNewPetWeight(input.weightKg), dateOfBirth });
      petId = (createdPet as any).insertId as number;
    }
    const sizeNote = `Online booking size: ${weightBand.label} (${input.weightKg}kg).`;
    const notes = [input.notes?.trim(), sizeNote].filter(Boolean).join("\n");
    const tenantId = tenantOf(ctx, input);
    const estimatePrice = await onlineBookingPriceFor({ tenantId, serviceType: input.serviceType, weightKg: input.weightKg });
    /*
     * One booking per dog per day. A guest booking reuses the dog
     * already on file when the name matches, so a returning client can
     * book a dog that is already in that day — and nobody is at the
     * counter to notice. See shared/duplicateBooking.ts.
     */
    await assertDogsNotAlreadyBookedThatDay(db, {
      tenantId,
      petIds: [petId],
      at: input.scheduledStart,
    });
    const origin = bookingSourceFor(input.touch);
    const [result] = await db.insert(appointments).values({ tenantId, clientId: client.id, petId, staffId: input.staffId, serviceType: input.serviceType, scheduledStart: input.scheduledStart, scheduledEnd: capacity.scheduledEnd, notes, price: estimatePrice, status: "pending", workflowState: "scheduled", bookedOnline: true, bookingSource: origin.source, bookingCampaign: origin.campaign });
    const appointmentId = (result as any).insertId as number;
    // The booking row is written. Nothing below may throw it away.
    const delivery = await notifyOnlineBooking({ tenantId, clientId: client.id, petId, appointmentId, serviceType: input.serviceType, scheduledStart: input.scheduledStart, weightKg: input.weightKg, estimatePrice });
    return { success: true, appointmentId, estimatePrice, disclaimer: estimatePrice ? ESTIMATE_DISCLAIMER : null, delivery };
  }),
  createPreviewGuest: protectedProcedure.input(z.object({
    tenantId: z.number().default(1),
    firstName: z.string().trim().min(1).max(100),
    lastName: z.string().trim().min(1).max(100),
    phone: z.string().trim().min(6).max(30),
    /* Email and address required since 29/11/2026 (ticket 0104). */
    email: z.string().trim().email("Please enter your email address"),
    address: z.string().trim().min(1, "Please enter your home or mailing address").max(500),
    petName: z.string().trim().min(1).max(100),
    /** Years, decimals allowed; optional (ticket 0104). */
    ageYears: z.number().min(0).max(30).nullable().optional(),
    /* Required since 29/11/2026 (ticket 0103). */
    breed: z.string().trim().min(1, "Please tell us your dog's breed").max(100),
    weightKg: z.coerce.number().min(0).max(80),
    staffId: z.number(),
    serviceType: z.enum(SERVICE_TYPES),
    scheduledStart: z.coerce.date(),
    notes: z.string().max(1000).optional(),
  })).mutation(async ({ input, ctx }) => {
    if (ctx.user.role !== "admin") throw new Error("Administrator access required");
    const db = await getDb(); if (!db) throw new Error("DB unavailable");
    const weightBand = getPetWeightBand(input.weightKg);
    if (!weightBand || !isEligibleOnlineBookingService(input.serviceType, input.weightKg)) throw new Error("Select a valid dog weight to see eligible booking services");
    const capacity = await checkOnlineCapacity(input, { preview: true }); if (!capacity.available || !capacity.scheduledEnd) throw new Error(capacity.reason ?? "The selected slot is unavailable");
    const email = input.email?.trim().toLowerCase() || null;
    const identity = email ? or(eq(clients.email, email), eq(clients.phone, input.phone)) : eq(clients.phone, input.phone);
    let [client] = await db.select({ id: clients.id, address: clients.address }).from(clients).where(and(eq(clients.tenantId, tenantOf(ctx, input)), identity)).limit(1);
    if (!client) {
      const [created] = await db.insert(clients).values({ tenantId: tenantOf(ctx, input), ...properName(input), phone: input.phone, email, address: input.address.trim(), status: "active" });
      client = { id: (created as any).insertId as number, address: input.address.trim() };
    } else {
      // A blank address is filled; the email on file is never changed (shared/onlineBookingPetDetails.ts).
      const clientFill = onlineBookingClientFill(client, { address: input.address });
      if (Object.keys(clientFill).length) await db.update(clients).set(clientFill).where(and(eq(clients.id, client.id), eq(clients.tenantId, tenantOf(ctx, input))));
    }
    const dateOfBirth = dateOfBirthFromAge(input.ageYears ?? null, new Date());
    const [existingPet] = await db.select({ id: pets.id, name: pets.name, status: pets.status, breed: pets.breed, weightKg: pets.weightKg, sizeBand: pets.sizeBand, dateOfBirth: pets.dateOfBirth }).from(pets).where(and(eq(pets.tenantId, tenantOf(ctx, input)), eq(pets.clientId, client.id), eq(pets.name, input.petName), ne(pets.status, "archived"))).limit(1);
    /* A guest booking reuses the dog already on file when the name
       matches, so naming a departed dog would book it. A new pet is
       created active and cannot be departed. An ARCHIVED namesake is
       skipped: it is usually the duplicate of the live dog being named. */
    if (existingPet) {
      const guestDeparted = departedBookingMessage([existingPet]);
      if (guestDeparted) throw new Error(guestDeparted);
    }
    let petId = existingPet?.id;
    if (existingPet) {
      // Fill a breed or weight nobody recorded, never overwrite one (shared/onlineBookingPetDetails.ts).
      const fill = onlineBookingPetFill(existingPet, { breed: input.breed, weightKg: input.weightKg, dateOfBirth });
      if (Object.keys(fill).length) await db.update(pets).set(fill).where(and(eq(pets.id, existingPet.id), eq(pets.tenantId, tenantOf(ctx, input))));
    }
    if (!petId) {
      // The size band comes from the typed weight, as on every staff path
      // (petWeightUpdate). Without it the dog had a weight and no size, so
      // changing its service later could not re-price it (ticket 0112).
      const [createdPet] = await db.insert(pets).values({ tenantId: tenantOf(ctx, input), clientId: client.id, name: input.petName, breed: input.breed || null, ...onlineBookingNewPetWeight(input.weightKg), dateOfBirth });
      petId = (createdPet as any).insertId as number;
    }
    const notes = buildOnlineBookingNotes({ notes: input.notes, sizeLabel: weightBand.label, weightKg: input.weightKg, preview: true });
    const tenantId = tenantOf(ctx, input);
    const estimatePrice = await onlineBookingPriceFor({ tenantId, serviceType: input.serviceType, weightKg: input.weightKg });
    /*
     * One booking per dog per day. A guest booking reuses the dog
     * already on file when the name matches, so a returning client can
     * book a dog that is already in that day — and nobody is at the
     * counter to notice. See shared/duplicateBooking.ts.
     */
    await assertDogsNotAlreadyBookedThatDay(db, {
      tenantId,
      petIds: [petId],
      at: input.scheduledStart,
    });
    // Marked booked_online, because it IS the online path — the point of
    // the preview is to exercise what a stranger would get, bell row and
    // confirmation included. It therefore also consumes one of the day's
    // online slots until it is deleted, which is the honest cost.
    const [result] = await db.insert(appointments).values({ tenantId, clientId: client.id, petId, staffId: input.staffId, serviceType: input.serviceType, scheduledStart: input.scheduledStart, scheduledEnd: capacity.scheduledEnd, notes, price: estimatePrice, status: "pending", workflowState: "scheduled", bookedOnline: true });
    const appointmentId = (result as any).insertId as number;
    const delivery = await notifyOnlineBooking({ tenantId, clientId: client.id, petId, appointmentId, serviceType: input.serviceType, scheduledStart: input.scheduledStart, weightKg: input.weightKg, estimatePrice, preview: true });
    return { success: true, appointmentId, preview: true, estimatePrice, disclaimer: estimatePrice ? ESTIMATE_DISCLAIMER : null, delivery };
  }),
  // Returns all MoeGo pet IDs stored in Groomigo — used by the pet-code extraction script.
  listAllMoegoIds: operationalProcedure
    .query(async ({ ctx }) => {
      const db = await getDb();
      if (!db) return [];
      await requireApprovedStaffTenant(db, ctx.user);
      const rows = await db
        .select({ moegoClientId: pets.moegoClientId })
        .from(pets)
        .where(and(eq(pets.tenantId, requireCallerTenant(ctx)), isNotNull(pets.moegoClientId)));
      return rows.map(r => r.moegoClientId).filter(Boolean) as string[];
    }),
});

const migrationRouter = router({
  listJobs: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      return db.select().from(migrationJobs)
        .where(eq(migrationJobs.tenantId, tenantOf(ctx, input)))
        .orderBy(desc(migrationJobs.createdAt));
    }),

  createJob: protectedProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      type: z.enum(["csv_import", "moego_extract"]),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      await db.insert(migrationJobs).values({ tenantId: tenantOf(ctx, input), type: input.type });
      return { success: true };
    }),

  importClients: protectedProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      jobId: z.number(),
      records: z.array(z.object({
        firstName: z.string(),
        lastName: z.string(),
        email: z.string().optional(),
        phone: z.string().optional(),
        moegoClientId: z.string().optional(),
      })),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      await db.update(migrationJobs).set({ status: "running", startedAt: new Date(), totalRecords: input.records.length }).where(eq(migrationJobs.id, input.jobId));
      let processed = 0;
      let errors = 0;
      const errorMessages: string[] = [];
      for (const rec of input.records) {
        try {
          // MoeGo's own records carry lowercase names, and the import is
          // where 651 of them came from. Tidied on the way in rather than
          // cleaned up afterwards.
          await db.insert(clients).values({ tenantId: tenantOf(ctx, input), ...rec, ...properName(rec) }).onDuplicateKeyUpdate({ set: { updatedAt: new Date() } });
          processed++;
        } catch (e: unknown) {
          errors++;
          errorMessages.push(`Row ${processed + errors}: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
      await db.update(migrationJobs).set({
        status: errors === input.records.length ? "failed" : "completed",
        processedRecords: processed,
        errorCount: errors,
        errorLog: errorMessages.slice(0, 100).join("\n"),
        completedAt: new Date(),
      }).where(eq(migrationJobs.id, input.jobId));
      return { success: true, processed, errors };
    }),

  // Bulk-update MoeGo pet codes on pets matched by their MoeGo pet ID.
  // Called from the browser extraction script after fetching petCodes
  // from MoeGo's BFF API for every known pet.
  syncMoegoPetCodes: protectedProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      records: z.array(z.object({
        moegoPetId: z.string(),
        petCodes: z.array(z.object({
          codeId: z.string(),
          abbreviation: z.string(),
          color: z.string().optional(),
          description: z.string().optional(),
          sort: z.number().optional(),
          comment: z.string().optional(),
        })),
      })),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      let updated = 0;
      let skipped = 0;
      for (const { moegoPetId, petCodes } of input.records) {
        const result = await db.update(pets)
          .set({ moeGoPetCodes: petCodes, updatedAt: new Date() })
          .where(and(eq(pets.tenantId, tenantOf(ctx, input)), eq(pets.moegoClientId, moegoPetId)));
        // affectedRows > 0 means at least one pet was matched & updated
        const affected = (result as any)?.[0]?.affectedRows ?? (Array.isArray(result) ? result[0]?.affectedRows : 0) ?? 0;
        if (affected > 0) updated++;
        else skipped++;
      }
      return { success: true, updated, skipped };
    }),
});

// ─── Email Campaigns ────────────────────────────────────────────────────────
/**
 * Drop walk-ins from a marketing audience.
 *
 * Andy, 06/11/2026. Somebody who gave a phone number or an email for a
 * $25 nail clip at the counter did not sign up for the salon's
 * campaigns. Marketing at them is the fastest way to make that contact
 * detail worthless — and to earn a STOP reply or an unsubscribe, which
 * then removes them from the messages that actually matter.
 *
 * ## One helper, three audiences
 *
 * The mass text, the email campaign PREVIEW and the email campaign SEND
 * each pick their own recipients. A preview that counts 47 and a send
 * that reaches 44 is the drift that this codebase keeps paying for, so
 * all three ask this.
 *
 * ## Derived, so it undoes itself
 *
 * A walk-in who comes back and books a real groom is a customer like
 * anybody else, and the campaigns include them again with nobody
 * ticking a box. shared/quickAppointment.ts has the rule and its tests.
 *
 * Two plain queries rather than a NOT EXISTS subquery: the hermetic
 * suite has no database, so a malformed one ships green and 500s the
 * preview Lauren uses — which is exactly how calendar.nextAvailable and
 * staff.closeSalon shipped broken on 30/10/2026.
 */
/**
 * The "On the portal, no card yet" audience (shared/portalNoCardAudience.ts).
 *
 * One query, asked by BOTH the preview and the send, so the number on the
 * confirm dialog is the number of people mailed. The rule itself is the
 * pure function; this only fetches the columns it needs, for one tenant.
 */
async function portalNoCardAudienceRows(
  db: any, tenantId: number,
): Promise<Array<{ id: number; firstName: string; lastName: string; email: string | null }>> {
  const rows = await db
    .select({
      id: clients.id,
      firstName: clients.firstName,
      lastName: clients.lastName,
      email: clients.email,
      status: clients.status,
      portalAccountStatus: clients.portalAccountStatus,
      stripeCustomerId: clients.stripeCustomerId,
      stripeDefaultPaymentMethodId: clients.stripeDefaultPaymentMethodId,
    })
    .from(clients)
    .where(and(eq(clients.tenantId, tenantId), eq(clients.portalAccountStatus, "active")));
  return portalNoCardRecipients(rows, heldClientIds(tenantId)).map(
    ({ id, firstName, lastName, email }: any) => ({ id, firstName, lastName, email }),
  );
}

async function withoutWalkIns<T extends { id?: number; clientId?: number }>(
  db: any, tenantId: number, rows: T[],
): Promise<T[]> {
  const idOf = (row: T) => (row.clientId ?? row.id) as number | undefined;
  const candidateIds = Array.from(new Set(
    rows.map(idOf).filter((id): id is number => typeof id === "number"),
  ));
  if (candidateIds.length === 0) return rows;

  const history = await db.select({
    clientId: appointments.clientId, isQuick: appointments.isQuick,
  }).from(appointments).where(and(
    eq(appointments.tenantId, tenantId),
    inArray(appointments.clientId, candidateIds),
  ));

  const walkInsOnly = walkInOnlyClientIds(history, candidateIds);
  if (walkInsOnly.size === 0) return rows;
  return rows.filter((row) => {
    const id = idOf(row);
    return id === undefined || !walkInsOnly.has(id);
  });
}

const emailCampaignsRouter = router({
  list: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      return db
        .select({
          id: emailCampaigns.id,
          name: emailCampaigns.name,
          subject: emailCampaigns.subject,
          status: emailCampaigns.status,
          scheduledAt: emailCampaigns.scheduledAt,
          sentAt: emailCampaigns.sentAt,
          totalRecipients: emailCampaigns.totalRecipients,
          totalSent: emailCampaigns.totalSent,
          totalOpened: emailCampaigns.totalOpened,
          totalClicked: emailCampaigns.totalClicked,
          audienceFilter: emailCampaigns.audienceFilter,
          createdAt: emailCampaigns.createdAt,
          updatedAt: emailCampaigns.updatedAt,
        })
        .from(emailCampaigns)
        .where(eq(emailCampaigns.tenantId, tenantOf(ctx, input)))
        .orderBy(desc(emailCampaigns.createdAt));
    }),

  get: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return null;
      const [c] = await db
        .select()
        .from(emailCampaigns)
        .where(eq(emailCampaigns.id, input.id))
        .limit(1);
      return c ?? null;
    }),

  create: protectedProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      name: z.string(),
      subject: z.string(),
      previewText: z.string().optional(),
      bodyHtml: z.string(),
      bodyText: z.string().optional(),
      audienceFilter: z.string().optional(), // JSON string
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const [result] = await db.insert(emailCampaigns).values({
        tenantId: tenantOf(ctx, input),
        name: input.name,
        subject: input.subject,
        previewText: input.previewText ?? null,
        bodyHtml: input.bodyHtml,
        bodyText: input.bodyText ?? null,
        audienceFilter: input.audienceFilter ?? null,
        status: "draft",
      });
      return { success: true, id: (result as any).insertId as number };
    }),

  update: protectedProcedure
    .input(z.object({
      id: z.number(),
      name: z.string().optional(),
      subject: z.string().optional(),
      previewText: z.string().optional(),
      bodyHtml: z.string().optional(),
      bodyText: z.string().optional(),
      audienceFilter: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const { id, ...fields } = input;
      const updateData: Record<string, unknown> = {};
      if (fields.name !== undefined) updateData.name = fields.name;
      if (fields.subject !== undefined) updateData.subject = fields.subject;
      if (fields.previewText !== undefined) updateData.previewText = fields.previewText;
      if (fields.bodyHtml !== undefined) updateData.bodyHtml = fields.bodyHtml;
      if (fields.bodyText !== undefined) updateData.bodyText = fields.bodyText;
      if (fields.audienceFilter !== undefined) updateData.audienceFilter = fields.audienceFilter;
      await db.update(emailCampaigns).set(updateData).where(eq(emailCampaigns.id, id));
      return { success: true };
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      // Only allow deleting drafts or cancelled campaigns
      await db.delete(emailCampaignSends).where(eq(emailCampaignSends.campaignId, input.id));
      await db.delete(emailCampaigns).where(eq(emailCampaigns.id, input.id));
      return { success: true };
    }),

  getAudiencePreview: protectedProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      audienceFilter: z.string(), // JSON: { type: "all_active" | "membership_holders" | "inactive_8w" | "inactive_12w" | "all_clients" | "portal_no_card" }
    }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return { count: 0, sampleNames: [] };

      // One reader for every shape (shared/campaignAudienceFilter.ts).
      const filter: { type: string } = { type: audienceTypeForDisplay(input.audienceFilter) };

      // Get unsubscribed emails for this tenant
      const unsubRows = await db
        .select({ email: emailUnsubscribes.email })
        .from(emailUnsubscribes)
        .where(eq(emailUnsubscribes.tenantId, tenantOf(ctx, input)));
      const unsubEmails = new Set(unsubRows.map(r => r.email.toLowerCase()));

      let conditions: ReturnType<typeof and>[] = [
        eq(clients.tenantId, tenantOf(ctx, input)) as any,
      ];

      if (filter.type === "all_active") {
        conditions.push(eq(clients.status, "active") as any);
      } else if (filter.type === "membership_holders") {
        // Will join with memberships below
      } else if (filter.type === "inactive_8w") {
        const cutoff = new Date();
        cutoff.setDate(cutoff.getDate() - 56);
        conditions.push(eq(clients.status, "inactive") as any);
      } else if (filter.type === "inactive_12w") {
        const cutoff = new Date();
        cutoff.setDate(cutoff.getDate() - 84);
        conditions.push(eq(clients.status, "inactive") as any);
      }
      // all_clients: no extra status filter

      /* `id` is selected so this can exclude walk-ins the same way the
         SEND does. Without it the preview counted people the send would
         not reach, which is the drift the helper exists to stop. */
      let rows: Array<{ id: number; firstName: string; lastName: string; email: string | null }>;

      if (filter.type === PORTAL_NO_CARD_AUDIENCE_TYPE) {
        rows = await portalNoCardAudienceRows(db, tenantOf(ctx, input));
      } else if (filter.type === "membership_holders") {
        rows = await db
          .selectDistinct({
            id: clients.id,
            firstName: clients.firstName,
            lastName: clients.lastName,
            email: clients.email,
          })
          .from(clients)
          .innerJoin(memberships, and(eq(memberships.clientId, clients.id), eq(memberships.status, "active")))
          .where(eq(clients.tenantId, tenantOf(ctx, input)));
      } else {
        rows = await db
          .select({
            id: clients.id,
            firstName: clients.firstName,
            lastName: clients.lastName,
            email: clients.email,
          })
          .from(clients)
          .where(and(...conditions));
      }

      // Filter out those without email or who have unsubscribed
      const marketable = await withoutWalkIns(db, tenantOf(ctx, input), rows);
      const eligible = marketable.filter(r => r.email && !unsubEmails.has(r.email.toLowerCase()));
      const sampleNames = eligible.slice(0, 5).map(r => `${r.firstName} ${r.lastName}`);
      return { count: eligible.length, sampleNames };
    }),

  schedule: protectedProcedure
    .input(z.object({
      id: z.number(),
      scheduledAt: z.string(), // ISO date string
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      await db.update(emailCampaigns).set({
        status: "scheduled",
        scheduledAt: new Date(input.scheduledAt),
      }).where(eq(emailCampaigns.id, input.id));
      return { success: true };
    }),

  send: protectedProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      campaignId: z.number(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");

      const [campaign] = await db
        .select()
        .from(emailCampaigns)
        .where(eq(emailCampaigns.id, input.campaignId))
        .limit(1);
      if (!campaign) throw new Error("Campaign not found");
      if (campaign.status === "sent") throw new Error("Campaign already sent");
      // "sending" is a send already under way; pressing Send again would
      // mail the whole audience a second time.
      if (campaign.status === "sending") throw new Error("Campaign is already sending");
      // The portal invitation is recorded here but sent by its own runner:
      // its body is a description with no per-client link.
      if (audienceFilterIs(campaign.audienceFilter, PORTAL_INVITE_AUDIENCE_TYPE)) {
        throw new Error("Portal invitations are sent from the Portal invitation card, not here");
      }

      // Get unsubscribed emails
      const unsubRows = await db
        .select({ email: emailUnsubscribes.email })
        .from(emailUnsubscribes)
        .where(eq(emailUnsubscribes.tenantId, tenantOf(ctx, input)));
      const unsubEmails = new Set(unsubRows.map(r => r.email.toLowerCase()));

      // Determine audience. The live database hands this column back
      // already parsed; JSON.parse of that threw, was swallowed, and the
      // send fell back to every active client. An audience that cannot be
      // read, or is not one this send knows, now stops the send.
      const sendAudience = audienceTypeForSend(campaign.audienceFilter);
      if (!sendAudience.ok) throw new TRPCError({ code: "BAD_REQUEST", message: sendAudience.message });
      const filter: { type: string } = { type: sendAudience.type };

      let audienceRows: Array<{ id: number; firstName: string; lastName: string; email: string | null }>;

      if (filter.type === PORTAL_NO_CARD_AUDIENCE_TYPE) {
        audienceRows = await portalNoCardAudienceRows(db, tenantOf(ctx, input));
      } else if (filter.type === "membership_holders") {
        audienceRows = await db
          .selectDistinct({
            id: clients.id,
            firstName: clients.firstName,
            lastName: clients.lastName,
            email: clients.email,
          })
          .from(clients)
          .innerJoin(memberships, and(eq(memberships.clientId, clients.id), eq(memberships.status, "active")))
          .where(eq(clients.tenantId, tenantOf(ctx, input)));
      } else if (filter.type === "inactive_8w" || filter.type === "inactive_12w") {
        audienceRows = await db
          .select({ id: clients.id, firstName: clients.firstName, lastName: clients.lastName, email: clients.email })
          .from(clients)
          .where(and(eq(clients.tenantId, tenantOf(ctx, input)), eq(clients.status, "inactive")));
      } else if (filter.type === "all_active") {
        audienceRows = await db
          .select({ id: clients.id, firstName: clients.firstName, lastName: clients.lastName, email: clients.email })
          .from(clients)
          .where(and(eq(clients.tenantId, tenantOf(ctx, input)), eq(clients.status, "active")));
      } else {
        // all_clients
        audienceRows = await db
          .select({ id: clients.id, firstName: clients.firstName, lastName: clients.lastName, email: clients.email })
          .from(clients)
          .where(eq(clients.tenantId, tenantOf(ctx, input)));
      }

      // Filter out walk-ins, no-email and unsubscribed
      const marketable = await withoutWalkIns(db, tenantOf(ctx, input), audienceRows);
      const eligible = marketable.filter(r => r.email && !unsubEmails.has(r.email.toLowerCase()));

      // Mark campaign as sending
      await db.update(emailCampaigns).set({
        status: "sending",
        totalRecipients: eligible.length,
      }).where(eq(emailCampaigns.id, input.campaignId));

      // Lazy import email helper
      const { sendEmailWithId } = await import("./email.js");

      let sent = 0;
      // The client clicks this, so it belongs on the client host.
      const unsubscribeBaseUrl = await getSalonClientBaseUrl(tenantOf(ctx, input));

      for (const recipient of eligible) {
        if (!recipient.email) continue;
        // Build unsubscribe token (simple base64 of email+tenantId)
        const unsubToken = Buffer.from(`${tenantOf(ctx, input)}:${recipient.email}`).toString("base64url");
        const unsubLink = `${unsubscribeBaseUrl}/unsubscribe?token=${unsubToken}`;

        // Inject unsubscribe footer into HTML
        const htmlWithUnsub = campaign.bodyHtml.replace(
          "</body>",
          `<div style="margin-top:32px;padding-top:16px;border-top:1px solid #e5e7eb;font-size:12px;color:#9ca3af;text-align:center">
            <a href="${unsubLink}" style="color:#9ca3af">Unsubscribe</a> from these emails.
          </div></body>`
        ) + (campaign.bodyHtml.includes("</body>") ? "" : `<div style="margin-top:32px;padding-top:16px;border-top:1px solid #e5e7eb;font-size:12px;color:#9ca3af;text-align:center"><a href="${unsubLink}" style="color:#9ca3af">Unsubscribe</a></div>`);

        // Insert send record
        const [sendResult] = await db.insert(emailCampaignSends).values({
          campaignId: input.campaignId,
          clientId: recipient.id,
          email: recipient.email,
          status: "pending",
        });
        const sendId = (sendResult as any).insertId as number;

        const result = await sendEmailWithId({
          to: recipient.email,
          subject: campaign.subject,
          html: htmlWithUnsub,
        });

        if (result.ok) {
          sent++;
          // Resend's id, so its opened/clicked events find this row
          // (server/emailEvents.ts).
          await db.update(emailCampaignSends).set({ status: "sent", sentAt: new Date(), resendMessageId: result.id }).where(eq(emailCampaignSends.id, sendId));
        } else {
          await db.update(emailCampaignSends).set({ status: "failed", errorMessage: "Send failed" }).where(eq(emailCampaignSends.id, sendId));
        }
      }

      // Mark campaign as sent
      await db.update(emailCampaigns).set({
        status: "sent",
        sentAt: new Date(),
        totalSent: sent,
      }).where(eq(emailCampaigns.id, input.campaignId));

      await notifyOwner({
        title: `Campaign Sent: ${campaign.name}`,
        content: `Sent to ${sent} of ${eligible.length} recipients.`,
      }).catch(() => {});

      return { success: true, sent, total: eligible.length };
    }),

  getStats: protectedProcedure
    .input(z.object({ campaignId: z.number() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return null;
      const [campaign] = await db
        .select({
          id: emailCampaigns.id,
          name: emailCampaigns.name,
          subject: emailCampaigns.subject,
          status: emailCampaigns.status,
          sentAt: emailCampaigns.sentAt,
          totalRecipients: emailCampaigns.totalRecipients,
          totalSent: emailCampaigns.totalSent,
          totalOpened: emailCampaigns.totalOpened,
          totalClicked: emailCampaigns.totalClicked,
        })
        .from(emailCampaigns)
        // The salon's own campaigns only.
        .where(and(eq(emailCampaigns.id, input.campaignId), eq(emailCampaigns.tenantId, tenantOf(ctx))))
        .limit(1);
      if (!campaign) return null;

      const sends = await db
        .select({
          id: emailCampaignSends.id,
          clientId: emailCampaignSends.clientId,
          status: emailCampaignSends.status,
          email: emailCampaignSends.email,
          sentAt: emailCampaignSends.sentAt,
          openedAt: emailCampaignSends.openedAt,
          clickedAt: emailCampaignSends.clickedAt,
        })
        .from(emailCampaignSends)
        .where(eq(emailCampaignSends.campaignId, input.campaignId))
        .orderBy(desc(emailCampaignSends.sentAt));

      return { campaign, sends };
    }),
});

// ─── SMS Router ──────────────────────────────────────────────────────────────
/**
 * Every dog this client has on the board the same day, with whether a
 * pickup text has already gone out for it.
 *
 * The owner collects the family together, so the text is about the family.
 * Scoped to the Brisbane calendar day of the appointment: the same client
 * may well be back next week, and that booking has nothing to do with this
 * collection.
 */
async function loadPickupSiblings(db: any, appointment: { id: number; tenantId: number; clientId: number; scheduledStart: Date }) {
  const day = brisbaneDay(appointment.scheduledStart);
  const rows = await db
    .select({
      appointmentId: appointments.id,
      petName: pets.name,
      workflowState: appointments.workflowState,
      scheduledStart: appointments.scheduledStart,
      // So a day care dog does not hold a groom's pickup text (25/11/2026).
      serviceType: appointments.serviceType,
    })
    .from(appointments)
    .leftJoin(pets, eq(appointments.petId, pets.id))
    .where(and(
      eq(appointments.tenantId, appointment.tenantId),
      eq(appointments.clientId, appointment.clientId),
      sql`DATE_FORMAT(CONVERT_TZ(\`appointments\`.\`scheduled_start\`, '+00:00', '+10:00'), '%Y-%m-%d') = ${day}`,
    ))
    .orderBy(asc(appointments.scheduledStart), asc(appointments.id));

  const ids = rows.map((r: any) => r.appointmentId);
  const texted = ids.length === 0 ? [] : await db
    .select({ appointmentId: smsLogs.appointmentId })
    .from(smsLogs)
    .where(and(
      eq(smsLogs.type, "ready_pickup"),
      inArray(smsLogs.appointmentId, ids),
      ne(smsLogs.status, "failed"),
    ));
  const textedIds = new Set(texted.map((t: any) => t.appointmentId));
  return rows.map((r: any) => ({ ...r, alreadyTexted: textedIds.has(r.appointmentId) }));
}

const smsRouter = router({
  /**
   * Every number a client can be texted on: their own, then each saved
   * contact.
   *
   * Lauren, 13/11/2026: "I need to send a text message to the alternative
   * number saved. Can we have a drop down box if there is an ALT number?"
   * The Messages composer only ever knew the number the thread was
   * opened with, so reaching a partner or a parent meant leaving the
   * thread and typing the number by hand.
   *
   * protectedProcedure, the same as sms.send beside it: this is the
   * owner/admin Messages screen, not something a restricted groomer opens.
   */
  clientNumbers: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1), clientId: z.number() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");
      const tenantId = tenantOf(ctx, input);
      const [client] = await db.select({ firstName: clients.firstName, lastName: clients.lastName, phone: clients.phone })
        .from(clients)
        .where(and(eq(clients.id, input.clientId), eq(clients.tenantId, tenantId)))
        .limit(1);
      if (!client) return [];
      const contacts = await db.select({ id: clientContacts.id, name: clientContacts.name, phone: clientContacts.phone, relationship: clientContacts.relationship })
        .from(clientContacts)
        .where(and(eq(clientContacts.clientId, input.clientId), eq(clientContacts.tenantId, tenantId)))
        .orderBy(asc(clientContacts.name));
      return textableNumbers(
        { name: `${client.firstName ?? ""} ${client.lastName ?? ""}`.trim(), phone: client.phone },
        contacts,
      );
    }),

  getPickupRecipients: operationalProcedure
    .input(z.object({ appointmentId: z.number() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");
      const [appointment] = await db.select({
        id: appointments.id,
        tenantId: appointments.tenantId,
        clientId: appointments.clientId,
        contactId: appointments.contactId,
        workflowState: appointments.workflowState,
        scheduledStart: appointments.scheduledStart,
        petName: pets.name,
      }).from(appointments)
        .leftJoin(pets, eq(appointments.petId, pets.id))
        .where(eq(appointments.id, input.appointmentId))
        .limit(1);
      if (!appointment) throw new Error("Appointment not found");
      await requireApprovedStaffAppointmentAccess(db, ctx.user, appointment.id);
      if (!canSendPickupMessage(appointment.workflowState)) throw new Error(PICKUP_MESSAGE_TOO_EARLY);
      const [client] = await db.select({ firstName: clients.firstName, lastName: clients.lastName, phone: clients.phone })
        .from(clients)
        .where(and(eq(clients.id, appointment.clientId), eq(clients.tenantId, appointment.tenantId)))
        .limit(1);
      if (!client) throw new Error("Client not found");
      const additionalContacts = await db.select({ id: clientContacts.id, name: clientContacts.name, phone: clientContacts.phone, relationship: clientContacts.relationship })
        .from(clientContacts)
        .where(and(eq(clientContacts.clientId, appointment.clientId), eq(clientContacts.tenantId, appointment.tenantId)))
        .orderBy(asc(clientContacts.name));
      const recipients = [
        ...(client.phone ? [{ id: 0, type: "primary" as const, name: `${client.firstName} ${client.lastName}`.trim(), phone: client.phone, relationship: "Primary contact" }] : []),
        ...additionalContacts.map(contact => ({ id: contact.id, type: "additional" as const, name: contact.name, phone: contact.phone, relationship: contact.relationship ?? "Additional contact" })),
      ];
      // The preview names every dog being collected, so what staff review
      // is what the owner receives.
      const siblings = await loadPickupSiblings(db, appointment);
      const group = pickupPrompt(siblings);
      const petNames = group.petNames.length > 0 ? group.petNames : [appointment.petName ?? "your dog"];
      // Whoever the appointment card says to ring. The picker defaults to
      // this rather than to the owner, so choosing Rochelle on the booking
      // is what actually happens when the dog is ready — otherwise the
      // choice is decoration and somebody still texts the wrong person.
      // 0 is the primary, matching the recipient ids built above.
      const chosenRecipientId = appointment.contactId ?? 0;
      return {
        appointment: { id: appointment.id, petName: appointment.petName ?? "your dog" },
        petNames,
        appointmentIds: group.appointmentIds.length > 0 ? group.appointmentIds : [appointment.id],
        recipients,
        chosenRecipientId: recipients.some((r) => r.id === chosenRecipientId) ? chosenRecipientId : null,
      };
    }),

  sendPickupMessage: operationalProcedure
    .input(z.object({ appointmentId: z.number(), recipientType: z.enum(["primary", "additional"]), contactId: z.number().optional() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");
      const [appointment] = await db.select({
        id: appointments.id,
        tenantId: appointments.tenantId,
        clientId: appointments.clientId,
        workflowState: appointments.workflowState,
        scheduledStart: appointments.scheduledStart,
        petName: pets.name,
      }).from(appointments)
        .leftJoin(pets, eq(appointments.petId, pets.id))
        .where(eq(appointments.id, input.appointmentId))
        .limit(1);
      if (!appointment) throw new Error("Appointment not found");
      await requireApprovedStaffAppointmentAccess(db, ctx.user, appointment.id);
      if (!canSendPickupMessage(appointment.workflowState)) throw new Error(PICKUP_MESSAGE_TOO_EARLY);
      const [client] = await db.select({ firstName: clients.firstName, lastName: clients.lastName, phone: clients.phone })
        .from(clients)
        .where(and(eq(clients.id, appointment.clientId), eq(clients.tenantId, appointment.tenantId)))
        .limit(1);
      if (!client) throw new Error("Client not found");
      let recipient: { name: string; phone: string } | null = null;
      if (input.recipientType === "primary") {
        recipient = client.phone ? { name: `${client.firstName} ${client.lastName}`.trim(), phone: client.phone } : null;
      } else if (input.contactId) {
        const [contact] = await db.select({ name: clientContacts.name, phone: clientContacts.phone })
          .from(clientContacts)
          .where(and(eq(clientContacts.id, input.contactId), eq(clientContacts.clientId, appointment.clientId), eq(clientContacts.tenantId, appointment.tenantId)))
          .limit(1);
        recipient = contact ?? null;
      }
      if (!recipient?.phone) throw new Error("The selected contact does not have a phone number");
      /*
       * One text for the family, and the rule DECIDES whether to send —
       * it does not merely supply names. See pickupSendDecision: the
       * names and ids exist only on the allowed branch, so there is
       * nothing here to fall back to when the answer is no.
       *
       * The dialog is per-dog and always will be; staff press the button
       * on the row in front of them. So the refusal belongs HERE, on the
       * server, not in whichever screen happens to offer it.
       */
      const siblings = await loadPickupSiblings(db, appointment);
      const decision = pickupSendDecision(siblings);
      if (!decision.ok) throw new Error(decision.reason);
      const { petNames, appointmentIds: covered } = decision;

      const body = buildReadyForPickupSms({
        clientFirstName: recipient.name.split(" ")[0] || "there",
        petNames,
        salonName: await loadSalonName(db, appointment.tenantId),
      });
      const result = await sendSms(recipient.phone, body, { tenantId: appointment.tenantId, trigger: "staff" });
      // Logged against EVERY dog the text covers, not just the one whose
      // button was pressed. That record is what stops a second prompt when
      // the sibling is marked ready, and what makes the client's SMS
      // history show the text against both dogs.
      for (const appointmentId of covered) {
        await db.insert(smsLogs).values({ tenantId: appointment.tenantId, clientId: appointment.clientId, appointmentId, toNumber: recipient.phone, body, twilioSid: result.sid, status: result.success ? "sent" : "failed", type: "ready_pickup", direction: "outbound", errorMessage: result.error });
      }
      return { ...result, recipientName: recipient.name, body, petNames, covered };
    }),

  send: protectedProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      clientId: z.number().optional(),
      appointmentId: z.number().optional(),
      toNumber: z.string(),
      body: z.string().min(1).max(1600),
      type: z.enum(["reminder", "confirmation", "ready_pickup", "payment_failed", "custom", "campaign"]).default("custom"),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      const result = await sendSms(input.toNumber, input.body, { tenantId: tenantOf(ctx, input), trigger: "staff" });
      if (db) {
        await db.insert(smsLogs).values({
          tenantId: tenantOf(ctx, input),
          clientId: input.clientId,
          appointmentId: input.appointmentId,
          toNumber: input.toNumber,
          body: input.body,
          twilioSid: result.sid,
          status: result.success ? "sent" : "failed",
          type: input.type,
          direction: "outbound",
          errorMessage: result.error,
        });
      }
      return result;
    }),

  /**
   * Text a client the dates they are booked in for.
   *
   * Lauren, 06/11/2026, after setting a year of bookings for Bronwyn
   * Waegh: "I want to send her a list of all her dates in a sms too if
   * possible." Nobody reads thirteen dates back down the phone, and the
   * client has nothing to put in a calendar.
   *
   * ## Two calls, because a person presses send
   *
   * `upcomingDatesPreview` builds the body and says what it will cost.
   * `sendUpcomingDates` sends it. Separating them is what makes this a
   * composed text rather than an automated one, so it goes with
   * trigger: "staff" and needs no entry in shared/automatedSms.ts.
   *
   * Not because automated sends are forbidden — six types are allowed
   * there since 04/11/2026. This one is not among them because nothing
   * should decide on its own that a client wants a list of dates.
   *
   * ## Dates are formatted here, in the salon's timezone
   *
   * The builder takes already-formatted strings on purpose. Formatting a
   * date means choosing a timezone, and a client reading "Fri 12 Feb"
   * means the salon's Friday — not the server's, and not the browser's.
   */
  upcomingDatesPreview: operationalProcedure
    .input(z.object({ tenantId: z.number().default(1), clientId: z.number() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const built = await buildUpcomingDatesForClient(db, tenantOf(ctx, input), input.clientId);
      return {
        body: built.body,
        phone: built.phone,
        datesShown: built.datesShown,
        datesOmitted: built.datesOmitted,
        cost: calculateSmsCost(built.body),
      };
    }),

  sendUpcomingDates: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      clientId: z.number(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const tenantId = tenantOf(ctx, input);
      const built = await buildUpcomingDatesForClient(db, tenantId, input.clientId);
      if (!built.phone) throw new Error("That client has no mobile number on file");
      /*
       * The body is BUILT, never passed in, and that is what lets this be
       * operationalProcedure.
       *
       * sms.sendToClient — the free-text composer — is protectedProcedure
       * and so refuses restricted staff: a staff member typing their own
       * words to a client is owner surface. This sends a sentence made
       * entirely from the client's own bookings, with nothing a caller
       * can put into it, so the receptionist at the desk can use it
       * without that boundary moving. An optional `body` override was
       * written here first and removed for exactly that reason: it would
       * have been a free-text send path for every groomer.
       *
       * The preview shows this same body, from this same function, so
       * what is on screen is what goes out.
       */
      const body = built.body;

      // trigger: "staff" — a person pressed Send. Not an automated send,
      // so it needs no allow-list entry and no SMS_AUTOMATION_ENABLED.
      const result = await sendSms(built.phone, body, { tenantId, trigger: "staff" });
      /* smsLogs IS the Messages thread staff read, so a row goes in for
         what was actually attempted — including a failure, which is a
         thing somebody has to chase. */
      await db.insert(smsLogs).values({
        tenantId, clientId: input.clientId, toNumber: built.phone, body,
        twilioSid: result.sid, status: result.success ? "sent" : "failed",
        type: "custom", direction: "outbound", errorMessage: result.error,
      });
      return { ...result, body, datesShown: built.datesShown };
    }),

  sendToClient: protectedProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      clientId: z.number(),
      appointmentId: z.number().optional(),
      templateType: z.enum(["reminder", "confirmation", "ready_pickup", "payment_failed", "custom"]),
      customMessage: z.string().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const [client] = await db.select({ firstName: clients.firstName, phone: clients.phone, tenantId: clients.tenantId }).from(clients).where(eq(clients.id, input.clientId)).limit(1);
      if (!client?.phone) throw new Error("Client has no phone number");
      let petName = "your dog";
      if (input.appointmentId) {
        const [appt] = await db.select({ petName: pets.name }).from(appointments).leftJoin(pets, eq(appointments.petId, pets.id)).where(eq(appointments.id, input.appointmentId)).limit(1);
        if (appt?.petName) petName = appt.petName;
      }
      let body = "";
      // The client's own salon, not the caller's default tenant.
      const salonName = await loadSalonName(db, client.tenantId);
      if (input.templateType === "ready_pickup") {
        body = buildReadyForPickupSms({ clientFirstName: client.firstName ?? "there", petNames: [petName], salonName });
      } else if (input.templateType === "custom" && input.customMessage) {
        body = buildCustomSms({ clientFirstName: client.firstName ?? "there", petName, message: input.customMessage });
      } else if (input.templateType === "reminder") {
        body = buildAppointmentReminderSms({ clientFirstName: client.firstName ?? "there", petNames: [petName], date: "your upcoming appointment", time: "", salonName });
      } else {
        body = input.customMessage ?? "";
      }
      const result = await sendSms(client.phone, body, { tenantId: tenantOf(ctx, input), trigger: "staff" });
      await db.insert(smsLogs).values({ tenantId: tenantOf(ctx, input), clientId: input.clientId, appointmentId: input.appointmentId, toNumber: client.phone, body, twilioSid: result.sid, status: result.success ? "sent" : "failed", type: input.templateType, direction: "outbound", errorMessage: result.error });
      return result;
    }),

  /**
   * How many texts actually went out, and what became of them.
   *
   * Andy, 10/11/2026, from the Messages page: 100 sent, 0 delivered,
   * 0 failed. Every one of those three numbers was wrong, and none of
   * them was a delivery problem — 674 of the last 676 outbound rows are
   * `delivered`, so Twilio's callbacks have been working all along.
   *
   * What was wrong:
   *
   * - "Total Sent" was the LENGTH OF THE FETCHED PAGE. The page asks for
   *   100 log rows and counted them, so it has read exactly 100 since
   *   the day the hundredth text was sent, and would have read 100 at a
   *   thousand or at ten. It counted inbound replies as sent, too.
   * - "Delivered" counted `status = 'sent'`, which is the step BEFORE
   *   delivered. Twilio moves a message through it in about a second, so
   *   the tile was counting messages caught mid-flight: 4 in the salon's
   *   entire history, and 0 most of the time.
   * - "Failed" was right by luck — there genuinely was one failure in
   *   the window — but it could only ever see the last hundred rows.
   *
   * Counted here instead, over a stated window, in SQL.
   *
   * DISTINCT on the Twilio SID, because a family booking writes one log
   * row per dog for ONE text. Counting rows made every two-dog send look
   * like two against the salon's bill — 676 rows is 627 texts over the
   * last 30 days. Rows with no SID (a send that never reached Twilio)
   * are counted individually, since each is its own attempt.
   */
  stats: protectedProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      /** The window the tiles name. 30 days is how the salon thinks about SMS volume. */
      days: z.number().int().min(1).max(365).default(30),
    }).optional())
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      const days = input?.days ?? 30;
      const empty = { days, sent: 0, delivered: 0, failed: 0, received: 0 };
      if (!db) return empty;

      /* One text = one Twilio SID. See the note above. No GROUP BY at
         all, so ONLY_FULL_GROUP_BY has nothing to reject — the trap
         CLAUDE.md §6 describes needs a grouped computed expression. */
      const texts = (when: ReturnType<typeof sql>) =>
        sql<number>`COUNT(DISTINCT CASE WHEN ${when} THEN COALESCE(${smsLogs.twilioSid}, CONCAT('row:', ${smsLogs.id})) END)`;
      const outbound = sql`${smsLogs.direction} = 'outbound'`;

      const [row] = await db.select({
        sent: texts(outbound),
        delivered: texts(sql`${outbound} AND ${smsLogs.status} = 'delivered'`),
        failed: texts(sql`${outbound} AND ${smsLogs.status} = 'failed'`),
        received: texts(sql`${smsLogs.direction} = 'inbound'`),
      }).from(smsLogs).where(and(
        eq(smsLogs.tenantId, tenantOf(ctx, input ?? {})),
        gte(smsLogs.sentAt, sql`DATE_SUB(UTC_TIMESTAMP(), INTERVAL ${days} DAY)`),
      ));

      return {
        days,
        sent: Number(row?.sent ?? 0),
        delivered: Number(row?.delivered ?? 0),
        failed: Number(row?.failed ?? 0),
        received: Number(row?.received ?? 0),
      };
    }),

  getLogs: protectedProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      limit: z.number().default(50),
      clientId: z.number().optional(),
      /**
       * Only messages in this state. Andy, 30/11/2026: the Failed tile on
       * Messages opens the failed ones, and filtering the page's latest 100
       * on the client missed any failure older than those 100.
       */
      status: z.enum(["sent", "delivered", "failed", "pending", "received"]).optional(),
    }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      const conditions = [eq(smsLogs.tenantId, tenantOf(ctx, input))];
      if (input.clientId) conditions.push(eq(smsLogs.clientId, input.clientId));
      if (input.status) conditions.push(eq(smsLogs.status, input.status));
      return db.select({
        id: smsLogs.id, toNumber: smsLogs.toNumber, body: smsLogs.body,
        status: smsLogs.status, type: smsLogs.type, direction: smsLogs.direction, replyIntent: smsLogs.replyIntent, processedAt: smsLogs.processedAt, reviewAction: smsLogs.reviewAction, processedByUserId: smsLogs.processedByUserId, sentAt: smsLogs.sentAt,
        twilioSid: smsLogs.twilioSid, errorMessage: smsLogs.errorMessage,
        clientId: smsLogs.clientId, appointmentId: smsLogs.appointmentId,
        clientName: sql`CONCAT(${clients.firstName}, ' ', ${clients.lastName})`,
        appointmentStart: appointments.scheduledStart,
        appointmentStatus: appointments.status,
        petName: pets.name,
        reviewerName: users.name,
      }).from(smsLogs)
        .leftJoin(clients, eq(smsLogs.clientId, clients.id))
        .leftJoin(appointments, eq(smsLogs.appointmentId, appointments.id))
        .leftJoin(pets, eq(appointments.petId, pets.id))
        .leftJoin(users, eq(smsLogs.processedByUserId, users.id))
        .where(and(...conditions)).orderBy(desc(smsLogs.sentAt)).limit(input.limit);
    }),

  /**
   * One contact's WHOLE correspondence — every text, and every call.
   *
   * Andy, 29/10/2026: "add in any previous correspondence (texts phone
   * calls etc) that the client has had with the salon."
   *
   * The thread used to be sliced out of the page's last 100 SMS rows,
   * so a client whose messages had scrolled past that looked as though
   * the salon had never spoken to them. There are 498 messages and 147
   * clients had some outside that window; client 277 has thirteen and
   * was showing none.
   *
   * Matching is by clientId when there is one and by number otherwise,
   * because a number can reach the salon before anybody has made it a
   * client — and the missed-call rows for that number are still part of
   * the conversation when they do.
   */
  getConversation: protectedProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      clientId: z.number().optional(),
      toNumber: z.string().optional(),
      limit: z.number().max(1000).default(400),
    }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return { sms: [], calls: [] };
      if (!input.clientId && !input.toNumber) return { sms: [], calls: [] };
      const tenant = tenantOf(ctx, input);

      /* Last nine digits: Twilio sends +61416207175 and the client record
         holds 0416207175. Same rule as phoneMatchKey. */
      const tail = input.toNumber ? input.toNumber.replace(/\D/g, "").slice(-9) : null;
      const numberMatch = (col: typeof smsLogs.toNumber | typeof missedCalls.fromNumber) =>
        sql`RIGHT(REGEXP_REPLACE(${col}, '[^0-9]', ''), 9) = ${tail}`;

      const smsWhere = input.clientId
        ? (tail ? or(eq(smsLogs.clientId, input.clientId), numberMatch(smsLogs.toNumber)) : eq(smsLogs.clientId, input.clientId))
        : numberMatch(smsLogs.toNumber);
      const callWhere = input.clientId
        ? (tail ? or(eq(missedCalls.clientId, input.clientId), numberMatch(missedCalls.fromNumber)) : eq(missedCalls.clientId, input.clientId))
        : numberMatch(missedCalls.fromNumber);

      const [sms, calls] = await Promise.all([
        db.select({
          id: smsLogs.id, body: smsLogs.body, direction: smsLogs.direction,
          status: smsLogs.status, type: smsLogs.type, sentAt: smsLogs.sentAt,
          toNumber: smsLogs.toNumber,
          /*
           * Without this the thread draws one bubble per ROW, and the
           * pickup text writes a row per dog it covers. Mellissa
           * Luckman's three bubbles on 03/11/2026 were one send —
           * SM2005f0fa3f44bf72df1988919b1d4dc1, all three at the same
           * second — and Andy was told the client had been texted
           * three times.
           *
           * collapseBySend has existed since the two-dog version of
           * this, and was correct. It was simply never given the field
           * it groups by, so every message fell through its "no sid,
           * pass it through" branch. A dedupe starved of its key is
           * indistinguishable from no dedupe at all.
           */
          twilioSid: smsLogs.twilioSid,
        }).from(smsLogs)
          .where(and(eq(smsLogs.tenantId, tenant), smsWhere))
          .orderBy(desc(smsLogs.sentAt)).limit(input.limit),
        db.select({
          id: missedCalls.id, transcriptText: missedCalls.transcriptText,
          recordingUrl: missedCalls.recordingUrl, callerName: missedCalls.callerName,
          receivedAt: missedCalls.receivedAt, fromNumber: missedCalls.fromNumber,
        }).from(missedCalls)
          .where(and(eq(missedCalls.tenantId, tenant), callWhere))
          .orderBy(desc(missedCalls.receivedAt)).limit(input.limit),
      ]);
      return { sms, calls };
    }),

  // Conversation threads: one row per client/number, with their most recent
  // message and how many inbound messages from them are still unread.
  getThreads: protectedProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      /** 50 by default, expanded a page at a time. Bounded so a crafted
       *  request cannot ask the server to group the entire table. */
      limit: z.number().int().min(1).max(500).default(50),
      /**
       * Number, first or last name, dog name, or anything said in a
       * message. Empty searches nothing and the list behaves as before.
       */
      search: z.string().max(100).optional(),
      /**
       * Confirmations (the client's last word is a recognised Y or N) or
       * everything else — shared/messageThreadSection.ts. "all" is the
       * list as it was. Ignored while searching.
       */
      section: z.enum(["all", "messages", "confirmations"]).default("all"),
    }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return { threads: [], total: 0, searching: false, sectionCounts: countThreadsBySection([]) };
      // A search reaches the whole table, not the window below. The list
      // shows 50 threads of 117, and somebody looking for a client who
      // last texted in August was told the conversation did not exist.
      const search = parseMessageSearch(input.search);
      const filters = [eq(smsLogs.tenantId, tenantOf(ctx, input))];
      const searchFilter = messageSearchFilter(search);
      if (searchFilter) filters.push(searchFilter);

      const threadColumns = {
        id: smsLogs.id, toNumber: smsLogs.toNumber, body: smsLogs.body,
        direction: smsLogs.direction, sentAt: smsLogs.sentAt, readAt: smsLogs.readAt,
        replyIntent: smsLogs.replyIntent,
        readByName: sql<string | null>`(SELECT s.name FROM staff s WHERE s.user_id = ${smsLogs.readByUserId} LIMIT 1)`,
        firstReadAt: smsLogs.firstReadAt,
        firstReadByName: sql<string | null>`(SELECT s.name FROM staff s WHERE s.user_id = ${smsLogs.firstReadByUserId} LIMIT 1)`,
        assignedStaffId: smsLogs.assignedStaffId,
        assignedStaffName: sql<string | null>`(SELECT s.name FROM staff s WHERE s.id = ${smsLogs.assignedStaffId} LIMIT 1)`,
        clientId: smsLogs.clientId,
        clientName: sql`CONCAT(${clients.firstName}, ' ', ${clients.lastName})`,
      };
      const windowRows = await db.select(threadColumns).from(smsLogs)
        .leftJoin(clients, eq(smsLogs.clientId, clients.id))
        .where(and(...filters))
        .orderBy(desc(smsLogs.sentAt))
        // Threads are grouped from these rows, so the window has to be
        // wide enough to contain the number of threads being asked for.
        // A flat 1000 was fine at 117 threads and would quietly stop
        // finding them at a few thousand messages.
        .limit(search.active ? 5000 : Math.max(1000, input.limit * 25));
      // Unread texts older than that window are fetched on their own and
      // added at the end, so an unread conversation can never fall out of
      // the list while the sidebar badge goes on counting it (Lauren,
      // 24/11/2026: "showing 3 unread messages but for life i cant find
      // them"). Cheap: there are a handful at any time.
      const windowIds = new Set(windowRows.map((r) => r.id));
      const unreadRows = await db.select(threadColumns).from(smsLogs)
        .leftJoin(clients, eq(smsLogs.clientId, clients.id))
        .where(and(...filters, eq(smsLogs.direction, "inbound" as const), isNull(smsLogs.readAt)))
        .orderBy(desc(smsLogs.sentAt))
        .limit(500);
      const rows = [...windowRows, ...unreadRows.filter((r) => !windowIds.has(r.id))];

      // Group in memory by a stable thread key (clientId if known, else the raw number).
      const threads = new Map<string, {
        threadKey: string; clientId: number | null; clientName: string | null; toNumber: string;
        lastMessage: string; lastDirection: string; lastAt: Date; unreadCount: number;
        /** The newest message's recognised Y/N, which decides its section. */
        lastReplyIntent: string | null;
        // Who opened the most recent inbound message, and when. Null on
        // anything read before read_by_user_id existed — we cannot invent it.
        readByName: string | null; readAt: Date | null;
        /**
         * Assignment is stored per MESSAGE, and this list is per thread, so
         * the two have to be reconciled here.
         *
         * `id` is the newest message — what a fresh assignment is written to.
         * `assignedStaffId` is taken from the newest message that carries
         * one, so a handover stays visible when the client texts again
         * instead of appearing to vanish. Re-assigning then moves it to the
         * newest row. If this ever needs to be properly thread-level it wants
         * its own table rather than more reconciliation here.
         */
        id: number;
        assignedStaffId: number | null; assignedStaffName: string | null;
      }>();
      for (const row of rows) {
        const key = row.clientId ? `client:${row.clientId}` : `number:${row.toNumber}`;
        const unread = row.direction === "inbound" && !row.readAt;
        const existing = threads.get(key);
        if (!existing) {
          threads.set(key, {
            threadKey: key, clientId: row.clientId, clientName: (row.clientName as string) ?? null, toNumber: row.toNumber,
            lastMessage: row.body, lastDirection: row.direction, lastAt: row.sentAt, unreadCount: unread ? 1 : 0,
            lastReplyIntent: row.replyIntent ?? null,
          readByName: (row.readByName as string) ?? null, readAt: row.readAt ?? null,
            id: row.id,
            assignedStaffId: row.assignedStaffId ?? null,
            assignedStaffName: (row.assignedStaffName as string) ?? null,
          });
        } else {
          if (unread) existing.unreadCount += 1;
          // Rows arrive newest first, so the first one holding an assignment
          // is the most recent one.
          if (existing.assignedStaffId === null && row.assignedStaffId != null) {
            existing.assignedStaffId = row.assignedStaffId;
            existing.assignedStaffName = (row.assignedStaffName as string) ?? null;
          }
        }
      }
      // Who read it is for Lauren and Andy. Stripped on the server, not in
      // the UI — hiding it client-side would still ship every groomer the
      // names.
      const canSeeReaders = canAdministerStaff(ctx.user);
      // Unread conversations first, then newest first (shared/messageThreadOrder.ts).
      const everything = orderMessageThreads(Array.from(threads.values()));
      // Counted before filtering, so both section buttons can show theirs.
      const sectionCounts = countThreadsBySection(everything);
      const all = search.active || input.section === "all"
        ? everything
        : everything.filter((t) => threadSection(t) === input.section);
      const page = all.slice(0, input.limit);
      // VIP beside members in the thread list (server/vipMembers.ts).
      const vip = await loadVipMembers(db, tenantOf(ctx, input), { clientIds: page.map((t) => t.clientId) });
      return {
        threads: page.map((t) => ({ ...(canSeeReaders ? t : { ...t, readByName: null }), clientIsVip: t.clientId !== null && t.clientId !== undefined && vip.clients.has(t.clientId) })),
        /**
         * How many there actually are. The list silently showed 50 of
         * 117 and gave no sign it had stopped — which is how a thread
         * comes to look like it does not exist.
         */
        total: all.length,
        searching: search.active,
        sectionCounts,
      };
    }),

  markThreadRead: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1), clientId: z.number().optional(), toNumber: z.string().optional() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");
      if (!input.clientId && !input.toNumber) return { success: true };
      const conditions = [
        eq(smsLogs.tenantId, tenantOf(ctx, input)),
        eq(smsLogs.direction, "inbound" as const),
        isNull(smsLogs.readAt),
      ];
      conditions.push(input.clientId ? eq(smsLogs.clientId, input.clientId) : eq(smsLogs.toNumber, input.toNumber!));
      // Record WHO opened it, not just that someone did. The thread list has
      // always rendered "Read by {name}, {time}" and the query has always
      // selected readByName — but this, the only place a thread is marked
      // read, set readAt alone. readByUserId stayed null, so the name was
      // always missing and every thread fell back to a bare "Read".
      //
      // The voicemail path (markNotificationRead) has recorded the reader
      // from the start. A message opened and not acted on is exactly as
      // attributable as a voicemail.
      await db.update(smsLogs)
        .set({ readAt: new Date(), readByUserId: ctx.user?.id ?? null })
        .where(and(...conditions));
      return { success: true };
    }),

  // Lightweight, frequently-polled preview for the notification bell.
  /**
   * Clear the unread state across every thread at once.
   *
   * Records the reader on each, the same as opening one individually —
   * "Lauren marked everything read at 6pm" is still the useful fact, and
   * leaving readByUserId null here would put a hole in the accountability
   * the single-item path provides.
   */
  /** Star or unstar a conversation. Shared across the salon, not per-user. */
  setThreadStarred: protectedProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      threadKey: z.string().min(1).max(80),
      starred: z.boolean(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      if (input.starred) {
        // Starring twice is not an error; the unique key makes it a no-op.
        await db.insert(messageThreadStars)
          .values({ tenantId: tenantOf(ctx, input), threadKey: input.threadKey, starredByUserId: ctx.user.id })
          .onDuplicateKeyUpdate({ set: { starredByUserId: ctx.user.id } });
      } else {
        await db.delete(messageThreadStars).where(and(
          eq(messageThreadStars.tenantId, tenantOf(ctx, input)),
          eq(messageThreadStars.threadKey, input.threadKey),
        ));
      }
      return { starred: input.starred };
    }),

  /** The starred thread keys, for the list to sort and badge by. */
  getStarredThreads: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [] as string[];
      const rows = await db.select({ threadKey: messageThreadStars.threadKey })
        .from(messageThreadStars)
        .where(eq(messageThreadStars.tenantId, tenantOf(ctx, input)));
      return rows.map((r) => r.threadKey);
    }),

  /**
   * Who a mass text would reach, without sending anything.
   *
   * The sender sees this count and agrees to it; sendMassText then refuses
   * if the number has moved, so nobody is texted who was not in the set the
   * person actually authorised.
   */
  previewMassText: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1), audience: z.any() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return { count: 0, sample: [] as string[], error: "Database unavailable" };
      await requireMassTextPermission(db, ctx.user);
      const validated = validateAudience(input.audience);
      if (!validated.ok) return { count: 0, sample: [] as string[], error: validated.error };

      const rows = await massTextRecipients(db, tenantOf(ctx, input), validated.audience);
      return {
        count: rows.length,
        sample: rows.slice(0, 5).map((r) => `${r.firstName ?? ""} ${r.lastName ?? ""}`.trim() || r.phone),
        description: describeAudience(validated.audience),
        error: null as string | null,
      };
    }),

  /**
   * Text many clients at once.
   *
   * Gated on the mass_text grant, not plain admin: reading the inbox and
   * texting the whole client list are different powers. Lauren and Andy
   * hold it inherently; anyone else needs the box ticked in their staff
   * profile.
   *
   * Every message is logged to sms_logs against its client, so the
   * conversation history shows what they were sent, and a failure to one
   * number does not abandon the rest.
   */
  /**
   * Text many clients at once.
   *
   * Batch-backed, because there is no undo. The browser supplies a
   * requestId; the batch and every intended recipient are written as
   * "pending" BEFORE a single message goes out. A retry — a timeout
   * partway through several hundred sends is the likely case — finds the
   * same batch and resumes, skipping the rows already marked sent. Without
   * this, one timeout texts the entire client list twice.
   */
  sendMassText: protectedProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      requestId: z.string().min(8).max(64),
      audience: z.any(),
      body: z.string().min(1).max(MAX_BODY_LENGTH),
      confirmedCount: z.number().int().min(0),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      requireMassTextEnabled();
      await requireMassTextPermission(db, ctx.user);

      const validated = validateAudience(input.audience);
      if (!validated.ok) throw new TRPCError({ code: "BAD_REQUEST", message: validated.error });

      const body = input.body.trim();

      // Resume an existing batch rather than starting a second one.
      const [existing] = await db.select({ id: massTextBatches.id, body: massTextBatches.body })
        .from(massTextBatches)
        .where(and(
          eq(massTextBatches.tenantId, tenantOf(ctx, input)),
          eq(massTextBatches.requestId, input.requestId),
        ))
        .limit(1);

      let batchId: number;
      if (existing) {
        if (existing.body !== body) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "That send has already started with a different message. Start a new one.",
          });
        }
        batchId = existing.id;
      } else {
        const recipients = await massTextRecipients(db, tenantOf(ctx, input), validated.audience);
        const guard = guardSend({
          body,
          recipientCount: recipients.length,
          confirmedCount: input.confirmedCount,
        });
        if (!guard.ok) throw new TRPCError({ code: "BAD_REQUEST", message: guard.error });

        const [inserted] = await db.insert(massTextBatches).values({
          tenantId: tenantOf(ctx, input),
          requestId: input.requestId,
          body,
          audience: JSON.stringify(validated.audience),
          status: "sending",
          sentByUserId: ctx.user.id,
        }).$returningId();
        batchId = inserted.id;

        // The intended list, on disk, before anything is sent. A crash now
        // still leaves a record of who was meant to receive it.
        for (const r of recipients) {
          await db.insert(massTextRecipientRows).values({
            batchId, clientId: r.clientId, phone: r.phone, status: "pending",
          }).onDuplicateKeyUpdate({ set: { batchId } });
        }
      }

      const pending = await db.select({
        id: massTextRecipientRows.id,
        clientId: massTextRecipientRows.clientId,
        phone: massTextRecipientRows.phone,
      })
        .from(massTextRecipientRows)
        .where(and(eq(massTextRecipientRows.batchId, batchId), eq(massTextRecipientRows.status, "pending")));

      let sent = 0;
      let failed = 0;
      /*
       * `{card_link}` is filled in per recipient — one Stripe Checkout
       * session each, because a setup link belongs to one customer and
       * the same URL sent to 142 people would be one person's session.
       *
       * Minting happens inside the loop, one client at a time, for the
       * same reason the sending does: a client whose link cannot be
       * created fails that ROW and nobody after them is affected. The
       * batch resumes on requestId, so a run that dies half way picks up
       * the rows still pending rather than texting the first half twice.
       */
      const needsCardLink = usesCardLink(body);
      const clientBase = await getSalonClientBaseUrl(tenantOf(ctx, input));
      const needsAgreementLink = usesAgreementLink(body);
      for (const row of pending) {
        let perRecipient = body;
        let renderError: string | null = null;
        if (needsAgreementLink && !needsCardLink) {
          // The agreement link: same rules as the card link below — one
          // per client, made in the loop, and no link means no message.
          if (row.clientId === null) {
            renderError = "No client on this recipient row, so no agreement link could be made";
          } else {
            try {
              const rendered = renderMassTextBody(body, { agreementLink: agreementLinkUrl(clientBase, row.clientId as number) });
              if (rendered.ok) perRecipient = rendered.body;
              else renderError = rendered.error;
            } catch (error) {
              renderError = `Agreement link failed: ${(error as Error).message}`;
            }
          }
        } else if (needsCardLink && row.clientId === null) {
          // Every audience that can carry this token selects FROM clients,
          // so a null id should be unreachable. Refusing the row rather
          // than asserting keeps one odd row from stopping the batch.
          renderError = "No client on this recipient row, so no card link could be made";
        } else if (needsCardLink) {
          try {
            /*
             * The short link, not a Stripe session.
             *
             * Three things change for a campaign this size. It is about
             * 65 characters instead of 500, which took Lauren's message
             * from four SMS segments to two — half the Twilio bill
             * across ten thousand clients. It makes no Stripe call, so
             * the batch is not ten thousand API requests against a rate
             * limit, and it does not leave ten thousand Checkout
             * sessions to expire unused. And it still works next month:
             * a Stripe session dies after 24 hours, which a campaign
             * nobody opens the same day would have discovered the hard
             * way.
             */
            const rendered = renderMassTextBody(body, {
              cardLink: await clientCardLink(row.clientId as number),
              agreementLink: needsAgreementLink ? agreementLinkUrl(clientBase, row.clientId as number) : null,
            });
            if (rendered.ok) perRecipient = rendered.body;
            else renderError = rendered.error;
          } catch (error) {
            renderError = `Card link failed: ${(error as Error).message}`;
          }
        }

        // No link means no message. Sending the sentence without the URL
        // after it would read as a broken text from the salon, and the
        // row would look delivered.
        const result = renderError
          ? { success: false as const, error: renderError, sid: undefined }
          : await sendSms(row.phone, perRecipient, { tenantId: tenantOf(ctx, input), trigger: "staff" });
        if (result.success) sent += 1; else failed += 1;

        await db.update(massTextRecipientRows).set({
          status: result.success ? "sent" : "failed",
          errorMessage: result.error ?? null,
          sentAt: new Date(),
        }).where(eq(massTextRecipientRows.id, row.id));

        // A failure to log must not abandon the people still waiting.
        try {
          await db.insert(smsLogs).values({
            tenantId: tenantOf(ctx, input),
            clientId: row.clientId,
            toNumber: row.phone,
            // What this client actually received, not the template: the
            // Messages thread is the record of what was said to them.
            body: perRecipient,
            twilioSid: result.sid,
            status: result.success ? "sent" : "failed",
            type: "custom",
            direction: "outbound",
            errorMessage: result.error,
          });
        } catch (error) {
          console.error("[MassText] could not log message to", row.phone, error);
        }
      }

      await db.update(massTextBatches).set({
        status: failed > 0 && sent === 0 ? "failed" : "complete",
        completedAt: new Date(),
      }).where(eq(massTextBatches.id, batchId));

      return { batchId, attempted: pending.length, sent, failed, resumed: Boolean(existing) };
    }),

  markAllThreadsRead: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1) }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const now = new Date();
      await db.update(smsLogs)
        .set({ readAt: now, readByUserId: ctx.user.id })
        .where(and(
          eq(smsLogs.tenantId, tenantOf(ctx, input)),
          eq(smsLogs.direction, "inbound"),
          isNull(smsLogs.readAt),
        ));
      await db.update(missedCalls)
        .set({ readAt: now, readByUserId: ctx.user.id })
        .where(and(eq(missedCalls.tenantId, tenantOf(ctx, input)), isNull(missedCalls.readAt)));
      return { marked: true };
    }),

  getUnreadPreview: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1), limit: z.number().default(5) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return { unreadCount: 0, recent: [], confirmations: { unreadCount: 0, recent: [] } };
      /*
       * A bare Y or N goes to the Confirmations tab, everything else the
       * client sends stays under Messages (Andy, 09/12/2026) — the same
       * rule as the Messages page, shared/messageThreadSection.ts.
       */
      const notConfirmation = or(isNull(smsLogs.replyIntent), eq(smsLogs.replyIntent, "unknown"));
      const isConfirmation = inArray(smsLogs.replyIntent, [...CONFIRMATION_REPLY_INTENTS]);
      const previewColumns = {
        id: smsLogs.id, body: smsLogs.body, sentAt: smsLogs.sentAt,
        clientId: smsLogs.clientId, toNumber: smsLogs.toNumber,
        clientName: sql`CONCAT(${clients.firstName}, ' ', ${clients.lastName})`,
        readAt: smsLogs.readAt,
        readByName: sql<string | null>`(SELECT s.name FROM staff s WHERE s.user_id = ${smsLogs.readByUserId} LIMIT 1)`,
      };
      const inbound = and(eq(smsLogs.tenantId, tenantOf(ctx, input)), eq(smsLogs.direction, "inbound"));
      const unread = await db.select(previewColumns).from(smsLogs)
        .leftJoin(clients, eq(smsLogs.clientId, clients.id))
        // Read items stay listed: a notification that vanishes on click is
        // one nobody can be held to. The count below still counts unread.
        .where(and(inbound, notConfirmation))
        .orderBy(desc(smsLogs.sentAt))
        .limit(input.limit);
      const [{ count: messageCount }] = await db.select({ count: sql<number>`count(*)` }).from(smsLogs)
        .where(and(inbound, notConfirmation, isNull(smsLogs.readAt)));
      const confirmationRows = await db.select(previewColumns).from(smsLogs)
        .leftJoin(clients, eq(smsLogs.clientId, clients.id))
        .where(and(inbound, isConfirmation))
        .orderBy(desc(smsLogs.sentAt))
        .limit(input.limit);
      const [{ count: confirmationCount }] = await db.select({ count: sql<number>`count(*)` }).from(smsLogs)
        .where(and(inbound, isConfirmation, isNull(smsLogs.readAt)));

      const unreadCalls = await db.select({
        id: missedCalls.id, transcriptText: missedCalls.transcriptText, receivedAt: missedCalls.receivedAt,
        clientId: missedCalls.clientId, fromNumber: missedCalls.fromNumber,
        callerName: missedCalls.callerName,
        clientName: sql`CONCAT(${clients.firstName}, ' ', ${clients.lastName})`,
        readAt: missedCalls.readAt,
        readByName: sql<string | null>`(SELECT s.name FROM staff s WHERE s.user_id = ${missedCalls.readByUserId} LIMIT 1)`,
      }).from(missedCalls)
        .leftJoin(clients, eq(missedCalls.clientId, clients.id))
        // Unread only, matching the messages query above. Without this the X
        // looked dead: clearMissedCall set read_at correctly, the list
        // refetched, and the call came straight back because nothing filtered
        // it out. The badge counted unread while the list did not, so a
        // dismissed call sat there for good — 55 of the 56 on file were
        // already read. getMissedCalls (the full page) still shows both, on
        // purpose.
        .where(and(eq(missedCalls.tenantId, tenantOf(ctx, input)), isNull(missedCalls.readAt)))
        .orderBy(desc(missedCalls.receivedAt))
        .limit(input.limit);
      const [{ count: callCount }] = await db.select({ count: sql<number>`count(*)` }).from(missedCalls)
        .where(and(eq(missedCalls.tenantId, tenantOf(ctx, input)), isNull(missedCalls.readAt)));

      // Who read a notification is management information: Lauren and Andy
      // only. Filtered here, not in the UI — hiding it client-side would
      // still ship every groomer the names.
      const canSeeReaders = canAdministerStaff(ctx.user);
      const hideReader = <T extends { readByName?: unknown }>(row: T): T =>
        canSeeReaders ? row : { ...row, readByName: null };

      const combined = [
        ...unread.map(m => hideReader({ kind: "message" as const, id: m.id, body: m.body, at: m.sentAt, clientId: m.clientId, toNumber: m.toNumber, clientName: m.clientName, readAt: m.readAt, readByName: m.readByName })),
        ...unreadCalls.map(c => hideReader({ kind: "missed_call" as const, id: c.id, body: c.transcriptText || "(no transcript available)", at: c.receivedAt, clientId: c.clientId, toNumber: c.fromNumber, clientName: c.callerName || c.clientName, readAt: c.readAt, readByName: c.readByName })),
      ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()).slice(0, input.limit);

      return {
        unreadCount: Number(messageCount) + Number(callCount),
        recent: combined,
        confirmations: {
          unreadCount: Number(confirmationCount),
          recent: confirmationRows.map(m => hideReader({ kind: "message" as const, id: m.id, body: m.body, at: m.sentAt, clientId: m.clientId, toNumber: m.toNumber, clientName: m.clientName, readAt: m.readAt, readByName: m.readByName })),
        },
      };
    }),

  /**
   * Record that a staff member opened a notification, and who.
   *
   * read_at alone only said someone had looked. Naming them is the point:
   * a voicemail opened at 9am and never returned is now attributable, which
   * is the whole reason for the column. The item stays in the list.
   *
   * First reader wins — a later opener does not overwrite the name, because
   * the question being answered is "who picked this up?", not "who saw it
   * last".
   */
  markNotificationRead: protectedProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      kind: z.enum(["message", "missed_call"]),
      id: z.number().int().positive(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const now = new Date();

      // COALESCE, not a read-then-write: the first reader is whoever gets
      // there first, and two tabs opening the same voicemail must not race.
      // This is markReadPatch() from shared/messageReadState.ts, in SQL.
      if (input.kind === "missed_call") {
        await db.update(missedCalls)
          .set({
            readAt: now, readByUserId: ctx.user.id,
            firstReadAt: sql`COALESCE(${missedCalls.firstReadAt}, ${now})`,
            firstReadByUserId: sql`COALESCE(${missedCalls.firstReadByUserId}, ${ctx.user.id})`,
          })
          .where(and(
            eq(missedCalls.id, input.id),
            eq(missedCalls.tenantId, tenantOf(ctx, input)),
            isNull(missedCalls.readAt),
          ));
      } else {
        await db.update(smsLogs)
          .set({
            readAt: now, readByUserId: ctx.user.id,
            firstReadAt: sql`COALESCE(${smsLogs.firstReadAt}, ${now})`,
            firstReadByUserId: sql`COALESCE(${smsLogs.firstReadByUserId}, ${ctx.user.id})`,
          })
          .where(and(
            eq(smsLogs.id, input.id),
            eq(smsLogs.tenantId, tenantOf(ctx, input)),
            isNull(smsLogs.readAt),
          ));
      }
      return { marked: true };
    }),

  getMissedCalls: protectedProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      limit: z.number().default(100),
      /**
       * Same box, same rules as conversation search — the term goes
       * through parseMessageSearch, so "0427", "Harvey" and a phrase
       * from a transcript all mean here what they mean there.
       */
      search: z.string().max(100).optional(),
      /** Brisbane date keys, YYYY-MM-DD. Both or neither. */
      from: z.string().optional(),
      to: z.string().optional(),
    }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return { calls: [], total: 0, searching: false };

      const search = parseMessageSearch(input.search);
      const filters = [eq(missedCalls.tenantId, tenantOf(ctx, input))];
      const searchFilter = missedCallSearchFilter(search);
      if (searchFilter) filters.push(searchFilter);

      /**
       * A date range reaches the whole table, like the term does.
       *
       * Brisbane days, not UTC ones: a voicemail at 8am Brisbane is
       * the previous day in UTC, so filtering on the raw column would
       * put the salon's morning calls under yesterday. The range is
       * inclusive at both ends because staff type the day they mean.
       */
      const dateFiltered = Boolean(input.from || input.to);
      if (dateFiltered) {
        const range = brisbaneExplicitRange(input.from ?? "", input.to ?? "");
        filters.push(gte(missedCalls.receivedAt, range.from));
        filters.push(lte(missedCalls.receivedAt, range.to));
      }

      const where = and(...filters);

      // What matched, not what fits in the window. 85 archived calls sit
      // under a limit of 100, so a search that finds 140 must be able to
      // say so rather than looking like it found 100.
      // db.select() hands back the ROWS, not mysql2's [rows, fields]
      // tuple. Destructuring it as a tuple threw "object is not
      // iterable" on every call, and the `as unknown as` cast that was
      // here hid it from the type checker — a cast that silences an
      // error is a cast that silences the next one too.
      const [totalRow] = await db
        .select({ total: sql<number>`COUNT(*)` })
        .from(missedCalls)
        .leftJoin(clients, eq(missedCalls.clientId, clients.id))
        .where(where);

      const rows = await db.select({
        id: missedCalls.id,
        fromNumber: missedCalls.fromNumber,
        clientId: missedCalls.clientId,
        callerName: missedCalls.callerName,
        clientName: sql`CONCAT(${clients.firstName}, ' ', ${clients.lastName})`,
        transcriptText: missedCalls.transcriptText,
        transcriptionStatus: missedCalls.transcriptionStatus,
        recordingUrl: missedCalls.recordingUrl,
        readAt: missedCalls.readAt,
        readByName: sql<string | null>`(SELECT s.name FROM staff s WHERE s.user_id = ${missedCalls.readByUserId} LIMIT 1)`,
        // Survives the row being marked unread, which is the point of it.
        firstReadAt: missedCalls.firstReadAt,
        firstReadByName: sql<string | null>`(SELECT s.name FROM staff s WHERE s.user_id = ${missedCalls.firstReadByUserId} LIMIT 1)`,
        assignedStaffId: missedCalls.assignedStaffId,
        assignedStaffName: sql<string | null>`(SELECT s.name FROM staff s WHERE s.id = ${missedCalls.assignedStaffId} LIMIT 1)`,
        receivedAt: missedCalls.receivedAt,
      }).from(missedCalls)
        .leftJoin(clients, eq(missedCalls.clientId, clients.id))
        .where(where)
        .orderBy(desc(missedCalls.receivedAt))
        .limit(input.limit);

      const clientIds = Array.from(new Set(rows.map(r => r.clientId).filter((id): id is number => id != null)));
      const petRows = clientIds.length
        ? await db.select({ clientId: pets.clientId, name: pets.name }).from(pets).where(inArray(pets.clientId, clientIds))
        : [];
      const petsByClient = new Map<number, string[]>();
      for (const p of petRows) {
        if (!petsByClient.has(p.clientId)) petsByClient.set(p.clientId, []);
        petsByClient.get(p.clientId)!.push(p.name);
      }

      // The caller's own name (a secondary contact like a spouse) takes
      // priority over the household's client name, since that's who was
      // actually on the phone \u2014 but their pets still come from the linked
      // client record either way.
      // Who listened to a voicemail is management information, the same as
      // it is for messages: Lauren and Andy see the name, a groomer does not.
      // Filtered here, not in the page — hiding it client-side would still
      // ship every groomer the names.
      const canSeeReaders = canAdministerStaff(ctx.user);
      return {
        calls: rows.map(r => ({
          ...r,
          clientName: r.callerName || r.clientName,
          petNames: r.clientId ? (petsByClient.get(r.clientId) ?? []) : [],
          readByName: canSeeReaders ? (r.readByName as string | null) : null,
        })),
        total: Number(totalRow?.total ?? 0),
        /** True when the list is narrowed, so the page can say so. */
        searching: search.active || dateFiltered,
      };
    }),

  clearMissedCall: protectedProcedure
    .input(z.object({ id: z.number(), tenantId: z.number().default(1) }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");
      // Who archived it, not just that it was archived. This is the button
      // staff actually use on the Missed Calls list, and it recorded only
      // the time — so 32 of the 34 voicemails marked read carry no reader,
      // and nobody could say who had listened to one.
      const clearedAt = new Date();
      await db.update(missedCalls)
        .set({
          readAt: clearedAt, readByUserId: ctx.user?.id ?? null,
          firstReadAt: sql`COALESCE(${missedCalls.firstReadAt}, ${clearedAt})`,
          firstReadByUserId: sql`COALESCE(${missedCalls.firstReadByUserId}, ${ctx.user?.id ?? null})`,
        })
        .where(and(eq(missedCalls.id, input.id), eq(missedCalls.tenantId, tenantOf(ctx, input))));
      return { success: true };
    }),

  /**
   * Put it back in the queue.
   *
   * Clears only the live flag. `firstReadAt` is deliberately untouched, so
   * "Lauren opened this at 9am and did not ring back" survives being marked
   * unread — which is the whole reason the column exists.
   */
  /**
   * What the OWNER should know about, newest first.
   *
   * Lauren and Andy only, by the same `canAdministerStaff` list the revenue
   * targets use. `protectedProcedure` would not do it: that means "signed in
   * and not a restricted staff account", and six of the eight users here hold
   * users.role = "admin" — four of them groomers who were made admins to get
   * at the salon floor. Who was given a login, and when, is not their
   * business.
   *
   * Scoped by tenant. Pets are read live rather than copied onto the row, so
   * a dog renamed afterwards still reads correctly.
   */
  getSystemNotifications: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1), limit: z.number().default(10) }).optional())
    .query(async ({ input, ctx }) => {
      if (!canAdministerStaff(ctx.user)) throw new TRPCError({ code: "FORBIDDEN", message: SYSTEM_NOTIFICATIONS_DENIED });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const tenantId = tenantOf(ctx, input ?? {});
      const rows = await db.select({
        id: systemNotifications.id,
        kind: systemNotifications.kind,
        clientId: systemNotifications.clientId,
        readAt: systemNotifications.readAt,
        createdAt: systemNotifications.createdAt,
        detail: systemNotifications.detail,
        actorName: sql<string | null>`(SELECT s.name FROM staff s WHERE s.user_id = ${systemNotifications.actorUserId} LIMIT 1)`,
        clientFirstName: clients.firstName,
        clientLastName: clients.lastName,
      })
        .from(systemNotifications)
        .leftJoin(clients, eq(clients.id, systemNotifications.clientId))
        .where(eq(systemNotifications.tenantId, tenantId))
        .orderBy(desc(systemNotifications.createdAt))
        .limit(input?.limit ?? 10);

      const clientIds = rows.map((r) => r.clientId).filter((id): id is number => id !== null);
      const petRows = clientIds.length
        ? await db.select({ clientId: pets.clientId, name: pets.name })
            .from(pets).where(and(inArray(pets.clientId, clientIds), eq(pets.status, "active")))
        : [];
      const petsByClient = new Map<number, string[]>();
      for (const p of petRows) {
        if (!petsByClient.has(p.clientId)) petsByClient.set(p.clientId, []);
        petsByClient.get(p.clientId)!.push(p.name);
      }
      return {
        unreadCount: rows.filter((r) => r.readAt === null).length,
        items: rows.map((r) => ({ ...r, petNames: r.clientId ? (petsByClient.get(r.clientId) ?? []) : [] })),
      };
    }),

  /** Owner-only, same as reading them. Once either of them has seen it, it is seen. */
  markSystemNotificationRead: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1), id: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      if (!canAdministerStaff(ctx.user)) throw new TRPCError({ code: "FORBIDDEN", message: SYSTEM_NOTIFICATIONS_DENIED });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      await db.update(systemNotifications)
        .set({ readAt: new Date(), readByUserId: ctx.user.id })
        .where(and(
          eq(systemNotifications.id, input.id),
          eq(systemNotifications.tenantId, tenantOf(ctx, input)),
          isNull(systemNotifications.readAt),
        ));
      return { marked: true };
    }),

  markNotificationUnread: protectedProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      kind: z.enum(["message", "missed_call"]),
      id: z.number().int().positive(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const patch = markUnreadPatch();
      const table = input.kind === "missed_call" ? missedCalls : smsLogs;
      await db.update(table as never)
        .set(patch as never)
        .where(and(
          eq((table as typeof missedCalls).id, input.id),
          eq((table as typeof missedCalls).tenantId, tenantOf(ctx, input)),
        ) as never);
      return { marked: true };
    }),

  /**
   * Hand a call or a message to someone on the floor.
   *
   * `operationalProcedure`, not `protectedProcedure`: reassigning a voicemail
   * is salon-floor work, and `protectedProcedure` rejects restricted staff
   * outright. Passing `staffId: null` hands it back to nobody.
   */
  assignNotification: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      kind: z.enum(["message", "missed_call"]),
      id: z.number().int().positive(),
      staffId: z.number().int().positive().nullable(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const tenantId = tenantOf(ctx, input);

      if (input.staffId !== null) {
        const [member] = await db.select({ id: staff.id, tenantId: staff.tenantId, isActive: staff.isActive, role: staff.role })
          .from(staff).where(eq(staff.id, input.staffId)).limit(1);
        // Tenant is checked here rather than in the WHERE, so a cross-salon
        // attempt gets a clear refusal instead of silently updating nothing.
        const verdict = canAssignTo(member, tenantId);
        if (!verdict.ok) throw new TRPCError({ code: "BAD_REQUEST", message: verdict.reason });
      }

      const patch = {
        assignedStaffId: input.staffId,
        assignedAt: input.staffId === null ? null : new Date(),
        assignedByUserId: input.staffId === null ? null : ctx.user.id,
      };
      if (input.kind === "missed_call") {
        await db.update(missedCalls).set(patch)
          .where(and(eq(missedCalls.id, input.id), eq(missedCalls.tenantId, tenantId)));
      } else {
        await db.update(smsLogs).set(patch)
          .where(and(eq(smsLogs.id, input.id), eq(smsLogs.tenantId, tenantId)));
      }
      return { assigned: input.staffId };
    }),

  /**
   * What is waiting for the person asking — and nobody else.
   *
   * `operationalProcedure` so a restricted groomer can read their own queue.
   * It takes no staff id: the caller's own `staff` row is resolved from their
   * user, so there is no parameter to tamper with and no way to read somebody
   * else's list. A staff member with no login never calls this at all.
   */
  myAssignments: operationalProcedure
    .input(z.object({ tenantId: z.number().default(1) }).optional())
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const tenantId = tenantOf(ctx, input ?? {});

      const [me] = await db.select({ id: staff.id, name: staff.name })
        .from(staff)
        .where(and(eq(staff.userId, ctx.user.id), eq(staff.tenantId, tenantId)))
        .limit(1);
      // Not an error: plenty of logins are not a staff member at all.
      if (!me) return { staffId: null, calls: [], messages: [], total: 0 };

      const calls = await db.select({
        id: missedCalls.id, fromNumber: missedCalls.fromNumber,
        callerName: missedCalls.callerName, clientId: missedCalls.clientId,
        transcriptText: missedCalls.transcriptText, receivedAt: missedCalls.receivedAt,
        assignedAt: missedCalls.assignedAt, readAt: missedCalls.readAt,
      })
        .from(missedCalls)
        .where(and(
          eq(missedCalls.tenantId, tenantId),
          eq(missedCalls.assignedStaffId, me.id),
          isNull(missedCalls.readAt),
        ))
        .orderBy(desc(missedCalls.assignedAt))
        .limit(20);

      const messages = await db.select({
        id: smsLogs.id, body: smsLogs.body, clientId: smsLogs.clientId,
        toNumber: smsLogs.toNumber, sentAt: smsLogs.sentAt,
        assignedAt: smsLogs.assignedAt, readAt: smsLogs.readAt,
      })
        .from(smsLogs)
        .where(and(
          eq(smsLogs.tenantId, tenantId),
          eq(smsLogs.assignedStaffId, me.id),
          isNull(smsLogs.readAt),
        ))
        .orderBy(desc(smsLogs.assignedAt))
        .limit(20);

      return { staffId: me.id, staffName: me.name, calls, messages, total: calls.length + messages.length };
    }),

  deleteMissedCall: protectedProcedure
    .input(z.object({ id: z.number(), tenantId: z.number().default(1) }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");
      await db.delete(missedCalls)
        .where(and(eq(missedCalls.id, input.id), eq(missedCalls.tenantId, tenantOf(ctx, input))));
      return { success: true };
    }),

  deleteMessage: protectedProcedure
    .input(z.object({ id: z.number(), tenantId: z.number().default(1) }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");
      await db.delete(smsLogs).where(and(eq(smsLogs.id, input.id), eq(smsLogs.tenantId, tenantOf(ctx, input))));
      return { success: true };
    }),

  deleteThread: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1), clientId: z.number().optional(), toNumber: z.string().optional() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");
      if (!input.clientId && !input.toNumber) return { success: true };
      const conditions = [eq(smsLogs.tenantId, tenantOf(ctx, input))];
      conditions.push(input.clientId ? eq(smsLogs.clientId, input.clientId) : eq(smsLogs.toNumber, input.toNumber!));
      await db.delete(smsLogs).where(and(...conditions));
      return { success: true };
    }),

  clearFailed: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1) }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");
      await db.delete(smsLogs).where(and(eq(smsLogs.tenantId, tenantOf(ctx, input)), eq(smsLogs.status, "failed")));
      return { success: true };
    }),


  reviewInboundReply: protectedProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      smsLogId: z.number(),
      action: z.enum(["confirm", "cancel"]),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const [reply] = await db.select({
        id: smsLogs.id,
        appointmentId: smsLogs.appointmentId,
        direction: smsLogs.direction,
        replyIntent: smsLogs.replyIntent,
        processedAt: smsLogs.processedAt,
      }).from(smsLogs).where(and(eq(smsLogs.id, input.smsLogId), eq(smsLogs.tenantId, tenantOf(ctx, input)))).limit(1);

      if (!reply || reply.direction !== "inbound" || !reply.appointmentId) {
        throw new Error("This reply is not linked to an appointment for review");
      }
      if (reply.processedAt) throw new Error("This reply has already been reviewed");
      if (reply.replyIntent !== input.action) throw new Error("Staff action must match the recognised reply intent");

      const [before] = await db.select({ workflowState: appointments.workflowState })
        .from(appointments).where(eq(appointments.id, reply.appointmentId)).limit(1);
      await db.update(appointments)
        .set(input.action === "cancel" ? { status: "cancelled", workflowState: "cancelled" } : { status: "confirmed" })
        .where(eq(appointments.id, reply.appointmentId));
      /*
       * The audit row this path never wrote.
       *
       * workflow_logs is what the Pet Tracker and the timing analytics
       * read, and a dog cancelled from here simply vanished from the
       * board with nothing recording the transition. The automatic N
       * path added 06/11/2026 writes one, and two routes to the same
       * state that record it differently is the drift CLAUDE.md warns
       * about — so this one writes it too.
       */
      if (input.action === "cancel" && before) {
        await db.insert(workflowLogs).values({
          appointmentId: reply.appointmentId,
          fromState: before.workflowState,
          toState: "cancelled" as const,
          changedByStaffId: null,
          notes: "Client replied N; actioned by staff from Messages",
        });
      }
      await db.update(smsLogs).set({
        processedAt: new Date(),
        reviewAction: input.action,
        processedByUserId: ctx.user.id,
      }).where(eq(smsLogs.id, reply.id));
      return { success: true, appointmentId: reply.appointmentId, action: input.action };
    }),
});


/**
 * The staff side of the client-portal chat.
 *
 * Its own inbox rather than threads mixed into Messages: these are a
 * different medium with a different expectation. An SMS is a notification; a
 * portal thread is a conversation the client can scroll back through, and it
 * can be sitting in "awaiting_staff" because the assistant explicitly
 * promised a human would reply.
 *
 * operationalProcedure, not protectedProcedure: answering a client is salon
 * floor work and restricted staff must be able to do it.
 */
const portalChatRouter = router({
  listThreads: operationalProcedure
    .input(z.object({ tenantId: z.number().int().positive().default(1) }).optional())
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const tenantId = tenantOf(ctx, input) ?? 1;
      const threads = await db.select({
        id: portalThreads.id, clientId: portalThreads.clientId, status: portalThreads.status,
        lastMessageAt: portalThreads.lastMessageAt, staffLastReadAt: portalThreads.staffLastReadAt,
        readByName: sql<string | null>`(SELECT s.name FROM staff s WHERE s.user_id = ${portalThreads.staffLastReadByUserId} LIMIT 1)`,
        firstName: clients.firstName, lastName: clients.lastName, phone: clients.phone,
      }).from(portalThreads)
        .innerJoin(clients, eq(portalThreads.clientId, clients.id))
        .where(eq(portalThreads.tenantId, tenantId))
        .orderBy(desc(portalThreads.lastMessageAt))
        .limit(200);

      const out = [];
      for (const t of threads) {
        const msgs = await db.select({ sender: portalMessages.sender, body: portalMessages.body, createdAt: portalMessages.createdAt })
          .from(portalMessages).where(eq(portalMessages.threadId, t.id))
          .orderBy(portalMessages.createdAt).limit(200);
        const last = msgs[msgs.length - 1];
        out.push({
          ...t,
          unread: unreadForStaff(msgs, t.staffLastReadAt),
          preview: last ? last.body.slice(0, 120) : "",
          lastSender: last ? last.sender : null,
        });
      }
      // Who read what is management information, the same as it is on
      // Messages: Lauren and Andy see the name, a groomer does not. Filtered
      // here rather than in the page — hiding it client-side would still
      // ship every groomer the names.
      const canSeeReaders = canAdministerStaff((ctx as any).user);
      return out.map((t) => (canSeeReaders ? t : { ...t, readByName: null }));
    }),

  getThread: operationalProcedure
    .input(z.object({ threadId: z.number().int().positive() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const [thread] = await db.select({
        id: portalThreads.id, clientId: portalThreads.clientId, status: portalThreads.status,
        firstName: clients.firstName, lastName: clients.lastName,
      }).from(portalThreads).innerJoin(clients, eq(portalThreads.clientId, clients.id))
        .where(eq(portalThreads.id, input.threadId)).limit(1);
      if (!thread) throw new TRPCError({ code: "NOT_FOUND", message: "Thread not found" });
      const messages = await db.select({
        id: portalMessages.id, sender: portalMessages.sender, body: portalMessages.body,
        handedOff: portalMessages.handedOff, createdAt: portalMessages.createdAt, staffName: staff.name,
      }).from(portalMessages).leftJoin(staff, eq(portalMessages.staffId, staff.id))
        .where(eq(portalMessages.threadId, thread.id)).orderBy(portalMessages.createdAt).limit(400);
      return { thread, messages };
    }),

  reply: operationalProcedure
    .input(z.object({ threadId: z.number().int().positive(), body: z.string().trim().min(1).max(4000) }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const [thread] = await db.select().from(portalThreads).where(eq(portalThreads.id, input.threadId)).limit(1);
      if (!thread) throw new TRPCError({ code: "NOT_FOUND", message: "Thread not found" });
      const [me] = await db.select({ id: staff.id }).from(staff)
        .where(eq(staff.userId, (ctx as any).user?.id ?? 0)).limit(1);
      await db.insert(portalMessages).values({
        tenantId: thread.tenantId, threadId: thread.id, sender: "staff",
        staffId: me?.id ?? null, body: input.body, handedOff: false,
      });
      const now = new Date();
      await db.update(portalThreads)
        .set({ lastMessageAt: now, status: "open", staffLastReadAt: now, staffLastReadByUserId: (ctx as any).user?.id ?? null })
        .where(eq(portalThreads.id, thread.id));
      return { success: true };
    }),

  markRead: operationalProcedure
    .input(z.object({ threadId: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      await db.update(portalThreads)
        .set({ staffLastReadAt: new Date(), staffLastReadByUserId: ctx.user?.id ?? null })
        .where(eq(portalThreads.id, input.threadId));
      return { success: true };
    }),

  /**
   * Whether a client can read a portal message yet, for the "new message"
   * screen to say so before anyone writes one (ticket 0118).
   *
   * protectedProcedure, with startThread: writing to any client in the book
   * is the front desk's, not a restricted groomer's.
   */
  portalStatusFor: protectedProcedure
    .input(z.object({ clientId: z.number().int().positive() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const tenantId = requireCallerTenant(ctx);
      const [client] = await db.select({ id: clients.id, firstName: clients.firstName, lastName: clients.lastName, portalAccountStatus: clients.portalAccountStatus })
        .from(clients).where(and(eq(clients.id, input.clientId), eq(clients.tenantId, tenantId))).limit(1);
      if (!client) throw new TRPCError({ code: "NOT_FOUND", message: "Client not found" });
      const [thread] = await db.select({ id: portalThreads.id }).from(portalThreads)
        .where(and(eq(portalThreads.tenantId, tenantId), eq(portalThreads.clientId, client.id))).limit(1);
      return {
        clientId: client.id,
        name: [client.firstName, client.lastName].filter(Boolean).join(" "),
        portalActive: client.portalAccountStatus === "active",
        portalAccountStatus: client.portalAccountStatus,
        threadId: thread?.id ?? null,
      };
    }),

  /**
   * Start a portal conversation with any client, or add to the one they
   * already have (Lauren, 01/12/2026: "how do I message her on the portal
   * to save texts? she hasn't messaged us via the portal but its active";
   * Andy: "Create a function to create a new portal message to any client
   * in the system"). One thread per client (the unique index), so this
   * reuses theirs when it exists. Nothing is texted or emailed: the client
   * sees it in their portal.
   */
  startThread: protectedProcedure
    .input(z.object({ clientId: z.number().int().positive(), body: z.string().trim().min(1).max(4000) }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const tenantId = requireCallerTenant(ctx);
      const [client] = await db.select({ id: clients.id }).from(clients)
        .where(and(eq(clients.id, input.clientId), eq(clients.tenantId, tenantId))).limit(1);
      if (!client) throw new TRPCError({ code: "NOT_FOUND", message: "Client not found" });
      const findThread = async () => (await db.select({ id: portalThreads.id }).from(portalThreads)
        .where(and(eq(portalThreads.tenantId, tenantId), eq(portalThreads.clientId, client.id))).limit(1))[0];
      let thread = await findThread();
      if (!thread) {
        try {
          await db.insert(portalThreads).values({ tenantId, clientId: client.id, status: "open" });
        } catch (err) {
          // Two staff starting one at the same moment: the unique index
          // refuses the second, which then uses the first's thread.
          if (!isDuplicateEntryError(err)) throw err;
        }
        thread = await findThread();
      }
      if (!thread) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Could not start the conversation" });
      const [me] = await db.select({ id: staff.id }).from(staff)
        .where(and(eq(staff.userId, (ctx as any).user?.id ?? 0), eq(staff.tenantId, tenantId))).limit(1);
      await db.insert(portalMessages).values({
        tenantId, threadId: thread.id, sender: "staff",
        staffId: me?.id ?? null, body: input.body, handedOff: false,
      });
      const now = new Date();
      await db.update(portalThreads)
        .set({ lastMessageAt: now, status: "open", staffLastReadAt: now, staffLastReadByUserId: (ctx as any).user?.id ?? null })
        .where(eq(portalThreads.id, thread.id));
      return { success: true, threadId: thread.id };
    }),
});

// ─── App Router ───────────────────────────────────────────────────────────────
// ─── Family Groups ────────────────────────────────────────────────────────────
const familyRouter = router({
  getFamily: protectedProcedure
    .input(z.object({ petId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return [];
      const [pet] = await db.select({ familyGroupId: pets.familyGroupId }).from(pets).where(eq(pets.id, input.petId)).limit(1);
      if (!pet?.familyGroupId) return [];
      return db.select({
        id: pets.id, name: pets.name, breed: pets.breed,
        clientId: pets.clientId, alertLevel: pets.alertLevel,
      }).from(pets).where(eq(pets.familyGroupId, pet.familyGroupId));
    }),

  linkPets: operationalProcedure
    .input(z.object({ petIds: z.array(z.number()).min(2), groupName: z.string().optional() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error('DB unavailable');
      const portalStaff = await requireApprovedFamilyLinkStaff(db, ctx.user);
      const uniquePetIds = Array.from(new Set(input.petIds));
      if (uniquePetIds.length < 2) throw new Error("Choose two different dogs to create a family link");
      const existingPets = await db.select({ id: pets.id, tenantId: pets.tenantId, familyGroupId: pets.familyGroupId })
        .from(pets).where(inArray(pets.id, uniquePetIds));
      if (existingPets.length !== uniquePetIds.length) throw new Error("One or more selected dogs are unavailable");
      const tenantIds = Array.from(new Set(existingPets.map(pet => pet.tenantId)));
      if (tenantIds.length !== 1 || (portalStaff && tenantIds[0] !== portalStaff.tenantId)) {
        throw new Error("Family links are limited to dogs in your salon");
      }
      const tenantId = tenantIds[0]!;
      // A merge, not "the first dog's group" (ticket 0146): every family any
      // chosen dog is in comes together, so nobody is left behind.
      const plan = planFamilyLink(existingPets);
      let groupId: number | null = plan.keepGroupId;
      if (!groupId) {
        const [result] = await db.insert(familyGroups).values({ tenantId, name: input.groupName ?? null });
        groupId = (result as any).insertId;
      }
      const resolvedGroupId = Number(groupId);
      if (!Number.isInteger(resolvedGroupId) || resolvedGroupId <= 0) throw new Error("Unable to create the family group");
      await db.update(pets).set({ familyGroupId: resolvedGroupId }).where(inArray(pets.id, uniquePetIds));
      if (plan.absorbGroupIds.length > 0) {
        await db.update(pets).set({ familyGroupId: resolvedGroupId })
          .where(and(eq(pets.tenantId, tenantId), inArray(pets.familyGroupId, plan.absorbGroupIds)));
      }
      const linkedAppointments = await db.select({
        id: appointments.id,
        scheduledStart: appointments.scheduledStart,
        scheduledEnd: appointments.scheduledEnd,
        sessionId: appointments.sessionId,
        status: appointments.status,
        workflowState: appointments.workflowState,
        petFamilyGroupId: pets.familyGroupId,
      }).from(appointments)
        .innerJoin(pets, eq(appointments.petId, pets.id))
        .where(and(eq(pets.familyGroupId, resolvedGroupId), eq(appointments.tenantId, tenantId)));
      const timeAlignments = getFamilySessionTimeAlignments(linkedAppointments);
      for (const alignment of timeAlignments) {
        await db.update(appointments).set({
          scheduledStart: alignment.scheduledStart,
          scheduledEnd: alignment.scheduledEnd,
        }).where(eq(appointments.id, alignment.appointmentId));
      }
      return { groupId: resolvedGroupId, alignedAppointmentIds: timeAlignments.map(alignment => alignment.appointmentId) };
    }),

  unlinkPet: operationalProcedure
    .input(z.object({ petId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error('DB unavailable');
      await requireApprovedStaffPetAccess(db, ctx.user, input.petId);
      const [leaving] = await db.select({ familyGroupId: pets.familyGroupId, tenantId: pets.tenantId }).from(pets).where(eq(pets.id, input.petId)).limit(1);
      await db.update(pets).set({ familyGroupId: null }).where(eq(pets.id, input.petId));
      // A family of one is not a family (ticket 0146).
      if (leaving?.familyGroupId) {
        const remaining = await db.select({ id: pets.id }).from(pets)
          .where(and(eq(pets.familyGroupId, leaving.familyGroupId), eq(pets.tenantId, leaving.tenantId)));
        const stranded = strandedAfterUnlink(remaining);
        if (stranded.length > 0) await db.update(pets).set({ familyGroupId: null }).where(inArray(pets.id, stranded));
      }
      return { success: true };
    }),

  searchPets: operationalProcedure
    .input(z.object({ query: z.string().min(1), excludePetId: z.number().optional() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      const portalStaff = await requireApprovedFamilyLinkStaff(db, ctx.user);
      const q = `%${input.query}%`;
      return db.select({
        id: pets.id, name: pets.name, breed: pets.breed,
        clientId: pets.clientId,
        clientFirstName: clients.firstName, clientLastName: clients.lastName,
        familyGroupId: pets.familyGroupId,
      }).from(pets)
        .leftJoin(clients, eq(pets.clientId, clients.id))
        .where(and(
          portalStaff ? eq(pets.tenantId, portalStaff.tenantId) : sql`1=1`,
          sql`(${pets.name} LIKE ${q} OR CONCAT(${clients.firstName}, ' ', ${clients.lastName}) LIKE ${q})`,
          input.excludePetId ? sql`${pets.id} != ${input.excludePetId}` : sql`1=1`
        ))
        .limit(10);
    }),
});

/**
 * The clients a mass-text audience resolves to.
 *
 * Only clients with a phone number and an active status: texting a lapsed
 * or blocked client is at best wasted credit and at worst unwelcome. The
 * set is de-duplicated by client, so a family with three dogs booked in
 * the range gets one message, not three.
 */
/**
 * May this person mass-text?
 *
 * Shared by the preview and the send so they cannot drift: the preview
 * returns client names and exact counts, which is an enumerable view of
 * the client base, and guarding only the send left that open to every
 * admin — four of whom are groomers.
 */
async function requireMassTextPermission(
  db: NonNullable<Awaited<ReturnType<typeof getDb>>>,
  user: { id: number; email?: string | null },
) {
  if (canAdministerStaff(user)) return;
  const [me] = await db.select({ isAdmin: staff.isAdmin, adminSections: staff.adminSections })
    .from(staff).where(eq(staff.userId, user.id)).limit(1);
  if (!canEditSection(me ?? null, "mass_text")) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "You don't have permission to send a mass text. Ask Lauren or Andy to enable it on your profile.",
    });
  }
}

/**
 * Mass texting is off unless the environment says otherwise.
 *
 * client-messaging-safety exists because a dev machine pointed at the
 * production database can text real clients. A manual send cannot sit
 * behind SMS_AUTOMATION_ENABLED without breaking whenever automation is
 * paused, so this has its own flag, set only on Render.
 */
function requireMassTextEnabled() {
  if (process.env.MASS_TEXT_ENABLED !== "true") {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "Mass texting is switched off in this environment.",
    });
  }
}

async function massTextRecipients(
  db: NonNullable<Awaited<ReturnType<typeof getDb>>>,
  tenantId: number,
  audience: MassTextAudience,
): Promise<{ clientId: number; phone: string; firstName: string | null; lastName: string | null }[]> {
  const base = [
    eq(clients.tenantId, tenantId),
    eq(clients.status, "active"),
    isNotNull(clients.phone),
    ne(clients.phone, ""),
    // A client who replied STOP is excluded from every audience. This is
    // the obligation, not a nicety — and without it their sends come back
    // as unexplained carrier failures anyway.
    isNull(clients.smsOptedOutAt),
  ];

  let rows: { clientId: number; phone: string | null; firstName: string | null; lastName: string | null }[] = [];

  if (audience.kind === "all_active") {
    rows = await db.select({ clientId: clients.id, phone: clients.phone, firstName: clients.firstName, lastName: clients.lastName })
      .from(clients).where(and(...base));
  } else if (audience.kind === "hand_picked") {
    rows = await db.select({ clientId: clients.id, phone: clients.phone, firstName: clients.firstName, lastName: clients.lastName })
      .from(clients).where(and(...base, inArray(clients.id, audience.clientIds)));
  } else if (audience.kind === "members_without_card") {
    /*
     * Members Groomigo still cannot bill, 08/11/2026.
     *
     * `stripe_default_payment_method_id IS NULL` is the whole test: that
     * column is what chargeCardOnFile and the weekly subscription read,
     * so a client without it is one MoeGo is still collecting from.
     *
     * Paused and pending_payment count as members — they are still on a
     * plan and still need a card before the salon can leave MoeGo. Test
     * plans do not, or Andy's own record joins the campaign.
     */
    rows = await db.selectDistinct({ clientId: clients.id, phone: clients.phone, firstName: clients.firstName, lastName: clients.lastName })
      .from(clients)
      .innerJoin(memberships, eq(memberships.clientId, clients.id))
      .where(and(
        ...base,
        isNull(clients.stripeDefaultPaymentMethodId),
        eq(memberships.tenantId, tenantId),
        inArray(memberships.status, ["active", "paused", "pending_payment"]),
        eq(memberships.isTest, false),
      ));
  } else if (audience.kind === "agreement_unsigned") {
    /*
     * Everybody active who has not signed the current version of every
     * sign_once agreement (shared/portalAgreements.ts — the same rule the
     * portal gate uses, so the text and the gate cannot disagree about
     * who still owes a signature). Held clients are left out, as they
     * are from the emailed invitation.
     */
    const docs = await db.select({
      id: agreementDocuments.id, slug: agreementDocuments.slug, title: agreementDocuments.title,
      version: agreementDocuments.version, status: agreementDocuments.status,
      requirement: agreementDocuments.requirement, requiresSignature: agreementDocuments.requiresSignature,
    }).from(agreementDocuments).where(and(eq(agreementDocuments.tenantId, tenantId), eq(agreementDocuments.status, "active")));
    const required = agreementsAwaitingSignature(docs, []);
    if (required.length > 0) {
      const candidates = await db.select({
        clientId: clients.id, phone: clients.phone, firstName: clients.firstName, lastName: clients.lastName,
        email: clients.email, portalLoginEmail: clients.portalLoginEmail,
      }).from(clients).where(and(...base));
      const sigs = await db.select({ clientId: agreementSignatures.clientId, documentId: agreementSignatures.documentId, documentVersion: agreementSignatures.documentVersion })
        .from(agreementSignatures)
        .where(and(eq(agreementSignatures.tenantId, tenantId), inArray(agreementSignatures.documentId, required.map((d) => d.id))));
      const signed = new Set(sigs.map((s) => `${s.clientId}:${s.documentId}:${s.documentVersion}`));
      const held = heldClientIds(tenantId);
      rows = candidates
        .filter((c) => !held.has(c.clientId))
        .filter((c) => required.some((d) => !signed.has(`${c.clientId}:${d.id}:${d.version}`)))
        // The emailed portal invitation reaches anybody with an address.
        .filter((c) => !audience.noEmailOnly || !hasUsableEmail(c))
        .map(({ clientId, phone, firstName, lastName }) => ({ clientId, phone, firstName, lastName }));
    }
  } else if (audience.kind === "membership_tier") {
    rows = await db.selectDistinct({ clientId: clients.id, phone: clients.phone, firstName: clients.firstName, lastName: clients.lastName })
      .from(clients)
      .innerJoin(memberships, eq(memberships.clientId, clients.id))
      .where(and(
        ...base,
        eq(memberships.tenantId, tenantId),
        eq(memberships.status, "active"),
        eq(memberships.tier, audience.tier as any),
        eq(memberships.isTest, false),
      ));
  } else {
    // Dates are Brisbane calendar days; scheduled_start is UTC, so the
    // window runs from the start of `from` to the end of `to` in +10:00.
    const fromUtc = new Date(`${audience.from}T00:00:00+10:00`);
    const toUtc = new Date(`${audience.to}T23:59:59+10:00`);
    rows = await db.selectDistinct({ clientId: clients.id, phone: clients.phone, firstName: clients.firstName, lastName: clients.lastName })
      .from(clients)
      .innerJoin(appointments, eq(appointments.clientId, clients.id))
      .where(and(
        ...base,
        eq(appointments.tenantId, tenantId),
        gte(appointments.scheduledStart, fromUtc),
        lte(appointments.scheduledStart, toUtc),
        notInArray(appointments.status, ["cancelled", "no_show"]),
      ));
  }

  /*
   * Walk-ins are not a marketing audience.
   *
   * Andy, 06/11/2026. Somebody who gave a phone number for a $25 nail
   * clip at the counter did not sign up for the salon's campaigns, and
   * a marketing text is the fastest way to make that number worthless
   * — and to earn a STOP reply, which then excludes them from the
   * messages that actually matter.
   *
   * Applied here, after every audience branch, so a new audience kind
   * cannot be added without it. Derived from the appointments rather
   * than a column, so it undoes itself the moment the person books a
   * real groom: see shared/quickAppointment.ts.
   *
   * A second plain query rather than a NOT EXISTS subquery, because the
   * hermetic suite has no database and a malformed one would ship green
   * and 500 the mass-text preview — which is how nextAvailable and
   * closeSalon both shipped broken on 30/10/2026.
   */
  rows = await withoutWalkIns(db, tenantId, rows);

  // Dedupe by NUMBER, not by client: a couple with two client records and
  // one phone is one person holding one handset, and texting them twice is
  // both annoying and two credits.
  //
  // Mobiles only. A landline counted as a recipient overstates both the
  // reach ("47 people will be texted") and the cost ("uses 47 of your
  // balance"), and the message simply fails at Twilio.
  const byNumber = new Map<string, { clientId: number; phone: string; firstName: string | null; lastName: string | null }>();
  for (const row of rows) {
    const phone = (row.phone ?? "").trim();
    if (!phone) continue;
    const key = normaliseAustralianMobile(phone);
    if (!/^\+614\d{8}$/.test(key)) continue;
    if (!byNumber.has(key)) {
      byNumber.set(key, { clientId: row.clientId, phone, firstName: row.firstName, lastName: row.lastName });
    }
  }
  return Array.from(byNumber.values());
}

// ─── Client portal ────────────────────────────────────────────────────────────
// Client links are manually generated by an administrator. The raw access token
// is returned once to the administrator and only its hash is persisted.
/**
 * The client's bookings for the portal: every upcoming one still going
 * ahead, and the 30 most recent of everything else. See
 * shared/portalAppointmentWindow.ts for why one capped list was wrong.
 */
async function loadPortalAppointments(db: any, access: { clientId: number; tenantId: number }) {
  const select = (extra: any[]) => db.select({
      id: appointments.id,
      scheduledStart: appointments.scheduledStart,
      scheduledEnd: appointments.scheduledEnd,
      serviceType: appointments.serviceType,
      status: appointments.status,
      workflowState: appointments.workflowState,
      petId: appointments.petId,
      petName: pets.name,
      petWeightKg: pets.weightKg,
      staffId: appointments.staffId,
      staffName: staff.name,
    })
      .from(appointments)
      .innerJoin(pets, eq(appointments.petId, pets.id))
      .leftJoin(staff, eq(appointments.staffId, staff.id))
      .where(and(
        ...extra,
        eq(appointments.clientId, access.clientId),
        eq(appointments.tenantId, access.tenantId),
        eq(pets.clientId, access.clientId),
        eq(pets.tenantId, access.tenantId),
      ));
  const now = new Date();
  const [upcoming, recent] = await Promise.all([
    select([
      gte(appointments.scheduledStart, now),
      ne(appointments.status, "cancelled"),
      sql`${appointments.workflowState} NOT IN ('cancelled','no_show')`,
    ]).orderBy(asc(appointments.scheduledStart)).limit(PORTAL_UPCOMING_LIMIT),
    select([]).orderBy(desc(appointments.scheduledStart)).limit(PORTAL_RECENT_LIMIT),
  ]);
  return mergePortalAppointments(upcoming, recent);
}

/**
 * A portal card's extra photos (ticket 0145) as URLs and captions, never keys.
 * A sent card with a share token serves them through the card's own token
 * route, which needs no staff session; an older card with no token falls
 * back to the same staff photo route its before/after URLs already use.
 */
function portalCardWithExtraPhotos<T extends { extraPhotos: string | null; shareToken: string | null }>(card: T) {
  const extraPhotos = parseExtraPhotos(card.extraPhotos).map((photo, index): ClientExtraPhoto => ({
    url: card.shareToken
      ? `/api/card/${card.shareToken}/photo/${extraPhotoCardParam(index)}`
      : `/api/grooming-report-photo?key=${encodeURIComponent(photo.key)}`,
    caption: photo.caption,
  }));
  return { ...card, extraPhotos };
}

async function buildClientPortalPayload(db: any, access: {
  clientId: number;
  tenantId: number;
  clientFirstName: string;
  clientLastName: string;
  clientEmail: string | null;
  clientPhone: string | null;
  clientAddress?: string | null;
  salonName: string;
  salonPhone: string | null;
  salonEmail: string | null;
}, options: { staffPreview?: boolean } = {}) {
  /*
   * The agreement gate, on the server. Until the service agreement is
   * signed the CLIENT gets their name, the salon's and the agreement —
   * nothing else — so the gate is not just a page covering data that is
   * already in the browser. Staff preview still sees everything.
   */
  const pendingAgreements = await loadPendingAgreements(db, access.tenantId, access.clientId);
  if (pendingAgreements.length > 0 && !options.staffPreview) {
    return {
      pendingAgreements,
      salon: { name: access.salonName, phone: access.salonPhone, email: access.salonEmail },
      client: { firstName: access.clientFirstName, lastName: access.clientLastName, email: access.clientEmail, phone: access.clientPhone, address: access.clientAddress ?? null },
      pets: [], appointments: [], memberships: [], groomingCards: [],
      storeCreditBalance: "0.00", invoices: [], payments: [], completedGrooms: 0,
    };
  }

  // Every finished groom, for the member tier banner (01/12/2026). Counted
  // here because the appointment list below stops at the latest 30.
  const [groomCountRow] = await db.select({ n: sql<number>`COUNT(*)` }).from(appointments)
    .where(and(
      eq(appointments.clientId, access.clientId),
      eq(appointments.tenantId, access.tenantId),
      eq(appointments.workflowState, "complete"),
    ));

  const [clientPets, clientAppointments, clientMemberships, clientReports, creditBalanceRow, clientInvoices, clientApptPayments, clientMembershipPayments] = await Promise.all([
    db.select({ id: pets.id, name: pets.name, breed: pets.breed, species: pets.species, status: pets.status })
      .from(pets)
      // A client never sees an archived dog — often it is a duplicate
      // record of a dog they still have (shared/petArchive.ts).
      .where(and(eq(pets.clientId, access.clientId), eq(pets.tenantId, access.tenantId), ne(pets.status, "archived")))
      .orderBy(asc(pets.name)),
    loadPortalAppointments(db, access),
    db.select({ id: memberships.id, petId: memberships.petId, name: memberships.name, tier: memberships.tier, status: memberships.status, nextBillingDate: memberships.nextBillingDate })
      .from(memberships)
      .where(and(eq(memberships.clientId, access.clientId), eq(memberships.tenantId, access.tenantId)))
      .orderBy(asc(memberships.name)),
    db.select({
      id: groomingReports.id,
      petId: groomingReports.petId,
      petName: pets.name,
      appointmentDate: appointments.scheduledStart,
      overallRating: groomingReports.overallRating,
      mood: groomingReports.mood,
      additionalNote: groomingReports.additionalNote,
      beforePhotoUrl: groomingReports.beforePhotoUrl,
      afterPhotoUrl: groomingReports.afterPhotoUrl,
      extraPhotos: groomingReports.extraPhotos,
      recommendedFrequencyWeeks: groomingReports.recommendedFrequencyWeeks,
      // The conditions the groomer recorded. These were already being
      // collected and printed on the emailed card, but the portal never
      // selected them, so a client who logged in saw a photo and a note
      // where the card they were emailed had a full check-over.
      coatCondition: groomingReports.coatCondition,
      skinCondition: groomingReports.skinCondition,
      eyeCondition: groomingReports.eyeCondition,
      earCondition: groomingReports.earCondition,
      nailCondition: groomingReports.nailCondition,
      teethCondition: groomingReports.teethCondition,
      serviceType: appointments.serviceType,
      groomerName: staff.name,
      sentAt: groomingReports.sentAt,
      // Lets the portal link each card to its own page. Null on an older card
      // that was sent before share links existed; the portal falls back to
      // rendering it inline.
      shareToken: groomingReports.shareToken,
    })
      .from(groomingReports)
      .innerJoin(appointments, eq(groomingReports.appointmentId, appointments.id))
      .innerJoin(pets, eq(groomingReports.petId, pets.id))
      .leftJoin(staff, eq(appointments.staffId, staff.id))
      .where(and(
        eq(groomingReports.tenantId, access.tenantId),
        eq(appointments.clientId, access.clientId),
        eq(appointments.tenantId, access.tenantId),
        eq(pets.clientId, access.clientId),
        eq(pets.tenantId, access.tenantId),
        eq(groomingReports.status, "sent"),
      ))
      .orderBy(desc(appointments.scheduledStart))
      .limit(12),
    db.select({ total: sql<string>`COALESCE(SUM(${storeCreditTransactions.amount}), 0)` })
      .from(storeCreditTransactions)
      .where(and(eq(storeCreditTransactions.tenantId, access.tenantId), eq(storeCreditTransactions.clientId, access.clientId))),
    // The client's own billing history. Capped: a long-standing client has
    // dozens, and the portal shows the recent ones with a total beneath.
    db.select({
      id: invoices.id,
      invoiceNumber: invoices.invoiceNumber,
      total: invoices.total,
      status: invoices.status,
      paymentMethod: invoices.paymentMethod,
      paidAt: invoices.paidAt,
      dueAt: invoices.dueAt,
      createdAt: invoices.createdAt,
      appointmentId: invoices.appointmentId,
    })
      .from(invoices)
      .where(and(eq(invoices.tenantId, access.tenantId), eq(invoices.clientId, access.clientId)))
      .orderBy(desc(invoices.createdAt))
      .limit(60),
    db.select({
      id: appointmentPayments.id,
      amount: appointmentPayments.amount,
      method: appointmentPayments.method,
      note: appointmentPayments.note,
      createdAt: appointmentPayments.createdAt,
    })
      .from(appointmentPayments)
      .where(and(eq(appointmentPayments.tenantId, access.tenantId), eq(appointmentPayments.clientId, access.clientId)))
      .orderBy(desc(appointmentPayments.createdAt))
      .limit(60),
    db.select({
      id: membershipPayments.id,
      amount: membershipPayments.amount,
      status: membershipPayments.status,
      paidAt: membershipPayments.paidAt,
    })
      .from(membershipPayments)
      .innerJoin(memberships, eq(membershipPayments.membershipId, memberships.id))
      .where(and(eq(memberships.tenantId, access.tenantId), eq(memberships.clientId, access.clientId)))
      .orderBy(desc(membershipPayments.paidAt))
      .limit(60),
  ]);

  return {
    pendingAgreements,
    salon: { name: access.salonName, phone: access.salonPhone, email: access.salonEmail },
    client: { firstName: access.clientFirstName, lastName: access.clientLastName, email: access.clientEmail, phone: access.clientPhone, address: access.clientAddress ?? null },
    pets: clientPets,
    appointments: clientAppointments,
    memberships: clientMemberships,
    groomingCards: clientReports.map(portalCardWithExtraPhotos),
    storeCreditBalance: creditBalanceRow[0]?.total ?? "0.00",
    completedGrooms: Number(groomCountRow?.n ?? 0),
    invoices: await withPortalPayability(db, access.tenantId, clientInvoices, access.clientId),
    payments: buildPaymentTimeline({
      invoices: clientInvoices,
      appointmentPayments: clientApptPayments,
      membershipPayments: clientMembershipPayments,
    }),
  };
}

// Resolves which client is making a portal request, whether they're using a
// temporary token link or a full logged-in account. Both paths are supported
// everywhere a client can act on their own data (e.g. reschedule/cancel).
/**
 * What a portal bill still owes, in cents, or null when it cannot be paid
 * online (shared/portalInvoicePay.ts). Bills on dogs use the same figure
 * the Stripe webhook pays off; a bill with no booking behind it — a
 * counter sale billed later — is its total, as the invoice email sizes it.
 */
async function portalInvoiceOwedCents(
  db: any, tenantId: number,
  invoice: { id: number; invoiceNumber: string | null; status: string | null; total: string | null; appointmentId: number | null },
  todaysAppointmentIds: ReadonlySet<number> = new Set(),
): Promise<number | null> {
  const status = String(invoice.status ?? "").toLowerCase();
  if (status === "paid" || status === "cancelled" || isMoegoInvoice(invoice.invoiceNumber)) return null;
  // Today's groom is paid through the "today's appointment" card, which
  // covers every dog on the visit. Offering its bill here as well would
  // put two Pay buttons on one groom.
  if (invoice.appointmentId && todaysAppointmentIds.has(invoice.appointmentId)) return null;
  if (invoice.appointmentId) {
    const [appt] = await db.select({ moego: appointments.moegoAppointmentId })
      .from(appointments).where(and(eq(appointments.id, invoice.appointmentId), eq(appointments.tenantId, tenantId))).limit(1);
    if (isMoegoInvoice(invoice.invoiceNumber, appt?.moego)) return null;
  }
  /*
   * A late-cancellation fee (LC-, ticket 0109) owes its own total. The
   * bookings behind it are cancelled, and a cancelled booking bills
   * nothing, so working it out from them would always read $0 and the
   * client could never pay it. Paid by card, it is already marked paid.
   */
  if (String(invoice.invoiceNumber ?? "").startsWith("LC-")) {
    const lcCents = Math.round(Number(invoice.total ?? 0) * 100);
    return lcCents > 0 ? lcCents : null;
  }
  const owed = await outstandingForInvoice(db, tenantId, invoice.id);
  const cents = owed === null ? Math.round(Number(invoice.total ?? 0) * 100) : Math.round(owed * 100);
  return portalInvoicePayable({ status: invoice.status, invoiceNumber: invoice.invoiceNumber, fromMoego: false, owedCents: cents })
    ? cents : null;
}

/** Adds amountOwing (dollars) and payable to each portal invoice. */
async function withPortalPayability<T extends { id: number; invoiceNumber: string | null; status: string | null; total: string | null; appointmentId: number | null }>(
  db: any, tenantId: number, rows: T[],
  clientId: number,
): Promise<Array<T & { amountOwing: number | null; payable: boolean }>> {
  const out: Array<T & { amountOwing: number | null; payable: boolean }> = [];
  const today = new Set((await loadTodaysBill(db, tenantId, clientId)).appointmentIds);
  for (const row of rows) {
    const cents = await portalInvoiceOwedCents(db, tenantId, row, today);
    out.push({ ...row, amountOwing: cents === null ? null : cents / 100, payable: cents !== null });
  }
  return out;
}

async function resolvePortalClient(db: any, input: { token?: string }, req: any) {
  // The rule itself lives in server/portalClientIdentity.ts, shared with the
  // portal's dog photo route (ticket 0120).
  const result = await identifyPortalClient(db, input.token, req);
  if (!result.ok) {
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: result.reason === "link" ? "This client portal link is invalid or has expired." : "Please sign in to your client portal",
    });
  }
  return result.identity;
}

/**
 * The signed-in portal client, or UNAUTHORIZED.
 *
 * The guard getMyPortal and updateMyProfile each spell out inline: a
 * session cookie, an ACTIVE portal account, and a sessionVersion that
 * still matches, so a revoked or signed-out-everywhere client is refused.
 * The ids it returns come from the session and the row it found, never
 * from the request.
 */
async function requireSignedInPortalClient(req: Parameters<typeof readClientPortalSession>[0]) {
  const session = await readClientPortalSession(req);
  if (!session) throw new TRPCError({ code: "UNAUTHORIZED", message: "Please sign in to your client portal" });
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
  const [client] = await db.select({ id: clients.id, tenantId: clients.tenantId })
    .from(clients)
    .where(and(
      eq(clients.id, session.clientId),
      eq(clients.tenantId, session.tenantId),
      eq(clients.portalAccountStatus, "active"),
      eq(clients.portalSessionVersion, session.sessionVersion),
    ))
    .limit(1);
  if (!client) throw new TRPCError({ code: "UNAUTHORIZED", message: "Please sign in to your client portal" });
  return { db, clientId: client.id, tenantId: client.tenantId };
}

/**
 * Every salon's portal account for one login email, in salon order.
 *
 * The email is unique only within a salon, and every salon's clients sign
 * in on the same page — see shared/portalSignInSalon.ts. Asked as
 * `tenant_id IN (every salon) AND portal_login_email = ?` rather than by
 * email alone, so it is answered from uq_clients_tenant_portal_login_email
 * instead of reading the whole clients table on every sign-in.
 */
async function portalAccountsForEmail(db: any, loginEmail: string) {
  const salonIds: number[] = (await db.select({ id: tenants.id }).from(tenants)).map((row: { id: number }) => row.id);
  if (salonIds.length === 0) return [];
  const rows: Array<{
    id: number; tenantId: number; firstName: string; lastName: string; email: string | null;
    portalLoginEmail: string | null; portalPasswordHash: string | null; portalAccountStatus: string;
    portalSessionVersion: number; portalLastSignedInAt: Date | null;
  }> = await db.select({
    id: clients.id,
    tenantId: clients.tenantId,
    firstName: clients.firstName,
    lastName: clients.lastName,
    email: clients.email,
    portalLoginEmail: clients.portalLoginEmail,
    portalPasswordHash: clients.portalPasswordHash,
    portalAccountStatus: clients.portalAccountStatus,
    portalSessionVersion: clients.portalSessionVersion,
    portalLastSignedInAt: clients.portalLastSignedInAt,
  }).from(clients).where(and(inArray(clients.tenantId, salonIds), eq(clients.portalLoginEmail, loginEmail)));
  return inSalonOrder(rows);
}

/**
 * Everything the portal's booking screen needs for one client, worked out
 * on the server: which dogs, on what terms (shared/portalSelfBooking.ts),
 * the services with their catalogue estimates, the extras a client may
 * pick, and the groomers taking online bookings.
 */
async function loadPortalBookingOptions(db: any, tenantId: number, clientId: number) {
  const [tenant] = await db.select({ enabled: tenants.onlineBookingEnabled }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
  const enabled = Boolean(Number(tenant?.enabled));
  const petRows: Array<{ id: number; name: string; weightKg: string | null; weight: string | null; sizeBand: DogSizeBand | null }> = await db.select({
    id: pets.id, name: pets.name, weightKg: pets.weightKg, weight: pets.weight, sizeBand: pets.sizeBand,
  }).from(pets).where(and(eq(pets.tenantId, tenantId), eq(pets.clientId, clientId), eq(pets.status, "active"))).orderBy(asc(pets.name));
  const petIds = petRows.map((p) => p.id);

  // Which dogs a usable plan covers, from the same rule every booking path uses.
  const coverage = petIds.length
    ? await getAppointmentMembershipCoverage(db, tenantId, clientId, petIds, "classic_groom")
    : { membershipByPetId: {} as Record<number, { serviceType: string; tier: string }> };
  // And which are on a plan at all, usable or not, so a paused plan's dog
  // is sent to the salon rather than offered a paid booking.
  const livePlans: Array<{ id: number; petId: number | null }> = await db.select({ id: memberships.id, petId: memberships.petId }).from(memberships).where(and(
    eq(memberships.tenantId, tenantId), eq(memberships.clientId, clientId),
    inArray(memberships.status, ["active", "paused", "pending_payment"]),
  ));
  const onAnyPlan = new Set<number>(livePlans.map((m) => m.petId).filter((id): id is number => typeof id === "number"));
  if (livePlans.length) {
    const listed: Array<{ petId: number }> = await db.select({ petId: membershipPets.petId }).from(membershipPets).where(and(
      eq(membershipPets.tenantId, tenantId), inArray(membershipPets.membershipId, livePlans.map((m) => m.id)),
    ));
    for (const row of listed) onAnyPlan.add(row.petId);
  }

  /*
   * Each dog's own active membership tier, so a member is quoted their rate
   * rather than the New Client one (ticket 0111). The same per-dog rule the
   * staff booking form uses (bookingPricing.forPets): "Only actual members
   * get Bronze, everyone else pays Casual" (Andy, 13/10/2026).
   */
  const tierRows: Array<{ petId: number | null; tier: string }> = petIds.length
    ? await db.select({ petId: memberships.petId, tier: memberships.tier }).from(memberships).where(and(
      eq(memberships.tenantId, tenantId), inArray(memberships.petId, petIds), eq(memberships.status, "active"),
    ))
    : [];
  const tierByPet = new Map<number, string>();
  for (const r of tierRows) if (r.petId !== null) tierByPet.set(r.petId, r.tier);

  const dogs = petRows.map((p) => {
    const plan = (coverage.membershipByPetId as Record<number, { serviceType: string; tier: string } | undefined>)[p.id];
    const planState: PlanState = plan ? "covered" : onAnyPlan.has(p.id) ? "on_plan_not_usable" : "none";
    const weight = Number(p.weightKg ?? p.weight);
    return {
      id: p.id,
      name: p.name,
      weightKg: Number.isFinite(weight) && weight > 0 ? weight : null,
      sizeBand: p.sizeBand ?? null,
      planState,
      memberService: plan ? memberServiceFor(plan.serviceType) : null,
      /* A covered dog takes the tier of the plan that covers it, which for
         a family plan's second dog is a plan filed under its sibling
         (membership_pets). Read from memberships.pet_id alone, that dog
         had no tier and a Platinum family paid for its extras (ticket
         0128 review). */
      membershipTier: plan?.tier ?? tierByPet.get(p.id) ?? null,
    };
  });

  // Estimates from the salon's own catalogue, per dog and service; null
  // when the catalogue has no figure, and the screen then shows none. A
  // regular non-member is quoted what that dog last paid for the service
  // (Andy, 01/12/2026, shared/regularLastPrice.ts).
  const lastPrices = await loadLastPrices(db, tenantId, dogs.map((d) => d.id));
  const services = await Promise.all(dogs.map(async (dog) => ({
    petId: dog.id,
    // A dog with neither a weight nor a size cannot be priced or checked
    // for large-dog capacity, so it is offered nothing and told to call.
    services: dog.weightKg === null && !dog.sizeBand ? [] : await Promise.all(
      (dog.planState === "covered" ? [dog.memberService!] : [...PORTAL_BOOKING_SERVICES]).map(async (serviceType) => ({
        serviceType,
        label: PORTAL_BOOKING_SERVICE_LABELS[serviceType],
        minutes: ONLINE_SERVICE_MINUTES[serviceType] ?? 60,
        price: dog.planState === "covered" ? "0.00" : quoteWithLastPrice({
          membershipTier: dog.membershipTier,
          lastPrice: lastPrices.get(dog.id)?.[serviceType] ?? null,
          listPrice: await onlineBookingPriceFor({ tenantId, serviceType, weightKg: dog.weightKg ?? undefined, sizeBand: dog.sizeBand, membershipTier: dog.membershipTier }),
        }),
      })),
    ),
  })));

  const addOnRows: Array<{ id: number; name: string; description: string | null; priceAud: string | null; priceMode: string | null; isActive: boolean | number | null }> = await db.select({
    id: pricingServices.id, name: pricingServices.name, description: pricingServices.description,
    priceAud: pricingServices.priceAud, priceMode: pricingServices.priceMode, isActive: pricingServices.isActive,
  }).from(pricingServices).where(and(eq(pricingServices.tenantId, tenantId), eq(pricingServices.catalogueType, "add_on"), eq(pricingServices.isActive, true)))
    .orderBy(asc(pricingServices.sortOrder), asc(pricingServices.name));
  const addOns = addOnRows.filter(isClientPickableAddOn).map((a) => ({ id: a.id, name: a.name, description: a.description, price: Number(a.priceAud).toFixed(2) }));

  const groomers: Array<{ id: number; name: string }> = await db.select({ id: staff.id, name: staff.name }).from(staff)
    .where(and(eq(staff.tenantId, tenantId), eq(staff.isActive, true), eq(staff.onlineBookable, true))).orderBy(asc(staff.name));

  return { enabled, pets: dogs, services, addOns, groomers, bufferMinutes: CLIENT_BOOKING_BUFFER_MINUTES };
}

const clientPortalRouter = router({
  getAccessStatus: adminProcedure
    .input(z.object({ clientId: z.number().int().positive() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const [client] = await db.select({ id: clients.id, tenantId: clients.tenantId })
        .from(clients).where(eq(clients.id, input.clientId)).limit(1);
      if (!client || client.tenantId !== 1) throw new TRPCError({ code: "NOT_FOUND", message: "Client not found" });

      const [access] = await db.select({
        id: clientPortalAccess.id,
        status: clientPortalAccess.status,
        expiresAt: clientPortalAccess.expiresAt,
        lastAccessedAt: clientPortalAccess.lastAccessedAt,
        createdAt: clientPortalAccess.createdAt,
      })
        .from(clientPortalAccess)
        .where(and(eq(clientPortalAccess.clientId, client.id), eq(clientPortalAccess.tenantId, client.tenantId)))
        .orderBy(desc(clientPortalAccess.createdAt))
        .limit(1);
      if (!access) return null;
      if (access.status === "active" && isClientPortalLinkExpired(access.expiresAt)) {
        await db.update(clientPortalAccess).set({ status: "expired" }).where(eq(clientPortalAccess.id, access.id));
        return { ...access, status: "expired" as const };
      }
      return access;
    }),

  getAccountStatus: adminProcedure
    .input(z.object({ clientId: z.number().int().positive() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const [client] = await db.select({
        id: clients.id,
        tenantId: clients.tenantId,
        email: clients.email,
        portalLoginEmail: clients.portalLoginEmail,
        portalAccountStatus: clients.portalAccountStatus,
        portalSetupExpiresAt: clients.portalSetupExpiresAt,
        portalLastSignedInAt: clients.portalLastSignedInAt,
        portalSessionVersion: clients.portalSessionVersion,
        hasPortalPassword: sql<boolean>`CASE WHEN ${clients.portalPasswordHash} IS NULL THEN false ELSE true END`,
      })
        .from(clients)
        .where(eq(clients.id, input.clientId))
        .limit(1);
      if (!client || client.tenantId !== 1) throw new TRPCError({ code: "NOT_FOUND", message: "Client not found" });
      const setupExpired = client.portalAccountStatus === "setup_pending" && client.portalSetupExpiresAt !== null && client.portalSetupExpiresAt.getTime() <= Date.now();
      return { ...client, setupExpired };
    }),

  revokeAccess: adminProcedure
    .input(z.object({ clientId: z.number().int().positive() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const [client] = await db.select({ id: clients.id, tenantId: clients.tenantId })
        .from(clients).where(eq(clients.id, input.clientId)).limit(1);
      if (!client || client.tenantId !== 1) throw new TRPCError({ code: "NOT_FOUND", message: "Client not found" });
      const result = await db.update(clientPortalAccess).set({ status: "revoked" }).where(and(
        eq(clientPortalAccess.clientId, client.id),
        eq(clientPortalAccess.tenantId, client.tenantId),
        eq(clientPortalAccess.status, "active"),
      ));
      // result[0].affectedRows, not result.affectedRows. drizzle's mysql2
      // driver hands back the raw [rows, fields] pair, so reading the count
      // off the array itself is always undefined — which read as 0 and made
      // a successful revoke report that it had revoked nothing.
      return { revoked: Number((result as any)?.[0]?.affectedRows ?? 0) > 0 };
    }),

  revokeAccount: adminProcedure
    .input(z.object({ clientId: z.number().int().positive() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const [client] = await db.select({ id: clients.id, tenantId: clients.tenantId })
        .from(clients)
        .where(eq(clients.id, input.clientId))
        .limit(1);
      if (!client || client.tenantId !== 1) throw new TRPCError({ code: "NOT_FOUND", message: "Client not found" });
      await db.update(clients).set({
        portalAccountStatus: "revoked",
        portalPasswordHash: null,
        portalSetupTokenHash: null,
        portalSetupExpiresAt: null,
        portalSessionVersion: sql`${clients.portalSessionVersion} + 1`,
        updatedAt: new Date(),
      }).where(eq(clients.id, client.id));
      return { revoked: true } as const;
    }),

  issueAccessLink: adminProcedure
    .input(z.object({ clientId: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });

      const [client] = await db.select({ id: clients.id, tenantId: clients.tenantId })
        .from(clients).where(eq(clients.id, input.clientId)).limit(1);
      if (!client || client.tenantId !== 1) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Client not found" });
      }

      const access = createClientPortalToken();
      await db.transaction(async (tx) => {
        await tx.update(clientPortalAccess)
          .set({ status: "revoked" })
          .where(and(
            eq(clientPortalAccess.clientId, client.id),
            eq(clientPortalAccess.tenantId, client.tenantId),
            eq(clientPortalAccess.status, "active"),
          ));
        await tx.insert(clientPortalAccess).values({
          tenantId: client.tenantId,
          clientId: client.id,
          tokenHash: access.tokenHash,
          status: "active",
          expiresAt: access.expiresAt,
          issuedByUserId: ctx.user.id,
        });
      });

      // Whatever host this admin happens to be signed in on is not where the
      // client should be sent. A link minted from an onrender.com URL, a
      // preview deploy or a bare IP still works for whoever made it and is
      // wrong in the customer's inbox — and it is the client, not the sender,
      // who has to open it. CLAUDE.md section 8: client-facing links come
      // from appUrl.ts, which also logs loudly when VITE_APP_URL is unset.
      // getPortalBaseUrl, not getAppBaseUrl. This is a CLIENT portal link
      // and the comment above says so — but it was built from the staff
      // base while the setup link a hundred lines below already used the
      // portal one. Two portal links, two different hosts, and the moment
      // VITE_PORTAL_URL is set they diverge for real.
      const baseUrl = await getSalonClientBaseUrl(client.tenantId);
      return {
        portalUrl: `${baseUrl}/portal/${access.token}`,
        expiresAt: access.expiresAt,
        manualShareOnly: true as const,
      };
    }),

  /**
   * Sends the client their portal link again, changing nothing.
   *
   * The two existing buttons are both destructive and that is why this exists:
   * issueAccessLink revokes the live link before minting a new one, and
   * issueAccountSetupLink nulls portalPasswordHash and bumps
   * portalSessionVersion — it forces a password reset and signs them out
   * everywhere. Neither is what you want when someone simply says "I can't
   * find the email".
   *
   * What it does depends on what the client has, because the raw token is
   * only ever stored as a hash: a link genuinely cannot be reconstructed and
   * re-sent.
   *
   *  - Portal account   -> email the sign-in page. Their own password still
   *                        works and nothing is touched at all.
   *  - Link-only client -> mint an ADDITIONAL token and leave every existing
   *                        one active. A link the client already bookmarked
   *                        keeps working, which is the whole point; they
   *                        expire on their own.
   */
  resendPortalLink: adminProcedure
    .input(z.object({ clientId: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });

      const [client] = await db.select({
        id: clients.id,
        tenantId: clients.tenantId,
        firstName: clients.firstName,
        email: clients.email,
        portalLoginEmail: clients.portalLoginEmail,
        portalAccountStatus: clients.portalAccountStatus,
      })
        .from(clients).where(eq(clients.id, input.clientId)).limit(1);
      if (!client || client.tenantId !== 1) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Client not found" });
      }

      // Only ever to the address already on file — a resend must not become a
      // way to post the portal to a new recipient.
      const recipient = (client.portalLoginEmail ?? client.email ?? "").trim();
      if (!recipient) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "This client has no email address on file" });
      }

      // The CLIENT's host, not the staff one — see getPortalBaseUrl.
      const baseUrl = await getSalonClientBaseUrl(client.tenantId);
      const greeting = client.firstName ? `Hi ${client.firstName},` : "Hi,";
      let portalUrl: string;
      let mode: "account" | "link";

      if (client.portalAccountStatus === "active") {
        portalUrl = `${baseUrl}/portal/login`;
        mode = "account";
      } else {
        // No revoke, deliberately: see the note above.
        const access = createClientPortalToken();
        await db.insert(clientPortalAccess).values({
          tenantId: client.tenantId,
          clientId: client.id,
          tokenHash: access.tokenHash,
          status: "active",
          expiresAt: access.expiresAt,
          issuedByUserId: ctx.user.id,
        });
        portalUrl = `${baseUrl}/portal/${access.token}`;
        mode = "link";
      }

      const { sendEmail } = await import("./email");
      const portalSalon = await loadSalonName(db, client.tenantId);
      const sent = await sendEmail({
        to: recipient,
        subject: portalSalon ? `Your ${portalSalon} client portal` : "Your client portal",
        html: `
        <div style="font-family:-apple-system,Segoe UI,Arial,sans-serif;max-width:560px;margin:0 auto;padding:28px 24px;background:#faf8ff;border-radius:16px">
          ${portalSalon ? `<p style="font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#6b7280;margin:0">${escapeHtml(portalSalon)}</p>` : ""}
          <h1 style="margin:10px 0 14px;font-size:24px;color:#111827">Your client portal</h1>
          <p style="margin:0 0 20px;color:#374151;font-size:15px;line-height:1.6">
            ${greeting} here's your link again. You can see your upcoming appointments,
            every grooming card and your invoices.
          </p>
          <a href="${portalUrl}" style="display:inline-block;background:#7c3aed;color:#fff;text-decoration:none;font-weight:700;font-size:15px;padding:13px 26px;border-radius:999px">Open your portal</a>
          <p style="margin:22px 0 0;font-size:12px;color:#9ca3af;word-break:break-all">${portalUrl}</p>
          ${mode === "account"
            ? `<p style="margin:16px 0 0;font-size:13px;color:#6b7280">Sign in with your usual password — it hasn't changed.</p>`
            : ``}
        </div>`,
      });
      if (!sent) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Email could not be sent — check the Resend configuration" });
      }
      return { sent: true, mode, sentTo: recipient };
    }),

  issueAccountSetupLink: adminProcedure
    // sendEmail defaults to true so existing callers are unchanged, but the
    // salon can now create a link and hold it — setting a client up ahead of
    // time should not mean mailing them before anyone is ready.
    .input(z.object({ clientId: z.number().int().positive(), email: z.string().trim().email().optional(), sendEmail: z.boolean().default(true) }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });

      const [client] = await db.select({ id: clients.id, tenantId: clients.tenantId, email: clients.email, portalLoginEmail: clients.portalLoginEmail, firstName: clients.firstName, portalAccountStatus: clients.portalAccountStatus, stripeDefaultPaymentMethodId: clients.stripeDefaultPaymentMethodId })
        .from(clients)
        .where(eq(clients.id, input.clientId))
        .limit(1);
      if (!client || client.tenantId !== 1) throw new TRPCError({ code: "NOT_FOUND", message: "Client not found" });

      // The email on the client record, until somebody is actually using
      // the portal: see portalSetupAddress in shared/portalSetupLink.ts.
      const loginEmail = portalSetupAddress({
        explicitEmail: input.email,
        status: client.portalAccountStatus as PortalAccountStatus,
        portalLoginEmail: client.portalLoginEmail,
        clientEmail: client.email,
      });
      if (!loginEmail) throw new TRPCError({ code: "BAD_REQUEST", message: "Add a client email before creating a portal account setup link" });

      const [matchingPortalLogin] = await db.select({ id: clients.id })
        .from(clients)
        .where(and(
          eq(clients.tenantId, client.tenantId),
          eq(clients.portalLoginEmail, loginEmail),
          ne(clients.id, client.id),
        ))
        .limit(1);
      if (matchingPortalLogin) {
        throw new TRPCError({ code: "CONFLICT", message: "This email is already assigned to another client portal account" });
      }

      const setup = createClientPortalToken();
      /*
       * What this writes depends on whether the client already has a
       * working account — see shared/portalSetupLink.ts. Clearing the
       * password unconditionally is what locked a client out on
       * 05/11/2026: she had signed in on 14 October, the link was
       * reissued, and the credential her password manager still held had
       * nothing left to match. A reset link for a live account is a reset
       * link; the old password keeps working until the new one is set.
       */
      const effect = portalLinkIssueEffect({
        currentStatus: client.portalAccountStatus as PortalAccountStatus,
        currentLoginEmail: client.portalLoginEmail,
        newLoginEmail: loginEmail,
      });
      await db.update(clients).set({
        portalLoginEmail: loginEmail,
        portalAccountStatus: effect.status,
        ...(effect.keepPassword ? {} : { portalPasswordHash: null }),
        portalSetupTokenHash: setup.tokenHash,
        portalSetupExpiresAt: setup.expiresAt,
        ...(effect.bumpSessionVersion
          ? { portalSessionVersion: sql`${clients.portalSessionVersion} + 1` }
          : {}),
        updatedAt: new Date(),
      }).where(eq(clients.id, client.id));

      // Whatever host this admin happens to be signed in on is not where the
      // client should be sent. A link minted from an onrender.com URL, a
      // preview deploy or a bare IP still works for whoever made it and is
      // wrong in the customer's inbox — and it is the client, not the sender,
      // who has to open it. CLAUDE.md section 8: client-facing links come
      // from appUrl.ts, which also logs loudly when VITE_APP_URL is unset.
      // The CLIENT's host: this link is opened by a customer, and
      // sending them to the staff sign-in is what left Holly Lucas
      // trying to log in at the wrong door for a morning.
      const baseUrl = await getSalonClientBaseUrl(client.tenantId);
      const setupUrl = `${baseUrl}/portal/setup/${setup.token}`;

      const { sendEmail } = await import("./email");
      // True only for a LIVE account at the same address. A client who never
      // finished setting up is being SET UP, not reset, whatever their
      // email says — and telling somebody to reset a password they never
      // had is half of why one of them spent a week certain the fault was
      // at her end.
      const isReset = effect.isReset; // same address already had an account \u2014 this is a reset, not a first-time setup
      /*
       * A first-time setup gets the same email as the bulk invitation
       * (server/portalInviteCampaign.ts), so a client invited from their
       * own page and one invited in the campaign read the same words —
       * including that the service agreement comes first when it is
       * still unsigned. A reset keeps its own short wording.
       */
      let emailSent = false;
      if (input.sendEmail !== false) {
        if (isReset) {
          // Same wording as the reset a client asks for herself.
          const reset = portalPasswordResetEmail({ firstName: client.firstName, resetUrl: setupUrl, expiresAt: setup.expiresAt, salonName: await loadSalonName(db, client.tenantId) });
          emailSent = await sendEmail({ to: loginEmail, subject: reset.subject, html: reset.html });
        } else {
          const [salon] = await db.select({ name: tenants.name, phone: tenants.phone, email: tenants.email })
            .from(tenants).where(eq(tenants.id, client.tenantId)).limit(1);
          const pending = await loadPendingAgreements(db, client.tenantId, client.id);
          const invite = portalInviteEmail({
            firstName: client.firstName,
            salonName: clientSalonName(salon?.name),
            salonPhone: salon?.phone ?? null,
            setupUrl,
            expiresAt: setup.expiresAt,
            agreementTitles: pending.map((a) => a.title),
            needsCard: !client.stripeDefaultPaymentMethodId,
          });
          emailSent = await sendEmail({ to: loginEmail, subject: invite.subject, html: invite.html, fromName: salon?.name ?? null, replyTo: salon?.email ?? null });
        }
      }

      return {
        setupUrl,
        loginEmail,
        expiresAt: setup.expiresAt,
        emailSent,
        manualShareOnly: !emailSent,
      };
    }),

  /**
   * Exactly what the client sees, for an administrator to look at.
   *
   * Issuing a replacement access link just to check the portal revokes the
   * client's existing one — a destructive act for a read-only question. This
   * builds the same payload from the client id instead, changes nothing, and
   * is adminProcedure because the portal shows a client's full billing
   * history.
   *
   * There is no session here, so the client-only actions (cancel,
   * reschedule, edit details) have nothing to act on. The page hides them in
   * preview rather than offering buttons that would fail.
   */
  previewPortal: adminProcedure
    .input(z.object({ clientId: z.number().int().positive() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      // The caller's own salon only. This was tenant 1 for every admin,
      // so any salon's owner could read a Barkin' Beautiful client.
      const callerTenantId = requireCallerTenant(ctx);
      const [access] = await db.select({
        clientId: clients.id,
        tenantId: clients.tenantId,
        clientFirstName: clients.firstName,
        clientLastName: clients.lastName,
        clientEmail: clients.email,
        clientPhone: clients.phone,
        clientAddress: clients.address,
        salonName: tenants.name,
        salonPhone: tenants.phone,
        salonEmail: tenants.email,
        stripeCustomerId: clients.stripeCustomerId,
        stripeDefaultPaymentMethodId: clients.stripeDefaultPaymentMethodId,
        stripeCardBrand: clients.stripeCardBrand,
        stripeCardLast4: clients.stripeCardLast4,
        stripeCardExpMonth: clients.stripeCardExpMonth,
        stripeCardExpYear: clients.stripeCardExpYear,
      })
        .from(clients)
        .innerJoin(tenants, eq(clients.tenantId, tenants.id))
        .where(and(eq(clients.id, input.clientId), eq(clients.tenantId, callerTenantId)))
        .limit(1);
      if (!access) throw new TRPCError({ code: "NOT_FOUND", message: "Client not found" });
      return {
        ...(await buildClientPortalPayload(db, access, { staffPreview: true })),
        // The card query reads the CLIENT's own session, which a staff
        // preview does not have, so the preview is told here whether the
        // red "Please add your card" banner would show.
        previewCard: { hasCard: canChargeOffSession(access), expired: isCardExpired(access, new Date()) },
      };
    }),

  getSetup: publicProcedure
    .input(z.object({ token: z.string().min(32).max(128) }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const [client] = await db.select({
        id: clients.id,
        tenantId: clients.tenantId,
        firstName: clients.firstName,
        lastName: clients.lastName,
        portalLoginEmail: clients.portalLoginEmail,
        portalSetupExpiresAt: clients.portalSetupExpiresAt,
        portalSessionVersion: clients.portalSessionVersion,
        portalAccountStatus: clients.portalAccountStatus,
        salonName: tenants.name,
      })
        .from(clients)
        .innerJoin(tenants, eq(clients.tenantId, tenants.id))
        .where(and(
          eq(clients.portalSetupTokenHash, hashClientPortalToken(input.token)),
          // Not just setup_pending. An ACTIVE account can now hold a live
          // setup token — that is the point of the change: reissuing a
          // link no longer deletes a working password, so the account
          // stays active while the link is outstanding. Matching only
          // setup_pending here would mint links that could never be
          // redeemed.
          inArray(clients.portalAccountStatus, [...REDEEMABLE_PORTAL_STATUSES]),
        ))
        .limit(1);
      if (!client) throw new TRPCError({ code: "UNAUTHORIZED", message: "This client portal setup link is invalid or no longer active." });
      if (!client.portalSetupExpiresAt || client.portalSetupExpiresAt.getTime() <= Date.now()) {
        /*
         * An expired link used to reset the account to not_enabled and
         * null BOTH the password and the login email. On a setup that was
         * never completed that is tidy. On a live account whose unused
         * reset link simply went stale, it would delete a working portal
         * account because nobody clicked a link — so this half cannot be
         * left behind when issuing stops clearing the password.
         */
        const { wipeAccount } = portalLinkExpiryEffect(client.portalAccountStatus as PortalAccountStatus);
        await db.update(clients).set({
          ...(wipeAccount
            ? { portalAccountStatus: "not_enabled" as const, portalLoginEmail: null, portalPasswordHash: null }
            : {}),
          portalSetupTokenHash: null,
          portalSetupExpiresAt: null,
          ...(wipeAccount ? { portalSessionVersion: sql`${clients.portalSessionVersion} + 1` } : {}),
          updatedAt: new Date(),
        }).where(and(
          eq(clients.id, client.id),
          eq(clients.portalSetupTokenHash, hashClientPortalToken(input.token)),
          inArray(clients.portalAccountStatus, [...REDEEMABLE_PORTAL_STATUSES]),
        ));
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: wipeAccount
            ? "This client portal setup link has expired. Please ask the salon for a new link."
            : "This link has expired, but your existing password still works. Ask the salon for a new link if you need to change it.",
        });
      }
      return {
        client: { firstName: client.firstName, lastName: client.lastName, email: client.portalLoginEmail },
        salon: { name: client.salonName },
        expiresAt: client.portalSetupExpiresAt,
        // Step one of setup, before the password (shared/portalAgreements.ts).
        pendingAgreements: await loadPendingAgreements(db, client.tenantId, client.id),
      };
    }),

  /**
   * Sign the service agreement from the setup page, before a password exists.
   *
   * The setup token is the client's identity here: it was emailed to them
   * and nobody else holds it. Signing does not use the token up — they
   * still need it to choose a password straight after.
   */
  signAgreementsAtSetup: publicProcedure
    .input(z.object({
      token: z.string().min(32).max(128),
      documentIds: z.array(z.number().int().positive()).min(1).max(20),
      signedName: z.string().max(200),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const [client] = await db.select({ id: clients.id, tenantId: clients.tenantId })
        .from(clients)
        .where(and(
          eq(clients.portalSetupTokenHash, hashClientPortalToken(input.token)),
          inArray(clients.portalAccountStatus, [...REDEEMABLE_PORTAL_STATUSES]),
          gt(clients.portalSetupExpiresAt, new Date()),
        ))
        .limit(1);
      if (!client) throw new TRPCError({ code: "UNAUTHORIZED", message: "This setup link is invalid or has expired. Please ask the salon for a new one." });
      const result = await recordPortalSignatures(db, {
        tenantId: client.tenantId, clientId: client.id, documentIds: input.documentIds, signedName: input.signedName,
        ip: requestIp(ctx.req), userAgent: String(ctx.req?.headers?.["user-agent"] ?? "") || null,
      });
      if (!result.ok) throw new TRPCError({ code: "BAD_REQUEST", message: result.error });
      return { signed: result.signed };
    }),

  /** Sign from inside the portal: an existing account, or an access link. */
  signMyAgreements: publicProcedure
    .input(z.object({
      token: z.string().optional(),
      documentIds: z.array(z.number().int().positive()).min(1).max(20),
      signedName: z.string().max(200),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const { clientId, tenantId } = await resolvePortalClient(db, input, ctx.req);
      const result = await recordPortalSignatures(db, {
        tenantId, clientId, documentIds: input.documentIds, signedName: input.signedName,
        ip: requestIp(ctx.req), userAgent: String(ctx.req?.headers?.["user-agent"] ?? "") || null,
      });
      if (!result.ok) throw new TRPCError({ code: "BAD_REQUEST", message: result.error });
      return { signed: result.signed };
    }),

  /**
   * The texted signing link (/sign/<token>): what this client still has to
   * sign. The token is the identity, made by server/agreementLinkToken.ts
   * for one client. Returns only a first name, the salon's name and the
   * agreements — nothing else about the client.
   */
  getAgreementLink: publicProcedure
    .input(z.object({ token: z.string().min(5).max(80) }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const read = readAgreementLinkToken(input.token);
      if (!read.ok) {
        console.warn(`[agreement-link] refused a link: ${read.reason}`);
        throw new TRPCError({ code: "UNAUTHORIZED", message: read.reason === "expired"
          ? "This link has expired. Please ask the salon to send you a new one."
          : "This link isn't valid. Please ask the salon to send you a new one." });
      }
      const [client] = await db.select({ id: clients.id, tenantId: clients.tenantId, firstName: clients.firstName, salonName: tenants.name })
        .from(clients).innerJoin(tenants, eq(clients.tenantId, tenants.id))
        .where(eq(clients.id, read.clientId)).limit(1);
      if (!client) throw new TRPCError({ code: "UNAUTHORIZED", message: "This link isn't valid. Please ask the salon to send you a new one." });
      return {
        firstName: client.firstName,
        salonName: client.salonName,
        pendingAgreements: await loadPendingAgreements(db, client.tenantId, client.id),
      };
    }),

  signWithAgreementLink: publicProcedure
    .input(z.object({
      token: z.string().min(5).max(80),
      documentIds: z.array(z.number().int().positive()).min(1).max(20),
      signedName: z.string().max(200),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const read = readAgreementLinkToken(input.token);
      if (!read.ok) throw new TRPCError({ code: "UNAUTHORIZED", message: "This link has expired or isn't valid. Please ask the salon for a new one." });
      const [client] = await db.select({ id: clients.id, tenantId: clients.tenantId }).from(clients).where(eq(clients.id, read.clientId)).limit(1);
      if (!client) throw new TRPCError({ code: "UNAUTHORIZED", message: "This link isn't valid. Please ask the salon for a new one." });
      const result = await recordPortalSignatures(db, {
        tenantId: client.tenantId, clientId: client.id, documentIds: input.documentIds, signedName: input.signedName,
        ip: requestIp(ctx.req), userAgent: String(ctx.req?.headers?.["user-agent"] ?? "") || null,
      });
      if (!result.ok) throw new TRPCError({ code: "BAD_REQUEST", message: result.error });
      return { signed: result.signed };
    }),

  /**
   * Who the bulk portal invitation would reach, and why the rest would not.
   * adminProcedure, like issuing a single setup link.
   */
  portalInvitePreview: adminProcedure
    // `scope` defaults to everyone so an older open tab keeps counting
    // what it always counted; the screen asks for this_week by name.
    .input(z.object({ tenantId: z.number().default(1), scope: z.enum(PORTAL_INVITE_SCOPES).default("everyone") }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const tenantId = tenantOf(ctx, input);
      const audience = await portalInviteAudience(db, tenantId, input.scope);
      // Not `audience_filter = '<json text>'` in SQL: where the column is a
      // JSON type that never matches (shared/campaignAudienceFilter.ts).
      const campaignRows = await db.select({ id: emailCampaigns.id, audienceFilter: emailCampaigns.audienceFilter })
        .from(emailCampaigns)
        .where(eq(emailCampaigns.tenantId, tenantId))
        .orderBy(desc(emailCampaigns.id));
      const [latest] = campaignsWithAudience(campaignRows, PORTAL_INVITE_AUDIENCE_TYPE);
      const sample = audience.recipients[0];
      const exampleEmail = portalInviteEmail({
        firstName: sample?.firstName ?? "Jane",
        salonName: clientSalonName(await loadSalonName(db, tenantId)),
        salonPhone: null,
        setupUrl: `${await getSalonClientBaseUrl(tenantId)}/portal/setup/…`,
        expiresAt: new Date(Date.now() + CLIENT_PORTAL_ACCESS_TTL_MS),
        agreementTitles: ["Service Agreement"],
      });
      return {
        count: audience.recipients.length,
        activeClients: audience.activeClients,
        scope: input.scope,
        // The last day the weekly stage covers, for the screen to name.
        weekEndsOn: restOfBrisbaneWeek().lastDayKey,
        skipped: (Object.keys(audience.skipped) as PortalInviteSkipReason[])
          .filter((k) => audience.skipped[k] > 0)
          .map((k) => ({ reason: k, label: PORTAL_INVITE_SKIP_LABELS[k], count: audience.skipped[k] })),
        sample: audience.recipients.slice(0, 5).map((r) => `${r.firstName ?? ""} ${r.lastName ?? ""}`.trim() || r.email),
        exampleSubject: exampleEmail.subject,
        exampleHtml: exampleEmail.html,
        latestCampaignId: latest?.id ?? null,
        enabled: process.env.MASS_TEXT_ENABLED === "true",
      };
    }),

  /**
   * Send the invitation to everybody the preview counted.
   *
   * Real email to real clients, so: the same environment switch as mass
   * text (a dev machine pointed at production must never mail the client
   * list), the count the sender confirmed must still be the count, and
   * only one invitation campaign may be sending at a time.
   */
  startPortalInvite: adminProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      confirmedCount: z.number().int().min(1),
      scope: z.enum(PORTAL_INVITE_SCOPES).default("everyone"),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      requireMassTextEnabled();
      const tenantId = tenantOf(ctx, input);
      // Same `type` for both scopes, so the one-send-at-a-time check and
      // "latest invitation" lookups see a weekly send as an invitation.
      const filter = JSON.stringify({ type: PORTAL_INVITE_AUDIENCE_TYPE, scope: input.scope });

      return withPortalInviteStartLock(tenantId, async () => {
      // The guard against emailing everybody twice. The audience is read in
      // code, not compared in SQL: as SQL text it never matched a JSON
      // column, so this could never fire.
      const sendingRows = await db.select({ id: emailCampaigns.id, audienceFilter: emailCampaigns.audienceFilter })
        .from(emailCampaigns)
        .where(and(eq(emailCampaigns.tenantId, tenantId), eq(emailCampaigns.status, "sending")));
      const [inFlight] = campaignsWithAudience(sendingRows, PORTAL_INVITE_AUDIENCE_TYPE);
      if (inFlight) {
        throw new TRPCError({ code: "CONFLICT", message: "An invitation send is already running. Resume or wait for it rather than starting another." });
      }

      const audience = await portalInviteAudience(db, tenantId, input.scope);
      const guard = guardPortalInviteSend({ recipientCount: audience.recipients.length, confirmedCount: input.confirmedCount });
      if (!guard.ok) throw new TRPCError({ code: "BAD_REQUEST", message: guard.error });

      const [inserted] = await db.insert(emailCampaigns).values({
        tenantId,
        name: `Portal invitation + service agreement${input.scope === "this_week" ? ", this week's bookings" : ""} (${new Date().toLocaleDateString("en-AU", { timeZone: "Australia/Brisbane" })})`,
        subject: "Set up your client portal",
        // A description, not a sendable body: each client's email carries
        // their own setup link, built at send time.
        bodyHtml: "<p>Per-client portal invitation. Each email carries that client's own setup link; see server/portalInviteCampaign.ts.</p>",
        audienceFilter: filter,
        // Draft until every recipient row exists. A start that dies part
        // way through the inserts leaves a draft nobody can resume, not a
        // "sending" campaign that blocks every future start and quietly
        // finishes a partial list.
        status: "draft",
        totalRecipients: audience.recipients.length,
        totalSent: 0,
        createdBy: ctx.user.id,
      }).$returningId();

      // Everybody intended, on disk, before the first email goes.
      for (let i = 0; i < audience.recipients.length; i += 200) {
        await db.insert(emailCampaignSends).values(
          audience.recipients.slice(i, i + 200).map((r) => ({ campaignId: inserted.id, clientId: r.clientId, email: r.email, status: "pending" as const })),
        );
      }
      await db.update(emailCampaigns).set({ status: "sending" }).where(eq(emailCampaigns.id, inserted.id));

      // With Resend's id, so opens and clicks on the invite are counted.
      const { sendEmailWithId } = await import("./email");
      runPortalInviteCampaign(db, inserted.id, tenantId, sendEmailWithId);
      return { campaignId: inserted.id, queued: audience.recipients.length };
      }).catch((error: unknown) => {
        if (error instanceof TRPCError) throw error;
        throw new TRPCError({ code: "CONFLICT", message: (error as Error).message });
      });
    }),

  /** Pick up a send the server restarted in the middle of. */
  resumePortalInvite: adminProcedure
    .input(z.object({ tenantId: z.number().default(1), campaignId: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      requireMassTextEnabled();
      const tenantId = tenantOf(ctx, input);
      const [campaign] = await db.select({ id: emailCampaigns.id, status: emailCampaigns.status, audienceFilter: emailCampaigns.audienceFilter })
        .from(emailCampaigns)
        .where(and(eq(emailCampaigns.id, input.campaignId), eq(emailCampaigns.tenantId, tenantId)))
        .limit(1);
      if (!campaign || !audienceFilterIs(campaign.audienceFilter, PORTAL_INVITE_AUDIENCE_TYPE)) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Invitation send not found" });
      }
      if (campaign.status !== "sending") throw new TRPCError({ code: "BAD_REQUEST", message: "That send has already finished." });
      if (isPortalInviteRunning(campaign.id)) return { resumed: false, running: true };
      const { sendEmailWithId } = await import("./email");
      return { resumed: runPortalInviteCampaign(db, campaign.id, tenantId, sendEmailWithId), running: true };
    }),

  portalInviteStatus: adminProcedure
    .input(z.object({ tenantId: z.number().default(1), campaignId: z.number().int().positive() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      return portalInviteProgress(db, input.campaignId, tenantOf(ctx, input));
    }),

  completeSetup: publicProcedure
    .input(z.object({ token: z.string().min(32).max(128), password: z.string().min(8).max(128) }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const [client] = await db.select({
        id: clients.id,
        tenantId: clients.tenantId,
        firstName: clients.firstName,
        lastName: clients.lastName,
        portalLoginEmail: clients.portalLoginEmail,
        portalSetupExpiresAt: clients.portalSetupExpiresAt,
        portalSessionVersion: clients.portalSessionVersion,
        portalAccountStatus: clients.portalAccountStatus,
      })
        .from(clients)
        .where(and(
          eq(clients.portalSetupTokenHash, hashClientPortalToken(input.token)),
          // Not just setup_pending. An ACTIVE account can now hold a live
          // setup token — that is the point of the change: reissuing a
          // link no longer deletes a working password, so the account
          // stays active while the link is outstanding. Matching only
          // setup_pending here would mint links that could never be
          // redeemed.
          inArray(clients.portalAccountStatus, [...REDEEMABLE_PORTAL_STATUSES]),
        ))
        .limit(1);
      if (!client) throw new TRPCError({ code: "UNAUTHORIZED", message: "This client portal setup link is invalid or no longer active." });
      if (!client.portalSetupExpiresAt || client.portalSetupExpiresAt.getTime() <= Date.now()) {
        /*
         * An expired link used to reset the account to not_enabled and
         * null BOTH the password and the login email. On a setup that was
         * never completed that is tidy. On a live account whose unused
         * reset link simply went stale, it would delete a working portal
         * account because nobody clicked a link — so this half cannot be
         * left behind when issuing stops clearing the password.
         */
        const { wipeAccount } = portalLinkExpiryEffect(client.portalAccountStatus as PortalAccountStatus);
        await db.update(clients).set({
          ...(wipeAccount
            ? { portalAccountStatus: "not_enabled" as const, portalLoginEmail: null, portalPasswordHash: null }
            : {}),
          portalSetupTokenHash: null,
          portalSetupExpiresAt: null,
          ...(wipeAccount ? { portalSessionVersion: sql`${clients.portalSessionVersion} + 1` } : {}),
          updatedAt: new Date(),
        }).where(and(
          eq(clients.id, client.id),
          eq(clients.portalSetupTokenHash, hashClientPortalToken(input.token)),
          inArray(clients.portalAccountStatus, [...REDEEMABLE_PORTAL_STATUSES]),
        ));
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: wipeAccount
            ? "This client portal setup link has expired. Please ask the salon for a new link."
            : "This link has expired, but your existing password still works. Ask the salon for a new link if you need to change it.",
        });
      }
      /*
       * The agreement gate, on the server. The setup page asks for the
       * signature first, but a page is only a suggestion: without this,
       * calling completeSetup directly opens the portal unsigned.
       */
      const unsigned = await loadPendingAgreements(db, client.tenantId, client.id);
      if (unsigned.length > 0) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: `Please read and sign the ${unsigned.map((a) => a.title).join(" and ")} first. Reload this page to see it.` });
      }
      const passwordHash = await bcrypt.hash(input.password, 12);
      const setupResult = await db.update(clients).set({
        portalPasswordHash: passwordHash,
        portalAccountStatus: "active",
        portalSetupTokenHash: null,
        portalSetupExpiresAt: null,
        portalLastSignedInAt: new Date(),
        portalSessionVersion: client.portalSessionVersion + 1,
        updatedAt: new Date(),
      }).where(and(
        eq(clients.id, client.id),
        eq(clients.portalSetupTokenHash, hashClientPortalToken(input.token)),
        inArray(clients.portalAccountStatus, [...REDEEMABLE_PORTAL_STATUSES]),
        gt(clients.portalSetupExpiresAt, new Date()),
      ));
      // result[0].affectedRows. Reading it off the array itself gives
      // undefined, so this guard fired on every single setup: the account was
      // created correctly and the client was then told their link was invalid.
      // Andy hit it on 05/10/2026 with a link ten seconds old.
      if (Number((setupResult as any)?.[0]?.affectedRows ?? 0) !== 1) {
        throw new TRPCError({ code: "UNAUTHORIZED", message: "This client portal setup link is invalid or no longer active." });
      }
      // Tell the salon. Caught, because a notification must never be the
      // reason a client cannot finish setting up their own account.
      await recordSystemNotification(db, {
        tenantId: client.tenantId, kind: "client_portal_activated", clientId: client.id,
      });
      /*
       * "You're all set" (Andy, 12/11/2026): the sign-in address, in their
       * inbox, the moment the password exists — so nobody goes back to the
       * one-use setup email. Worded as "password changed" when this
       * replaced a working one. Not awaited and caught: an email outage
       * must never stop a client finishing their own setup.
       */
      if (client.portalLoginEmail && !heldClientIds(client.tenantId).has(client.id)) {
        const loginEmail = client.portalLoginEmail;
        void (async () => {
          const [salon] = await db.select({ name: tenants.name, phone: tenants.phone, email: tenants.email })
            .from(tenants).where(eq(tenants.id, client.tenantId)).limit(1);
          const allSet = portalAllSetEmail({
            firstName: client.firstName,
            signInUrl: `${await getSalonClientBaseUrl(client.tenantId)}/portal/login`,
            loginEmail,
            salonName: clientSalonName(salon?.name),
            salonPhone: salon?.phone ?? null,
            wasReset: client.portalAccountStatus === "active",
          });
          const { sendEmail } = await import("./email");
          await sendEmail({ to: loginEmail, subject: allSet.subject, html: allSet.html, fromName: salon?.name ?? null, replyTo: salon?.email ?? null });
        })().catch((error: unknown) => console.error("[portal] all-set email failed", error));
      }
      await setClientPortalSessionCookie(ctx.res, ctx.req, { clientId: client.id, tenantId: client.tenantId, sessionVersion: client.portalSessionVersion + 1 });
      return { success: true, client: { firstName: client.firstName, lastName: client.lastName, email: client.portalLoginEmail } };
    }),

  /**
   * "Email me a sign-in link" — the main way back into the portal
   * (Andy, 12/11/2026: nobody invited could get back in). A link to the
   * address on the account, valid 15 minutes and once
   * (server/clientPortalSession.ts). Answers the same whatever the
   * address, only sends to a live account, skips held clients, and is
   * throttled per address and per IP like the password reset.
   */
  requestSignInLink: publicProcedure
    .input(z.object({ email: z.string().trim().email().max(320) }))
    .mutation(async ({ input, ctx }) => {
      const answer = { success: true as const, message: SIGNIN_LINK_SENT_MESSAGE };
      const now = Date.now();
      const forwarded = String((ctx.req as any)?.headers?.["x-forwarded-for"] ?? "").split(",").map((part) => part.trim()).filter(Boolean);
      const ip = forwarded.at(-1) ?? String((ctx.req as any)?.socket?.remoteAddress ?? "unknown");
      const ipCheck = ipRequestAllowed(signInLinkByIp.get(ip) ?? [], now);
      signInLinkByIp.set(ip, ipCheck.allowed ? [...ipCheck.keep, now] : ipCheck.keep);
      if (!ipCheck.allowed) return answer;

      const loginEmail = input.email.trim().toLowerCase();
      if (!resetEmailAllowed(signInLinkByEmail.get(loginEmail), now)) return answer;

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      // Live accounts only. Somebody who never finished setting up still
      // has their invitation, which carries the service agreement. One
      // email per salon the address has an account with, each with its
      // own link and code, so the code alone says which salon it opens.
      const live = (await portalAccountsForEmail(db, loginEmail))
        .filter((c) => c.portalAccountStatus === "active" && !heldClientIds(c.tenantId).has(c.id));
      if (live.length === 0) return answer;
      signInLinkByEmail.set(loginEmail, now);

      for (const client of live) {
      const claim = {
        clientId: client.id,
        tenantId: client.tenantId,
        sessionVersion: client.portalSessionVersion,
        lastSignedInMs: client.portalLastSignedInAt ? new Date(client.portalLastSignedInAt).getTime() : 0,
      };
      const token = await createClientPortalSignInToken(claim);
      const code = clientPortalSignInCode(claim, signInCodeWindow());
      const [salon] = await db.select({ name: tenants.name, email: tenants.email }).from(tenants).where(eq(tenants.id, client.tenantId)).limit(1);
      const email = portalSignInEmail({
        firstName: client.firstName,
        signInUrl: `${await getSalonClientBaseUrl(client.tenantId)}/portal/signin/${token}`,
        salonName: clientSalonName(salon?.name),
        code,
      });
      const { sendEmail } = await import("./email");
      await sendEmail({ to: loginEmail, subject: email.subject, html: email.html, fromName: salon?.name ?? null, replyTo: salon?.email ?? null })
        .catch((error: unknown) => { console.error("[portal] sign-in link email failed", error); return false; });
      }
      return answer;
    }),

  /**
   * Sign in with the six-digit code from the same email — for a portal
   * saved to an iPhone Home Screen, which keeps its own sign-in apart from
   * Safari where the link would open. Five wrong codes per address per 15
   * minutes, then refused, so a million combinations cannot be walked.
   */
  redeemSignInCode: publicProcedure
    .input(z.object({ email: z.string().trim().email().max(320), code: z.string().trim().min(6).max(12) }))
    .mutation(async ({ input, ctx }) => {
      const wrong = new TRPCError({ code: "UNAUTHORIZED", message: "That code didn't work. Check the latest email, or ask for a new one." });
      const loginEmail = input.email.trim().toLowerCase();
      const now = Date.now();
      const attempts = (signInCodeAttempts.get(loginEmail) ?? []).filter((t) => now - t < 15 * 60 * 1000);
      if (attempts.length >= 5) {
        throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Too many tries. Ask for a new code in a few minutes." });
      }
      signInCodeAttempts.set(loginEmail, [...attempts, now]);

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      // Each salon's account was sent its own code, so the code picks the
      // account. The attempt limit above is per address, across them all.
      const lastMsOf = (c: { portalLastSignedInAt: Date | null }) =>
        c.portalLastSignedInAt ? new Date(c.portalLastSignedInAt).getTime() : 0;
      const client = (await portalAccountsForEmail(db, loginEmail)).find((c) =>
        c.portalAccountStatus === "active"
        && !heldClientIds(c.tenantId).has(c.id)
        && signInCodeMatches(
          { clientId: c.id, tenantId: c.tenantId, sessionVersion: c.portalSessionVersion, lastSignedInMs: lastMsOf(c) },
          input.code, now,
        ));
      if (!client) throw wrong;
      const lastMs = lastMsOf(client);

      const result = await db.update(clients).set({ portalLastSignedInAt: new Date(Math.max(now, lastMs + 1000)), updatedAt: new Date() })
        .where(and(
          eq(clients.id, client.id),
          client.portalLastSignedInAt ? eq(clients.portalLastSignedInAt, client.portalLastSignedInAt) : isNull(clients.portalLastSignedInAt),
        ));
      if (Number((result as any)?.[0]?.affectedRows ?? 0) !== 1) throw wrong;
      signInCodeAttempts.delete(loginEmail);
      await setClientPortalSessionCookie(ctx.res, ctx.req, { clientId: client.id, tenantId: client.tenantId, sessionVersion: client.portalSessionVersion });
      return { success: true };
    }),

  /** Use a sign-in link: one use, 15 minutes, a live account only. */
  redeemSignInLink: publicProcedure
    .input(z.object({ token: z.string().min(20).max(2048) }))
    .mutation(async ({ input, ctx }) => {
      const dead = new TRPCError({ code: "UNAUTHORIZED", message: "This sign-in link has expired or has already been used. Ask for a new one below." });
      const claim = await verifyClientPortalSignInToken(input.token);
      if (!claim) throw dead;
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const [client] = await db.select({
        id: clients.id,
        tenantId: clients.tenantId,
        portalAccountStatus: clients.portalAccountStatus,
        portalSessionVersion: clients.portalSessionVersion,
        portalLastSignedInAt: clients.portalLastSignedInAt,
      }).from(clients).where(and(eq(clients.id, claim.clientId), eq(clients.tenantId, claim.tenantId))).limit(1);
      if (!client || client.portalAccountStatus !== "active") throw dead;
      if (client.portalSessionVersion !== claim.sessionVersion) throw dead;
      const lastMs = client.portalLastSignedInAt ? new Date(client.portalLastSignedInAt).getTime() : 0;
      // Any sign-in since the link was sent — this link or another — uses it up.
      if (lastMs !== claim.lastSignedInMs) throw dead;
      const signedInAt = new Date(Math.max(Date.now(), lastMs + 1000));
      const result = await db.update(clients).set({ portalLastSignedInAt: signedInAt, updatedAt: new Date() })
        .where(and(
          eq(clients.id, client.id),
          client.portalLastSignedInAt ? eq(clients.portalLastSignedInAt, client.portalLastSignedInAt) : isNull(clients.portalLastSignedInAt),
        ));
      if (Number((result as any)?.[0]?.affectedRows ?? 0) !== 1) throw dead;
      await setClientPortalSessionCookie(ctx.res, ctx.req, { clientId: client.id, tenantId: client.tenantId, sessionVersion: client.portalSessionVersion });
      return { success: true };
    }),

  /**
   * "Forgot password?" on the client sign-in (Andy, 12/11/2026).
   *
   * Emails a two-hour reset link to a LIVE portal account at that address
   * and says the same thing whatever happens, so the form cannot be used
   * to learn which emails belong to clients. Never sends to a client the
   * salon has on hold (portalInviteCampaign.ts), and is throttled per
   * address and per IP (shared/portalPasswordReset.ts). The client's
   * current password keeps working until the new one is set.
   */
  requestPasswordReset: publicProcedure
    .input(z.object({ email: z.string().trim().email().max(320) }))
    .mutation(async ({ input, ctx }) => {
      const answer = { success: true as const, message: RESET_REQUESTED_MESSAGE };
      const now = Date.now();
      // Express does not trust the proxy here, so req.ip is Render's own
      // address for everybody. The LAST X-Forwarded-For entry is the one
      // Render's proxy appended; the ones before it are whatever the
      // caller sent, so they are not used.
      const forwarded = String((ctx.req as any)?.headers?.["x-forwarded-for"] ?? "").split(",").map((part) => part.trim()).filter(Boolean);
      const ip = forwarded.at(-1) ?? String((ctx.req as any)?.socket?.remoteAddress ?? "unknown");
      const ipCheck = ipRequestAllowed(selfResetByIp.get(ip) ?? [], now);
      if (!ipCheck.allowed) {
        selfResetByIp.set(ip, ipCheck.keep);
        return answer;
      }
      selfResetByIp.set(ip, [...ipCheck.keep, now]);

      const loginEmail = input.email.trim().toLowerCase();
      if (!resetEmailAllowed(selfResetByEmail.get(loginEmail), now)) return answer;

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      // Only working accounts. Somebody who never finished setting up
      // needs the salon's invitation, which carries the service agreement.
      // One reset email per salon the address has an account with: each
      // resets that salon's password only.
      const working = (await portalAccountsForEmail(db, loginEmail))
        .filter((c) => c.portalAccountStatus === "active" && c.portalPasswordHash && !heldClientIds(c.tenantId).has(c.id));
      for (const client of working) {
      const setup = createClientPortalToken();
      const expiresAt = new Date(now + SELF_RESET_TTL_MS);
      // Same address, active account: a reset that keeps the password.
      const effect = portalLinkIssueEffect({
        currentStatus: client.portalAccountStatus as PortalAccountStatus,
        currentLoginEmail: client.portalLoginEmail,
        newLoginEmail: loginEmail,
      });
      if (!effect.keepPassword) continue;
      selfResetByEmail.set(loginEmail, now);
      await db.update(clients).set({
        portalSetupTokenHash: setup.tokenHash,
        portalSetupExpiresAt: expiresAt,
        updatedAt: new Date(),
      }).where(and(eq(clients.id, client.id), eq(clients.portalAccountStatus, "active")));

      const resetUrl = `${await getSalonClientBaseUrl(client.tenantId)}/portal/setup/${setup.token}`;
      const [salon] = await db.select({ name: tenants.name, email: tenants.email }).from(tenants).where(eq(tenants.id, client.tenantId)).limit(1);
      const email = portalPasswordResetEmail({ firstName: client.firstName, resetUrl, expiresAt, salonName: salon?.name ?? null });
      const { sendEmail } = await import("./email");
      await sendEmail({ to: loginEmail, subject: email.subject, html: email.html, fromName: salon?.name ?? null, replyTo: salon?.email ?? null })
        .catch((error: unknown) => { console.error("[portal] self-service reset email failed", error); return false; });
      }
      return answer;
    }),

  login: publicProcedure
    .input(z.object({
      email: z.string().trim().email(),
      password: z.string().min(1),
      /** The salon picked after being asked — see shared/portalSignInSalon.ts. */
      salonId: z.number().int().positive().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const loginEmail = input.email.trim().toLowerCase();
      const accounts = (await portalAccountsForEmail(db, loginEmail))
        .filter((c) => c.portalAccountStatus === "active" && c.portalPasswordHash);
      const matched: typeof accounts = [];
      for (const account of accounts) {
        if (await bcrypt.compare(input.password, account.portalPasswordHash!)) matched.push(account);
      }
      const salonNames = new Map<number, string>();
      if (matched.length > 1) {
        const rows = await db.select({ id: tenants.id, name: tenants.name }).from(tenants)
          .where(inArray(tenants.id, matched.map((m) => m.tenantId)));
        for (const row of rows) salonNames.set(row.id, clientSalonName(row.name));
      }
      const decision = decidePasswordSignIn({
        matched,
        chosenTenantId: input.salonId ?? null,
        salonName: (id) => salonNames.get(id) ?? "Your salon",
      });
      if (decision.kind === "refused") throw new TRPCError({ code: "UNAUTHORIZED", message: "Invalid email or password" });
      if (decision.kind === "choose") return { success: false as const, chooseSalon: decision.salons };
      const client = decision.account;
      await db.update(clients).set({ portalLastSignedInAt: new Date(), updatedAt: new Date() }).where(eq(clients.id, client.id));
      await setClientPortalSessionCookie(ctx.res, ctx.req, { clientId: client.id, tenantId: client.tenantId, sessionVersion: client.portalSessionVersion });
      return { success: true as const, client: { firstName: client.firstName, lastName: client.lastName, email: client.portalLoginEmail } };
    }),

  me: publicProcedure.query(async ({ ctx }) => {
    const session = await readClientPortalSession(ctx.req);
    if (!session) return null;
    const db = await getDb();
    if (!db) return null;
    const [client] = await db.select({
      id: clients.id,
      tenantId: clients.tenantId,
      firstName: clients.firstName,
      lastName: clients.lastName,
      email: clients.email,
        portalLoginEmail: clients.portalLoginEmail,
        portalAccountStatus: clients.portalAccountStatus,
        portalSessionVersion: clients.portalSessionVersion,
      })
      .from(clients)
      .where(and(
        eq(clients.id, session.clientId),
        eq(clients.tenantId, session.tenantId),
        eq(clients.portalAccountStatus, "active"),
        eq(clients.portalSessionVersion, session.sessionVersion),
      ))
      .limit(1);
    if (!client) return null;
    return { clientId: client.id, tenantId: client.tenantId, firstName: client.firstName, lastName: client.lastName, email: client.portalLoginEmail ?? client.email };
  }),

  logout: publicProcedure.mutation(({ ctx }) => {
    clearClientPortalSessionCookie(ctx.res, ctx.req);
    return { success: true } as const;
  }),

  getPortal: publicProcedure
    .input(z.object({ token: z.string().min(32).max(128) }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });

      const [access] = await db.select({
        id: clientPortalAccess.id,
        clientId: clientPortalAccess.clientId,
        tenantId: clientPortalAccess.tenantId,
        status: clientPortalAccess.status,
        expiresAt: clientPortalAccess.expiresAt,
        clientFirstName: clients.firstName,
        clientLastName: clients.lastName,
        clientEmail: clients.email,
        clientPhone: clients.phone,
        clientAddress: clients.address,
        salonName: tenants.name,
        salonPhone: tenants.phone,
        salonEmail: tenants.email,
      })
        .from(clientPortalAccess)
        .innerJoin(clients, eq(clientPortalAccess.clientId, clients.id))
        .innerJoin(tenants, eq(clientPortalAccess.tenantId, tenants.id))
        .where(and(
          eq(clientPortalAccess.tokenHash, hashClientPortalToken(input.token)),
          eq(clientPortalAccess.status, "active"),
          eq(clients.tenantId, clientPortalAccess.tenantId),
        ))
        .limit(1);

      if (!access) throw new TRPCError({ code: "UNAUTHORIZED", message: "This client portal link is invalid or no longer active." });
      if (isClientPortalLinkExpired(access.expiresAt)) {
        await db.update(clientPortalAccess).set({ status: "expired" }).where(eq(clientPortalAccess.id, access.id));
        throw new TRPCError({ code: "UNAUTHORIZED", message: "This client portal link has expired. Please ask the salon for a new link." });
      }

      /* The expiry runs from the last visit, not from the day the link
         was issued, so a Home Screen icon a client actually uses does
         not stop working a month after they install it. Returns null
         when the link was already renewed today, which keeps this to
         one write a day rather than one per page view. */
      const now = new Date();
      const renewedExpiry = clientPortalLinkRenewal(access.expiresAt, now);
      await db.update(clientPortalAccess).set({
        lastAccessedAt: now,
        ...(renewedExpiry ? { expiresAt: renewedExpiry } : {}),
      }).where(eq(clientPortalAccess.id, access.id));

      return buildClientPortalPayload(db, access);
    }),

  getMyPortal: publicProcedure.query(async ({ ctx }) => {
    const session = await readClientPortalSession(ctx.req);
    if (!session) throw new TRPCError({ code: "UNAUTHORIZED", message: "Please sign in to your client portal" });
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
    const [access] = await db.select({
      clientId: clients.id,
      tenantId: clients.tenantId,
      clientFirstName: clients.firstName,
      clientLastName: clients.lastName,
      clientEmail: clients.email,
      clientPhone: clients.phone,
      clientAddress: clients.address,
      portalSessionVersion: clients.portalSessionVersion,
      salonName: tenants.name,
      salonPhone: tenants.phone,
      salonEmail: tenants.email,
    })
      .from(clients)
      .innerJoin(tenants, eq(clients.tenantId, tenants.id))
      .where(and(
        eq(clients.id, session.clientId),
        eq(clients.tenantId, session.tenantId),
        eq(clients.portalAccountStatus, "active"),
        eq(clients.portalSessionVersion, session.sessionVersion),
      ))
      .limit(1);
    if (!access) throw new TRPCError({ code: "UNAUTHORIZED", message: "Please sign in to your client portal" });
    return buildClientPortalPayload(db, access);
    }),

  /**
   * Let a signed-in client correct their own contact details.
   *
   * Same session guard as getMyPortal: active account, matching
   * sessionVersion, and the row is located by the session's own clientId —
   * never by anything the request supplies — so a client can only edit
   * themselves. portalLoginEmail is deliberately untouched: changing the
   * address you sign in with, from inside a session, is how people lock
   * themselves out, and it carries a uniqueness constraint a self-service
   * form should not be fighting.
   */
  updateMyProfile: publicProcedure
    .input(z.object({
      firstName: z.string().max(200),
      lastName: z.string().max(200),
      email: z.string().max(400).optional(),
      phone: z.string().max(60).optional(),
      address: z.string().max(1000).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const session = await readClientPortalSession(ctx.req);
      if (!session) throw new TRPCError({ code: "UNAUTHORIZED", message: "Please sign in to your client portal" });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });

      const [existing] = await db.select({ id: clients.id })
        .from(clients)
        .where(and(
          eq(clients.id, session.clientId),
          eq(clients.tenantId, session.tenantId),
          eq(clients.portalAccountStatus, "active"),
          eq(clients.portalSessionVersion, session.sessionVersion),
        ))
        .limit(1);
      if (!existing) throw new TRPCError({ code: "UNAUTHORIZED", message: "Please sign in to your client portal" });

      const prepared = prepareClientProfile(input);
      if (!prepared.ok) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: Object.values(prepared.errors)[0] ?? "Please check the details you entered.",
        });
      }

      await db.update(clients)
        .set({
          firstName: prepared.value.firstName,
          lastName: prepared.value.lastName,
          email: prepared.value.email,
          phone: prepared.value.phone,
          address: prepared.value.address,
          updatedAt: new Date(),
        })
        .where(and(eq(clients.id, existing.id), eq(clients.tenantId, session.tenantId)));

      return { saved: true, profile: prepared.value };
    }),

  /**
   * The client's other contacts, from their own portal (Lauren,
   * 18/11/2026: "put their alternative contact details in there").
   *
   * These are the same client_contacts rows staff keep on the client's
   * page. All three procedures share updateMyProfile's guard, through
   * requireSignedInPortalClient: the client is whoever the session says,
   * never anything the request supplies, so a client reads and writes
   * only their own. Name, phone and relationship only — the contact's
   * email stays a staff field.
   *
   * removeMyContact was added the same day (Andy: "Let clients remove a
   * contact too"). It does what clients.removeContact does, scoped to the
   * session's client.
   */
  myContacts: publicProcedure.query(async ({ ctx }) => {
    const { db, clientId, tenantId } = await requireSignedInPortalClient(ctx.req);
    const contacts = await db.select({
      id: clientContacts.id,
      name: clientContacts.name,
      phone: clientContacts.phone,
      relationship: clientContacts.relationship,
    })
      .from(clientContacts)
      .where(and(eq(clientContacts.clientId, clientId), eq(clientContacts.tenantId, tenantId)))
      .orderBy(asc(clientContacts.name));
    return { contacts, canAdd: canAddPortalContact(contacts.length) };
  }),

  addMyContact: publicProcedure
    .input(z.object({
      name: z.string().max(400),
      phone: z.string().max(60),
      relationship: z.string().max(200).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const { db, clientId, tenantId } = await requireSignedInPortalClient(ctx.req);
      const prepared = prepareClientContact(input);
      if (!prepared.ok) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: Object.values(prepared.errors)[0] ?? "Please check the details you entered.",
        });
      }
      const held = await db.select({ id: clientContacts.id, phone: clientContacts.phone })
        .from(clientContacts)
        .where(and(eq(clientContacts.clientId, clientId), eq(clientContacts.tenantId, tenantId)));
      if (!canAddPortalContact(held.length)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "That's as many contacts as we can hold here. Please ask the salon if one needs changing." });
      }
      // The same number twice is a double-tap or a second go at a typo,
      // not a second person.
      if (held.some((row: { phone: string }) => normaliseAustralianPhoneForStorage(row.phone) === prepared.value.phone)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "That number is already one of your contacts." });
      }
      const [result] = await db.insert(clientContacts).values({
        tenantId,
        clientId,
        name: prepared.value.name,
        phone: prepared.value.phone,
        relationship: prepared.value.relationship,
      });
      return { saved: true, id: Number((result as any).insertId) };
    }),

  updateMyContact: publicProcedure
    .input(z.object({
      contactId: z.number().int().positive(),
      name: z.string().max(400),
      phone: z.string().max(60),
      relationship: z.string().max(200).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const { db, clientId, tenantId } = await requireSignedInPortalClient(ctx.req);
      // Every contact this client holds, by the session's client: somebody
      // else's contact id is simply not among them, and reads as not
      // found, the same as one that never existed.
      const held = await db.select({ id: clientContacts.id, phone: clientContacts.phone })
        .from(clientContacts)
        .where(and(eq(clientContacts.clientId, clientId), eq(clientContacts.tenantId, tenantId)));
      const contact = held.find((row: { id: number }) => row.id === input.contactId);
      if (!contact) throw new TRPCError({ code: "NOT_FOUND", message: "We couldn't find that contact. Please refresh and try again." });
      // A number the client did not change is kept as the salon holds it,
      // whatever its shape. See prepareClientContact.
      const prepared = prepareClientContact(input, { storedPhone: contact.phone });
      if (!prepared.ok) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: Object.values(prepared.errors)[0] ?? "Please check the details you entered.",
        });
      }
      const newNumber = normaliseAustralianPhoneForStorage(prepared.value.phone);
      if (held.some((row: { id: number; phone: string }) => row.id !== contact.id && normaliseAustralianPhoneForStorage(row.phone) === newNumber)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "That number is already one of your contacts." });
      }
      await db.update(clientContacts)
        .set({ name: prepared.value.name, phone: prepared.value.phone, relationship: prepared.value.relationship })
        .where(and(
          eq(clientContacts.id, contact.id),
          eq(clientContacts.clientId, clientId),
          eq(clientContacts.tenantId, tenantId),
        ));
      return { saved: true };
    }),

  /**
   * A client taking one of their own contacts off.
   *
   * The same two steps as clients.removeContact, in one transaction:
   * UPCOMING bookings pointing at the contact are released back to the
   * client, then the row goes. Past bookings keep their id on purpose —
   * clearing it would say the client collected a dog somebody else did,
   * and the read helpers already tolerate a contact that has gone.
   *
   * Every statement carries the session's client and tenant, so a
   * contact id belonging to anyone else reads as not found and touches
   * nothing.
   */
  removeMyContact: publicProcedure
    .input(z.object({ contactId: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      const { db, clientId, tenantId } = await requireSignedInPortalClient(ctx.req);
      const [contact] = await db.select({ id: clientContacts.id })
        .from(clientContacts)
        .where(and(
          eq(clientContacts.id, input.contactId),
          eq(clientContacts.clientId, clientId),
          eq(clientContacts.tenantId, tenantId),
        ))
        .limit(1);
      if (!contact) throw new TRPCError({ code: "NOT_FOUND", message: "We couldn't find that contact. Please refresh and try again." });
      await db.transaction(async (tx) => {
        await tx.update(appointments)
          .set({ contactId: null, updatedAt: new Date() })
          .where(and(
            eq(appointments.contactId, contact.id),
            eq(appointments.clientId, clientId),
            eq(appointments.tenantId, tenantId),
            gte(appointments.scheduledStart, new Date()),
          ));
        await tx.delete(clientContacts)
          .where(and(
            eq(clientContacts.id, contact.id),
            eq(clientContacts.clientId, clientId),
            eq(clientContacts.tenantId, tenantId),
          ));
      });
      return { removed: true };
    }),

  cancelAppointment: publicProcedure
    .input(z.object({
      token: z.string().optional(),
      appointmentId: z.number(),
      /** The client saw the under-24-hours warning and confirmed (ticket 0109). */
      acceptLateFee: z.boolean().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const { clientId, tenantId } = await resolvePortalClient(db, input, ctx.req);

      const [appt] = await db.select({
        id: appointments.id, clientId: appointments.clientId, tenantId: appointments.tenantId,
        scheduledStart: appointments.scheduledStart, workflowState: appointments.workflowState, status: appointments.status,
      }).from(appointments).where(eq(appointments.id, input.appointmentId)).limit(1);

      if (!appt || appt.clientId !== clientId || appt.tenantId !== tenantId) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Appointment not found." });
      }
      if (appt.workflowState !== "scheduled" || appt.status === "cancelled") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "This appointment can no longer be cancelled online \u2014 please call the salon." });
      }
      if (new Date(appt.scheduledStart).getTime() <= Date.now()) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "This appointment has already started or passed." });
      }

      /*
       * Ticket 0109 (Andy, 30/11/2026: "Warn, then allow"). Inside 24 hours
       * the full fee applies under the service agreement: the client must
       * have seen that and confirmed, and staff find it noted on the
       * booking, where the calendar offers the fee.
       */
      const late = isLateCancellation({ scheduledStart: appt.scheduledStart });
      if (late && !input.acceptLateFee) {
        const [priced] = await db.select({ price: appointments.price }).from(appointments).where(eq(appointments.id, appt.id)).limit(1);
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: lateCancellationWarning(lateCancellationFee([priced?.price])) });
      }
      const lateNote = "Cancelled by the client in the portal with less than 24 hours' notice. The late-cancellation fee applies: charge it from this booking on the calendar.";
      await db.update(appointments).set({
        status: "cancelled", workflowState: "cancelled",
        ...(late ? { notes: sql`CONCAT_WS('\n', NULLIF(${appointments.notes}, ''), ${lateNote})` } : {}),
      }).where(eq(appointments.id, appt.id));
      return { success: true, late };
    }),

  listAvailableSlots: publicProcedure.input(z.object({ tenantId: z.number().default(1), staffId: z.number(), serviceType: z.string(), petWeightKg: z.coerce.number().optional(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), excludeAppointmentId: z.number() })).query(async ({ input }) => {
    return listRescheduleSlots(input);
  }),
  listAvailableSlotsAnyStaff: publicProcedure.input(z.object({ tenantId: z.number().default(1), serviceType: z.string(), petWeightKg: z.coerce.number().optional(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), excludeAppointmentId: z.number() })).query(async ({ input, ctx }) => {
    // "No preferred groomer": a time slot is offered if AT LEAST ONE
    // groomer/bather is free then (real calendar check, same as picking a
    // specific groomer) \u2014 merges every active groomer's individual
    // availability. The actual groomer gets assigned when the reschedule is
    // confirmed.
    const db = await getDb(); if (!db) return [];
    const activeStaff = await db.select({ id: staff.id }).from(staff)
      .where(and(eq(staff.tenantId, tenantOf(ctx, input)), eq(staff.isActive, true), inArray(staff.role, ["groomer", "bather", "owner", "manager"])));
    const perStaffSlots = await Promise.all(activeStaff.map((s: { id: number }) =>
      listRescheduleSlots({ ...input, staffId: s.id }).catch(() => [])
    ));
    const seen = new Map<number, { scheduledStart: Date; scheduledEnd: Date; durationMinutes: number }>();
    for (const slots of perStaffSlots) {
      for (const slot of slots) {
        const key = new Date(slot.scheduledStart).getTime();
        if (!seen.has(key)) seen.set(key, slot);
      }
    }
    return Array.from(seen.values()).sort((a, b) => a.scheduledStart.getTime() - b.scheduledStart.getTime());
  }),

  listReschedulableStaff: publicProcedure
    .input(z.object({ tenantId: z.number().default(1) }))
    .query(async ({ input, ctx }) => {
      // Deliberately separate from onlineBooking.listGroomerProfiles: that
      // list is scoped to staff who accept public web bookings, which can
      // be a smaller set than "everyone who actually grooms dogs here."
      // Rescheduling an existing appointment should offer every active
      // groomer/bather, not just the online-bookable subset.
      const db = await getDb();
      if (!db) return [];
      return db.select({ id: staff.id, name: staff.name })
        .from(staff)
        .where(and(eq(staff.tenantId, tenantOf(ctx, input)), eq(staff.isActive, true), inArray(staff.role, ["groomer", "bather", "owner", "manager"])))
        .orderBy(asc(staff.name));
    }),

  /**
   * How far this booking may move, when it belongs to a membership or a
   * repeat series (shared/cycleRescheduleWindow.ts). Null for a one-off.
   * The portal limits its date picker with it; rescheduleAppointment below
   * is what enforces it.
   */
  rescheduleWindow: publicProcedure
    .input(z.object({ token: z.string().optional(), appointmentId: z.number() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const { clientId, tenantId } = await resolvePortalClient(db, input, ctx.req);
      const [appt] = await db.select({
        id: appointments.id, clientId: appointments.clientId, tenantId: appointments.tenantId,
        petId: appointments.petId, membershipId: appointments.membershipId,
        recurringGroupId: appointments.recurringGroupId, scheduledStart: appointments.scheduledStart,
      }).from(appointments).where(eq(appointments.id, input.appointmentId)).limit(1);
      if (!appt || appt.clientId !== clientId || appt.tenantId !== tenantId) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Appointment not found." });
      }
      return loadCycleWindow(db, appt);
    }),

  rescheduleAppointment: publicProcedure
    .input(z.object({ token: z.string().optional(), appointmentId: z.number(), newStart: z.string() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const { clientId, tenantId } = await resolvePortalClient(db, input, ctx.req);

      const [appt] = await db.select({
        id: appointments.id, clientId: appointments.clientId, tenantId: appointments.tenantId, staffId: appointments.staffId,
        scheduledStart: appointments.scheduledStart, scheduledEnd: appointments.scheduledEnd,
        workflowState: appointments.workflowState, status: appointments.status,
        petId: appointments.petId, membershipId: appointments.membershipId, recurringGroupId: appointments.recurringGroupId,
      }).from(appointments).where(eq(appointments.id, input.appointmentId)).limit(1);

      if (!appt || appt.clientId !== clientId || appt.tenantId !== tenantId) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Appointment not found." });
      }
      if (appt.workflowState !== "scheduled" || appt.status === "cancelled") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "This appointment can no longer be rescheduled online \u2014 please call the salon." });
      }
      if (new Date(appt.scheduledStart).getTime() <= Date.now()) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "This appointment has already started or passed." });
      }
      if (new Date(appt.scheduledStart).getTime() - Date.now() < 24 * 3600000) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "This appointment is within 24 hours \u2014 please call the salon to reschedule." });
      }

      const newStart = new Date(input.newStart);
      if (Number.isNaN(newStart.getTime()) || newStart.getTime() <= Date.now()) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Please choose a valid future date and time." });
      }
      if (newStart.getTime() - Date.now() < 24 * 3600000) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "The new time needs to be at least 24 hours away \u2014 please call the salon for anything sooner." });
      }
      // A booking in a membership or repeat series stays in its week, so the
      // 4/6/8-week cycle holds (Andy and Lauren, 11/11/2026). Checked here,
      // not only in the date picker, because the picker is not a lock.
      const cycleWindow = await loadCycleWindow(db, appt);
      if (cycleWindow && !isWithinWindow(brisbaneDateKey(newStart), cycleWindow)) {
        const day = (key: string) => new Date(`${key}T12:00:00+10:00`).toLocaleDateString("en-AU", { timeZone: "Australia/Brisbane", weekday: "short", day: "numeric", month: "short" });
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `To keep this booking in its regular cycle it can move between ${day(cycleWindow.from)} and ${day(cycleWindow.to)}. For anything else, please call the salon.`,
        });
      }
      // And only a time the portal's list could have shown: an open day,
      // on the half hour, outside 9:30-11, no later than the 1pm drop-off.
      // A one-minute duration checks the start alone — the list is sized
      // by service type, not this booking's own length, so checking the
      // real length could refuse a time the list just offered.
      if (!isOfferedOnlineStart(newStart, 1)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "That time isn't available. Please pick one of the times shown." });
      }

      const durationMs = new Date(appt.scheduledEnd).getTime() - new Date(appt.scheduledStart).getTime();
      const newEnd = new Date(newStart.getTime() + durationMs);

      if (appt.staffId) {
        // No other drop-off within 30 minutes either side, as the slot
        // list offered (shared/clientBookingBuffer.ts).
        const clear = bufferedSearchWindow(newStart);
        const [conflict] = await db.select({ id: appointments.id }).from(appointments).where(and(
          eq(appointments.staffId, appt.staffId),
          eq(appointments.tenantId, tenantId),
          ne(appointments.id, appt.id),
          ne(appointments.workflowState, "cancelled"),
          ne(appointments.status, "cancelled"),
          lt(appointments.scheduledStart, clear.to),
          gt(appointments.scheduledStart, clear.from),
        )).limit(1);
        if (conflict) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "That time is no longer available. Please choose another time or call the salon." });
        }
      }

      await db.update(appointments).set({ scheduledStart: newStart, scheduledEnd: newEnd }).where(eq(appointments.id, appt.id));
      return { success: true, scheduledStart: newStart, scheduledEnd: newEnd };
    }),

  // ─── Booking from the portal ───────────────────────────────────────────
  // Andy, 24/11/2026: clients book their own dogs, and add extras, from the
  // portal, only into a groomer's free time with 30 minutes clear either
  // side (shared/clientBookingBuffer.ts). Members book their plan's groom
  // and nothing else (shared/portalSelfBooking.ts). The client and salon
  // always come from the portal sign-in via resolvePortalClient — never
  // from the request — which is what the removed onlineBooking.create got
  // wrong (9f2b02b). Bookings are held as "pending" for staff to confirm,
  // like the public /book page.

  /** What this client can book: their dogs, the services, extras, groomers. */
  bookingOptions: publicProcedure
    .input(z.object({ token: z.string().optional() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const { clientId, tenantId } = await resolvePortalClient(db, input, ctx.req);
      return loadPortalBookingOptions(db, tenantId, clientId);
    }),

  /** Free start times for one of the client's dogs on one day. */
  /**
   * Free drop-off times for one dog, or for several of the client's dogs
   * booked together (ticket 0111). Each time offered has every dog placed,
   * by the same rule the booking itself uses (shared/portalFamilyPlacement.ts).
   */
  bookingSlots: publicProcedure
    .input(z.object({
      token: z.string().optional(),
      petId: z.number().int().positive().optional(),
      serviceType: z.string().max(40).optional(),
      dogs: portalDogsSchema,
      /** Null for "any groomer". */
      staffId: z.number().int().positive().nullable(),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const { clientId, tenantId } = await resolvePortalClient(db, input, ctx.req);
      const options = await loadPortalBookingOptions(db, tenantId, clientId);
      if (!options.enabled) return [];
      const family = portalFamilyFor(options, input, []);
      if (!family.ok) return [];
      const groomerIds = portalGroomerIds(options, input.staffId);
      const durationMinutes = family.dogs[0].durationMinutes;
      const starts = buildOnlineBookingSlotStarts(input.date, durationMinutes);
      const free = await Promise.all(starts.map(async (scheduledStart) => {
        const plan = await planPortalFamily({ tenantId, groomerIds, family: family.dogs, dropOff: scheduledStart });
        if (!plan) return null;
        const scheduledEnd = new Date(Math.max(...plan.map((p) => p.scheduledEnd.getTime())));
        return { scheduledStart, scheduledEnd, durationMinutes };
      }));
      return free.filter((slot): slot is NonNullable<typeof slot> => slot !== null);
    }),

  /**
   * The first free time for one of the client's dogs, up to eight weeks
   * ahead (Andy, 24/11/2026: "a 'book next available' date button").
   * Cheap on purpose: one query per open day, the 30-minute gap checked in
   * code (shared/portalNextAvailable.ts), and the full capacity check only
   * on the times that are clear. Null when nothing is free.
   *
   * For several dogs (ticket 0111) the first dog's clear times are the
   * candidates, and each is kept only if the whole family fits.
   */
  bookingNextAvailable: publicProcedure
    .input(z.object({
      token: z.string().optional(),
      petId: z.number().int().positive().optional(),
      serviceType: z.string().max(40).optional(),
      dogs: portalDogsSchema,
      staffId: z.number().int().positive().nullable(),
    }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const { clientId, tenantId } = await resolvePortalClient(db, input, ctx.req);
      const options = await loadPortalBookingOptions(db, tenantId, clientId);
      if (!options.enabled) return null;
      const family = portalFamilyFor(options, input, []);
      if (!family.ok) return null;
      const groomerIds = portalGroomerIds(options, input.staffId);
      if (groomerIds.length === 0) return null;
      const first = family.dogs[0];
      if (family.dogs.length === 1) {
        return findNextOnlineSlot({ tenantId, groomerIds, serviceType: first.serviceType, petWeightKg: first.pet.weightKg ?? undefined });
      }
      const [tenant] = await db.select({ leadHours: tenants.onlineBookingLeadHours }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
      const notBefore = new Date(Date.now() + Number(tenant?.leadHours ?? 24) * 3600000);
      for (const dateKey of searchDayKeys(brisbaneDateKey(new Date()))) {
        if (buildOnlineBookingSlotStarts(dateKey, first.durationMinutes).length === 0) continue;
        const byGroomer = await loadDayBookingsByGroomer(tenantId, groomerIds, dateKey);
        const clear = clearCandidatesOnDay({ dateKey, durationMinutes: first.durationMinutes, groomerIds, bookingsByGroomer: byGroomer, notBefore });
        const seen = new Set<number>();
        const dropOffs = clear.map((c) => c.scheduledStart).filter((t) => (seen.has(t.getTime()) ? false : (seen.add(t.getTime()), true)));
        for (const dropOff of dropOffs.slice(0, 6)) {
          const plan = await planPortalFamily({ tenantId, groomerIds, family: family.dogs, dropOff });
          if (plan) return { date: dateKey, scheduledStart: dropOff, staffId: plan[0].staffId };
        }
      }
      return null;
    }),

  /**
   * Book one of the client's own dogs, or several together (ticket 0111,
   * Andy 01/12/2026 "whichever fits"): all dropped off at the chosen time,
   * placed by shared/portalFamilyPlacement.ts, sharing one session id so
   * the diary shows them as one family booking. Each dog is priced and
   * covered on its own, exactly as if it were booked alone.
   */
  createBooking: publicProcedure
    .input(z.object({
      token: z.string().optional(),
      petId: z.number().int().positive().optional(),
      serviceType: z.string().max(40).optional(),
      dogs: portalDogsSchema,
      staffId: z.number().int().positive().nullable(),
      scheduledStart: z.coerce.date(),
      addOnIds: z.array(z.number().int().positive()).max(10).default([]),
      notes: z.string().trim().max(500).optional(),
      /** How the client arrived (client/src/lib/bookingTouch.ts). */
      touch: bookingTouchSchema.optional(),
      /** Ticked the weight-and-price terms (shared/portalSelfBooking.ts). */
      acceptedPriceTerms: z.boolean().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const { clientId, tenantId } = await resolvePortalClient(db, input, ctx.req);
      const options = await loadPortalBookingOptions(db, tenantId, clientId);
      if (!options.enabled) throw new TRPCError({ code: "BAD_REQUEST", message: "Online booking isn't open at the moment. Please contact the salon." });
      const requested = portalBookingDogs(input);
      // Extras are chosen per booking on screen; with several dogs they are
      // added afterwards, per dog, from the upcoming booking.
      if (requested.length > 1 && input.addOnIds.length > 0) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Extras can be added to each dog after booking." });
      }
      const family = portalFamilyFor(options, input, input.addOnIds);
      if (!family.ok) throw new TRPCError({ code: family.notFound ? "NOT_FOUND" : "BAD_REQUEST", message: family.message });
      const extraIds = family.dogs.length === 1 ? family.dogs[0].addOnIds : [];
      const found = extraIds.map((id) => options.addOns.find((a) => a.id === id));
      if (found.some((a) => !a)) throw new TRPCError({ code: "BAD_REQUEST", message: "One of those extras isn't available online. Please contact the salon." });
      // A member's extras are charged, or free on Platinum and Diamond
      // (ticket 0128). Priced here from the dog's plan on the server.
      const extras = found.map((a) => ({ ...a!, price: portalExtraPrice(a!.price, family.dogs[0].pet) }));

      // Re-checked here, not trusted from the slot list: the list is a
      // minute old and another client may have taken the time since.
      const groomerIds = portalGroomerIds(options, input.staffId);
      const plan = await planPortalFamily({ tenantId, groomerIds, family: family.dogs, dropOff: input.scheduledStart });
      if (!plan) throw new TRPCError({ code: "BAD_REQUEST", message: "That time has just been taken. Please choose another." });

      // Only active dogs are offered, but the shared rule is asked anyway,
      // as on every other booking path (departedBookingCoverage.test.ts).
      const petIds = family.dogs.map((d) => d.pet.id);
      const petRows = await db.select({ id: pets.id, name: pets.name, status: pets.status }).from(pets)
        .where(and(inArray(pets.id, petIds), eq(pets.tenantId, tenantId), eq(pets.clientId, clientId)));
      const departed = petRows.length === petIds.length ? departedBookingMessage(petRows) : "Dog not found.";
      if (departed) throw new TRPCError({ code: "BAD_REQUEST", message: departed });

      await assertDogsNotAlreadyBookedThatDay(db, { tenantId, petIds, at: input.scheduledStart });

      const sessionId = plan.length > 1 ? nanoid(16) : null;
      // A priced booking records that the client agreed the price can change
      // with the dog's weight on the day (Andy, 01/12/2026).
      const termsLine = input.acceptedPriceTerms && needsPriceTerms(family.dogs) ? WEIGHT_PRICE_TERMS_NOTE : null;
      const notes = [input.notes?.trim(), plan.length > 1 ? `Booked by the client in the portal with ${plan.length} dogs.` : "Booked by the client in the portal.", termsLine].filter(Boolean).join("\n");
      const origin = bookingSourceFor(input.touch);
      // Every dog is priced and covered BEFORE anything is written, so a
      // lookup that fails cannot leave half a family booked.
      const priced: Array<{ placement: FamilyPlacement; dog: (typeof family.dogs)[number]; price: string | null; membershipId: number | null }> = [];
      for (const placement of plan) {
        const dog = family.dogs.find((d) => d.pet.id === placement.petId)!;
        // A member's groom is priced by the shared coverage rule, which
        // answers $0 for a covered dog (membershipBookingCoverage.test.ts).
        // Asked per dog, so each dog is priced as it would be booked alone.
        const coverage = await getAppointmentMembershipCoverage(db, tenantId, clientId, [dog.pet.id], dog.serviceType);
        // The dog's own tier, as quoted on the booking screen (ticket 0111).
        // The figure the client was shown: their tier's, or a regular's last
        // price (shared/regularLastPrice.ts), from the same options.
        // A member's figure stays the tier's own; coverage decides the $0.
        const shown = dog.member ? undefined : options.services.find((s: { petId: number }) => s.petId === dog.pet.id)?.services
          .find((x: { serviceType: string }) => x.serviceType === dog.serviceType)?.price;
        const estimate = shown ?? await onlineBookingPriceFor({ tenantId, serviceType: dog.serviceType, weightKg: dog.pet.weightKg ?? undefined, sizeBand: dog.pet.sizeBand, membershipTier: dog.pet.membershipTier });
        priced.push({ placement, dog, price: priceForCoveredAppointment(coverage.fullyCovered, estimate) ?? null, membershipId: coverage.membershipByPetId[dog.pet.id]?.id ?? null });
      }
      const made: Array<{ appointmentId: number; placement: FamilyPlacement; price: string | null; dog: (typeof family.dogs)[number] }> = [];
      try {
        for (const row of priced) {
          const [result] = await db.insert(appointments).values({
            tenantId, clientId, petId: row.dog.pet.id, staffId: row.placement.staffId, serviceType: row.dog.serviceType,
            scheduledStart: row.placement.scheduledStart, scheduledEnd: row.placement.scheduledEnd, notes, price: row.price,
            membershipId: row.membershipId,
            status: "pending", workflowState: "scheduled", bookedOnline: true, sessionId,
            bookingSource: origin.source, bookingCampaign: origin.campaign,
          });
          made.push({ appointmentId: (result as any).insertId as number, placement: row.placement, price: row.price, dog: row.dog });
        }
      } catch (err) {
        // All or nothing: take back any dog already written.
        const partial = made.map((m) => m.appointmentId);
        if (partial.length) await db.delete(appointments).where(and(inArray(appointments.id, partial), eq(appointments.tenantId, tenantId)));
        throw err;
      }
      const madeIds = made.map((m) => m.appointmentId);
      /*
       * Two clients can pass the check above for the same time in the same
       * instant (or one client can tap twice). Looked again now the rows
       * exist: if an EARLIER booking for a groomer sits inside the 30-minute
       * gap, this booking gives way and every dog on it is removed. Two
       * racing requests each see the other, and only the later id steps
       * back. The family's own dogs are not each other's competition.
       */
      for (const m of made) {
        const clearWindow = bufferedSearchWindow(m.placement.scheduledStart);
        const [earlier] = await db.select({ id: appointments.id }).from(appointments).where(and(
          eq(appointments.tenantId, tenantId),
          eq(appointments.staffId, m.placement.staffId),
          lt(appointments.id, m.appointmentId),
          notInArray(appointments.id, madeIds),
          inArray(appointments.status, ["confirmed", "pending"]),
          lt(appointments.scheduledStart, clearWindow.to),
          gt(appointments.scheduledStart, clearWindow.from),
        )).limit(1);
        if (earlier) {
          await db.delete(appointments).where(and(inArray(appointments.id, madeIds), eq(appointments.tenantId, tenantId)));
          throw new TRPCError({ code: "BAD_REQUEST", message: "That time has just been taken. Please choose another." });
        }
      }
      // The booking stands. Nothing below may throw it away; an extra that
      // will not save is reported back, not swallowed.
      const extrasNotAdded: string[] = [];
      for (const addOn of extras) {
        try {
          await db.insert(appointmentAddOns).values({ tenantId, appointmentId: made[0].appointmentId, pricingServiceId: addOn!.id, name: addOn!.name, unitPrice: addOn!.price, quantity: 1, createdByUserId: null });
        } catch (err) {
          console.error("[portal-booking] could not add an extra", err);
          extrasNotAdded.push(addOn!.name);
        }
      }
      for (const m of made) {
        await notifyOnlineBooking({ tenantId, clientId, petId: m.dog.pet.id, appointmentId: m.appointmentId, serviceType: m.dog.serviceType, scheduledStart: m.placement.scheduledStart, weightKg: m.dog.pet.weightKg, sizeBand: m.dog.pet.sizeBand, estimatePrice: m.price, silentForClient: true });
      }
      return {
        success: true,
        appointmentId: made[0].appointmentId,
        appointmentIds: madeIds,
        dogCount: made.length,
        scheduledStart: input.scheduledStart,
        price: made[0].price,
        member: family.dogs.every((d) => d.member),
        extrasNotAdded,
      };
    }),

  /** Extras onto one of the client's upcoming bookings. */
  addExtras: publicProcedure
    .input(z.object({ token: z.string().optional(), appointmentId: z.number().int().positive(), addOnIds: z.array(z.number().int().positive()).min(1).max(10) }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const { clientId, tenantId } = await resolvePortalClient(db, input, ctx.req);
      const [appt] = await db.select({
        id: appointments.id, clientId: appointments.clientId, tenantId: appointments.tenantId,
        scheduledStart: appointments.scheduledStart, workflowState: appointments.workflowState,
        status: appointments.status, membershipId: appointments.membershipId,
      }).from(appointments).where(eq(appointments.id, input.appointmentId)).limit(1);
      if (!appt || appt.clientId !== clientId || appt.tenantId !== tenantId) throw new TRPCError({ code: "NOT_FOUND", message: "Appointment not found." });
      if (appt.workflowState !== "scheduled" || appt.status === "cancelled" || new Date(appt.scheduledStart).getTime() - Date.now() < 24 * 3600000) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Extras can be added online up to 24 hours before the booking. Please contact the salon." });
      }
      const options = await loadPortalBookingOptions(db, tenantId, clientId);
      // The dog's plan, not only the booking's link: a MoeGo-imported or
      // staff-made booking for a member's dog can carry no membershipId.
      const [apptPet] = await db.select({ petId: appointments.petId }).from(appointments).where(eq(appointments.id, appt.id)).limit(1);
      const dog = options.pets.find((p) => p.id === apptPet?.petId);
      if (!dog) throw new TRPCError({ code: "BAD_REQUEST", message: "Extras can't be added to this booking online. Please contact the salon." });
      // A member may add extras too (ticket 0128). A dog on a plan that
      // can't be used online (paused, unpaid) still goes to the salon.
      if (dog.planState === "on_plan_not_usable") throw new TRPCError({ code: "BAD_REQUEST", message: MEMBER_EXTRAS_MESSAGE });
      const ids = Array.from(new Set(input.addOnIds));
      const found = ids.map((id) => options.addOns.find((a) => a.id === id));
      if (found.some((a) => !a)) throw new TRPCError({ code: "BAD_REQUEST", message: "One of those extras isn't available online. Please contact the salon." });
      // Charged at list price, or free on Platinum and Diamond.
      const extras = found.map((a) => ({ ...a!, price: portalExtraPrice(a!.price, dog) }));
      const existing = await db.select({ pricingServiceId: appointmentAddOns.pricingServiceId }).from(appointmentAddOns)
        .where(and(eq(appointmentAddOns.tenantId, tenantId), eq(appointmentAddOns.appointmentId, appt.id)));
      const already = new Set(existing.map((r: { pricingServiceId: number | null }) => r.pricingServiceId));
      const adding = extras.filter((a) => !already.has(a!.id));
      for (const addOn of adding) {
        await db.insert(appointmentAddOns).values({ tenantId, appointmentId: appt.id, pricingServiceId: addOn!.id, name: addOn!.name, unitPrice: addOn!.price, quantity: 1, createdByUserId: null });
      }
      return { success: true, added: adding.map((a) => a!.name) };
    }),

  // ─── Chat ───────────────────────────────────────────────────────────────
  // The assistant answers only from this client's own record and hands
  // everything else to a person. See shared/portalChat.ts for why the scope
  // is drawn where it is.
  getChat: publicProcedure
    .input(z.object({ token: z.string().optional() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const { clientId, tenantId } = await resolvePortalClient(db, input, ctx.req);
      const [thread] = await db.select().from(portalThreads)
        .where(and(eq(portalThreads.clientId, clientId), eq(portalThreads.tenantId, tenantId))).limit(1);
      if (!thread) return { messages: [], unread: 0 };
      const msgs = await db.select({
        id: portalMessages.id, sender: portalMessages.sender, body: portalMessages.body,
        handedOff: portalMessages.handedOff, createdAt: portalMessages.createdAt,
        staffName: staff.name,
      }).from(portalMessages)
        .leftJoin(staff, eq(portalMessages.staffId, staff.id))
        .where(eq(portalMessages.threadId, thread.id))
        .orderBy(portalMessages.createdAt).limit(200);
      return { messages: msgs, unread: unreadForClient(msgs, thread.clientLastReadAt) };
    }),

  markChatRead: publicProcedure
    .input(z.object({ token: z.string().optional() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const { clientId, tenantId } = await resolvePortalClient(db, input, ctx.req);
      await db.update(portalThreads).set({ clientLastReadAt: new Date() })
        .where(and(eq(portalThreads.clientId, clientId), eq(portalThreads.tenantId, tenantId)));
      return { success: true };
    }),

  /**
   * What card the client has on file, as the client themselves sees it.
   *
   * Deliberately thin: brand, last four, expiry and whether it still works.
   * No customer id, no payment-method id, nothing that would help anybody
   * who got hold of a portal link do more than they already could.
   */
  /**
   * Today's bill, for the portal's "pay for today's appointment" (Andy,
   * 11/11/2026). Nothing is shown while the service agreement is unsigned,
   * the same server-side gate the rest of the portal keeps.
   */
  todaysBill: publicProcedure
    .input(z.object({ token: z.string().optional() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const { clientId, tenantId } = await resolvePortalClient(db, input, ctx.req);
      if ((await loadPendingAgreements(db, tenantId, clientId)).length > 0) return null;
      const bill = await loadTodaysBill(db, tenantId, clientId);
      if (bill.appointmentIds.length === 0) return null;
      return {
        dogs: bill.dogs.map((d) => ({ petName: d.petName, owed: d.owedCents / 100, coveredByMembership: d.coveredByMembership })),
        owed: bill.owedCents / 100,
        ready: bill.ready,
        max: portalPayMaxCents(bill.owedCents) / 100,
      };
    }),

  /**
   * Pay today's bill, and optionally more as store credit. The amount is
   * checked against what is owing NOW, never the page; the webhook then
   * re-splits against what is owing when the money arrives, so nothing is
   * lost to a second payment (server/portalAppointmentPayment.ts).
   */
  payTodaysBill: publicProcedure
    .input(z.object({ token: z.string().optional(), amountCents: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const { clientId, tenantId } = await resolvePortalClient(db, input, ctx.req);
      if ((await loadPendingAgreements(db, tenantId, clientId)).length > 0) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Please sign the service agreement first." });
      }
      const bill = await loadTodaysBill(db, tenantId, clientId);
      if (!bill.ready) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Today's bill isn't finished yet. Please try again shortly, or pay at the counter." });
      }
      const check = checkPortalPayment({ owedCents: bill.owedCents, amountCents: input.amountCents });
      if (!check.ok) throw new TRPCError({ code: "BAD_REQUEST", message: check.error });

      const [client] = await db.select({ firstName: clients.firstName, lastName: clients.lastName, email: clients.email })
        .from(clients).where(eq(clients.id, clientId)).limit(1);
      const [salon] = await db.select({ name: tenants.name }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
      const base = await getSalonClientBaseUrl(tenantId);
      const names = bill.dogs.map((d) => d.petName).join(" & ");
      const checkout = await createPortalAppointmentCheckout({
        tenantId,
        clientId,
        clientName: [client?.firstName, client?.lastName].filter(Boolean).join(" "),
        clientEmail: client?.email ?? null,
        appointmentIds: bill.appointmentIds,
        owedCents: bill.owedCents,
        totalCents: input.amountCents,
        description: (salon?.name ?? "Grooming") + " — today's appointment for " + names
          + (check.toCreditCents > 0 ? " (includes $" + (check.toCreditCents / 100).toFixed(2) + " store credit)" : ""),
        successUrl: base + "/portal",
        cancelUrl: base + "/portal",
      });
      return { url: checkout.checkoutUrl };
    }),

  /**
   * "Pay now" on a bill in the portal (Andy, 11/11/2026). Sizes the
   * payment again at the moment of paying — never from the page — and
   * opens Stripe's own checkout for exactly what is owing. Stripe's
   * webhook posts it to the bill (server/stripePayments.ts), the same
   * path the invoice email's pay link uses.
   */
  payMyInvoice: publicProcedure
    .input(z.object({ token: z.string().optional(), invoiceId: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const { clientId, tenantId } = await resolvePortalClient(db, input, ctx.req);
      // Same gate as the rest of the portal: nothing is paid while the
      // service agreement is unsigned.
      if ((await loadPendingAgreements(db, tenantId, clientId)).length > 0) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Please sign the service agreement first." });
      }
      const [invoice] = await db.select({
        id: invoices.id, invoiceNumber: invoices.invoiceNumber, status: invoices.status,
        total: invoices.total, appointmentId: invoices.appointmentId,
      })
        .from(invoices)
        .where(and(eq(invoices.id, input.invoiceId), eq(invoices.clientId, clientId), eq(invoices.tenantId, tenantId)))
        .limit(1);
      if (!invoice) throw new TRPCError({ code: "NOT_FOUND", message: "That bill isn't on your account." });
      const today = await loadTodaysBill(db, tenantId, clientId);
      const owedCents = await portalInvoiceOwedCents(db, tenantId, invoice, new Set(today.appointmentIds));
      if (owedCents === null) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "There's nothing to pay on this bill. If you think that's wrong, please contact the salon." });
      }
      const [client] = await db.select({ firstName: clients.firstName, lastName: clients.lastName, email: clients.email })
        .from(clients).where(eq(clients.id, clientId)).limit(1);
      const base = await getSalonClientBaseUrl(tenantId);
      const checkout = await createInvoiceCheckout({
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        totalCents: owedCents,
        clientId,
        clientName: [client?.firstName, client?.lastName].filter(Boolean).join(" "),
        clientEmail: client?.email ?? null,
        membershipId: null,
        tenantId,
        successUrl: `${base}/portal/invoice-paid`,
        cancelUrl: `${base}/portal/invoice-cancelled`,
      });
      if (!checkout.checkoutUrl) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The payment page couldn't be opened. Please try again." });
      return { url: checkout.checkoutUrl, amount: owedCents / 100 };
    }),

  getMyPaymentMethod: publicProcedure
    .input(z.object({ token: z.string().optional() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const { clientId, tenantId } = await resolvePortalClient(db, input, ctx.req);

      const [client] = await db.select({
        stripeCustomerId: clients.stripeCustomerId,
        stripeDefaultPaymentMethodId: clients.stripeDefaultPaymentMethodId,
        stripeCardBrand: clients.stripeCardBrand,
        stripeCardLast4: clients.stripeCardLast4,
        stripeCardExpMonth: clients.stripeCardExpMonth,
        stripeCardExpYear: clients.stripeCardExpYear,
        stripeCardSavedAt: clients.stripeCardSavedAt,
      }).from(clients).where(and(eq(clients.id, clientId), eq(clients.tenantId, tenantId))).limit(1);
      if (!client) throw new TRPCError({ code: "NOT_FOUND", message: "Client not found" });

      const expired = isCardExpired(client, new Date());
      // Whether the salon is charging anything at all. A client with a
      // membership and no card is the case this whole screen exists for.
      const owing = await db.select({ id: memberships.id })
        .from(memberships)
        .where(and(
          eq(memberships.clientId, clientId),
          eq(memberships.tenantId, tenantId),
          inArray(memberships.status, ["active", "pending_payment", "paused"]),
          // A prepaid plan is already paid for: no "keeps your membership
          // running without anyone having to chase a payment" nudge.
          ne(memberships.paymentGateway, PREPAID_PAYMENT_GATEWAY),
        ))
        .limit(1);

      // A membership payment that has failed and not been sorted. This is
      // the client's first word of it (Andy, 25/11/2026: "a portal
      // notification to the client first about the failed payment"), so
      // it is read from the failure count itself rather than sent: it
      // shows from the first failure until the payment goes through or
      // staff resolve it, and nothing has to remember to clear it.
      const [failing] = await db.select({
        failedPaymentCount: memberships.failedPaymentCount,
        retryAt: memberships.paymentRetryScheduledAt,
        suspended: memberships.bookingSuspended,
      })
        .from(memberships)
        .where(and(
          eq(memberships.clientId, clientId),
          eq(memberships.tenantId, tenantId),
          inArray(memberships.status, ["pending_payment", "paused"]),
          gt(memberships.failedPaymentCount, 0),
        ))
        // A suspended membership is the one to tell them about, even if
        // another of theirs has failed more times and is still retrying.
        .orderBy(desc(memberships.bookingSuspended), desc(memberships.failedPaymentCount))
        .limit(1);

      return {
        description: describeCard(client),
        hasCard: canChargeOffSession(client),
        expired,
        savedAt: client.stripeCardSavedAt,
        hasMembership: owing.length > 0,
        failedPayment: failing
          ? { retryAt: failing.retryAt, suspended: Boolean(failing.suspended) }
          : null,
      };
    }),

  /**
   * A Stripe-hosted page where the client types their own card in.
   *
   * The client is taken from their portal session or their link token, never
   * from the request, so this cannot be pointed at somebody else's record.
   *
   * Nothing is charged here: Stripe Checkout in `setup` mode saves a card
   * against the customer and the webhook writes the token back. Groomigo
   * never sees or stores a card number, which is what keeps the salon out
   * of PCI scope. Same path as the staff-sent link, so a client replacing a
   * lost card and a new member joining go through identical plumbing.
   */
  createMyCardSetupLink: publicProcedure
    .input(z.object({ token: z.string().optional() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const { clientId } = await resolvePortalClient(db, input, ctx.req);
      try {
        const link = await createCardSetupLink(clientId);
        return { url: link.url };
      } catch (error) {
        // A missing or misconfigured Stripe key is the salon's problem, not
        // the client's, and the raw message can name the key.
        console.error("[portal] card setup link failed", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "We could not open the secure card page just now. Please try again, or call the salon.",
        });
      }
    }),

  sendChatMessage: publicProcedure
    .input(z.object({
      token: z.string().optional(),
      body: z.string().trim().min(1).max(2000),
      // The "Talk to a person" button: straight to the team, no assistant.
      wantsPerson: z.boolean().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const { clientId, tenantId } = await resolvePortalClient(db, input, ctx.req);

      let [thread] = await db.select().from(portalThreads)
        .where(and(eq(portalThreads.clientId, clientId), eq(portalThreads.tenantId, tenantId))).limit(1);
      if (!thread) {
        await db.insert(portalThreads).values({ tenantId, clientId, status: "open" });
        [thread] = await db.select().from(portalThreads)
          .where(and(eq(portalThreads.clientId, clientId), eq(portalThreads.tenantId, tenantId))).limit(1);
      }

      const now = new Date();
      await db.insert(portalMessages).values({
        tenantId, threadId: thread.id, sender: "client", body: input.body, handedOff: false,
      });

      // Everything the assistant is allowed to know, read fresh so it cannot
      // answer from anything but this client's current record.
      const [client] = await db.select({ firstName: clients.firstName }).from(clients).where(eq(clients.id, clientId)).limit(1);
      const [tenant] = await db.select({ name: tenants.name, phone: tenants.phone, email: tenants.email }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
      const petRows = await db.select({ name: pets.name }).from(pets)
        .where(and(eq(pets.clientId, clientId), eq(pets.status, "active")));
      const [nextAppt] = await db.select({
        start: appointments.scheduledStart, petName: pets.name, groomerName: staff.name,
      }).from(appointments)
        .innerJoin(pets, eq(appointments.petId, pets.id))
        .leftJoin(staff, eq(appointments.staffId, staff.id))
        .where(and(eq(appointments.clientId, clientId), eq(appointments.tenantId, tenantId),
          eq(appointments.workflowState, "scheduled"), gte(appointments.scheduledStart, now)))
        .orderBy(appointments.scheduledStart).limit(1);
      const [lastAppt] = await db.select({ start: appointments.scheduledStart, petName: pets.name })
        .from(appointments).innerJoin(pets, eq(appointments.petId, pets.id))
        .where(and(eq(appointments.clientId, clientId), eq(appointments.tenantId, tenantId),
          eq(appointments.workflowState, "complete")))
        .orderBy(desc(appointments.scheduledStart)).limit(1);
      const msRows = await db.select({ name: memberships.name }).from(memberships)
        .where(and(eq(memberships.clientId, clientId), eq(memberships.status, "active")));

      const label = (d: Date | null) => d ? new Date(d).toLocaleDateString("en-AU",
        { timeZone: "Australia/Brisbane", weekday: "short", day: "numeric", month: "short" }) : "";
      const time = (d: Date | null) => d ? new Date(d).toLocaleTimeString("en-AU",
        { timeZone: "Australia/Brisbane", hour: "numeric", minute: "2-digit" }) : "";

      const facts: PortalChatFacts = {
        clientFirstName: client?.firstName ?? "there",
        nextAppointment: nextAppt ? { petName: nextAppt.petName, groomerName: nextAppt.groomerName ?? null,
          whenLabel: `${label(nextAppt.start)} at ${time(nextAppt.start)}` } : null,
        lastAppointment: lastAppt ? { petName: lastAppt.petName, whenLabel: label(lastAppt.start) } : null,
        petNames: petRows.map((p: any) => p.name),
        membershipNames: msRows.map((m: any) => m.name),
        salonName: tenant?.name ?? null,
        salonPhone: tenant?.phone ?? null,
        salonEmail: tenant?.email ?? null,
        openingHoursLabel: null,
      };

      /*
       * The rules first, always: they own every answer that is a lookup.
       * Bruce's model is asked only when they would have handed the
       * message to the team, the message is one it is allowed to see,
       * and nobody asked for a person. Its answer has already been
       * through safeModelReply; null means the team answers, as before.
       * See shared/portalChat.ts.
       */
      const wantsPerson = input.wantsPerson === true || asksForPerson(input.body);
      /*
       * A plain "thank you" or "ok" gets no automatic reply (Andy,
       * 24/11/2026). The message is kept and staff still see it, but the
       * thread's status is left as it was: a thank-you after the salon
       * answered needs nobody, and one sent while a question is still
       * waiting does not take that question off the team's list.
       */
      if (!wantsPerson && isJustAcknowledgement(input.body)) {
        await db.update(portalThreads).set({ lastMessageAt: now, lastClientMessageAt: now })
          .where(eq(portalThreads.id, thread.id));
        return { success: true, handedOff: false };
      }
      let reply: PortalChatReply = wantsPerson
        // Out of hours this says when the team is back (ticket 0113).
        ? { body: portalHandoffLine(now), handedOff: true, intent: "needs_human" }
        : answerPortalMessage(input.body, facts, now);
      if (!wantsPerson && offerToModel(input.body, reply.intent)) {
        const fromModel = await answerPortalWithModel(input.body, facts);
        if (fromModel) reply = { body: fromModel, handedOff: false, intent: "needs_human" };
      }
      await db.insert(portalMessages).values({
        tenantId, threadId: thread.id, sender: "assistant", body: reply.body, handedOff: reply.handedOff,
      });
      await db.update(portalThreads).set({
        lastMessageAt: now, lastClientMessageAt: now,
        // A handed-off thread is the salon's to answer; one the assistant
        // closed out stays open but needs nobody.
        status: reply.handedOff ? "awaiting_staff" : "open",
      }).where(eq(portalThreads.id, thread.id));

      return { success: true, handedOff: reply.handedOff };
    }),
});

// ─── App Router ───────────────────────────────────────────────────────────────
export const appRouter = router({
  system: systemRouter,
  auth: authRouter,
  calendar: calendarRouter,
  workflow: workflowRouter,
  tracker: trackerRouter,
  clients: clientsRouter,
  agreements: agreementsRouter,
  clientReviews: clientReviewsRouter,
  packages: packagesRouter,
  petPaperwork: petPaperworkRouter,
  clientNotes: clientNotesRouter,
  pets: petsRouter,
  staff: staffRouter,
  memberships: membershipsRouter,
  groomNotes: groomStyleNotesRouter,
  groomingReports: groomingReportsRouter,
  groomStylePresets: groomStylePresetsRouter,
  pricing: pricingRouter,
  storeCredit: storeCreditRouter,
  retail: retailRouter,
  counterSale: counterSaleRouter,
  issueReports: issueReportsRouter,
  supportChat: supportChatRouter,
  analytics: analyticsRouter,
  analyticsExt: analyticsRouterExtended,
  migration: migrationRouter,
  clientImport: clientImportRouter,
  settings: settingsRouter,
  stripeBilling: stripeBillingRouter,
  onlineBooking: onlineBookingRouter,
  campaigns: emailCampaignsRouter,
  family: familyRouter,
  sms: smsRouter,
  clientPortal: clientPortalRouter,
  portalChat: portalChatRouter,
  sidebarCounts: sidebarCountsRouter,
  bookingRequests: bookingRequestsRouter,
  smsUsage: smsUsageRouter,
  automatedMessages: automatedMessagesRouter,
  pushSubscriptions: pushSubscriptionsRouter,
  appointmentAddOns: appointmentAddOnsRouter,
  stripeConnect: stripeConnectRouter,
  salonSignup: salonSignupRouter,
  groomigoAdmin: groomigoAdminRouter,
  salonOnboarding: salonOnboardingRouter,
  trial: trialRouter,
  revenueTargets: revenueTargetsRouter,
  workflowReview: workflowReviewRouter,
  groomQuotes: groomQuotesRouter,
  salons: salonsRouter,
  platformBilling: platformBillingRouter,
  petCodes: petCodesRouter,
  search: searchRouter,
  presence: presenceRouter,
  payments: paymentsRouter,
  stripeCards: stripeCardsRouter,
  membershipSignup: membershipSignupRouter,
  // The public New Client Form (Andy, 25/11/2026).
  newClientForm: newClientFormRouter,
  clientPhotos: clientPhotosRouter,
  waitlist: waitlistRouter,
  bookingPricing: bookingPricingRouter,
  // Portal sign-in by a code texted to the client's mobile (ticket 0108).
  portalPhoneSignIn: portalPhoneSignInRouter,
  // The late-cancellation fee (ticket 0109).
  cancellationFees: cancellationFeesRouter,
  // Mark an imported booking as a membership groom (ticket 0124).
  bookingMembership: bookingMembershipRouter,
  prepaidCredit: prepaidCreditRouter,
});

export type AppRouter = typeof appRouter;
