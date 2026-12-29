import {
  boolean,
  decimal,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  text,
  mediumtext,
  timestamp,
  datetime,
  varchar,
  index,
  uniqueIndex,
  bigint,
  date,
} from "drizzle-orm/mysql-core";

// ─── Tenants (Multi-tenant SaaS) ─────────────────────────────────────────────
export const tenants = mysqlTable("tenants", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  slug: varchar("slug", { length: 100 }).notNull().unique(),
  phone: varchar("phone", { length: 30 }),
  email: varchar("email", { length: 320 }),
  address: text("address"),
  /**
   * Shown on invoices. An Australian tax invoice over $82.50 must carry
   * the supplier's ABN. Nullable: a salon that has not entered one yet
   * gets an invoice without the line rather than an empty label.
   */
  abn: varchar("abn", { length: 20 }),
  /**
   * The /welcome steps a new salon finishes before it gets in (migration
   * 0181, 01/12/2026). The legal entity the ABN is registered to, which is
   * often not the trading name above.
   */
  legalName: varchar("legal_name", { length: 255 }),
  gstRegistered: boolean("gst_registered"),
  /**
   * The salon's own weekly revenue goal, for the expected-revenue card on
   * Analytics (fix desk 0200, migration 0193). Null until the owner sets
   * one. Not the sum of staff.revenueTarget, which is per person.
   */
  weeklyRevenueTarget: decimal("weekly_revenue_target", { precision: 10, scale: 2 }),
  /** The owner's own mobile, for Groomigo to reach them. Not shown to clients. */
  ownerMobile: varchar("owner_mobile", { length: 32 }),
  /** What they were using before: shared/salonOnboarding.ts MIGRATION_SOURCES. */
  migrationSource: varchar("migration_source", { length: 32 }),
  /** none | self | done_for_you — see MIGRATION_PLANS. */
  migrationPlan: varchar("migration_plan", { length: 32 }),
  /** Null until /welcome is finished; the app stays closed until then. */
  onboardedAt: timestamp("onboarded_at"),
  logoUrl: text("logo_url"),
  /**
   * Where a happy client is sent to leave a PUBLIC review — usually a Google
   * Business link. Null means the salon has not set one up, and the card
   * thanks them and stops rather than offering a broken link.
   */
  publicReviewUrl: varchar("public_review_url", { length: 500 }),
  brandFont: varchar("brand_font", { length: 80 }).default("Inter").notNull(),
  brandPrimary: varchar("brand_primary", { length: 16 }).default("#d61572").notNull(),
  brandAccent: varchar("brand_accent", { length: 16 }).default("#f9d4e7").notNull(),
  brandSidebar: varchar("brand_sidebar", { length: 16 }).default("#2b1830").notNull(),
  /**
   * "brand" paints the staff app in the three colours above. NULL, or
   * anything else, paints Groomigo's own teal — the default every salon
   * starts on. Read through `staffBrand` in shared/brandPalette.ts.
   */
  brandTheme: varchar("brand_theme", { length: 16 }),
  timezone: varchar("timezone", { length: 64 }).default("Australia/Brisbane").notNull(),
  subscriptionPlan: mysqlEnum("subscription_plan", ["trial", "starter", "professional", "enterprise"]).default("trial").notNull(),
  subscriptionStatus: mysqlEnum("subscription_status", ["active", "past_due", "cancelled", "trialing"]).default("trialing").notNull(),
  /**
   * When a trial stops working. NULL means this salon is not on a trial
   * — Barkin' Beautiful never was, and a paid salon no longer is —
   * which is a different thing from a trial that has run out.
   */
  trialEndsAt: timestamp("trial_ends_at"),
  /**
   * Groomigo charging this salon for Groomigo — the OPPOSITE direction to
   * stripeAccountId beside it.
   *
   * stripeAccountId is the salon's own connected account, where a dog
   * owner's money lands. These two are the salon's customer and
   * subscription on the PLATFORM account, where the salon's own money
   * leaves. A Stripe customer belongs to the account it was created on,
   * so the names carry `platform` to stop the next person reaching for
   * the obvious one and billing the wrong party.
   *
   * Null for Barkin' Beautiful, which is Andy's own salon and does not
   * pay. Null is also every salon still on trial.
   */
  platformStripeCustomerId: varchar("platform_stripe_customer_id", { length: 255 }),
  platformStripeSubscriptionId: varchar("platform_stripe_subscription_id", { length: 255 }),
  /** End of the period already paid for. A cancelled salon keeps access to it. */
  subscriptionCurrentPeriodEnd: timestamp("subscription_current_period_end"),
  onlineBookingEnabled: boolean("online_booking_enabled").default(false).notNull(),
  /** Separate from online booking: a link sent to one client, not an open diary. */
  membershipSignupEnabled: boolean("membership_signup_enabled").default(false).notNull(),
  /** Clients asking to be told when a slot frees. Takes no slot, moves no money. */
  waitlistSignupEnabled: boolean("waitlist_signup_enabled").default(false).notNull(),
  onlineBathOnlyDailyLimit: int("online_bath_only_daily_limit").default(3).notNull(),
  onlineBathCapacityPerSlot: int("online_bath_capacity_per_slot").default(3).notNull(),
  onlineBookingSlotMinutes: int("online_booking_slot_minutes").default(30).notNull(),
  onlineBookingLeadHours: int("online_booking_lead_hours").default(24).notNull(),
  /**
   * The hostname this salon's clients arrive at, when it is not a
   * subdomain of the platform domain. Null for a salon on
   * <slug>.groomigo.com, where the slug is already in the hostname.
   */
  customDomain: varchar("custom_domain", { length: 255 }),
  /**
   * The number this salon texts from and is called on. Both directions:
   * it is the only thing identifying a salon on a Twilio webhook, where
   * there is no signed-in user and no hostname. Null for a salon with no
   * messaging.
   */
  twilioNumber: varchar("twilio_number", { length: 30 }),
  /**
   * Charged per text beyond the monthly allowance. Four decimal places
   * because a per-message rate is cents, not dollars — 5.15c is 0.0515.
   *
   * NULL is NOT zero. Zero means overage is free, which is a real
   * position; NULL means nobody has set a price yet, and the salon is
   * shown "not yet priced" rather than a confident $0.00.
   */
  smsOverageRateAud: decimal("sms_overage_rate_aud", { precision: 10, scale: 4 }),
  /**
   * Never billed, never chased, never downgraded. Barkin' Beautiful is
   * not a customer — the concept is theirs. Kept separate from the plan
   * because WHAT a salon can use and WHETHER they pay are different
   * questions that come apart for partners and pilots.
   */
  billingExempt: boolean("billing_exempt").default(false).notNull(),
  /**
   * Switched off from the Groomigo admin screen (migration 0184,
   * 07/12/2026). Null means on. Locks the salon whatever its trial or
   * billing state; Barkin' Beautiful can never be suspended.
   */
  suspendedAt: timestamp("suspended_at"),
  suspendedReason: varchar("suspended_reason", { length: 255 }),
  stripeBillingMode: mysqlEnum("stripe_billing_mode", ["prototype", "live"]).default("prototype").notNull(),
  stripeConnectedAt: timestamp("stripe_connected_at"),
  /** The Express connected account this salon's clients pay into. */
  stripeAccountId: varchar("stripe_account_id", { length: 255 }),
  /** Stripe's own verdict, kept in step by the account.updated webhook. */
  stripeChargesEnabled: boolean("stripe_charges_enabled").default(false).notNull(),
  stripePayoutsEnabled: boolean("stripe_payouts_enabled").default(false).notNull(),
  stripeDetailsSubmitted: boolean("stripe_details_submitted").default(false).notNull(),
  /** What Stripe is still waiting for, as JSON, so the salon can be told. */
  stripeRequirementsDue: text("stripe_requirements_due"),
  /**
   * Groomigo's cut of each client payment, in BASIS POINTS — 250 is 2.5%.
   * Basis points rather than a percent because 0.025 and 2.5 are only
   * ever told apart by someone being charged a hundred times too much.
   * NULL means undecided; zero means deliberately nothing.
   */
  platformFeeBps: int("platform_fee_bps"),
  /**
   * The rebook nudge, off until somebody turns it on.
   *
   * False by default and deliberately: it is the only automated text
   * whose audience is clients with NO appointment, so switching it on is
   * a decision about who gets contacted rather than a setting.
   */
  rebookReminderEnabled: boolean("rebook_reminder_enabled").default(false).notNull(),
  /** How far before the expected date it lands. Three weeks, as MoeGo's was. */
  rebookReminderWeeksBefore: int("rebook_reminder_weeks_before").default(3).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
});

// ─── Users (Auth — staff accounts) ───────────────────────────────────────────
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  tenantId: int("tenant_id").references(() => tenants.id),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  passwordHash: varchar("passwordHash", { length: 255 }),
  passwordResetTokenHash: varchar("passwordResetTokenHash", { length: 255 }),
  passwordResetExpiresAt: timestamp("passwordResetExpiresAt"),
  role: mysqlEnum("role", ["user", "admin", "staff"]).default("user").notNull(),
  // IANA zone the user picked when they set up their account, e.g.
  // "Australia/Perth". Nullable: existing accounts predate the column, and a
  // null falls back to the salon's own tenants.timezone.
  timezone: varchar("timezone", { length: 64 }),
  /**
   * This user's own order for the calendar's staff columns: a comma
   * list of staff ids, read by shared/staffColumnOrder.ts. NULL means
   * no preference — groomers before bathers, then alphabetical.
   */
  staffColumnOrder: varchar("staff_column_order", { length: 512 }),
  /**
   * Stamped into every staff session token and compared on every request
   * (server/_core/sdk.ts). Bumping it signs this login out everywhere —
   * done when the password is changed or reset, so a stolen or shared
   * password stops working on every device the moment it is replaced.
   * Migration 0192. Tokens from before it carry no version and read as 0.
   */
  sessionVersion: int("session_version").default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

// ─── Staff ────────────────────────────────────────────────────────────────────
export const staff = mysqlTable("staff", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().references(() => tenants.id),
  userId: int("user_id").references(() => users.id),
  name: varchar("name", { length: 255 }).notNull(),
  email: varchar("email", { length: 320 }),
  phone: varchar("phone", { length: 30 }),
  address: text("address"),
  notes: text("notes"),
  dateOfBirth: date("date_of_birth"),
  emergencyContact: varchar("emergency_contact", { length: 255 }),
  emergencyPhone: varchar("emergency_phone", { length: 30 }),
  emergencyEmail: varchar("emergency_email", { length: 320 }),
  /** Asked for by the owner. A roster is a reasonable place for one human detail. */
  favouriteIceCream: varchar("favourite_ice_cream", { length: 100 }),
  role: mysqlEnum("role", ["owner", "groomer", "bather", "receptionist", "manager"]).default("groomer").notNull(),
  colourHex: varchar("colour_hex", { length: 7 }).default("#6366f1").notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  /**
   * Takes appointments. Separate from isActive: deactivating removes
   * someone from the platform, this only removes them from the roster.
   * Andy administers the system and does not groom.
   */
  rostered: boolean("rostered").default(true).notNull(),
  /**
   * What this person is expected to bring in. NULL means no target has been
   * set — which is not the same as a target of zero, and is why this is
   * nullable rather than defaulting to 0.00.
   */
  /**
   * Clips this person can do in a day — classic and styled grooms only.
   * Desheds go to the bathers and do not count against a groomer's day.
   * NULL means nobody has said, which is not the same as zero.
   */
  dailyClipCapacity: int("daily_clip_capacity"),
  /**
   * A different clip limit on some weekdays, as JSON like {"thu":6}.
   * NULL, or a weekday not named, means dailyClipCapacity. Fix desk 0179,
   * Lauren 17/12/2026: "Thursdays to 6 dogs max? she works 9-3".
   * Read only through shared/weekdayClipCapacity.ts. Migration 0189.
   */
  clipCapacityByWeekday: text("clip_capacity_by_weekday"),
  /* Dogs this person can bath in a day. Null means they do not bath —
     the same shape dailyClipCapacity uses for "does not clip". Added
     30/10/2026: the bath queue is what the floor waits on and nothing
     measured it. */
  dailyBathCapacity: int("daily_bath_capacity"),
  revenueTarget: decimal("revenue_target", { precision: 10, scale: 2 }),
  /**
   * What the amount above is EXPRESSED in, not how it is viewed. The staff
   * tab scales one stored target across a day, week, month or quarter, so
   * the salon maintains one number per person rather than four.
   */
  revenueTargetPeriod: mysqlEnum("revenue_target_period", ["daily", "weekly", "monthly", "quarterly"]).default("weekly").notNull(),
  xeroEmployeeId: varchar("xero_employee_id", { length: 100 }),
  onlineBookable: boolean("online_bookable").default(false).notNull(),
  onlineProfilePhotoUrl: text("online_profile_photo_url"),
  onlineBio: text("online_bio"),
  onlineServices: text("online_services"),
  onlineMaxDogsPerSlot: int("online_max_dogs_per_slot").default(1).notNull(),
  onlineMaxDogsPerDay: int("online_max_dogs_per_day").default(0).notNull(),
  /** JSON list of "HH:MM" Brisbane starts this groomer takes online; NULL = every start the salon offers (shared/groomerOnlineHours.ts). Migration 0177. */
  onlineStartTimes: text("online_start_times"),
  /** Heaviest dog (kg) this groomer takes online; NULL = no limit (shared/groomerOnlineHours.ts). Migration 0178. */
  onlineMaxWeightKg: int("online_max_weight_kg"),
  portalStatus: mysqlEnum("portal_status", ["not_invited", "invited", "awaiting_approval", "approved", "revoked"]).default("not_invited").notNull(),
  /**
   * Admin rights, and the sections they cover.
   *
   * Separate on purpose: revoking rights must not require clearing the tick
   * boxes, so restoring someone brings back what they had. Both are needed
   * to edit anything - see shared/staffPermissions.ts.
   */
  isAdmin: boolean("is_admin").default(false).notNull(),
  adminSections: json("admin_sections"),
  /**
   * Sections they may OPEN but not change. Edit already implies view, so
   * this holds only the read-only extras — a bather seeing the client
   * record to know a dog is nervous, without being able to rewrite it.
   */
  viewSections: json("view_sections"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
}, (t) => [index("idx_staff_tenant").on(t.tenantId)]);

