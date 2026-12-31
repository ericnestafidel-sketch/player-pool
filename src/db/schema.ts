import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * Full Player Pool data model.
 * Private columns (users.email, users.phone, coach_references.contact) are for
 * the account owner and the admin queue only. Player rows have no name, town,
 * address, email, or phone. Coaches see "Player #NNN", state, and county.
 */

export const userRole = pgEnum("user_role", ["parent", "coach", "admin"]);
export const coachStatus = pgEnum("coach_status", [
  "pending",
  "approved",
  "denied",
  "suspended",
]);
export const playerStatus = pgEnum("player_status", ["full", "pickup", "not"]);
export const availabilityState = pgEnum("availability_state", ["avail", "busy"]);
export const planType = pgEnum("plan_type", ["season", "yearly"]);
export const contactRequestStatus = pgEnum("contact_request_status", [
  "sent",
  "closed",
]);
export const reportStatus = pgEnum("report_status", ["open", "reviewed"]);
export const contactAuthor = pgEnum("contact_author", ["parent", "coach"]);
export const metroRequestRole = pgEnum("metro_request_role", ["coach", "parent"]);

export const users = pgTable(
  "users",
  {
    id: text("id").primaryKey(),
    role: userRole("role").notNull(),
    email: text("email").notNull(),
    phone: text("phone"),
    /** Occasional Player Pool news. On by default. Turning this off does not change account or match alerts. */
    newsEmails: boolean("news_emails").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("users_email_unique").on(sql`lower(${table.email})`)],
);

export const parents = pgTable("parents", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  displayName: text("display_name").notNull(),
  /** Set when the parent first confirms they are 18+ and the player's guardian. */
  termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }),
  termsVersion: text("terms_version"),
  /** Allowlisted link source, for example "pg" from /pg. Null when none. */
  signupSource: text("signup_source"),
  /** Optional "How did you hear about us?" answer. */
  heardAbout: text("heard_about"),
  /** Set when the one-time parent welcome email is sent after the first player profile. Null means not sent yet. */
  welcomeEmailedAt: timestamp("welcome_emailed_at", { withTimezone: true }),
  /**
   * Set when the 24-month inactivity notice email is sent. The account is deleted 30 days later
   * if still inactive. Cleared when the parent signs in or becomes active again.
   */
  retentionNoticeSentAt: timestamp("retention_notice_sent_at", { withTimezone: true }),
  /** Email this parent when a Need within about 45 miles matches one of their players, including when they add a player who matches an open Need. On by default. */
  needAlerts: boolean("need_alerts").notNull().default(true),
  /** Random token for the one-click unsubscribe link in those emails. Never shown to anyone else. */
  alertToken: uuid("alert_token").notNull().defaultRandom(),
}, (table) => [uniqueIndex("parents_alert_token_unique").on(table.alertToken)]);