// ─── Workflow timing review thresholds ───────────────────────────────────────
// Each salon may use the standard threshold, a pet-size preset or a breed
// override. scopeKey is canonical and tenant-unique so the same preset cannot
// be created twice for a salon.
export const workflowTimingReviewThresholds = mysqlTable("workflow_timing_review_thresholds", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().references(() => tenants.id),
  scope: mysqlEnum("scope", ["default", "size", "breed"]).notNull(),
  scopeKey: varchar("scope_key", { length: 120 }).notNull(),
  petSize: varchar("pet_size", { length: 32 }),
  breedName: varchar("breed_name", { length: 100 }),
  /* How long a dog may wait between drop-off and the start of its bath.
     Added 29/10/2026: the other four measure how long a stage TOOK, and
     nothing measured the queue in front of it. Defaulted rather than
     nullable so every existing row is valid the moment it is added. */
  waitMinutes: int("wait_minutes").default(90).notNull(),
  bathMinutes: int("bath_minutes").notNull(),
  dryMinutes: int("dry_minutes").notNull(),
  groomMinutes: int("groom_minutes").notNull(),
  totalMinutes: int("total_minutes").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
}, (t) => [
  uniqueIndex("uq_workflow_review_threshold_scope").on(t.tenantId, t.scopeKey),
  index("idx_workflow_review_threshold_tenant").on(t.tenantId),
]);

// ─── Staff Invitations and Access Audit ───────────────────────────────────────
// The raw acceptance token is emailed once and is never stored. Staff must accept
// their own account before an administrator can approve access.
export const staffInvitations = mysqlTable("staff_invitations", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().references(() => tenants.id),
  staffId: int("staff_id").notNull().references(() => staff.id),
  userId: int("user_id").references(() => users.id),
  email: varchar("email", { length: 320 }).notNull(),
  tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
  status: mysqlEnum("status", ["pending", "accepted", "approved", "revoked", "expired"]).default("pending").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  acceptedAt: timestamp("accepted_at"),
  approvedAt: timestamp("approved_at"),
  invitedByUserId: int("invited_by_user_id").notNull().references(() => users.id),
  approvedByUserId: int("approved_by_user_id").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  index("idx_staff_invitation_staff").on(t.staffId),
  index("idx_staff_invitation_tenant_status").on(t.tenantId, t.status),
]);

/** Changes made from the Groomigo admin screen, per salon (migration 0185). */
export const groomigoAdminEvents = mysqlTable("groomigo_admin_events", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull(),
  actorUserId: int("actor_user_id").notNull(),
  action: varchar("action", { length: 40 }).notNull(),
  detail: text("detail"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  index("idx_groomigo_admin_events_tenant").on(t.tenantId, t.createdAt),
]);

export const staffAccessEvents = mysqlTable("staff_access_events", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().references(() => tenants.id),
  staffId: int("staff_id").notNull().references(() => staff.id),
  invitationId: int("invitation_id").references(() => staffInvitations.id),
  actorUserId: int("actor_user_id").references(() => users.id),
  eventType: mysqlEnum("event_type", ["invited", "accepted", "approved", "revoked", "workflow_updated", "bath_priority_updated", "grooming_card_uploaded", "admin_rights_changed", "role_changed"]).notNull(),
  note: text("note"),
  appointmentId: int("appointment_id"),
  workflowFromState: varchar("workflow_from_state", { length: 32 }),
  workflowToState: varchar("workflow_to_state", { length: 32 }),
  occurredAtMs: bigint("occurred_at_ms", { mode: "number" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  index("idx_staff_access_events_staff").on(t.staffId),
  index("idx_staff_access_events_tenant").on(t.tenantId),
  index("idx_staff_access_events_appointment").on(t.appointmentId),
]);

// ─── Clients ──────────────────────────────────────────────────────────────────
export const clients = mysqlTable("clients", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().references(() => tenants.id),
  firstName: varchar("first_name", { length: 100 }).notNull(),
  lastName: varchar("last_name", { length: 100 }).notNull(),
  email: varchar("email", { length: 320 }),
  phone: varchar("phone", { length: 30 }),
  address: text("address"),
  notes: text("notes"),
  status: mysqlEnum("status", ["active", "inactive", "lapsed", "blocked"]).default("active").notNull(),
  referralSource: varchar("referral_source", { length: 100 }),
  /** When they told us to stop texting. Set from an inbound STOP reply. */
  smsOptedOutAt: timestamp("sms_opted_out_at"),
  /**
   * Per-client switches for two automated texts, from the client's
   * Preferences (Andy, 11/11/2026). NULL means they get it; a timestamp
   * means it was turned off for them, and when. Narrower than
   * smsOptedOutAt, which stops every automated text.
   */
  confirmationSmsOffAt: timestamp("confirmation_sms_off_at"),
  cancellationSmsOffAt: timestamp("cancellation_sms_off_at"),
  /**
   * The rebook nudge's claim, keyed on the CLIENT rather than a dog.
   *
   * A two-dog household makes one trip and must get one text, so the
   * thing that is spent is the household's. `rebook_reminder_for` holds
   * the expected day the text was about; that day only moves when they
   * come in again, so comparing against it gives exactly one reminder
   * per cycle and a new one next cycle.
   *
   * Claimed BEFORE the send, like the missed-call ledger: a claim spent
   * on a text that was then blocked would disqualify somebody who was
   * never contacted.
   */
  rebookReminderSentAt: timestamp("rebook_reminder_sent_at"),
  /*
   * `mode: "string"` for the same reason rescheduleSmsSentFor has it: as
   * a Date, mysql2 converts using the MACHINE clock and the column lands
   * a day out whenever the server is not on Brisbane time — the shape of
   * the bug e6a4662 fixed. decideRebookReminder compares calendar-day
   * strings from dayInZone, so a string is also what it wants back.
   */
  rebookReminderFor: date("rebook_reminder_for", { mode: "string" }),
  portalPasswordHash: text("portal_password_hash"),
  portalLoginEmail: varchar("portal_login_email", { length: 320 }),
  portalAccountStatus: mysqlEnum("portal_account_status", ["not_enabled", "setup_pending", "active", "revoked"]).default("not_enabled").notNull(),
  portalSetupTokenHash: varchar("portal_setup_token_hash", { length: 64 }),
  portalSetupExpiresAt: timestamp("portal_setup_expires_at"),
  portalLastSignedInAt: timestamp("portal_last_signed_in_at"),
  portalSessionVersion: int("portal_session_version").default(0).notNull(),
  moegoClientId: varchar("moego_client_id", { length: 100 }),
  /** MoeGo's client tags, raw: "VIP" or "BANNED, MUST PRE-PAY". See 0097. */
  moegoTags: text("moego_tags"),
  /**
   * MoeGo's free-text client note. Deliberately separate from `notes`,
   * which carries this app's own merge audit trail.
   */
  moegoNotes: text("moego_notes"),
  stripeCustomerId: varchar("stripe_customer_id", { length: 255 }),
  // A card the salon may charge off-session - weekly membership billing and
  // the payment retry both need the payment method, not just the customer.
  // Brand/last4/expiry mirror what Stripe holds so staff can talk about the
  // card at the counter, and so an expired card is skipped rather than
  // burning a retry. No card number or CVC is ever stored here.
  stripeDefaultPaymentMethodId: varchar("stripe_default_payment_method_id", { length: 255 }),
  stripeCardBrand: varchar("stripe_card_brand", { length: 40 }),
  stripeCardLast4: varchar("stripe_card_last4", { length: 4 }),
  stripeCardExpMonth: int("stripe_card_exp_month"),
  stripeCardExpYear: int("stripe_card_exp_year"),
  stripeCardSavedAt: timestamp("stripe_card_saved_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
}, (t) => [
  index("idx_clients_tenant").on(t.tenantId),
  uniqueIndex("uq_clients_tenant_portal_login_email").on(t.tenantId, t.portalLoginEmail),
]);

// ─── Additional Client Contacts ───────────────────────────────────────────────
// The client's phone remains the primary contact. This table stores optional
// additional approved contacts who may receive a manually sent pickup message.
export const clientContacts = mysqlTable("client_contacts", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().references(() => tenants.id),
  clientId: int("client_id").notNull().references(() => clients.id),
  name: varchar("name", { length: 255 }).notNull(),
  phone: varchar("phone", { length: 30 }).notNull(),
  email: varchar("email", { length: 320 }),
  relationship: varchar("relationship", { length: 100 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
}, (t) => [
  index("idx_client_contacts_tenant_client").on(t.tenantId, t.clientId),
  index("idx_client_contacts_phone").on(t.phone),
]);

// ─── Client portal access ─────────────────────────────────────────────────────
// Raw access tokens are never stored. Administrators create a temporary link and
// share it manually; issuing a new link revokes the previous active link.
export const clientPortalAccess = mysqlTable("client_portal_access", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().references(() => tenants.id),
  clientId: int("client_id").notNull().references(() => clients.id),
  tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
  status: mysqlEnum("status", ["active", "revoked", "expired"]).default("active").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  lastAccessedAt: timestamp("last_accessed_at"),
  issuedByUserId: int("issued_by_user_id").notNull().references(() => users.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  index("idx_client_portal_access_client").on(t.clientId),
  index("idx_client_portal_access_tenant_status").on(t.tenantId, t.status),
]);

/**
 * What MoeGo calls each member of staff, per salon.
 *
 * Points at a staff ID rather than a name: the map used to be name-to-name,
 * so renaming Steph to Stephanie Baldwin on 12/10/2026 meant moving the
 * alias target by hand or 383 bath bookings stopped resolving.
 *
 * `moegoName` is stored normalised — trimmed, lower case, whitespace
 * collapsed — because that is the only form the lookup uses.
 */
export const moegoStaffAliases = mysqlTable("moego_staff_aliases", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().references(() => tenants.id),
  /** Normalised. See shared/moegoStaffAlias.ts. */
  moegoName: varchar("moego_name", { length: 200 }).notNull(),
  staffId: int("staff_id").notNull().references(() => staff.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("uq_moego_staff_alias_name").on(t.tenantId, t.moegoName),
  index("idx_moego_staff_alias_tenant").on(t.tenantId),
]);

// ─── Pets ─────────────────────────────────────────────────────────────────────
export const pets = mysqlTable("pets", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().references(() => tenants.id),
  clientId: int("client_id").notNull().references(() => clients.id),
  name: varchar("name", { length: 100 }).notNull(),
  species: mysqlEnum("species", ["dog", "cat", "other"]).default("dog").notNull(),
  breed: varchar("breed", { length: 100 }),
  weightKg: decimal("weight_kg", { precision: 5, scale: 2 }),
  /**
   * Size band, as distinct from a measured weight.
   *
   * Derived from the service MoeGo booked the dog under, because MoeGo puts
   * no weight in any export we can reach. Ids match MEMBERSHIP_WEIGHT_BANDS
   * so the salon has one size vocabulary, not two.
   */
  sizeBand: mysqlEnum("size_band", ["small", "small_medium", "medium", "large", "extra_large", "giant"]),
  /** "moego_service" or "manual". An import never overwrites "manual". */
  sizeBandSource: varchar("size_band_source", { length: 32 }),
  coatType: varchar("coat_type", { length: 100 }),
  colour: varchar("colour", { length: 100 }),
  dateOfBirth: timestamp("date_of_birth"),
  gender: mysqlEnum("gender", ["male", "female", "unknown"]).default("unknown").notNull(),
  desexed: boolean("desexed").default(false).notNull(),
  vaccineExpiry: timestamp("vaccine_expiry"),
  behaviourNotes: text("behaviour_notes"),
  groomingNotes: text("grooming_notes"),
  preferredGroomerId: int("preferred_groomer_id").references(() => staff.id),
  /**
   * Not a real customer's dog.
   *
   * Link (1574) is Andy's own, kept so that testing has somewhere to land
   * that is not a paying client. Without this his fixture appointments are
   * indistinguishable from real ones — one of them has counted as a
   * completed groom for Charlotte Purcell since 05/10/2026, and the
   * usual-groomer backfill treats completed grooms as evidence.
   *
   * Excluded from figures and from inference, NOT from the board: the
   * point of a test dog is being able to see him while testing.
   */
  isTest: boolean("is_test").default(false).notNull(),
  moegoClientId: varchar("moego_pet_id", { length: 100 }),
  moeGoPetCodes: json("moego_pet_codes"),
  /**
   * The tags MoeGo shows beside a dog's name, raw: "✂5f, #7f, No cologne,
   * SENSITIVE". Distinct from moeGoPetCodes above, which holds MoeGo's
   * internal numeric code IDs. Parsed for display by shared/petCodes.ts.
   */
  moegoCodeLabels: text("moego_code_labels"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  alertLevel: mysqlEnum("alert_level", ["ok", "caution", "danger"]).default("ok").notNull(),
  photoContentType: varchar("photo_content_type", { length: 50 }),
  photoData: mediumtext("photo_data"),
  warnings: text("warnings"),
  weight: decimal("weight", { precision: 5, scale: 2 }),
  familyGroupId: int("family_group_id"),
  /**
   * "archived" since 10/11/2026 (migration 0166): a dog that no longer
   * comes, or a duplicate record. Hidden from booking and lists, history
   * kept, restorable. NOT the same as departed, which means passed away.
   * See shared/petArchive.ts.
   */
  status: mysqlEnum("status", ["active", "departed", "archived"]).default("active").notNull(),
  departedAt: timestamp("departed_at"),
  archivedAt: timestamp("archived_at"),
  archivedByUserId: int("archived_by_user_id"),
}, (t) => [index("idx_pets_client").on(t.clientId), index("idx_pets_tenant").on(t.tenantId)]);

// ─── Appointments ─────────────────────────────────────────────────────────────
export const appointments = mysqlTable("appointments", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().references(() => tenants.id),
  clientId: int("client_id").notNull().references(() => clients.id),
  petId: int("pet_id").notNull().references(() => pets.id),
  staffId: int("staff_id").references(() => staff.id),
  /**
   * Who to ring about THIS booking. Null means the client themselves, which
   * is the default and the truth for every appointment made before contacts
   * existed. See clientContacts.
   */
  contactId: int("contact_id"),
  serviceType: mysqlEnum("service_type", ["classic_groom", "styled_groom", "bath_only", "fft", "nail_trim", "daycare", "deshed", "other"]).default("classic_groom").notNull(),
  scheduledStart: timestamp("scheduled_start").notNull(),
  scheduledEnd: timestamp("scheduled_end").notNull(),
  actualStart: timestamp("actual_start"),
  actualEnd: timestamp("actual_end"),
  workflowState: mysqlEnum("workflow_state", ["scheduled", "checked_in", "waiting_for_bath", "bathing", "waiting_for_dry", "drying", "waiting_for_groom", "grooming", "ready", "complete", "cancelled", "no_show"]).default("scheduled").notNull(),
  trackerToken: varchar("tracker_token", { length: 64 }).unique(),
  trackerSmsSent: boolean("tracker_sms_sent").default(false).notNull(),
  estimatedPickupAt: timestamp("estimated_pickup_at"),
  /**
   * When the dog HAS to be gone by, because the client said so. Distinct
   * from estimatedPickupAt, which is when we think the groom will finish.
   * Null for almost every booking.
   */
  collectBy: timestamp("collect_by"),
  notes: text("notes"),
  membershipId: int("membership_id").references(() => memberships.id),
  /**
   * Amount COLLECTED, from MoeGo's net sales. Not what was charged - see
   * grossPrice. Null means no figure was ever recorded, which is not the same
   * as zero; paymentStatus says which.
   */
  price: decimal("price", { precision: 10, scale: 2 }),
  /** Amount CHARGED, before discounts and non-payment (MoeGo gross sales). */
  grossPrice: decimal("gross_price", { precision: 10, scale: 2 }),
  /**
   * Staff discount. 5, 10, 15 or 20 — validated in
   * shared/appointmentDiscount.ts, not by the column type. When set,
   * preDiscountPrice holds the original and price holds what the client
   * pays, so family totals and split bills pick the discount up
   * automatically.
   */
  discountPercent: int("discount_percent"),
  /**
   * A flat dollar discount on the booking, beside discountPercent above.
   * That one is the 5/10/15/20 staff ladder; this is "take $20 off",
   * which the ladder cannot express. One or the other, never both.
   */
  discountAmount: decimal("discount_amount", { precision: 10, scale: 2 }),
  /** Why. Required whenever discountPercent is set; enforced in shared/. */
  discountReason: varchar("discount_reason", { length: 200 }),
  /**
   * What `price` was immediately before the discount. Deliberately NOT
   * grossPrice, which already means "charged before non-payment" for
   * imported rows — see migration 0064.
   */
  preDiscountPrice: decimal("pre_discount_price", { precision: 10, scale: 2 }),
  discountAppliedByUserId: int("discount_applied_by_user_id"),
  discountAppliedAt: timestamp("discount_applied_at"),
  /**
   * What this dog is actually being charged, when the worked-out figure
   * is wrong.
   *
   * The bill is normally price + this dog's own add-ons, which is right
   * nearly always. But a figure agreed at the counter does not always
   * decompose into a catalogue price and a list of extras — goodwill, a
   * job far worse than booked, an old quote honoured. Set, this replaces
   * the computed total outright; null means compute it as usual.
   *
   * A discount still applies on top: the override is what the work came
   * to, the discount is what the client is forgiven.
   */
  billedTotalOverride: decimal("billed_total_override", { precision: 10, scale: 2 }),
  /** Why. Required whenever the override is set; enforced in shared/. */
  billedOverrideReason: varchar("billed_override_reason", { length: 255 }),
  billedOverrideByUserId: int("billed_override_by_user_id"),
  billedOverrideAt: timestamp("billed_override_at"),
  /** Whether the money arrived, per MoeGo. Null where MoeGo has no view. */
  paymentStatus: mysqlEnum("payment_status", ["unpaid", "partial", "paid"]),
  status: mysqlEnum("status", ["confirmed", "pending", "cancelled", "no_show"]).default("confirmed").notNull(),
  moegoAppointmentId: varchar("moego_appointment_id", { length: 100 }),
  /**
   * The public booked this themselves.
   *
   * The online daily cap rations how much of the diary strangers may
   * take. Without this flag it counted every appointment the groomer
   * had, so the cap meant "no online bookings once the day has 6 dogs"
   * rather than "up to 6 online bookings".
   */
  bookedOnline: boolean("booked_online").default(false).notNull(),
  /** Where an online booking came from, e.g. "Meta ad" (shared/bookingSource.ts). NULL for older and staff bookings. Migration 0179. */
  bookingSource: varchar("booking_source", { length: 100 }),
  /** The ad's utm_campaign, or the referring host for "Other". Migration 0179. */
  bookingCampaign: varchar("booking_campaign", { length: 150 }),
  /** Paid from the client's store credit when completed; NULL = pay on the day. Migration 0180. */
  payWithStoreCredit: boolean("pay_with_store_credit"),
  sessionId: varchar("session_id", { length: 64 }),
  recurringGroupId: varchar("recurring_group_id", { length: 64 }),
  /**
   * A walk-in nail clip or quick bath, in and out in ten minutes.
   *
   * One boolean rather than two new service_type values: that enum is
   * named in 54 places and adding to it means auditing every switch and
   * map over it. nail_trim and bath_only already say what the WORK is;
   * this says it was a walk-in, so a $25 quick bath is still tellable
   * from a $70 booked one in reporting.
   *
   * NOT NULL with a default, like 27 of the 28 booleans here and like
   * booked_online on this same table. Nullable would give a two-state
   * fact three states: every pre-existing row would be NULL rather than
   * false, and `eq(isQuick, false)` would silently drop all ~15,000 of
   * them out of exactly the reporting this column exists for.
   */
  isQuick: boolean("is_quick").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  cageNumber: int("cage_number"),
  tagNumber: int("tag_number"),
  bathStaffId: int("bath_staff_id"),
  bathPriority: int("bath_priority"),
  bathQueueOrder: int("bath_queue_order"),
  bathGroupId: varchar("bath_group_id", { length: 64 }),
  dryStaffId: int("dry_staff_id"),
  workflowAddOns: text("workflow_add_ons"),
  checkedInAt: bigint("checked_in_at", { mode: "number" }),
  stageStartedAt: bigint("stage_started_at", { mode: "number" }),
  bathingStartedAt: bigint("bathing_started_at", { mode: "number" }),
  bathingCompletedAt: bigint("bathing_completed_at", { mode: "number" }),
  dryingStartedAt: bigint("drying_started_at", { mode: "number" }),
  dryingCompletedAt: bigint("drying_completed_at", { mode: "number" }),
  groomingStartedAt: bigint("grooming_started_at", { mode: "number" }),
  groomingCompletedAt: bigint("grooming_completed_at", { mode: "number" }),
  readyAt: bigint("ready_at", { mode: "number" }),
  completedAt: bigint("completed_at", { mode: "number" }),
  pickedUpAt: bigint("picked_up_at", { mode: "number" }),
  reminderSentAt: timestamp("reminder_sent_at"),
  /**
   * When the client was texted to say this appointment is booked. NULL
   * means never. The only guard against a duplicate send, so it is
   * claimed in the same statement that sends — see
   * server/bookingConfirmation.ts.
   */
  confirmationSmsSentAt: timestamp("confirmation_sms_sent_at"),
  reminder4dSentAt: timestamp("reminder_4d_sent_at"),
  reminder2dSentAt: timestamp("reminder_2d_sent_at"),
  reminderMorningSentAt: timestamp("reminder_morning_sent_at"),
  /**
   * When the client was texted to say this booking is cancelled.
   *
   * Claimed in the same conditional UPDATE that sends, like
   * confirmationSmsSentAt. CLEARED when the booking goes back to a live
   * state: a dog cancelled, reinstated and cancelled again is two real
   * cancellations and the client needs to hear about both.
   */
  cancellationSmsSentAt: timestamp("cancellation_sms_sent_at"),
  /**
   * The appointment DAY the client was last told about, after a move.
   *
   * A date rather than a stamp because the rule is about the day, not
   * the moment. Andy, 04/11/2026: only a change of DAY is worth a text —
   * staff shuffle the board by minutes all day long. Holding the day
   * makes the guard exact and idempotent: re-saving the same move
   * matches and stays silent, a genuine second move does not.
   */
  // `mode: "string"` so it stays the calendar day it is. Left as a Date,
  // mysql2 converts it using the MACHINE clock — the exact shape of the
  // timezone bug commit e6a4662 fixed, and it would land this column a
  // day out whenever the server is not on Brisbane time. Same mode as
  // vaccinations.administeredOn, for the same reason.
  rescheduleSmsSentFor: date("reschedule_sms_sent_for", { mode: "string" }),
  /**
   * WHEN that was sent, which the day alone cannot tell you.
   *
   * The dedupe is "has this client already been told about this day in
   * the last few minutes", because the calendar moves a family one row
   * at a time and each save would otherwise text again. Without the
   * timestamp the same guard would silence a genuine second move to the
   * same weekday a month later.
   */
  rescheduleSmsSentAt: timestamp("reschedule_sms_sent_at"),
}, (t) => [
  index("idx_appt_tenant_date").on(t.tenantId, t.scheduledStart),
  index("idx_appt_staff").on(t.staffId),
  index("idx_appt_pet").on(t.petId),
  /**
   * For releasing a contact's future bookings in clients.removeContact,
   * which filters contactId = ? AND scheduledStart >= now(). Equality
   * column leads so the range can narrow what follows.
   */
  index("idx_appt_contact").on(t.contactId, t.scheduledStart),
  /**
   * For the client list's booking count, last groom and next booking,
   * which group over (tenantId, clientId IN (...)). Without it that is a
   * TableFullScan of every appointment on every page load.
   */
  index("idx_appt_tenant_client").on(t.tenantId, t.clientId),
]);

// ─── Workflow Logs (Pet Tracker history) ──────────────────────────────────────
export const workflowLogs = mysqlTable("workflow_logs", {
  id: int("id").autoincrement().primaryKey(),
  appointmentId: int("appointment_id").notNull().references(() => appointments.id),
  fromState: mysqlEnum("from_state", ["scheduled", "checked_in", "waiting_for_bath", "bathing", "waiting_for_dry", "drying", "waiting_for_groom", "grooming", "ready", "complete", "cancelled", "no_show"]),
  toState: mysqlEnum("to_state", ["scheduled", "checked_in", "waiting_for_bath", "bathing", "waiting_for_dry", "drying", "waiting_for_groom", "grooming", "ready", "complete", "cancelled", "no_show"]).notNull(),
  changedByStaffId: int("changed_by_staff_id").references(() => staff.id),
  changedAtMs: bigint("changed_at_ms", { mode: "number" }),
  changedAt: timestamp("changed_at").defaultNow().notNull(),
  notes: text("notes"),
}, (t) => [index("idx_workflow_appt").on(t.appointmentId)]);

// ─── Memberships ──────────────────────────────────────────────────────────────
export const memberships = mysqlTable("memberships", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().references(() => tenants.id),
  clientId: int("client_id").notNull().references(() => clients.id),
  petId: int("pet_id").notNull().references(() => pets.id),
  name: varchar("name", { length: 255 }).notNull(),
  tier: mysqlEnum("tier", ["diamond", "platinum", "gold", "silver", "bronze"]).notNull(),
  serviceType: mysqlEnum("service_type", ["classic", "styled"]).default("classic").notNull(),
  billingCycleWeeks: int("billing_cycle_weeks").default(1).notNull(),
  /**
   * Weekly or monthly. `pricePerCycle` always holds the WEEKLY rate
   * whichever this says; the monthly figure is derived by
   * shared/membershipBillingCycle.ts so the two cannot drift.
   */
  billingCycle: mysqlEnum("billing_cycle", ["weekly", "monthly"]).default("weekly").notNull(),
  appointmentIntervalWeeks: int("appointment_interval_weeks"),
  pricePerCycle: decimal("price_per_cycle", { precision: 10, scale: 2 }).notNull(),
  status: mysqlEnum("status", ["active", "paused", "cancelled", "pending_payment", "expired"]).default("active").notNull(),
  paymentGateway: mysqlEnum("payment_gateway", ["square", "stripe", "cash", "other"]).default("square").notNull(),
  gatewaySubscriptionId: varchar("gateway_subscription_id", { length: 255 }),
  nextBillingDate: timestamp("next_billing_date"),
  failedPaymentCount: int("failed_payment_count").default(0).notNull(),
  lastFailedPaymentAt: timestamp("last_failed_payment_at"),
  bookingSuspended: boolean("booking_suspended").default(false).notNull(),
  paymentRetryScheduledAt: datetime("payment_retry_scheduled_at"),
  /**
   * How a deliberate pause ends: after N cycles, on a date, or when
   * somebody says so.
   *
   * Marks a pause as CHOSEN rather than imposed — `status = "paused"`
   * also means "suspended for not paying". It records intent and is
   * not a safety check on its own: the sweep additionally refuses any
   * row carrying a failure count or a booking suspension, which is the
   * half that actually protects the money path. See
   * shared/membershipPause.ts.
   */
  pauseMode: mysqlEnum("pause_mode", ["cycles", "date", "manual"]),
  /** When billing restarts. Null for a pause that waits for a person. */
  pauseResumesAt: datetime("pause_resumes_at"),
  pausedAt: datetime("paused_at"),
  moegoMembershipId: varchar("moego_membership_id", { length: 100 }),
  stripeSubscriptionId: varchar("stripe_subscription_id", { length: 255 }),
  startedAt: timestamp("started_at").defaultNow().notNull(),
  cancelledAt: timestamp("cancelled_at"),
  /** A human has seen the failed-payment notification; it stays listed until resolved. */
  noticeReadAt: timestamp("notice_read_at"),
  noticeReadByUserId: int("notice_read_by_user_id"),
  isTest: boolean("is_test").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
}, (t) => [index("idx_membership_tenant").on(t.tenantId), index("idx_membership_client").on(t.clientId)]);

/**
 * A membership moving to another plan — an upgrade or a downgrade — today
 * or on a day the client chose (Andy, 10/12/2026). Kept after it is
 * applied, so the record shows what the client was on before.
 * `effective_on` is the salon's calendar day, YYYY-MM-DD, not an instant.
 * Applied by the daily payment-retry sweep. See shared/membershipPlanChange.ts.
 */
export const membershipPlanChanges = mysqlTable("membership_plan_changes", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull(),
  membershipId: int("membership_id").notNull(),
  fromTier: varchar("from_tier", { length: 20 }).notNull(),
  fromServiceType: varchar("from_service_type", { length: 20 }).notNull(),
  fromName: varchar("from_name", { length: 255 }).notNull(),
  fromPrice: decimal("from_price", { precision: 10, scale: 2 }).notNull(),
  toTier: varchar("to_tier", { length: 20 }).notNull(),
  toServiceType: varchar("to_service_type", { length: 20 }).notNull(),
  toName: varchar("to_name", { length: 255 }).notNull(),
  toPrice: decimal("to_price", { precision: 10, scale: 2 }).notNull(),
  toIntervalWeeks: int("to_interval_weeks"),
  effectiveOn: varchar("effective_on", { length: 10 }).notNull(),
  status: mysqlEnum("status", ["scheduled", "applied", "cancelled", "failed"]).default("scheduled").notNull(),
  note: varchar("note", { length: 500 }),
  createdByUserId: int("created_by_user_id"),
  appliedAt: timestamp("applied_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  index("idx_plan_changes_due").on(t.status, t.effectiveOn),
  index("idx_plan_changes_membership").on(t.membershipId),
]);

// ─── Pricing & Services (Phase 1 foundation) ──────────────────────────────────
// These editable catalogues are intentionally additive. Existing appointments,
// memberships and historical prices continue to use their established fields until
// a separately tested Phase 3 cutover reads from these records.
/**
 * The salon's own pet-code vocabulary — "✂5f", "SENSITIVE", "PLUCK EARS".
 *
 * A vocabulary, not an authority. `pets.moego_code_labels` stays free text
 * and a groomer can still type a code that is not in here (Andy,
 * 22/10/2026); this supplies the meaning, the colour and the picker. An
 * unknown code renders as itself, exactly as it did before the table
 * existed.
 *
 * It replaces shared/petCodeMeanings.ts, a 111-entry map transcribed from
 * MoeGo by hand, which said of itself that it would fall behind.
 *
 * `code` joins to the text on the pet, so it carries the unique index.
 */