export const coaches = pgTable(
  "coaches",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    fullName: text("full_name").notNull(),
    /** Parent team card. Email and phone stay on users and are never selected for parents. */
    teamName: text("team_name").notNull(),
    organization: text("organization").notNull(),
    agesCoached: text("ages_coached").notNull(),
    yearsExperience: integer("years_experience"),
    state: text("state").notNull(),
    county: text("county").notNull(),
    /** https proof link, when that is the proof the coach chose. Never a reference email. */
    verifyUrl: text("verify_url"),
    proofKind: text("proof_kind"),
    /** usssa, perfect-game, or gamechanger. Admins only. */
    proofPlatform: text("proof_platform"),
    /** Team ID or team name on that platform. Admins only. */
    proofTeamId: text("proof_team_id"),
    /** Admin emails the coach's account address before approving. */
    verifyByEmail: boolean("verify_by_email").notNull().default(false),
    callRequested: boolean("call_requested").notNull().default(false),
    foundingCoach: boolean("founding_coach").notNull().default(false),
    foundingNumber: integer("founding_number"),
    /** True when this coach applied through a pickup invite such as /coach/apply?pickup=michael. */
    pickupCoach: boolean("pickup_coach").notNull().default(false),
    /** Invite tag stored with a pickup coach application, for example "michael". */
    pickupInvite: text("pickup_invite"),
    /** Email this coach when a new player within about 45 miles matches an open Need. On by default. */
    newPlayerAlerts: boolean("new_player_alerts").notNull().default(true),
    /** Random token for the one-click unsubscribe link in those emails. Never shown to anyone else. */
    alertToken: uuid("alert_token").notNull().defaultRandom(),
    /** Set when the one-time welcome email is sent on approval. Null means not sent yet. */
    welcomeEmailedAt: timestamp("welcome_emailed_at", { withTimezone: true }),
    /** Opaque invite code. Not a name, email, or row number. Null until the coach is approved. */
    inviteCode: text("invite_code"),
    inviteIssuedAt: timestamp("invite_issued_at", { withTimezone: true }),
    /**
     * The referring coach, set once when this coach requests access (or by an admin manual match).
     * Never updated after it is set. Email is not the source of truth.
     */
    referredByCoachId: text("referred_by_coach_id"),
    referralAttributedAt: timestamp("referral_attributed_at", { withTimezone: true }),
    /** link | manual */
    referralSource: text("referral_source"),
    /** When the invite link was first touched, for link attributions. Null for manual matches. */
    referralLandedAt: timestamp("referral_landed_at", { withTimezone: true }),
    useNote: text("use_note").notNull(),
    status: coachStatus("status").notNull().default("pending"),
    statusReason: text("status_reason"),
    conductAgreedAt: timestamp("conduct_agreed_at", { withTimezone: true }).notNull(),
    conductVersion: text("conduct_version"),
    /** First-touch campaign tags. No name, email, phone, or Player #. */
    utmSource: text("utm_source"),
    utmMedium: text("utm_medium"),
    utmCampaign: text("utm_campaign"),
    utmContent: text("utm_content"),
    utmTerm: text("utm_term"),
    landingPage: text("landing_page"),
    firstTouchAt: timestamp("first_touch_at", { withTimezone: true }),
    eligibilityAttestedAt: timestamp("eligibility_attested_at", { withTimezone: true }),
    safetyRulesAgreedAt: timestamp("safety_rules_agreed_at", { withTimezone: true }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    approvedBy: text("approved_by"),
    dailyContactCount: integer("daily_contact_count").notNull().default(0),
    contactCountResetAt: timestamp("contact_count_reset_at", { withTimezone: true }),
    checklistTeamPage: boolean("checklist_team_page").notNull().default(false),
    checklistOrg: boolean("checklist_org").notNull().default(false),
    checklistConduct: boolean("checklist_conduct").notNull().default(false),
    infoRequestNote: text("info_request_note"),
    infoRequestedAt: timestamp("info_requested_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("coaches_status_idx").on(table.status),
    uniqueIndex("coaches_founding_number_unique").on(table.foundingNumber),
    uniqueIndex("coaches_alert_token_unique").on(table.alertToken),
    uniqueIndex("coaches_invite_code_unique").on(table.inviteCode),
    index("coaches_referred_by_idx").on(table.referredByCoachId),
    index("coaches_pickup_coach_idx").on(table.pickupCoach),
  ],
);

export const coachReferences = pgTable("coach_references", {
  id: uuid("id").primaryKey().defaultRandom(),
  coachId: text("coach_id")
    .notNull()
    .references(() => coaches.userId, { onDelete: "cascade" }),
  name: text("name").notNull(),
  role: text("role").notNull(),
  teamOrg: text("team_org").notNull(),
  /** Kept on file for Eric. Never returned to parents or other coaches. */
  contact: text("contact").notNull(),
});

export const sports = pgTable("sports", {
  slug: text("slug").primaryKey(),
  label: text("label").notNull(),
  ageLabels: text("age_labels").array().notNull(),
  levelLabels: text("level_labels").array().notNull(),
  positionLabels: text("position_labels").array().notNull(),
});

export const players = pgTable(
  "players",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    publicNumber: integer("public_number")
      .generatedAlwaysAsIdentity({ startWith: 100, name: "player_public_number_seq" })
      .notNull(),
    parentId: text("parent_id")
      .notNull()
      .references(() => parents.userId, { onDelete: "cascade" }),
    sport: text("sport")
      .notNull()
      .default("baseball")
      .references(() => sports.slug),
    /** Optional. Draft-first signup does not collect birth year. Existing listings keep theirs. */
    birthYear: integer("birth_year"),
    ageGroup: text("age_group").notNull(),
    positions: text("positions").array().notNull(),
    /** One or two USSSA (or sport) skill levels. Existing rows are copied from skill_level. */
    skillLevels: text("skill_levels").array().notNull(),
    state: text("state").notNull(),
    county: text("county").notNull(),
    status: playerStatus("status").notNull(),
    /** Draft-first looking-for: roster, fill-in, or both. Null on older listings. */
    lookingFor: text("looking_for"),
    travelMiles: integer("travel_miles"),
    season: text("season"),
    note: text("note"),
    paused: boolean("paused").notNull().default(false),
    /** Profiles Eric creates while testing. Hidden from real coaches and excluded from FIRST100. */
    adminTest: boolean("admin_test").notNull().default(false),
    /** Special pickup event slug, for example "cooperstown-july14". Null on a regular listing. */
    pickupEvent: text("pickup_event"),
    /** First-touch campaign tags. No name, email, phone, town, or Player #. */
    utmSource: text("utm_source"),
    utmMedium: text("utm_medium"),
    utmCampaign: text("utm_campaign"),
    utmContent: text("utm_content"),
    utmTerm: text("utm_term"),
    landingPage: text("landing_page"),
    firstTouchAt: timestamp("first_touch_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    highlightUploadedAt: timestamp("highlight_uploaded_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("players_public_number_unique").on(table.publicNumber),
    index("players_parent_idx").on(table.parentId),
    index("players_pickup_event_idx").on(table.pickupEvent),
    index("players_visible_idx")
      .on(table.sport, table.state, table.county, table.ageGroup, table.status)
      .where(sql`${table.paused} = false AND ${table.deletedAt} IS NULL`),
  ],
);

export const playerStats = pgTable("player_stats", {
  playerId: uuid("player_id")
    .primaryKey()
    .references(() => players.id, { onDelete: "cascade" }),
  data: jsonb("data").notNull().default({}),
});

export const highlights = pgTable("highlights", {
  id: uuid("id").primaryKey().defaultRandom(),
  playerId: uuid("player_id")
    .notNull()
    .references(() => players.id, { onDelete: "cascade" }),
  url: text("url").notNull(),
  /** No player names, jersey names, or school names. */
  title: text("title").notNull(),
  uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
});

export const availabilityWeekends = pgTable(
  "availability_weekends",
  {
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    weekendStart: date("weekend_start").notNull(),
    state: availabilityState("state").notNull(),
  },
  (table) => [primaryKey({ columns: [table.playerId, table.weekendStart] })],
);

export const subscriptions = pgTable(
  "subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    parentId: text("parent_id")
      .notNull()
      .references(() => parents.userId),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    plan: planType("plan").notNull(),
    seasonCode: text("season_code"),
    year: integer("year"),
    amountCents: integer("amount_cents").notNull(),
    /** True when Checkout total was $0 or a discount was applied. Not a locked price. */
    promoFreeSeason: boolean("promo_free_season").notNull().default(false),
    stripeSessionId: text("stripe_session_id"),
    stripePaymentIntent: text("stripe_payment_intent"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    viewedByCoach: boolean("viewed_by_coach").notNull().default(false),
  },
  (table) => [
    index("subscriptions_player_expires_idx").on(table.playerId, table.expiresAt),
    uniqueIndex("subscriptions_stripe_session_unique").on(table.stripeSessionId),
  ],
);

export const profileViews = pgTable(
  "profile_views",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    coachId: text("coach_id")
      .notNull()
      .references(() => coaches.userId),
    viewedAt: timestamp("viewed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("profile_views_player_idx").on(table.playerId, table.viewedAt),
    index("profile_views_coach_idx").on(table.coachId, table.viewedAt),
  ],
);

export const contactRequests = pgTable(
  "contact_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    coachId: text("coach_id")
      .notNull()
      .references(() => coaches.userId),
    weekend: date("weekend"),
    message: text("message").notNull(),
    /** coach | parent. Parent-opened threads do not count toward the coach's daily cap. */
    openedBy: text("opened_by").notNull().default("coach"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    status: contactRequestStatus("status").notNull().default("sent"),
    /** First reply from the recipient (the side that did not open the thread). */
    firstReplyAt: timestamp("first_reply_at", { withTimezone: true }),
    /** Set when the one 24-hour reply nudge is sent. Never cleared after a successful send. */
    nudgeSentAt: timestamp("nudge_sent_at", { withTimezone: true }),
    /** Recipient marked the thread not a fit. */
    declinedAt: timestamp("declined_at", { withTimezone: true }),
    /** Sender confirmation email ("we'll tell you when they reply"). */
    senderConfirmedAt: timestamp("sender_confirmed_at", { withTimezone: true }),
  },
  (table) => [index("contact_requests_coach_day_idx").on(table.coachId, table.createdAt)],
);

/** Replies on a contact request. The opening note stays on contact_requests. */
export const contactMessages = pgTable(
  "contact_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => contactRequests.id, { onDelete: "cascade" }),
    authorRole: contactAuthor("author_role").notNull(),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("contact_messages_request_idx").on(table.requestId, table.createdAt)],
);

export const blocks = pgTable(
  "blocks",
  {
    parentId: text("parent_id")
      .notNull()
      .references(() => parents.userId, { onDelete: "cascade" }),
    coachId: text("coach_id")
      .notNull()
      .references(() => coaches.userId, { onDelete: "cascade" }),
    /** The parent blocked this coach. Only that parent can lift it. */
    blockedByParent: boolean("blocked_by_parent").notNull().default(false),
    /** The coach blocked this thread. Only that coach can lift it. */
    blockedByCoach: boolean("blocked_by_coach").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.parentId, table.coachId] })],
);

/**
 * Fixed-window counters for abuse limits: the public contact form (per IP and
 * global) and notification emails (per thread and per recipient per day).
 * Keys are opaque (hashed IPs or user ids). Old windows are deleted as new
 * ones are written.
 */
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull().default(0),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * A parent report inserts here and sets coaches.status to suspended in the same
 * transaction. Eric reinstates or keeps the suspension from /admin.
 */
export const reports = pgTable(
  "reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reporterParentId: text("reporter_parent_id")
      .notNull()
      .references(() => parents.userId),
    coachId: text("coach_id")
      .notNull()
      .references(() => coaches.userId),
    reason: text("reason").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    status: reportStatus("status").notNull().default("open"),
  },
  (table) => [index("reports_coach_idx").on(table.coachId, table.createdAt)],
);