export const petCodes = mysqlTable("pet_codes", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull(),
  /** The badge a groomer reads. Matches the text in moego_code_labels. */
  code: varchar("code", { length: 80 }).notNull(),
  /** What the shorthand stands for: "Nervous", "#5f blade". */
  description: varchar("description", { length: 255 }),
  colourHex: varchar("colour_hex", { length: 16 }),
  /**
   * The badge's text colour, when the salon chose one. NULL is automatic:
   * black or white, whichever contrasts more with colourHex. Andy,
   * 11/11/2026, on black-on-red: "can't be read very well".
   */
  textColourHex: varchar("text_colour_hex", { length: 16 }),
  sortOrder: int("sort_order").default(0).notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  /**
   * A Warning rather than a Code: drawn as a bright red badge and put
   * in the red warning box on the appointment and the workflow board.
   * Andy, 10/11/2026. See shared/petCodeWarnings.ts for the rule.
   */
  isWarning: boolean("is_warning").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
}, (t) => [
  uniqueIndex("uq_pet_codes_tenant_code").on(t.tenantId, t.code),
  index("idx_pet_codes_tenant_active").on(t.tenantId, t.isActive),
]);

export type PetCode = typeof petCodes.$inferSelect;

/**
 * Which dogs a membership covers.
 *
 * `memberships.petId` names one dog; 27 of the salon's 151 active plans
 * are priced for a household. "Silver+ (x2)" at $58 a week is two dogs
 * on one fee, not two memberships — so without this the second dog's
 * grooms carry no membership, are counted as paying, and leave their
 * share of the subscription out of every membership figure.
 *
 * Holds EVERY covered dog, including the plan's own `petId`, so the
 * answer to "which dogs does this plan cover" is one query with
 * nothing to reconcile. `memberships.petId` stays as the primary dog
 * because every existing query reads it.
 */
export const membershipPets = mysqlTable("membership_pets", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull(),
  membershipId: int("membership_id").notNull(),
  petId: int("pet_id").notNull(),
  /** A plan covering a dog is a money decision, so it says who decided. */
  addedByUserId: int("added_by_user_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("uq_membership_pets").on(t.membershipId, t.petId),
  index("idx_membership_pets_tenant_pet").on(t.tenantId, t.petId),
]);

export type MembershipPet = typeof membershipPets.$inferSelect;

export const pricingServices = mysqlTable("pricing_services", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().references(() => tenants.id),
  catalogueType: mysqlEnum("catalogue_type", ["service", "add_on"]).notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  code: varchar("code", { length: 80 }).notNull(),
  description: text("description"),
  priceMode: mysqlEnum("price_mode", ["fixed", "range", "from", "quote"]).default("fixed").notNull(),
  priceAud: decimal("price_aud", { precision: 10, scale: 2 }),
  priceMaxAud: decimal("price_max_aud", { precision: 10, scale: 2 }),
  durationMinutes: int("duration_minutes"),
  legacyServiceType: varchar("legacy_service_type", { length: 50 }),
  weightBand: varchar("weight_band", { length: 80 }),
  isActive: boolean("is_active").default(true).notNull(),
  sortOrder: int("sort_order").default(0).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
}, (t) => [
  uniqueIndex("uq_pricing_services_tenant_code").on(t.tenantId, t.code),
  index("idx_pricing_services_tenant_type").on(t.tenantId, t.catalogueType),
]);

export const membershipPlans = mysqlTable("membership_plans", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().references(() => tenants.id),
  name: varchar("name", { length: 255 }).notNull(),
  code: varchar("code", { length: 80 }).notNull(),
  tier: varchar("tier", { length: 50 }).notNull(),
  serviceVariant: varchar("service_variant", { length: 80 }),
  weightBand: varchar("weight_band", { length: 80 }),
  weeklyPriceAud: decimal("weekly_price_aud", { precision: 10, scale: 2 }).notNull(),
  billingCycleWeeks: int("billing_cycle_weeks").default(1).notNull(),
  appointmentIntervalWeeks: int("appointment_interval_weeks").notNull(),
  /**
   * How many dogs the weekly price covers. 1 for every ordinary plan;
   * 2 for the salon's "X2" convention, where one row is priced for two.
   * Explicit because a price must not be decided by parsing a name.
   */
  coversPets: int("covers_pets").default(1).notNull(),
  description: text("description"),
  isActive: boolean("is_active").default(true).notNull(),
  sortOrder: int("sort_order").default(0).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
}, (t) => [
  uniqueIndex("uq_membership_plans_tenant_code").on(t.tenantId, t.code),
  index("idx_membership_plans_tenant_active").on(t.tenantId, t.isActive),
]);

// ─── Membership Payments ──────────────────────────────────────────────────────
export const membershipPayments = mysqlTable("membership_payments", {
  id: int("id").autoincrement().primaryKey(),
  membershipId: int("membership_id").notNull().references(() => memberships.id),
  amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
  status: mysqlEnum("status", ["paid", "failed", "refunded", "pending"]).default("pending").notNull(),
  gatewayPaymentId: varchar("gateway_payment_id", { length: 255 }),
  stripePaymentIntentId: varchar("stripe_payment_intent_id", { length: 255 }),
  stripeInvoiceId: varchar("stripe_invoice_id", { length: 255 }),
  /**
   * The Stripe invoice this row BOOKED, set only on a paid row, NULL
   * otherwise. A unique index on it is what stops one charge being booked
   * twice when Stripe's `invoice.paid` and `invoice.payment_succeeded`
   * arrive together — see migration 0094. It is deliberately not the same
   * as stripeInvoiceId, which failed rows also carry and may repeat.
   */
  paidInvoiceKey: varchar("paid_invoice_key", { length: 255 }),
  failureReason: text("failure_reason"),
  paidAt: timestamp("paid_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// ─── Pet Membership Events (departed-pet audit trail) ─────────────────────────
export const petMembershipEvents = mysqlTable("pet_membership_events", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().references(() => tenants.id),
  clientId: int("client_id").notNull().references(() => clients.id),
  petId: int("pet_id").notNull().references(() => pets.id),
  membershipId: int("membership_id").references(() => memberships.id),
  replacementPetId: int("replacement_pet_id").references(() => pets.id),
  eventType: mysqlEnum("event_type", ["pet_marked_departed", "membership_removed", "membership_transferred"]).notNull(),
  note: text("note"),
  changedByUserId: int("changed_by_user_id").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  index("idx_pet_membership_events_pet").on(t.petId),
  index("idx_pet_membership_events_membership").on(t.membershipId),
  index("idx_pet_membership_events_client").on(t.clientId),
]);

// ─── Invoices ─────────────────────────────────────────────────────────────────
export const invoices = mysqlTable("invoices", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().references(() => tenants.id),
  clientId: int("client_id").notNull().references(() => clients.id),
  appointmentId: int("appointment_id").references(() => appointments.id),
  membershipId: int("membership_id").references(() => memberships.id),
  invoiceNumber: varchar("invoice_number", { length: 50 }).notNull(),
  subtotal: decimal("subtotal", { precision: 10, scale: 2 }).notNull(),
  taxAmount: decimal("tax_amount", { precision: 10, scale: 2 }).default("0").notNull(),
  total: decimal("total", { precision: 10, scale: 2 }).notNull(),
  status: mysqlEnum("status", ["draft", "sent", "paid", "overdue", "cancelled"]).default("draft").notNull(),
  paymentMethod: mysqlEnum("payment_method", ["square", "stripe", "cash", "eftpos", "bank_transfer"]),
  stripeCheckoutSessionId: varchar("stripe_checkout_session_id", { length: 255 }),
  stripeCheckoutUrl: text("stripe_checkout_url"),
  paidAt: timestamp("paid_at"),
  dueAt: timestamp("due_at"),
  /**
   * When this invoice was emailed, and where to. `status` has a 'sent'
   * value that nothing ever wrote, so until now "has the client been
   * sent their bill?" could only be answered from somebody's sent folder.
   * The address is kept as well as the time because it is often typed at
   * the counter, and a bill that went to a typo needs to be visible as
   * such.
   */
  emailedAt: timestamp("emailed_at"),
  emailedTo: varchar("emailed_to", { length: 320 }),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
}, (t) => [index("idx_invoice_tenant").on(t.tenantId), index("idx_invoice_client").on(t.clientId)]);

// ─── Invoice Line Items ───────────────────────────────────────────────────────
/**
 * Which appointments an invoice covers.
 *
 * `invoices.appointment_id` holds one and cannot express a household
 * paying once for two dogs — which is what Create Bills produced two
 * bills for. That column stays for every invoice already raised; this
 * table is the authority going forward, and a single-dog invoice gets a
 * row here too so the duplicate-bill check has one place to look.
 */
export const invoiceAppointments = mysqlTable("invoice_appointments", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull(),
  invoiceId: int("invoice_id").notNull(),
  appointmentId: int("appointment_id").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("uq_invoice_appt").on(t.invoiceId, t.appointmentId),
  index("idx_invoice_appt_appointment").on(t.appointmentId),
  index("idx_invoice_appt_tenant").on(t.tenantId),
]);

export type InvoiceAppointment = typeof invoiceAppointments.$inferSelect;

export const invoiceLineItems = mysqlTable("invoice_line_items", {
  id: int("id").autoincrement().primaryKey(),
  invoiceId: int("invoice_id").notNull().references(() => invoices.id),
  description: varchar("description", { length: 255 }).notNull(),
  quantity: decimal("quantity", { precision: 8, scale: 2 }).default("1").notNull(),
  unitPrice: decimal("unit_price", { precision: 10, scale: 2 }).notNull(),
  lineTotal: decimal("line_total", { precision: 10, scale: 2 }).notNull(),
  productId: int("product_id").references(() => retailProducts.id),
});

// ─── Membership Accounts Receivable Ledger ────────────────────────────────────
// Positive payment and credit entries reduce the amount owed; groom-value and
// debit entries represent the value delivered to the membership.
export const membershipLedgerEntries = mysqlTable("membership_ledger_entries", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().references(() => tenants.id),
  membershipId: int("membership_id").notNull().references(() => memberships.id),
  appointmentId: int("appointment_id").references(() => appointments.id),
  invoiceId: int("invoice_id").references(() => invoices.id),
  entryType: mysqlEnum("entry_type", ["payment", "groom_value", "credit_adjustment", "debit_adjustment"]).notNull(),
  amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
  source: mysqlEnum("source", ["stripe", "moego_import", "manual", "cash", "system"]).default("manual").notNull(),
  externalReference: varchar("external_reference", { length: 255 }),
  note: text("note"),
  occurredAt: timestamp("occurred_at").defaultNow().notNull(),
  createdByUserId: int("created_by_user_id").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  index("idx_membership_ledger_membership").on(t.membershipId),
  index("idx_membership_ledger_tenant_date").on(t.tenantId, t.occurredAt),
  index("idx_membership_ledger_invoice").on(t.invoiceId),
]);

// ─── Stripe Event Audit ───────────────────────────────────────────────────────
// Records only Stripe event identifiers and Groomigo relationships. Raw webhook
// payloads, card data and Stripe secrets are never persisted.
export const stripeEvents = mysqlTable("stripe_events", {
  id: int("id").autoincrement().primaryKey(),
  stripeEventId: varchar("stripe_event_id", { length: 255 }).notNull().unique(),
  eventType: varchar("event_type", { length: 120 }).notNull(),
  tenantId: int("tenant_id").notNull().references(() => tenants.id),
  clientId: int("client_id").references(() => clients.id),
  membershipId: int("membership_id").references(() => memberships.id),
  invoiceId: int("invoice_id").references(() => invoices.id),
  processedAt: timestamp("processed_at").defaultNow().notNull(),
}, (t) => [index("idx_stripe_events_tenant").on(t.tenantId)]);

// ─── Retail Products ──────────────────────────────────────────────────────────
export const retailProducts = mysqlTable("retail_products", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().references(() => tenants.id),
  name: varchar("name", { length: 255 }).notNull(),
  sku: varchar("sku", { length: 100 }),
  description: text("description"),
  category: varchar("category", { length: 100 }),
  priceAud: decimal("price_aud", { precision: 10, scale: 2 }).notNull(),
  costAud: decimal("cost_aud", { precision: 10, scale: 2 }),
  stockQty: int("stock_qty").default(0).notNull(),
  reorderThreshold: int("reorder_threshold").default(5).notNull(),
  imageUrl: text("image_url"),
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
}, (t) => [index("idx_product_tenant").on(t.tenantId)]);