export const coachNotes = pgTable(
  "coach_notes",
  {
    coachId: text("coach_id")
      .notNull()
      .references(() => coaches.userId, { onDelete: "cascade" }),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.coachId, table.playerId] })],
);

export const boardPosts = pgTable(
  "board_posts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    coachId: text("coach_id")
      .notNull()
      .references(() => coaches.userId, { onDelete: "cascade" }),
    teamName: text("team_name").notNull(),
    ageGroup: text("age_group").notNull(),
    positions: text("positions").array().notNull(),
    /** Zero, one, or two USSSA skill levels. Empty does not limit the Need by level. */
    skillLevels: text("skill_levels").array().notNull(),
    county: text("county").notNull(),
    state: text("state").notNull(),
    seasonCode: text("season_code"),
    neededThrough: date("needed_through"),
    /** First day of the weekend, tryout, or tournament. */
    startsOn: date("starts_on").notNull(),
    /** Last day of the weekend, tryout, or tournament. */
    endsOn: date("ends_on").notNull(),
    /** Optional tournament or tryout name. Never a school, town, or contact detail. */
    eventName: text("event_name"),
    playersNeeded: integer("players_needed").notNull(),
    /** Hidden after this date. Defaults to the day before the start, and cannot be after the end. */
    closesOn: date("closes_on").notNull(),
    /** Optional date the coach needs players by. Null when the coach left it blank. */
    neededBy: date("needed_by"),
    /** Optional fill-in / guest weekend flag. False when the coach left it unchecked. */
    fillIn: boolean("fill_in").notNull().default(false),
    /** Special pickup event slug. Null on a core IN/IL/OH Need. Pickup Needs stay out of the core count. */
    pickupEvent: text("pickup_event"),
    /** Spots already filled on a pickup Need. Live spots left = playersNeeded - spotsFilled. */
    spotsFilled: integer("spots_filled").notNull().default(0),
    /**
     * Close date the expiry reminder was sent for. A new close date (after an extend) can be reminded once.
     */
    expiryRemindedClosesOn: date("expiry_reminded_closes_on"),
    notes: text("notes"),
    /** Set when an admin posted this Need on the coach's behalf (done-for-you Coach Needs). Null = the coach posted it. */
    postedByAdminAt: timestamp("posted_by_admin_at", { withTimezone: true }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    hiddenAt: timestamp("hidden_at", { withTimezone: true }),
    removedAt: timestamp("removed_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("board_posts_open_idx").on(table.expiresAt, table.coachId),
    index("board_posts_pickup_event_idx").on(table.pickupEvent),
  ],
);

/**
 * Either side can report a message thread. Admins hide the player or suspend
 * the contact from /admin. The reason stays off parent and coach screens.
 */
export const threadReports = pgTable(
  "thread_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => contactRequests.id, { onDelete: "cascade" }),
    reporterId: text("reporter_id")
      .notNull()
      .references(() => users.id),
    reason: text("reason").notNull(),
    status: reportStatus("status").notNull().default("open"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("thread_reports_request_idx").on(table.requestId, table.createdAt)],
);

/**
 * One row per parent per Need. Written when a Need goes live and matches a visible player,
 * and when a new player matches an open Need. The unique (parent, post) pair is the sent-log,
 * so each parent is emailed at most once for that Need.
 * readAt is the in-app notice on the parent page.
 */
export const needAlerts = pgTable(
  "need_alerts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    parentId: text("parent_id")
      .notNull()
      .references(() => parents.userId, { onDelete: "cascade" }),
    postId: uuid("post_id")
      .notNull()
      .references(() => boardPosts.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    readAt: timestamp("read_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("need_alerts_parent_post_unique").on(table.parentId, table.postId),
    index("need_alerts_parent_idx").on(table.parentId, table.createdAt),
  ],
);

export const boardReports = pgTable(
  "board_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    postId: uuid("post_id")
      .notNull()
      .references(() => boardPosts.id, { onDelete: "cascade" }),
    reporterId: text("reporter_id")
      .notNull()
      .references(() => users.id),
    reason: text("reason").notNull(),
    status: reportStatus("status").notNull().default("open"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("board_reports_post_idx").on(table.postId, table.createdAt)],
);

/**
 * One hold attempt per Need for a referred coach. A voided hold (Need deleted inside the
 * 7 days with no application) can be followed by a later Need. A cleared hold is final.
 */
export const referralHolds = pgTable(
  "referral_holds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    referredCoachId: text("referred_coach_id")
      .notNull()
      .references(() => coaches.userId, { onDelete: "cascade" }),
    needId: uuid("need_id")
      .notNull()
      .references(() => boardPosts.id, { onDelete: "cascade" }),
    postedAt: timestamp("posted_at", { withTimezone: true }).notNull(),
    /** holding | cleared | void */
    status: text("status").notNull(),
    /** seven_days | first_application */
    clearReason: text("clear_reason"),
    clearedAt: timestamp("cleared_at", { withTimezone: true }),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("referral_holds_referred_need_unique").on(table.referredCoachId, table.needId),
    index("referral_holds_status_idx").on(table.status, table.postedAt),
  ],
);

/**
 * Transferable parent-season credits. One referrer credit and, when Founding Coach spots
 * are full, one substitute credit per referred coach. Status changes are also written to
 * referral_events. Rows are not deleted.
 */
export const referralCredits = pgTable(
  "referral_credits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerCoachId: text("owner_coach_id")
      .notNull()
      .references(() => coaches.userId, { onDelete: "cascade" }),
    /** referrer | referred */
    kind: text("kind").notNull(),
    referredCoachId: text("referred_coach_id")
      .notNull()
      .references(() => coaches.userId, { onDelete: "cascade" }),
    needId: uuid("need_id").references(() => boardPosts.id, { onDelete: "set null" }),
    /** banked | pending_cap | assigned | redeemed | expired | revoked */
    status: text("status").notNull(),
    bankedAt: timestamp("banked_at", { withTimezone: true }),
    assignedAt: timestamp("assigned_at", { withTimezone: true }),
    assignedEmail: text("assigned_email"),
    giftCode: text("gift_code"),
    /** email | gift_link */
    assignedVia: text("assigned_via"),
    redeemedAt: timestamp("redeemed_at", { withTimezone: true }),
    redeemedParentId: text("redeemed_parent_id"),
    redeemedPlayerId: uuid("redeemed_player_id"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedBy: text("revoked_by"),
    revokeReason: text("revoke_reason"),
    noticeSentAt: timestamp("notice_sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("referral_credits_gift_code_unique").on(table.giftCode),
    index("referral_credits_owner_status_idx").on(table.ownerCoachId, table.status),
    index("referral_credits_referred_idx").on(table.referredCoachId),
  ],
);

/** A parent applied to a Need. The first row for a post can clear that Need's referral hold. */
export const needApplications = pgTable(
  "need_applications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    postId: uuid("post_id")
      .notNull()
      .references(() => boardPosts.id, { onDelete: "cascade" }),
    parentId: text("parent_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("need_applications_post_idx").on(table.postId, table.createdAt)],
);

/**
 * Append-only referral audit. The database rejects UPDATE and DELETE.
 * Corrections are new rows.
 */
export const referralEvents = pgTable(
  "referral_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventType: text("event_type").notNull(),
    /** system | coach | admin */
    actorType: text("actor_type").notNull(),
    actorId: text("actor_id"),
    referrerCoachId: text("referrer_coach_id"),
    referredCoachId: text("referred_coach_id"),
    creditId: uuid("credit_id"),
    needId: uuid("need_id"),
    detail: jsonb("detail").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("referral_events_created_idx").on(table.createdAt),
    index("referral_events_type_idx").on(table.eventType),
  ],
);

/**
 * First-touch affiliate values copied onto one player listing or one coach account.
 * No name, email, phone, or Player #.
 */
export const affiliateTouches = pgTable(
  "affiliate_touches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    playerId: uuid("player_id").references(() => players.id, { onDelete: "cascade" }),
    coachId: text("coach_id").references(() => coaches.userId, { onDelete: "cascade" }),
    source: text("source").notNull(),
    medium: text("medium").notNull(),
    campaign: text("campaign").notNull().default(""),
    landedAt: timestamp("landed_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("affiliate_touches_player_unique").on(table.playerId),
    uniqueIndex("affiliate_touches_coach_unique").on(table.coachId),
  ],
);

/**
 * One payout per player listing and per coach Need. verified_at is written once.
 * paid_at is set by hand for a finished month. There is no cap.
 */
export const affiliatePayouts = pgTable(
  "affiliate_payouts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    touchId: uuid("touch_id")
      .notNull()
      .references(() => affiliateTouches.id, { onDelete: "cascade" }),
    playerId: uuid("player_id").references(() => players.id, { onDelete: "cascade" }),
    needId: uuid("need_id").references(() => boardPosts.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    amountCents: integer("amount_cents").notNull(),
    state: text("state"),
    ageGroup: text("age_group"),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    ineligibleReason: text("ineligible_reason"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    payoutMonth: text("payout_month"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("affiliate_payouts_player_unique").on(table.playerId),
    uniqueIndex("affiliate_payouts_need_unique").on(table.needId),
    index("affiliate_payouts_touch_idx").on(table.touchId),
  ],
);

/** Anonymous step counts. No name, email, phone, or Player #. */
export const funnelEvents = pgTable(
  "funnel_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionKey: text("session_key").notNull(),
    audience: text("audience").notNull(),
    event: text("event").notNull(),
    step: text("step").notNull().default(""),
    isTest: boolean("is_test").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("funnel_events_once").on(table.sessionKey, table.audience, table.event, table.step),
    index("funnel_events_audience_idx").on(table.audience, table.isTest),
  ],
);

/** Private link from an anonymous session to an adult account. Deleted with the account. */
export const funnelLinks = pgTable(
  "funnel_links",
  {
    sessionKey: text("session_key").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    audience: text("audience").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("funnel_links_user_idx").on(table.userId)],
);

/**
 * Unfinished parent or coach sign-up. Parent payloads have no child name, email, or phone.
 * email is the adult address used for the resume link and the optional rescue email.
 */
export const signupDrafts = pgTable(
  "signup_drafts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    token: text("token").notNull(),
    audience: text("audience").notNull(),
    userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
    email: text("email"),
    step: text("step").notNull(),
    payload: jsonb("payload").notNull().default({}),
    resumeSentAt: timestamp("resume_sent_at", { withTimezone: true }),
    rescueOptIn: boolean("rescue_opt_in").notNull().default(false),
    rescueOptInAt: timestamp("rescue_opt_in_at", { withTimezone: true }),
    rescuePurpose: text("rescue_purpose"),
    rescueSentAt: timestamp("rescue_sent_at", { withTimezone: true }),
    unsubscribedAt: timestamp("unsubscribed_at", { withTimezone: true }),
    unsubscribeToken: text("unsubscribe_token").notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("signup_drafts_token_unique").on(table.token),
    uniqueIndex("signup_drafts_unsubscribe_unique").on(table.unsubscribeToken),
    index("signup_drafts_user_idx").on(table.userId),
  ],
);

/**
 * One filled-check cycle for a Need after a real contact. Silence never archives the Need.
 * TEST / admin-test player contacts are not used to start a cycle.
 */
export const needFillChecks = pgTable(
  "need_fill_checks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    needId: uuid("need_id")
      .notNull()
      .references(() => boardPosts.id, { onDelete: "cascade" }),
    coachId: text("coach_id")
      .notNull()
      .references(() => coaches.userId, { onDelete: "cascade" }),
    firstContactAt: timestamp("first_contact_at", { withTimezone: true }).notNull(),
    askSentAt: timestamp("ask_sent_at", { withTimezone: true }),
    reminderSentAt: timestamp("reminder_sent_at", { withTimezone: true }),
    /** pending | filled | filled_one | still_looking | no_reply */
    answer: text("answer").notNull().default("pending"),
    answeredAt: timestamp("answered_at", { withTimezone: true }),
    filledAt: timestamp("filled_at", { withTimezone: true }),
    spotsBefore: integer("spots_before"),
    timeToFillMs: integer("time_to_fill_ms"),
    undoUntil: timestamp("undo_until", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("need_fill_checks_need_idx").on(table.needId, table.createdAt),
    index("need_fill_checks_coach_idx").on(table.coachId, table.askSentAt),
  ],
);

export const savedSearches = pgTable("saved_searches", {
  id: uuid("id").primaryKey().defaultRandom(),
  coachId: text("coach_id")
    .notNull()
    .references(() => coaches.userId, { onDelete: "cascade" }),
  name: text("name").notNull(),
  filters: jsonb("filters").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * A coach's standing watch for a player search that returned no matches.
 * Skill level is stored for display and never used to gate a match.
 */
export const coachSearchAlerts = pgTable(
  "coach_search_alerts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    coachId: text("coach_id")
      .notNull()
      .references(() => coaches.userId, { onDelete: "cascade" }),
    ageGroup: text("age_group").notNull().default(""),
    position: text("position").notNull().default(""),
    skillLevel: text("skill_level").notNull().default(""),
    state: text("state").notNull().default(""),
    county: text("county").notNull().default(""),
    radiusMiles: integer("radius_miles").notNull().default(45),
    weekend: text("weekend").notNull().default(""),
    status: text("status").notNull().default(""),
    paused: boolean("paused").notNull().default(false),
    lastNotifiedAt: timestamp("last_notified_at", { withTimezone: true }),
    notifyCount: integer("notify_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("coach_search_alerts_coach_idx").on(table.coachId, table.createdAt),
    index("coach_search_alerts_active_idx").on(table.paused, table.coachId),
  ],
);

/** One saved-search email per coach per newly published player. */
export const coachSearchAlertSends = pgTable(
  "coach_search_alert_sends",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    coachId: text("coach_id")
      .notNull()
      .references(() => coaches.userId, { onDelete: "cascade" }),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("coach_search_alert_sends_coach_player_unique").on(table.coachId, table.playerId),
  ],
);

/** Demand map: empty coach searches. Age, position, county, and state only. */
export const coachEmptySearches = pgTable(
  "coach_empty_searches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    coachId: text("coach_id")
      .notNull()
      .references(() => coaches.userId, { onDelete: "cascade" }),
    ageGroup: text("age_group").notNull().default(""),
    position: text("position").notNull().default(""),
    state: text("state").notNull().default(""),
    county: text("county").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("coach_empty_searches_created_idx").on(table.createdAt)],
);

/** Resend bounce, complaint, and delivery-failure events. Unique on the Svix event id. */
export const emailDeliveryEvents = pgTable(
  "email_delivery_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: text("event_id").notNull(),
    emailId: text("email_id"),
    eventType: text("event_type").notNull(),
    recipient: text("recipient").notNull().default(""),
    bounceType: text("bounce_type"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("email_delivery_events_event_id_unique").on(table.eventId),
    index("email_delivery_events_type_idx").on(table.eventType, table.createdAt),
  ],
);

/**
 * Admin-only coach approval log. One row per coach. Not shown to parents or coaches.
 * This records the hand review. It is not a background check.
 */
export const coachApprovalLogs = pgTable("coach_approval_logs", {
  coachId: text("coach_id")
    .primaryKey()
    .references(() => coaches.userId, { onDelete: "cascade" }),
  coachName: text("coach_name").notNull().default("unknown"),
  teamName: text("team_name").notNull().default("unknown"),
  county: text("county").notNull().default("unknown"),
  state: text("state").notNull().default("unknown"),
  email: text("email").notNull().default("unknown"),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  approvedBy: text("approved_by"),
  checkedFacebook: boolean("checked_facebook").notNull().default(false),
  checkedOnline: boolean("checked_online").notNull().default(false),
  checkedTeamWebsite: boolean("checked_team_website").notNull().default(false),
  checkedGoogle: boolean("checked_google").notNull().default(false),
  sourceLinks: text("source_links").notNull().default("unknown"),
  resultNotes: text("result_notes").notNull().default("unknown"),
  referenceContacted: text("reference_contacted").notNull().default("unknown"),
  referenceReply: text("reference_reply").notNull().default("unknown"),
  recheckDate: date("recheck_date"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * A creator must sign a separate affiliate agreement before a paid link is issued.
 * Source is the utm_source. No family email is stored here.
 */
export const affiliateAgreements = pgTable("affiliate_agreements", {
  source: text("source").primaryKey(),
  signedAt: timestamp("signed_at", { withTimezone: true }).notNull(),
  signedBy: text("signed_by").notNull(),
  note: text("note").notNull().default(""),
});

/**
 * Request Your Metro waitlist. One row per email + normalized metro.
 * Public pages show metro counts only. Emails stay admin-only.
 * No child name, age, or account is stored.
 */
export const metroRequests = pgTable(
  "metro_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    metro: text("metro").notNull(),
    metroKey: text("metro_key").notNull(),
    role: metroRequestRole("role").notNull(),
    utmSource: text("utm_source"),
    utmMedium: text("utm_medium"),
    utmCampaign: text("utm_campaign"),
    utmContent: text("utm_content"),
    utmTerm: text("utm_term"),
    landingPage: text("landing_page"),
    firstTouchAt: timestamp("first_touch_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /** In-state (IN/IL/OH) submits kept for admin review and left out of counts. */
    misrouted: boolean("misrouted").notNull().default(false),
  },
  (table) => [
    uniqueIndex("metro_requests_email_metro_unique").on(table.email, table.metroKey),
    index("metro_requests_metro_idx").on(table.metroKey),
  ],
);

/** Hard-bounced or complained addresses skipped on later automated mail. */
export const emailSuppressions = pgTable(
  "email_suppressions",
  {
    email: text("email").primaryKey(),
    reason: text("reason").notNull(),
    eventId: text("event_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    clearedAt: timestamp("cleared_at", { withTimezone: true }),
    clearedBy: text("cleared_by"),
  },
  (table) => [index("email_suppressions_active_idx").on(table.clearedAt, table.createdAt)],
);

/** One announcement campaign. The key is chosen by the admin send and never reused for different copy. */
export const announcementCampaigns = pgTable("announcement_campaigns", {
  key: text("key").primaryKey(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * One row per announcement key and recipient email.
 * A sent row is never emailed again for that key. Failed rows, and stale sending rows, can be retried.
 */
export const announcementSends = pgTable(
  "announcement_sends",
  {
    announcementKey: text("announcement_key")
      .notNull()
      .references(() => announcementCampaigns.key, { onDelete: "cascade" }),
    email: text("email").notNull(),
    userId: text("user_id").notNull(),
    status: text("status").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.announcementKey, table.email] }),
    index("announcement_sends_key_status_idx").on(table.announcementKey, table.status),
  ],
);