// ─── Timesheets ───────────────────────────────────────────────────────────────
export const timesheets = mysqlTable("timesheets", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().references(() => tenants.id),
  staffId: int("staff_id").notNull().references(() => staff.id),
  clockIn: timestamp("clock_in").notNull(),
  clockOut: timestamp("clock_out"),
  breakMinutes: int("break_minutes").default(0).notNull(),
  totalMinutes: int("total_minutes"),
  notes: text("notes"),
  xeroSynced: boolean("xero_synced").default(false).notNull(),
  xeroTimesheetId: varchar("xero_timesheet_id", { length: 100 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [index("idx_timesheet_staff").on(t.staffId)]);

// ─── Pet Photos ───────────────────────────────────────────────────────────────
// ─── Uploaded Images (generic DB-backed blob store) ────────────────────────────
// Drop-in replacement for the external Forge storage used by storagePut/
// storageGet, which isn't configured in this environment. Anything that used
// to get a random {key, url} pair from Forge can instead store the image
// here under a random key and serve it back by that same key \u2014 the calling
// code barely needs to change.
export const uploadedImages = mysqlTable("uploaded_images", {
  id: int("id").autoincrement().primaryKey(),
  storageKey: varchar("storage_key", { length: 255 }).notNull(),
  photoData: mediumtext("photo_data").notNull(),
  photoContentType: varchar("photo_content_type", { length: 50 }).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [uniqueIndex("uq_uploaded_images_key").on(t.storageKey)]);

export const petPhotos = mysqlTable("pet_photos", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().references(() => tenants.id),
  petId: int("pet_id").notNull().references(() => pets.id),
  appointmentId: int("appointment_id").references(() => appointments.id),
  url: text("url").notNull(),
  storageKey: text("storage_key"),
  caption: text("caption"),
  photoData: mediumtext("photo_data"),
  photoContentType: varchar("photo_content_type", { length: 50 }),
  takenAt: timestamp("taken_at").defaultNow().notNull(),
}, (t) => [index("idx_photo_pet").on(t.petId)]);

// ─── Staff Blockouts (unavailability / leave) ────────────────────────────────
export const staffBlockouts = mysqlTable("staff_blockouts", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().references(() => tenants.id),
  staffId: int("staff_id").notNull().references(() => staff.id),
  blockoutDate: timestamp("blockout_date").notNull(), // the calendar date (time portion ignored for full-day)
  startTime: varchar("start_time", { length: 5 }), // "HH:MM" — null means full day
  endTime: varchar("end_time", { length: 5 }),     // "HH:MM" — null means full day
  isFullDay: boolean("is_full_day").default(true).notNull(),
  reason: varchar("reason", { length: 255 }),
  /**
   * Shared by every day of one blocked-out range, so "the 9th to the
   * 20th" can be edited or cancelled as the single decision it was.
   * Null on rows created one day at a time, which is all nine that
   * predate this.
   */
  groupId: varchar("group_id", { length: 36 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [index("idx_blockout_staff").on(t.staffId), index("idx_blockout_tenant_date").on(t.tenantId, t.blockoutDate), index("idx_blockout_group").on(t.groupId)]);

// ─── Groom Style Notes ───────────────────────────────────────────────────────
export const groomStyleNotes = mysqlTable("groom_style_notes", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().references(() => tenants.id),
  petId: int("pet_id").notNull().references(() => pets.id),
  appointmentId: int("appointment_id").references(() => appointments.id),
  staffId: int("staff_id").references(() => staff.id),
  note: text("note").notNull(),
  serviceType: varchar("service_type", { length: 50 }),
  bladeSize: varchar("blade_size", { length: 20 }),
  combSize: varchar("comb_size", { length: 20 }),
  bodyLength: varchar("body_length", { length: 50 }),
  headStyle: varchar("head_style", { length: 100 }),
  faceStyle: varchar("face_style", { length: 100 }),
  earStyle: varchar("ear_style", { length: 100 }),
  legStyle: varchar("leg_style", { length: 100 }),
  tailStyle: varchar("tail_style", { length: 100 }),
  warnings: text("warnings"),
  alertLevel: varchar("alert_level", { length: 20 }),
  presetId: int("preset_id"),
  photoUrl: text("photo_url"),
  photoKey: varchar("photo_key", { length: 500 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [index("idx_style_notes_pet").on(t.petId), index("idx_style_notes_tenant").on(t.tenantId)]);

// ─── Groom Style Presets ─────────────────────────────────────────────────────
export const groomStylePresets = mysqlTable("groom_style_presets", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().references(() => tenants.id),
  name: varchar("name", { length: 150 }).notNull(),
  serviceType: varchar("service_type", { length: 50 }),
  bladeSize: varchar("blade_size", { length: 20 }),
  combSize: varchar("comb_size", { length: 20 }),
  bodyLength: varchar("body_length", { length: 50 }),
  headStyle: varchar("head_style", { length: 100 }),
  faceStyle: varchar("face_style", { length: 100 }),
  earStyle: varchar("ear_style", { length: 100 }),
  tailStyle: varchar("tail_style", { length: 100 }),
  legStyle: varchar("leg_style", { length: 100 }),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [index("idx_preset_tenant").on(t.tenantId)]);

// ─── Email Campaigns ────────────────────────────────────────────────────────
export const emailCampaigns = mysqlTable("email_campaigns", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  subject: varchar("subject", { length: 500 }).notNull(),
  previewText: varchar("preview_text", { length: 500 }),
  bodyHtml: text("body_html").notNull(),
  bodyText: text("body_text"),
  audienceFilter: text("audience_filter"), // JSON stored as text
  status: mysqlEnum("status", ["draft", "scheduled", "sending", "sent", "cancelled"]).notNull().default("draft"),
  scheduledAt: timestamp("scheduled_at"),
  sentAt: timestamp("sent_at"),
  totalRecipients: int("total_recipients").default(0),
  totalSent: int("total_sent").default(0),
  totalOpened: int("total_opened").default(0),
  totalClicked: int("total_clicked").default(0),
  createdBy: int("created_by"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
}, (t) => [index("idx_campaign_tenant").on(t.tenantId)]);
export type EmailCampaign = typeof emailCampaigns.$inferSelect;

export const emailCampaignSends = mysqlTable("email_campaign_sends", {
  id: int("id").autoincrement().primaryKey(),
  campaignId: int("campaign_id").notNull(),
  clientId: int("client_id").notNull(),
  email: varchar("email", { length: 320 }).notNull(),
  status: mysqlEnum("status", ["pending", "sent", "failed", "bounced"]).notNull().default("pending"),
  resendMessageId: varchar("resend_message_id", { length: 255 }),
  openedAt: timestamp("opened_at"),
  clickedAt: timestamp("clicked_at"),
  sentAt: timestamp("sent_at"),
  errorMessage: text("error_message"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [index("idx_send_campaign").on(t.campaignId), index("idx_send_client").on(t.clientId)]);
export type EmailCampaignSend = typeof emailCampaignSends.$inferSelect;

export const emailUnsubscribes = mysqlTable("email_unsubscribes", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull(),
  clientId: int("client_id"),
  email: varchar("email", { length: 320 }).notNull(),
  unsubscribedAt: timestamp("unsubscribed_at").defaultNow().notNull(),
  reason: varchar("reason", { length: 500 }),
}, (t) => [index("idx_unsub_tenant").on(t.tenantId)]);
export type EmailUnsubscribe = typeof emailUnsubscribes.$inferSelect;

// ─── Migration Jobs ───────────────────────────────────────────────────────────
export const migrationJobs = mysqlTable("migration_jobs", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().references(() => tenants.id),
  type: mysqlEnum("type", ["csv_import", "moego_extract"]).notNull(),
  status: mysqlEnum("status", ["pending", "running", "completed", "failed"]).default("pending").notNull(),
  totalRecords: int("total_records").default(0).notNull(),
  processedRecords: int("processed_records").default(0).notNull(),
  errorCount: int("error_count").default(0).notNull(),
  errorLog: text("error_log"),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// ─── Grooming Reports ───────────────────────────────────────────────────────────
export const groomingReports = mysqlTable("grooming_reports", {
  id: int("id").autoincrement().primaryKey(),
  appointmentId: int("appointment_id").notNull().references(() => appointments.id),
  petId: int("pet_id").notNull().references(() => pets.id),
  tenantId: int("tenant_id").notNull().references(() => tenants.id),
  // Overall feedback
  overallRating: mysqlEnum("overall_rating", ["pawfect", "great", "good", "okay", "difficult"]).default("good"),
  mood: varchar("mood", { length: 500 }), // comma-separated tags e.g. "Happy,Well behaved"
  additionalNote: text("additional_note"),
  groomerNotes: text("groomer_notes"),
  // Pet conditions
  coatCondition: mysqlEnum("coat_condition", ["excellent", "good", "fair", "poor", "matted"]),
  skinCondition: mysqlEnum("skin_condition", ["excellent", "good", "fair", "irritated", "flaky"]),
  eyeCondition: mysqlEnum("eye_condition", ["bright_clear", "mild_discharge", "needs_vet"]),
  earCondition: mysqlEnum("ear_condition", ["clean", "mild_buildup", "dirty", "needs_vet"]),
  nailCondition: mysqlEnum("nail_condition", ["trimmed", "long", "very_long", "broken"]),
  teethCondition: mysqlEnum("teeth_condition", ["clean", "mild_tartar", "heavy_tartar", "needs_vet"]),
  // Showcase photos
  beforePhotoUrl: text("before_photo_url"),
  beforePhotoKey: varchar("before_photo_key", { length: 255 }),
  afterPhotoUrl: text("after_photo_url"),
  afterPhotoKey: varchar("after_photo_key", { length: 255 }),
  // Further photos beyond before/after (teeth, a lump, a hot spot): a JSON
  // array of {key, caption}. Read and written only through
  // shared/groomingExtraPhotos.ts. Migration 0183.
  extraPhotos: text("extra_photos"),
  // Recommended frequency
  recommendedFrequencyWeeks: int("recommended_frequency_weeks"),
  // Status
  status: mysqlEnum("status", ["draft", "sent"]).default("draft").notNull(),
  sentAt: timestamp("sent_at"),
  // The token in the card's public share link. Null until someone first asks
  // to share the report; see shared/groomingShareToken.ts for why it is long
  // and unguessable rather than merely unique.
  shareToken: varchar("share_token", { length: 32 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
}, (t) => [
  index("idx_report_appt").on(t.appointmentId),
  index("idx_report_pet").on(t.petId),
  uniqueIndex("uniq_grooming_report_share_token").on(t.shareToken),
]);

// ─── Client portal chat ───────────────────────────────────────────────────────
/**
 * One thread per client. Read state is two "last read at" timestamps rather
 * than unread counters, so a count is always derived from the messages and
 * cannot drift away from them.
 */
export const portalThreads = mysqlTable("portal_threads", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().references(() => tenants.id),
  clientId: int("client_id").notNull().references(() => clients.id),
  status: mysqlEnum("status", ["open", "awaiting_staff", "closed"]).default("open").notNull(),
  lastMessageAt: timestamp("last_message_at"),
  lastClientMessageAt: timestamp("last_client_message_at"),
  staffLastReadAt: timestamp("staff_last_read_at"),
  /** Who opened it last — a message looked at and not acted on is attributable. */
  staffLastReadByUserId: int("staff_last_read_by_user_id"),
  clientLastReadAt: timestamp("client_last_read_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
}, (t) => [
  uniqueIndex("uq_portal_threads_tenant_client").on(t.tenantId, t.clientId),
  index("idx_portal_threads_tenant_status").on(t.tenantId, t.status),
]);

export const portalMessages = mysqlTable("portal_messages", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().references(() => tenants.id),
  threadId: int("thread_id").notNull().references(() => portalThreads.id),
  /** Who wrote it. "assistant" is the salon's automated first reply. */
  sender: mysqlEnum("sender", ["client", "assistant", "staff"]).notNull(),
  staffId: int("staff_id").references(() => staff.id),
  body: text("body").notNull(),
  /** True when the assistant could not answer and promised a human would. */
  handedOff: boolean("handed_off").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  index("idx_portal_messages_thread").on(t.threadId, t.createdAt),
  index("idx_portal_messages_tenant").on(t.tenantId, t.createdAt),
]);

// ─── Type exports ─────────────────────────────────────────────────────────────
export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
export type Tenant = typeof tenants.$inferSelect;
export type Staff = typeof staff.$inferSelect;
export type Client = typeof clients.$inferSelect;
export type Pet = typeof pets.$inferSelect;
export type Appointment = typeof appointments.$inferSelect;
export type WorkflowLog = typeof workflowLogs.$inferSelect;
export type Membership = typeof memberships.$inferSelect;
export type MembershipPayment = typeof membershipPayments.$inferSelect;
export type PetMembershipEvent = typeof petMembershipEvents.$inferSelect;
export type Invoice = typeof invoices.$inferSelect;
export type RetailProduct = typeof retailProducts.$inferSelect;
export type Timesheet = typeof timesheets.$inferSelect;
export type PetPhoto = typeof petPhotos.$inferSelect;
export type MigrationJob = typeof migrationJobs.$inferSelect;
export type StaffBlockout = typeof staffBlockouts.$inferSelect;
export type GroomStyleNote = typeof groomStyleNotes.$inferSelect;
export type GroomingReport = typeof groomingReports.$inferSelect;
export type GroomStylePreset = typeof groomStylePresets.$inferSelect;
// ─── Family Groups ────────────────────────────────────────────────────────────
export const familyGroups = mysqlTable("family_groups", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  name: varchar("name", { length: 255 }),
  createdAt: timestamp("created_at").defaultNow(),
});

// ─── Type exports ─────────────────────────────────────────────────────────────
export type FamilyGroup = typeof familyGroups.$inferSelect;

// ─── SMS Logs ─────────────────────────────────────────────────────────────────
export const smsLogs = mysqlTable("sms_logs", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  clientId: int("client_id").references(() => clients.id),
  appointmentId: int("appointment_id").references(() => appointments.id),
  toNumber: varchar("to_number", { length: 30 }).notNull(),
  body: text("body").notNull(),
  twilioSid: varchar("twilio_sid", { length: 64 }),
  status: mysqlEnum("status", ["sent", "delivered", "failed", "pending", "received"]).default("pending").notNull(),
  // Appended, never reordered: MySQL stores an enum by ORDINAL, so
  // moving a value silently relabels every existing row.
  /*
   * "rebook" is APPENDED, and that is not cosmetic: MySQL stores an enum
   * by its index, so inserting a value in the middle would silently
   * re-map every existing row to the neighbouring label. Added 07/11/2026
   * with migration 0162. Logging these as "custom" instead would have
   * been cheaper and wrong — smsLogs IS the Messages thread staff read,
   * and an automated nudge must not be indistinguishable from a message
   * a person typed.
   */
  type: mysqlEnum("type", ["reminder", "confirmation", "ready_pickup", "payment_failed", "tracker", "custom", "campaign", "inbound", "cancellation", "reschedule", "rebook"]).default("custom").notNull(),
  direction: mysqlEnum("direction", ["outbound", "inbound"]).default("outbound").notNull(),
  replyIntent: mysqlEnum("reply_intent", ["confirm", "cancel", "unknown"]),
  processedAt: timestamp("processed_at"),
  readAt: timestamp("read_at"),
  /** Who opened it. Distinct from processedByUserId, which is who actioned a review. */
  readByUserId: int("read_by_user_id"),
  /**
   * FIRST read — written once, never cleared. Marking unread resets `readAt`
   * above; this is what survives it, so "who opened this and did not return
   * it" is still answerable afterwards.
   */
  firstReadAt: timestamp("first_read_at"),
  firstReadByUserId: int("first_read_by_user_id"),
  /**
   * Handed to a person on the salon floor. Points at `staff`, not `users`:
   * four of the bathing team have no login at all, and `staff.role` is the
   * salon's structure while `users.role` is the platform's.
   */
  assignedStaffId: int("assigned_staff_id"),
  assignedAt: timestamp("assigned_at"),
  assignedByUserId: int("assigned_by_user_id"),
  reviewAction: mysqlEnum("review_action", ["confirm", "cancel"]),
  processedByUserId: int("processed_by_user_id").references(() => users.id),
  errorMessage: text("error_message"),
  sentAt: timestamp("sent_at").defaultNow().notNull(),
}, (t) => [index("idx_sms_tenant").on(t.tenantId), index("idx_sms_client").on(t.clientId), index("idx_sms_logs_assigned").on(t.tenantId, t.assignedStaffId)]);

export type SmsLog = typeof smsLogs.$inferSelect;

// ─── Missed Calls (landline voicemail-to-text, via Twilio) ────────────────────
/**
 * A starred conversation. Keyed by the thread key getThreads groups on:
 * "client:<id>", or "number:<phone>" when the number is not a client.
 * Starred is the presence of the row — unstarring deletes it.
 */
/**
 * One mass text send. requestId is generated by the browser and unique per
 * tenant, so a retried request resumes the existing batch rather than
 * texting everyone twice.
 */
export const massTextBatches = mysqlTable("mass_text_batches", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull(),
  requestId: varchar("request_id", { length: 64 }).notNull(),
  body: text("body").notNull(),
  audience: text("audience"),
  status: mysqlEnum("status", ["sending", "complete", "failed"]).default("sending").notNull(),
  sentByUserId: int("sent_by_user_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  completedAt: timestamp("completed_at"),
}, (t) => [uniqueIndex("uq_mass_text_batches_request").on(t.tenantId, t.requestId)]);

/**
 * Who a batch is going to. Written as "pending" BEFORE anything is sent,
 * so a crash still leaves the intended list; resuming skips "sent".
 */
export const massTextRecipientRows = mysqlTable("mass_text_recipients", {
  id: int("id").autoincrement().primaryKey(),
  batchId: int("batch_id").notNull(),
  clientId: int("client_id"),
  phone: varchar("phone", { length: 32 }).notNull(),
  status: mysqlEnum("status", ["pending", "sent", "failed"]).default("pending").notNull(),
  errorMessage: text("error_message"),
  sentAt: timestamp("sent_at"),
}, (t) => [uniqueIndex("uq_mass_text_recipients_batch_phone").on(t.batchId, t.phone)]);

export const messageThreadStars = mysqlTable("message_thread_stars", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull(),
  threadKey: varchar("thread_key", { length: 80 }).notNull(),
  starredByUserId: int("starred_by_user_id"),
  starredAt: timestamp("starred_at").defaultNow().notNull(),
}, (t) => [uniqueIndex("uq_message_thread_stars_tenant_key").on(t.tenantId, t.threadKey)]);

export const missedCalls = mysqlTable("missed_calls", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  clientId: int("client_id").references(() => clients.id),
  // The specific person who called, when it's a secondary contact (e.g. a
  // client's spouse) rather than the client themselves \u2014 clientId still
  // points at the household/client record so their pets resolve correctly,
  // but the client's own name shouldn't overwrite who was actually on the
  // phone. Null when the caller was the client, or unrecognised.
  callerName: varchar("caller_name", { length: 255 }),
  fromNumber: varchar("from_number", { length: 30 }).notNull(),
  recordingUrl: text("recording_url"),
  transcriptText: text("transcript_text"),
  transcriptionStatus: mysqlEnum("transcription_status", ["pending", "completed", "failed"]).default("pending").notNull(),
  twilioCallSid: varchar("twilio_call_sid", { length: 64 }),
  readAt: timestamp("read_at"),
  /** Who opened it — accountability for a voicemail looked at but not returned. */
  readByUserId: int("read_by_user_id"),
  /**
   * FIRST read — written once, never cleared. Marking unread resets `readAt`
   * above; this is what survives it, so "who opened this and did not return
   * it" is still answerable afterwards.
   */
  firstReadAt: timestamp("first_read_at"),
  firstReadByUserId: int("first_read_by_user_id"),
  /**
   * Handed to a person on the salon floor. Points at `staff`, not `users`:
   * four of the bathing team have no login at all, and `staff.role` is the
   * salon's structure while `users.role` is the platform's.
   */
  assignedStaffId: int("assigned_staff_id"),
  assignedAt: timestamp("assigned_at"),
  assignedByUserId: int("assigned_by_user_id"),
  receivedAt: timestamp("received_at").defaultNow().notNull(),
}, (t) => [index("idx_missed_calls_tenant").on(t.tenantId), index("idx_missed_calls_client").on(t.clientId), index("idx_missed_calls_assigned").on(t.tenantId, t.assignedStaffId)]);

export type MissedCall = typeof missedCalls.$inferSelect;

// ─── Store Credit (client prepaid balance, ledger-based) ──────────────────────
export const storeCreditTransactions = mysqlTable("store_credit_transactions", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().references(() => tenants.id),
  clientId: int("client_id").notNull().references(() => clients.id),
  amount: decimal("amount", { precision: 10, scale: 2 }).notNull(), // +ve = credit added, -ve = credit used
  type: mysqlEnum("type", ["credit_added", "appointment_deduction", "refund", "adjustment"]).notNull(),
  method: varchar("method", { length: 50 }), // cash, bank_transfer, card, other — only set for credit_added
  appointmentId: int("appointment_id").references(() => appointments.id),
  note: text("note"),
  createdByUserId: int("created_by_user_id").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  index("idx_store_credit_tenant_client").on(t.tenantId, t.clientId),
]);

export type StoreCreditTransaction = typeof storeCreditTransactions.$inferSelect;

// ─── Pet weight history ───────────────────────────────────────────────────────
// `pets.weight_kg` holds ONE figure, overwritten on every edit, so the salon
// can say what a dog weighs and never what it weighed. That is a commercial
// problem as well as a welfare one: weight feeds getAutoDurationMinutes, so a
// dog that has grown is quietly being under-booked.
//
// One row per weighing, never updated. The pet's own weight_kg stays as the
// CURRENT value — everything that prices or times a groom reads it, and
// nothing should have to aggregate history to answer "how big is this dog".
// Recording a weight writes both: the row here, and the pet's current figure.
//
// `appointment_id` is nullable because a dog can be weighed at the counter
// without a booking, and `recorded_by_user_id` because the MoeGo backfill has
// no author.
//
// Deliberately NOT a tenant-wide "weights" table: cadence, pricing and welfare
// all belong to the dog, and shared/petWeightHistory.ts reads it per pet.
export const petWeights = mysqlTable("pet_weights", {
  id: int("id").autoincrement().primaryKey(),
  // No .references() on purpose, matching the .sql and nine tables before
  // it. Drizzle uses them only to emit DDL, and the hand-written migration
  // declares no constraints — leaving them here would have drizzle-kit try
  // to add real foreign keys against live data when the snapshot chain is
  // eventually repaired. Real FKs would also make pets.remove and
  // clients.delete throw for any dog that has ever been weighed, which is
  // exactly the duplicate-dog case pets.remove exists for.
  tenantId: int("tenant_id").notNull(),
  petId: int("pet_id").notNull(),
  weightKg: decimal("weight_kg", { precision: 5, scale: 2 }).notNull(),
  recordedAt: timestamp("recorded_at").defaultNow().notNull(),
  // Unpopulated for now: no caller sends one, and an unvalidated id that
  // nothing checks against the tenant is worse than a null. The column
  // stays so the first caller needs no migration.
  appointmentId: int("appointment_id"),
  recordedByUserId: int("recorded_by_user_id"),
  note: varchar("note", { length: 255 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  // Leads with tenant, then the dog, then time — which is exactly how the
  // history is read, newest first for one pet.
  index("idx_pet_weights_tenant_pet_at").on(t.tenantId, t.petId, t.recordedAt),
]);

export type PetWeight = typeof petWeights.$inferSelect;

// ─── Appointment payments (split payments) ────────────────────────────────────
// One row per transaction, so a booking can be settled in more than one go:
// part cash part card, a deposit then the balance, or the two owners of a
// two-dog booking each paying for their own dog. A multi-dog booking is
// several `appointments` rows sharing a sessionId, each with its own price, so
// paying per dog needs no extra structure here.
//
// `clientId` is the PAYER, normally the appointment's client but not always.
// `amount` may be negative: that is a refund, kept as its own row rather than
// by editing the original, so the counter's history survives.
//
// appointments.paymentStatus is DERIVED from the sum of these rows - see
// shared/splitPayments.ts. Never set it by hand.
export const appointmentPayments = mysqlTable("appointment_payments", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().references(() => tenants.id),
  appointmentId: int("appointment_id").notNull().references(() => appointments.id),
  clientId: int("client_id").notNull().references(() => clients.id),
  amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
  method: mysqlEnum("method", ["cash", "eftpos", "card", "stripe", "bank_transfer", "store_credit", "other"]).notNull(),
  /** Stripe payment intent, receipt number, or whatever ties it to the till. */
  reference: varchar("reference", { length: 255 }),
  note: varchar("note", { length: 255 }),
  recordedByUserId: int("recorded_by_user_id").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  index("idx_appointment_payments_appointment").on(t.appointmentId),
  index("idx_appointment_payments_tenant_created").on(t.tenantId, t.createdAt),
  index("idx_appointment_payments_client").on(t.clientId),
]);

export type AppointmentPayment = typeof appointmentPayments.$inferSelect;

// ─── System notifications ─────────────────────────────────────────────────────
/**
 * Things the SALON should know, as distinct from work a person must do.
 *
 * Deliberately not a column on `clients`: a client finishing their portal
 * signup is the first of these and the next will not be about a client at
 * all. `readAt` is salon-wide — once anybody has seen it, the salon has.
 */
export const systemNotifications = mysqlTable("system_notifications", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull(),
  kind: mysqlEnum("kind", ["client_portal_activated", "staff_invited", "staff_account_created", "membership_signup_requested", "online_booking_received", "pet_passed_membership_review"]).notNull(),
  clientId: int("client_id"),
  readAt: timestamp("read_at"),
  readByUserId: int("read_by_user_id"),
  /** Who caused it. Null when the actor is not a platform user — a client
   *  setting up their own portal is the obvious case. */
  actorUserId: int("actor_user_id"),
  /** One line of context written at the time, e.g. "Bailey Clifford (bather)". */
  detail: varchar("detail", { length: 500 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [index("idx_system_notifications_tenant_read").on(t.tenantId, t.readAt)]);

export type SystemNotification = typeof systemNotifications.$inferSelect;

// ─── Client-side error/failure diagnostics ────────────────────────────────────
// Captures the kinds of failure that are otherwise invisible: a blank page
// (bundle failed to load/parse before React ever ran, so no in-app error is
// possible), a React render crash, or an unhandled JS exception. Reported by
// a small inline script in index.html that runs independently of the main
// bundle, plus a global window.onerror/unhandledrejection handler and the
// top-level ErrorBoundary — see client/src/main.tsx and ErrorBoundary.tsx.
export const clientErrorLogs = mysqlTable("client_error_logs", {
  id: int("id").autoincrement().primaryKey(),
  /**
   * Appended only, never reordered: MySQL and TiDB store an enum as the
   * ordinal of its position, so inserting a value in the middle silently
   * relabels every existing row.
   */
  kind: mysqlEnum("kind", ["stuck_loading", "window_error", "unhandled_rejection", "react_error_boundary", "trpc_query_error", "trpc_mutation_error"]).notNull(),
  message: text("message"),
  stack: text("stack"),
  url: varchar("url", { length: 512 }),
  userAgent: varchar("user_agent", { length: 512 }),
  connectionType: varchar("connection_type", { length: 30 }), // navigator.connection?.effectiveType, e.g. "3g", "4g" — helps confirm/rule out a network cause
  msSincePageLoad: int("ms_since_page_load"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type ClientErrorLog = typeof clientErrorLogs.$inferSelect;

// ─── Missed-call auto-text ledger (once per phone number, enforced by the DB) ─
// One row per phone number that has been sent the missed-call auto-reply. The
// UNIQUE key on (tenant_id, phone_e164) is what guarantees the text goes out
// at most once: the voice-no-answer handler inserts the claim BEFORE sending
// and only sends if the insert won, so a duplicate-key error is a definitive
// "already texted" regardless of webhook retries, concurrent calls or
// restarts. See drizzle/0060_missed_call_auto_texts.sql for why the previous
// sms_logs body-scan could not provide that guarantee.
export const missedCallAutoTexts = mysqlTable("missed_call_auto_texts", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().default(1),
  phoneE164: varchar("phone_e164", { length: 30 }).notNull(),
  firstCallSid: varchar("first_call_sid", { length: 64 }),
  // "claimed" means the row was written but the send outcome is not known yet
  // (or the process died mid-send). It still blocks further sends, by design:
  // never texting twice matters more here than guaranteeing a single delivery.
  sendStatus: mysqlEnum("send_status", ["claimed", "sent", "failed"]).default("claimed").notNull(),
  twilioSid: varchar("twilio_sid", { length: 64 }),
  errorMessage: text("error_message"),
  claimedAt: timestamp("claimed_at").defaultNow().notNull(),
}, (t) => [uniqueIndex("uq_missed_call_auto_text_number").on(t.tenantId, t.phoneE164)]);

export type MissedCallAutoText = typeof missedCallAutoTexts.$inferSelect;

// ─── Agreements ──────────────────────────────────────────────────────────────
/**
 * The agreements a client signs: membership terms, salon policies.
 *
 * Versioned rather than edited in place. A signature has to mean "agreed
 * to these exact words on this date", and editing a document someone has
 * already signed would silently rewrite what they agreed to.
 */
export const agreementDocuments = mysqlTable("agreement_documents", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull(),
  slug: varchar("slug", { length: 64 }).notNull(),
  title: varchar("title", { length: 200 }).notNull(),
  body: mediumtext("body").notNull(),
  version: int("version").default(1).notNull(),
  status: mysqlEnum("status", ["draft", "active", "archived"]).default("draft").notNull(),
  requiresSignature: boolean("requires_signature").default(true).notNull(),
  /** MoeGo's own three settings, which the salon already thinks in. */
  requirement: mysqlEnum("requirement", ["sign_once", "every_booking", "manual"]).default("manual").notNull(),
  createdByUserId: int("created_by_user_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => [uniqueIndex("uq_agreement_documents_slug_version").on(t.tenantId, t.slug, t.version)]);

/** One client agreeing to one version of one document. */
export const agreementSignatures = mysqlTable("agreement_signatures", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull(),
  documentId: int("document_id").notNull(),
  documentVersion: int("document_version").notNull(),
  clientId: int("client_id").notNull(),
  signedName: varchar("signed_name", { length: 200 }).notNull(),
  signedAt: timestamp("signed_at").defaultNow().notNull(),
  signedIp: varchar("signed_ip", { length: 64 }),
  signedUserAgent: text("signed_user_agent"),
  recordedByUserId: int("recorded_by_user_id"),
}, (t) => [uniqueIndex("uq_agreement_signatures_once").on(t.tenantId, t.documentId, t.documentVersion, t.clientId)]);

export type AgreementDocument = typeof agreementDocuments.$inferSelect;
export type AgreementSignature = typeof agreementSignatures.$inferSelect;

// ─── Client reviews ──────────────────────────────────────────────────────────
/**
 * The salon's rating from the client's side. Not grooming_reports, which
 * is the groomer's assessment of the dog's coat.
 */
export const clientReviews = mysqlTable("client_reviews", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull(),
  clientId: int("client_id").notNull(),
  appointmentId: int("appointment_id"),
  rating: int("rating").notNull(),
  comment: text("comment"),
  source: mysqlEnum("source", ["portal", "staff_entered", "imported", "grooming_card"]).default("staff_entered").notNull(),
  /**
   * The groomer this review is ABOUT, captured when it is written rather than
   * derived from the appointment later — a booking can be reassigned, and the
   * review should stay with whoever actually did the dog.
   */
  staffId: int("staff_id"),
  /**
   * They clicked through to leave a PUBLIC review. It cannot know whether
   * they finished — Google does not tell us — so it is named for what it
   * actually observes.
   */
  publicReviewOpenedAt: timestamp("public_review_opened_at"),
  published: boolean("published").default(false).notNull(),
  recordedByUserId: int("recorded_by_user_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type ClientReview = typeof clientReviews.$inferSelect;

// ─── Packages ────────────────────────────────────────────────────────────────
/**
 * A block of grooms bought up front: "5 baths for $200". Distinct from a
 * membership, which bills on a cycle and never runs out.
 */
export const servicePackages = mysqlTable("service_packages", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull(),
  name: varchar("name", { length: 200 }).notNull(),
  description: text("description"),
  serviceType: varchar("service_type", { length: 64 }),
  credits: int("credits").notNull(),
  price: decimal("price", { precision: 10, scale: 2 }).notNull(),
  validForWeeks: int("valid_for_weeks"),
  status: mysqlEnum("status", ["active", "archived"]).default("active").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

/**
 * One client's purchase. credits_total is copied at purchase, not joined:
 * changing "5 baths" to "4" next year must not retroactively take a credit
 * from someone who paid for five.
 */
export const clientPackages = mysqlTable("client_packages", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull(),
  clientId: int("client_id").notNull(),
  packageId: int("package_id").notNull(),
  packageName: varchar("package_name", { length: 200 }).notNull(),
  creditsTotal: int("credits_total").notNull(),
  creditsUsed: int("credits_used").default(0).notNull(),
  pricePaid: decimal("price_paid", { precision: 10, scale: 2 }).notNull(),
  purchasedAt: timestamp("purchased_at").defaultNow().notNull(),
  expiresAt: timestamp("expires_at"),
  status: mysqlEnum("status", ["active", "used_up", "expired", "cancelled"]).default("active").notNull(),
  soldByUserId: int("sold_by_user_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

/** Drawing a credit down against an appointment. */
export const clientPackageRedemptions = mysqlTable("client_package_redemptions", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull(),
  clientPackageId: int("client_package_id").notNull(),
  appointmentId: int("appointment_id").notNull(),
  credits: int("credits").default(1).notNull(),
  redeemedByUserId: int("redeemed_by_user_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [uniqueIndex("uq_package_redemption_appt").on(t.clientPackageId, t.appointmentId)]);

export type ServicePackage = typeof servicePackages.$inferSelect;
export type ClientPackage = typeof clientPackages.$inferSelect;

// ─── Pet paperwork ───────────────────────────────────────────────────────────
/**
 * Vaccination and form expiry. A row per record rather than columns on
 * pets: a dog has several, each with its own date, and an expired one
 * stays on file as history rather than being overwritten by the renewal.
 */
export const petVaccinations = mysqlTable("pet_vaccinations", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull(),
  petId: int("pet_id").notNull(),
  kind: varchar("kind", { length: 64 }).notNull(),
  // mode:"string" so these stay "YYYY-MM-DD" end to end. A JS Date here
  // would be midnight in the server's zone, and "expired" would flip on a
  // different day depending on where the box is.
  administeredOn: date("administered_on", { mode: "string" }),
  expiresOn: date("expires_on", { mode: "string" }),
  documentUrl: text("document_url"),
  verifiedAt: timestamp("verified_at"),
  verifiedByUserId: int("verified_by_user_id"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type PetVaccination = typeof petVaccinations.$inferSelect;

// ─── Client notes ────────────────────────────────────────────────────────────
/**
 * Notes as a list, with an author. `clients.notes` is a single field
 * everyone overwrites, so the salon loses who said what; it stays as it is
 * and new notes land here.
 */
export const clientNotes = mysqlTable("client_notes", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull(),
  clientId: int("client_id").notNull(),
  body: text("body").notNull(),
  pinned: boolean("pinned").default(false).notNull(),
  createdByUserId: int("created_by_user_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => [index("idx_client_notes_client").on(t.tenantId, t.clientId)]);

export type ClientNote = typeof clientNotes.$inferSelect;

/**
 * Web Push subscriptions — one row per staff member per device.
 *
 * What makes a notification arrive when Groomigo is closed. The browser's
 * own Notification API only fires from an open page, so before this a
 * phone with the app shut heard nothing about an incoming call.
 *
 * Keyed on a sha256 of the endpoint rather than the endpoint itself: the
 * URL is long enough to run into TiDB's index key length limit, a
 * char(64) never is, and re-subscribing the same device has to update its
 * row or every send reaches that phone twice.
 */
export const pushSubscriptions = mysqlTable("push_subscriptions", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").default(1).notNull(),
  userId: int("user_id").notNull(),
  endpoint: text("endpoint").notNull(),
  /** sha256 of endpoint — the real uniqueness key. See the migration. */
  endpointHash: varchar("endpoint_hash", { length: 64 }).notNull(),
  p256dh: varchar("p256dh", { length: 255 }).notNull(),
  auth: varchar("auth", { length: 255 }).notNull(),
  /** So a device is recognisable when someone needs to revoke one. */
  userAgent: varchar("user_agent", { length: 255 }),
  lastSuccessAt: timestamp("last_success_at"),
  lastFailureAt: timestamp("last_failure_at"),
  /** Only 404/410 prune; this is how a long-failing device stays visible. */
  failureCount: int("failure_count").default(0).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("uq_push_subscriptions_endpoint").on(t.endpointHash),
  index("idx_push_subs_tenant").on(t.tenantId),
  index("idx_push_subs_user").on(t.userId),
]);

export type PushSubscription = typeof pushSubscriptions.$inferSelect;

/**
 * Extras done on an appointment — the itemised part of an invoice.
 *
 * Price and name are SNAPSHOTS, not joins. A catalogue price is a price
 * list and it changes; an invoice records what was charged on the day.
 * Reading the figure from pricing_services would rewrite every past
 * invoice the next time a price moved.
 */
export const appointmentAddOns = mysqlTable("appointment_add_ons", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").default(1).notNull(),
  appointmentId: int("appointment_id").notNull(),
  /** Kept for reporting; null once a catalogue entry is retired. */
  pricingServiceId: int("pricing_service_id"),
  /**
   * The retail product sold, when this line is a THING rather than a
   * service.
   *
   * Andy, 09/11/2026: "Add retail items into the appointment card so
   * these can be added to the cart for checkout." This table already IS
   * the cart — its lines feed addOnsTotal, which feeds
   * payments.forBooking, which is what the panel shows and what Take
   * payment collects — so a bag of treats becomes a line here rather
   * than a second table that would have to re-earn totals, discounts
   * and invoicing.
   *
   * Exactly one of pricingServiceId and retailProductId is set. Not a
   * CHECK constraint: TiDB parses those and does not enforce them, so
   * the application is the only guard and a constraint would be a
   * comforting lie.
   */
  retailProductId: int("retail_product_id"),
  name: varchar("name", { length: 255 }).notNull(),
  unitPrice: decimal("unit_price", { precision: 10, scale: 2 }).default("0.00").notNull(),
  quantity: int("quantity").default(1).notNull(),
  /**
   * Who actually did this add-on. NULL means whoever has the dog.
   *
   * Andy, 27/10/2026: a teeth clean or a daycare on a two-dog booking is
   * often done by someone other than that dog's groomer. No foreign key,
   * matching appointments.staffId, so a staff member can leave without
   * rewriting history.
   */
  staffId: int("staff_id"),
  /** A discount on THIS line: percent OR amount, never both. */
  discountPercent: decimal("discount_percent", { precision: 5, scale: 2 }),
  discountAmount: decimal("discount_amount", { precision: 10, scale: 2 }),
  /** Why. Required whenever either is set — see shared/lineDiscount.ts. */
  discountReason: varchar("discount_reason", { length: 200 }),
  /**
   * When this extra was actually done, and by whom. NULL means not yet.
   *
   * Lauren, 27/10/2026: the board showed which extras a dog needed but
   * not whether any had been done, so checking meant walking out the
   * back to ask the bathers.
   */
  completedAt: timestamp("completed_at"),
  completedByStaffId: int("completed_by_staff_id"),
  createdByUserId: int("created_by_user_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  index("idx_appt_add_ons_appointment").on(t.appointmentId),
  index("idx_appt_add_ons_tenant").on(t.tenantId),
  index("idx_appt_add_ons_service").on(t.pricingServiceId),
]);

export type AppointmentAddOn = typeof appointmentAddOns.$inferSelect;

/**
 * A code sent to an email address, to be proved before a salon is made.
 *
 * /signup is the only public endpoint that creates a tenant. Requiring a
 * working mailbox first turns "a script can fill the database with
 * salons" into "a script needs a mailbox per salon", which is a
 * different kind of effort.
 *
 * Hashed like a password reset token: briefly, this code is enough to
 * create an account.
 */
export const signupVerifications = mysqlTable("signup_verifications", {
  id: int("id").autoincrement().primaryKey(),
  email: varchar("email", { length: 320 }).notNull(),
  codeHash: varchar("code_hash", { length: 255 }).notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  /** Five wrong guesses and the row is spent — six digits is a million. */
  attempts: int("attempts").default(0).notNull(),
  verifiedAt: timestamp("verified_at"),
  requestedFrom: varchar("requested_from", { length: 64 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("uq_signup_verifications_email").on(t.email),
  index("idx_signup_verifications_expires").on(t.expiresAt),
]);

export type SignupVerification = typeof signupVerifications.$inferSelect;

/**
 * A membership a client asked for through the portal, awaiting approval.
 *
 * Nothing is charged and no slot is taken while this is `pending`. See
 * drizzle/0121_membership_signup_requests.sql for why the approval step
 * exists at all.
 */
export const membershipSignupRequests = mysqlTable("membership_signup_requests", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().references(() => tenants.id),
  clientId: int("client_id").notNull().references(() => clients.id),
  status: mysqlEnum("status", ["pending", "approved", "declined", "withdrawn"]).default("pending").notNull(),
  /** The groomer the client asked for. Null means no preference. */
  staffId: int("staff_id"),
  /** The slot they picked. The rest of the year is planned from it. */
  firstScheduledStart: timestamp("first_scheduled_start").notNull(),
  durationMinutes: int("duration_minutes").notNull(),
  /** Shared by every dog on the request — one household, one visit. */
  intervalWeeks: int("interval_weeks").notNull(),
  monthsAhead: int("months_ahead").default(12).notNull(),
  /** The quote the client agreed to; approval re-derives and compares. */
  weeklyTotal: decimal("weekly_total", { precision: 10, scale: 2 }).notNull(),
  clientNote: varchar("client_note", { length: 500 }),
  decidedByUserId: int("decided_by_user_id"),
  decidedAt: timestamp("decided_at"),
  decidedReason: varchar("decided_reason", { length: 500 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
}, (t) => [
  index("idx_msr_tenant_status").on(t.tenantId, t.status),
  index("idx_msr_client").on(t.clientId),
]);

/** One dog on a sign-up request, with the membership it was quoted at. */
export const membershipSignupRequestPets = mysqlTable("membership_signup_request_pets", {
  id: int("id").autoincrement().primaryKey(),
  requestId: int("request_id").notNull().references(() => membershipSignupRequests.id),
  tenantId: int("tenant_id").notNull().references(() => tenants.id),
  petId: int("pet_id").notNull().references(() => pets.id),
  /** What the CLIENT typed. It chose the price band, so it is kept as given. */
  weightKg: decimal("weight_kg", { precision: 5, scale: 2 }).notNull(),
  /** A built-in id, or "plan:<row id>" for one the salon wrote. */
  packageId: varchar("package_id", { length: 64 }).notNull(),
  packageName: varchar("package_name", { length: 255 }).notNull(),
  tier: varchar("tier", { length: 32 }).notNull(),
  serviceType: varchar("service_type", { length: 32 }).notNull(),
  weeklyPrice: decimal("weekly_price", { precision: 10, scale: 2 }).notNull(),
  intervalWeeks: int("interval_weeks").notNull(),
  /** Null until approval. Set is what makes a second approval a no-op. */
  membershipId: int("membership_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  index("idx_msrp_request").on(t.requestId),
  index("idx_msrp_tenant").on(t.tenantId),
]);

export type MembershipSignupRequest = typeof membershipSignupRequests.$inferSelect;
export type MembershipSignupRequestPet = typeof membershipSignupRequestPets.$inferSelect;

/**
 * A link texted to a client so they can send a photo in.
 *
 * SMS cannot carry one here. See
 * drizzle/0125_client_photo_requests.sql for why this exists.
 */
export const clientPhotoRequests = mysqlTable("client_photo_requests", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().references(() => tenants.id),
  clientId: int("client_id").notNull().references(() => clients.id),
  /** Null when the photo is not about a particular dog. */
  petId: int("pet_id"),
  /** SHA-256 only. The link travels by SMS and lingers in a thread. */
  tokenHash: varchar("token_hash", { length: 64 }).notNull(),
  /** What staff asked for, shown back to the client on the page. */
  reason: varchar("reason", { length: 255 }),
  requestedByUserId: int("requested_by_user_id"),
  expiresAt: timestamp("expires_at").notNull(),
  revokedAt: timestamp("revoked_at"),
  revokedByUserId: int("revoked_by_user_id"),
  /** Incremented in SQL, never read-then-written. */
  uploadCount: int("upload_count").default(0).notNull(),
  lastUploadAt: timestamp("last_upload_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("uq_client_photo_request_token").on(t.tokenHash),
  index("idx_cpr_tenant_client").on(t.tenantId, t.clientId),
]);

/**
 * A photo a client sent in. The bytes live in `uploaded_images`; this is
 * the record of whose it is, which that table does not carry.
 *
 * Deliberately NOT pet_photos: those are the salon's groom photos and
 * appear on the grooming card and in the portal gallery. A picture of an
 * injury must never land in a portfolio.
 */
export const clientPhotos = mysqlTable("client_photos", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().references(() => tenants.id),
  clientId: int("client_id").notNull().references(() => clients.id),
  requestId: int("request_id").notNull().references(() => clientPhotoRequests.id),
  petId: int("pet_id"),
  storageKey: varchar("storage_key", { length: 255 }).notNull(),
  contentType: varchar("content_type", { length: 50 }).notNull(),
  byteSize: int("byte_size").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  index("idx_client_photos_client").on(t.tenantId, t.clientId, t.createdAt),
  index("idx_client_photos_request").on(t.requestId),
]);

export type ClientPhotoRequest = typeof clientPhotoRequests.$inferSelect;
export type ClientPhoto = typeof clientPhotos.$inferSelect;

/**
 * A client waiting for a slot that does not exist yet.
 *
 * Dates are YYYY-MM-DD strings, not timestamps: these are Brisbane
 * calendar dates, and staff_blockouts carries a long warning about what
 * happens when a date label is stored as an instant.
 */
export const waitlistEntries = mysqlTable("waitlist_entries", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().references(() => tenants.id),
  clientId: int("client_id").notNull().references(() => clients.id),
  petId: int("pet_id").notNull().references(() => pets.id),
  /**
   * The household's other dogs waiting for the same slot, after petId.
   * NULL for one dog. Andy, 11/11/2026: "Only one dog able to be added to
   * the waitlist." See shared/waitlistPets.ts.
   */
  extraPetIds: json("extra_pet_ids").$type<number[] | null>(),
  serviceType: varchar("service_type", { length: 40 }),
  /** A preference, not a filter — see shared/waitlist.ts. */
  preferredStaffId: int("preferred_staff_id"),
  earliestDate: varchar("earliest_date", { length: 10 }).notNull(),
  latestDate: varchar("latest_date", { length: 10 }).notNull(),
  timeOfDay: mysqlEnum("time_of_day", ["any", "morning", "afternoon"]).default("any").notNull(),
  note: varchar("note", { length: 500 }),
  status: mysqlEnum("status", ["active", "fulfilled", "cancelled", "expired"]).default("active").notNull(),
  /** Null when the client added themselves rather than a staff member. */
  createdByUserId: int("created_by_user_id"),
  fulfilledAppointmentId: int("fulfilled_appointment_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
}, (t) => [
  index("idx_waitlist_tenant_status").on(t.tenantId, t.status),
  index("idx_waitlist_client").on(t.clientId),
]);

/**
 * One freed slot put in front of one waiting client.
 *
 * The slot is its own columns rather than a pointer at the cancelled
 * appointment: that row can be edited or reinstated, and an offer has to
 * keep meaning what it meant when it was sent.
 */
export const waitlistOffers = mysqlTable("waitlist_offers", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull().references(() => tenants.id),
  entryId: int("entry_id").notNull().references(() => waitlistEntries.id),
  staffId: int("staff_id"),
  scheduledStart: timestamp("scheduled_start").notNull(),
  durationMinutes: int("duration_minutes").notNull(),
  serviceType: varchar("service_type", { length: 40 }),
  /** SHA-256 only. The link travels by SMS and lingers in the thread. */
  tokenHash: varchar("token_hash", { length: 64 }).notNull(),
  status: mysqlEnum("status", ["offered", "claimed", "approved", "declined", "withdrawn"]).default("offered").notNull(),
  offeredByUserId: int("offered_by_user_id"),
  expiresAt: timestamp("expires_at").notNull(),
  claimedAt: timestamp("claimed_at"),
  decidedByUserId: int("decided_by_user_id"),
  decidedAt: timestamp("decided_at"),
  appointmentId: int("appointment_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("uq_waitlist_offer_token").on(t.tokenHash),
  index("idx_waitlist_offers_entry").on(t.entryId),
  index("idx_waitlist_offers_slot").on(t.tenantId, t.scheduledStart, t.status),
]);

export type WaitlistEntryRow = typeof waitlistEntries.$inferSelect;
export type WaitlistOfferRow = typeof waitlistOffers.$inferSelect;

/**
 * A quote for extra work found while the dog is at the salon.
 *
 * The groomer finds matting, or an ear that needs attention, and asks the
 * owner to agree to the charge BEFORE doing the work. Andy chose this shape
 * on 05/11/2026 over a prospective-client estimate and a draft invoice.
 *
 * The salon already has somewhere to put an extra charge. What it had
 * nowhere to put is the owner's ANSWER — who was asked, what figure they
 * were shown, what they said, when, and whether they said it themselves or
 * staff recorded it for them. That is what these columns are for, and the
 * rules that protect them live in shared/groomQuote.ts.
 *
 * No `.references()`, same as petWeights and for the same reason: once the
 * snapshot chain is repaired drizzle-kit would try to add real foreign keys
 * against live data, and an FK on `appointment_id` would make the bulk
 * appointment delete in routers.ts throw for any quoted dog. The three
 * delete paths clear these rows explicitly instead.
 */
export const groomQuotes = mysqlTable("groom_quotes", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull(),
  appointmentId: int("appointment_id").notNull(),
  petId: int("pet_id").notNull(),
  clientId: int("client_id").notNull(),
  status: mysqlEnum("status", ["draft", "sent", "approved", "declined", "expired", "withdrawn"]).default("draft").notNull(),
  /**
   * Dollars. Frozen once the quote is sent — the figure the owner saw is the
   * figure, and needing a different one means withdrawing this quote and
   * raising another. Kept here as well as on the lines so a dispute reads
   * one number, not a sum somebody has to recompute.
   */
  total: decimal("total", { precision: 10, scale: 2 }).notNull(),
  /** What the groomer found, in their own words. */
  reason: varchar("reason", { length: 500 }),
  /**
   * SHA-256 only, exactly as waitlistOffers does it: the link travels by SMS
   * and lingers in the thread for ever. NULL until the quote is sent, which
   * a MySQL unique index allows any number of.
   */
  tokenHash: varchar("token_hash", { length: 64 }),
  raisedByUserId: int("raised_by_user_id"),
  raisedByStaffId: int("raised_by_staff_id"),
  sentAt: timestamp("sent_at"),
  /**
   * Stored rather than computed from sent_at, so changing
   * QUOTE_EXPIRY_HOURS never retroactively expires a quote an owner is
   * still looking at.
   */
  expiresAt: timestamp("expires_at"),
  decidedAt: timestamp("decided_at"),
  /** Who gave the answer. A dispute turns on this one column. */
  approvalSource: mysqlEnum("approval_source", ["client", "staff"]),
  /** How the owner was reached. Required when staff answer on their behalf. */
  approvalNote: varchar("approval_note", { length: 255 }),
  decidedByUserId: int("decided_by_user_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
}, (t) => [
  uniqueIndex("uq_groom_quotes_token").on(t.tokenHash),
  index("idx_groom_quotes_appointment").on(t.tenantId, t.appointmentId),
  index("idx_groom_quotes_open").on(t.tenantId, t.status, t.expiresAt),
]);

/**
 * The lines of a quote, one per thing being charged for.
 *
 * A real table rather than JSON on the quote, because "how much de-matting
 * did we sell last month" is a question this salon's owner asks, and JSON
 * makes it unanswerable.
 */
export const groomQuoteLines = mysqlTable("groom_quote_lines", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull(),
  quoteId: int("quote_id").notNull(),
  description: varchar("description", { length: 255 }).notNull(),
  /** Dollars. Cents only at the Stripe boundary, per CLAUDE.md §10. */
  amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [index("idx_groom_quote_lines_quote").on(t.tenantId, t.quoteId)]);

export type GroomQuoteRow = typeof groomQuotes.$inferSelect;
export type GroomQuoteLineRow = typeof groomQuoteLines.$inferSelect;

/**
 * Who may act in which salon.
 *
 * Lauren owns Barkin' Beautiful and, from 23/11/2026, The Pet Pad. They are
 * separate books, so she needs access to two tenants and a switcher — not
 * the shared-site model, which would mean one client record spanning both.
 *
 * Many-to-many on purpose: one person can own several salons and a salon has
 * several people. `granted_by_user_id` and `created_at` make it auditable,
 * because this row is what lets somebody read another business's clients.
 *
 * It does NOT replace users.tenant_id or staff.tenant_id. Those say where a
 * person belongs; this says where they are allowed, and
 * shared/salonAccess.ts resolves the active one from both. An account with
 * no row here behaves exactly as it does today.
 */
export const salonAccess = mysqlTable("salon_access", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id").notNull(),
  tenantId: int("tenant_id").notNull(),
  grantedByUserId: int("granted_by_user_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("uq_salon_access_user_tenant").on(t.userId, t.tenantId),
  index("idx_salon_access_user").on(t.userId),
]);

export type SalonAccessRow = typeof salonAccess.$inferSelect;

// ─── Report a problem (staff → owner inbox) ─────────────────────────────────
// Andy, 11/11/2026. Any staff login sends one from any screen; Lauren and
// Andy (canAdministerStaff) work through them. Images live in
// uploaded_images and are referenced by key. See shared/issueReports.ts.
export const issueReports = mysqlTable("issue_reports", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull(),
  reporterUserId: int("reporter_user_id").notNull(),
  reporterName: varchar("reporter_name", { length: 255 }),
  message: text("message").notNull(),
  pagePath: varchar("page_path", { length: 512 }),
  pageTitle: varchar("page_title", { length: 255 }),
  context: json("context").$type<import("../shared/issueReports").IssueContext | null>(),
  recentErrors: json("recent_errors").$type<import("../shared/issueReports").IssueRecentError[] | null>(),
  imageKeys: json("image_keys").$type<import("../shared/issueReports").IssueImage[] | null>(),
  status: mysqlEnum("status", ["new", "in_progress", "fixed", "dismissed"]).default("new").notNull(),
  resolutionNote: text("resolution_note"),
  statusChangedAt: timestamp("status_changed_at"),
  statusChangedByUserId: int("status_changed_by_user_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  // Stage 2 (0172): Claude's sorting, NULL until it has run.
  category: mysqlEnum("category", ["bug", "request", "question"]),
  urgency: mysqlEnum("urgency", ["urgent", "normal", "low"]),
  summary: varchar("summary", { length: 200 }),
  duplicateOfId: int("duplicate_of_id"),
  triagedAt: timestamp("triaged_at"),
  /** When the reporter last looked at this report's outcome in their bell. */
  reporterSeenAt: timestamp("reporter_seen_at"),
}, (t) => [index("idx_issue_reports_tenant_status").on(t.tenantId, t.status, t.createdAt)]);

export type IssueReportRow = typeof issueReports.$inferSelect;

// ─── Support chat (0174, 0175) ────────────────────────────────────────────────
// The chat bubble on every staff screen. The assistant answers first and a
// person takes over when asked. The rules are in shared/supportChat.ts.
export const supportConversations = mysqlTable("support_conversations", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull(),
  userId: int("user_id").notNull(),
  userName: varchar("user_name", { length: 255 }),
  status: mysqlEnum("status", ["ai", "waiting", "human", "closed"]).default("ai").notNull(),
  pagePath: varchar("page_path", { length: 512 }),
  humanRequestedAt: timestamp("human_requested_at"),
  lastMessageAt: timestamp("last_message_at").defaultNow().notNull(),
  /** The newest message id each side has seen, for the unread badges. */
  userReadMessageId: int("user_read_message_id").default(0).notNull(),
  agentReadMessageId: int("agent_read_message_id").default(0).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  index("idx_support_conversations_user").on(t.userId, t.status),
  index("idx_support_conversations_status").on(t.status, t.lastMessageAt),
]);

export const supportMessages = mysqlTable("support_messages", {
  id: int("id").autoincrement().primaryKey(),
  conversationId: int("conversation_id").notNull(),
  tenantId: int("tenant_id").notNull(),
  sender: mysqlEnum("sender", ["user", "ai", "human", "system"]).notNull(),
  senderUserId: int("sender_user_id"),
  body: text("body").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [index("idx_support_messages_conversation").on(t.conversationId, t.id)]);

// A video attached to a problem report, in pieces of at most 3 MB (0173).
// No file storage is configured, and one video is bigger than TiDB's
// per-row limit. See server/issueVideo.ts.
export const issueReportVideoChunks = mysqlTable("issue_report_video_chunks", {
  id: int("id").autoincrement().primaryKey(),
  videoKey: varchar("video_key", { length: 255 }).notNull(),
  seq: int("seq").notNull(),
  total: int("total").notNull(),
  contentType: varchar("content_type", { length: 40 }).notNull(),
  byteLength: int("byte_length").notNull(),
  data: mediumtext("data").notNull(),
  createdByUserId: int("created_by_user_id").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [uniqueIndex("uq_issue_video_chunk").on(t.videoKey, t.seq)]);

// ─── Online booking: days closed to new clients ──────────────────────────────
/**
 * Ticket 0166 (Lauren, 14/12/2026): "preferably would like just regular
 * clients come the last 2 days ... Online bookings I would like to block
 * out some dates for new clients." One row per salon day (Brisbane date,
 * YYYY-MM-DD) on which a client with no completed groom here cannot book
 * online. Regulars book as normal. Staff bookings are unaffected.
 */
export const onlineBookingClosedDates = mysqlTable("online_booking_closed_dates", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull(),
  date: varchar("date", { length: 10 }).notNull(),
  /** "new_clients" (0187) or "everyone" (0190): shared/newClientClosedDates.ts. */
  closedTo: varchar("closed_to", { length: 16 }).notNull().default("new_clients"),
  createdByUserId: int("created_by_user_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [uniqueIndex("uniq_online_booking_closed_date").on(t.tenantId, t.date)]);

// ─── Xero: one salon, one Xero organisation ─────────────────────────────────
/**
 * A salon's link to its own Xero (Xero plan stage 2, 14/12/2026). One row
 * per salon. The access and refresh tokens are encrypted by server/xero.ts
 * before they are written and never leave the server. Deleted on
 * disconnect, so a missing row means "not connected".
 *
 * `xeroTenantId` is null while the person who connected has authorised more
 * than one organisation and has not yet chosen; `availableOrgs` holds the
 * choices until then.
 */
export const xeroConnections = mysqlTable("xero_connections", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull(),
  xeroTenantId: varchar("xero_tenant_id", { length: 64 }),
  xeroTenantName: varchar("xero_tenant_name", { length: 255 }),
  availableOrgs: text("available_orgs"),
  accessTokenEnc: text("access_token_enc").notNull(),
  refreshTokenEnc: text("refresh_token_enc").notNull(),
  accessTokenExpiresAt: timestamp("access_token_expires_at").notNull(),
  scopes: varchar("scopes", { length: 500 }),
  connectedByUserId: int("connected_by_user_id"),
  connectedAt: timestamp("connected_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
}, (t) => [uniqueIndex("uniq_xero_connection_tenant").on(t.tenantId)]);

// ─── Held ready-for-pickup texts (fix desk 0189) ────────────────────────────
/**
 * A ready-for-pickup text staff chose to send later: no earlier than 2.5
 * hours after drop-off (shared/scheduledPickupText.ts). One row per text,
 * for the whole family; the dog it was pressed on is `appointmentId`.
 * Sent by server/scheduledPickupTexts.ts once `sendAt` passes.
 * status: pending | sending | sent | failed | skipped | cancelled | dismissed.
 */
export const scheduledPickupTexts = mysqlTable("scheduled_pickup_texts", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenant_id").notNull(),
  appointmentId: int("appointment_id").notNull(),
  clientId: int("client_id").notNull(),
  recipientType: varchar("recipient_type", { length: 16 }).notNull(),
  contactId: int("contact_id"),
  sendAt: timestamp("send_at").notNull(),
  status: varchar("status", { length: 16 }).notNull().default("pending"),
  createdByUserId: int("created_by_user_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  sentAt: timestamp("sent_at"),
  note: varchar("note", { length: 255 }),
}, (t) => [
  index("idx_scheduled_pickup_texts_due").on(t.status, t.sendAt),
  index("idx_scheduled_pickup_texts_client").on(t.tenantId, t.clientId, t.status),
]);
