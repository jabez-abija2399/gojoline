import { bigint, boolean, check, customType, date, index, integer, jsonb, pgTable, primaryKey, smallint, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

// ---------------------------------------------------------------------------
// Better Auth tables (field names must match Better Auth's model; columns are snake_case).
// ---------------------------------------------------------------------------
export const user = pgTable(
  "users",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    emailVerified: boolean("email_verified").notNull().default(false),
    image: text("image"),
    phoneNumber: text("phone_number").unique(),
    phoneNumberVerified: boolean("phone_number_verified").default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("users_created_idx").on(t.createdAt)],
);

export const session = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const account = pgTable(
  "accounts",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("accounts_user_idx").on(t.userId)],
);

export const verification = pgTable(
  "verifications",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("verifications_identifier_idx").on(t.identifier)],
);

// ---------------------------------------------------------------------------
// Gojoline data. Every row that belongs to a customer carries owner_id; queries filter on it.
// ---------------------------------------------------------------------------
export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull().default(""),
    locale: text("locale", { enum: ["en", "am"] }).notNull(),
    /** The template (preset id) the project started from; null for chat-first sites and older rows. */
    templateId: text("template_id"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("projects_owner_idx").on(t.ownerId, t.updatedAt), index("projects_template_idx").on(t.templateId, t.ownerId).where(sql`${t.templateId} is not null`)],
);

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    ownerId: text("owner_id").notNull(),
    role: text("role", { enum: ["owner", "assistant"] }).notNull(),
    text: text("text").notNull(),
    status: text("status", { enum: ["changed", "answered", "failed"] }),
    versionNumber: integer("version_number"),
    createdAt: createdAt(),
  },
  (t) => [index("messages_project_idx").on(t.projectId, t.createdAt)],
);

/** Each AI change is a full snapshot of the editable files (R2 later; jsonb until R2 is set up). */
export const projectVersions = pgTable(
  "project_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    ownerId: text("owner_id").notNull(),
    number: integer("number").notNull(),
    summary: text("summary").notNull(),
    files: jsonb("files").$type<Record<string, string>>().notNull(),
    /** First time this version went live (set at publish; null = never, or published before 2026-12-02). Pruning keeps these. */
    publishedAt: timestamp("published_at", { withTimezone: true }),
    /**
     * The special sections' review hash (lib/custom-section/review.ts reviewHash), set when the
     * version is saved; null = none. "legacy": saved before 2026-12-02 with special sections (never pruned).
     */
    customHash: text("custom_hash"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("project_versions_number_uq").on(t.projectId, t.number),
    index("project_versions_created_idx").on(t.createdAt),
    // What version pruning walks: one-tap versions never published (lib/projects/prune.ts).
    index("project_versions_prunable_idx")
      .on(t.id)
      .where(sql`${t.publishedAt} is null and (${t.summary} like 'look:%' or ${t.summary} like 'block:%')`),
  ],
);

export const aiUsage = pgTable(
  "ai_usage",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id"),
    projectId: uuid("project_id"),
    purpose: text("purpose").notNull(),
    model: text("model").notNull(),
    inputTokens: integer("input_tokens").notNull(),
    outputTokens: integer("output_tokens").notNull(),
    cacheReadTokens: integer("cache_read_tokens").notNull(),
    cacheWriteTokens: integer("cache_write_tokens").notNull(),
    /** Integer nano-USD (1e-9 USD). */
    costNanoUsd: bigint("cost_nano_usd", { mode: "number" }).notNull(),
    durationMs: integer("duration_ms").notNull(),
    firstTokenMs: integer("first_token_ms"),
    stopReason: text("stop_reason"),
    ok: boolean("ok").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("ai_usage_user_idx").on(t.userId, t.createdAt), index("ai_usage_project_idx").on(t.projectId), index("ai_usage_created_idx").on(t.createdAt)],
);

export const waitlist = pgTable("waitlist", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  contactKind: text("contact_kind", { enum: ["phone", "email"] }).notNull(),
  contactValue: text("contact_value").notNull().unique(),
  business: text("business"),
  locale: text("locale", { enum: ["en", "am"] }).notNull(),
  createdAt: createdAt(),
});


/** A project's public site. One per project; slug is the public address part. */
export const sites = pgTable(
  "sites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // restrict: a project with a site can't vanish while its site stays online (takedown/audit).
    projectId: uuid("project_id")
      .notNull()
      .unique()
      .references(() => projects.id, { onDelete: "restrict" }),
    ownerId: text("owner_id").notNull(),
    slug: text("slug").notNull().unique(),
    provider: text("provider").notNull(),
    providerProjectId: text("provider_project_id"),
    /** The previous host's project after a move, until its forward is confirmed (takedowns reach it too). */
    legacyProjectId: text("legacy_project_id"),
    url: text("url"),
    status: text("status", { enum: ["pending", "published", "taken_down"] }).notNull(),
    publishedVersion: integer("published_version"),
    lastDeploymentId: text("last_deployment_id"),
    customDomain: text("custom_domain").unique(),
    /** When the owner connected the domain, and when its DNS was first confirmed (null = never). */
    customDomainClaimedAt: timestamp("custom_domain_claimed_at", { withTimezone: true }),
    customDomainVerifiedAt: timestamp("custom_domain_verified_at", { withTimezone: true }),
    /** Public key the published site sends with form submissions (identifies the site, not a secret). */
    siteKey: text("site_key"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    takenDownReason: text("taken_down_reason"),
    /** When the takedown notice replaced the live site (null: not yet, e.g. the deploy failed). */
    takedownDeployedAt: timestamp("takedown_deployed_at", { withTimezone: true }),
    /** The owner took the site offline ("resting"); null = online. Separate from an admin takedown. */
    offlineAt: timestamp("offline_at", { withTimezone: true }),
    /** Which live-site features the published files have (1: reads business info, counts visits); null = published before them. */
    runtimeVersion: integer("runtime_version"),
    /** The owner chose “Show my site in the Gojoline showcase” (off by default). */
    showcase: boolean("showcase").notNull().default(false),
    /** An admin hid it from the showcase (null = not hidden). */
    showcaseHiddenAt: timestamp("showcase_hidden_at", { withTimezone: true }),
    /**
     * When the owner opted in under the wording that includes Gojoline's social posts and videos
     * (2026-11-21); null = not, or only to the showcase page under the earlier wording.
     */
    postsConsentAt: timestamp("posts_consent_at", { withTimezone: true }),
    /**
     * When the owner opted in under the wording that also shows the site's area and puts it on
     * Gojoline's home page ("Made with Gojoline", 2026-12-12); null = not, or under an earlier wording
     * (then only the showcase page lists it, without the area).
     */
    placeConsentAt: timestamp("place_consent_at", { withTimezone: true }),
    /** When an admin's "Invite owners to be featured" asked this site's owner (once per site). */
    featureInvitedAt: timestamp("feature_invited_at", { withTimezone: true }),
    /**
     * A demo an admin published for a business that hasn't signed up yet (address ending in -demo,
     * lib/demos): shown with a demo banner, never indexed, and put to rest after this time unless
     * extended. Null for every ordinary site.
     */
    demoUntil: timestamp("demo_until", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("sites_owner_idx").on(t.ownerId),
    index("sites_updated_idx").on(t.updatedAt),
    index("sites_showcase_idx").on(t.publishedAt).where(sql`${t.showcase} and ${t.status} = 'published'`),
    // Demo sites only (a handful): the admin list and the daily expiry.
    index("sites_demo_idx").on(t.demoUntil).where(sql`${t.demoUntil} is not null`),
  ],
);

/**
 * "This is my business": someone asking to take over a demo site (lib/demos). An admin calls them
 * back and, once sure it is the owner, gives the project to their Gojoline account.
 */
export const siteClaims = pgTable(
  "site_claims",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    siteId: uuid("site_id")
      .notNull()
      .references(() => sites.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    phone: text("phone").notNull(),
    note: text("note"),
    lang: text("lang", { enum: ["en", "am"] }).notNull(),
    /** new: not handled yet; done: an admin handled it (called back, given or turned down). */
    status: text("status", { enum: ["new", "done"] }).notNull().default("new"),
    createdAt: createdAt(),
  },
  (t) => [index("site_claims_site_idx").on(t.siteId, t.createdAt), index("site_claims_new_idx").on(t.createdAt).where(sql`${t.status} = 'new'`)],
);

/** Form definitions captured from site.json at publish time; submissions are checked against them. */
export const siteForms = pgTable(
  "site_forms",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    siteId: uuid("site_id")
      .notNull()
      .references(() => sites.id, { onDelete: "cascade" }),
    formKey: text("form_key").notNull(),
    kind: text("kind").notNull(),
    definition: jsonb("definition").$type<Record<string, unknown>>().notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("site_forms_key_uq").on(t.siteId, t.formKey)],
);

export const formSubmissions = pgTable(
  "form_submissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    siteId: uuid("site_id")
      .notNull()
      .references(() => sites.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull(),
    ownerId: text("owner_id").notNull(),
    formKey: text("form_key").notNull(),
    kind: text("kind").notNull(),
    data: jsonb("data").$type<Record<string, string>>().notNull(),
    lang: text("lang"),
    readAt: timestamp("read_at", { withTimezone: true }),
    /** new → replied → done (the owner's progress on it). Replaces read/unread; read_at is kept. */
    status: text("status", { enum: ["new", "replied", "done"] }).notNull().default("new"),
    createdAt: createdAt(),
  },
  (t) => [index("form_submissions_owner_idx").on(t.ownerId, t.projectId, t.createdAt)],
);

/**
 * Sign-ups to a site's email list (a form whose only field is an email), confirmed by the address
 * itself (double opt-in): a row waits as `pending` until the link in the confirmation email is
 * used, and only then becomes an answer the owner sees (`submission_id`). Pending rows older than
 * 7 days are deleted by the daily cron; unsubscribing deletes the row and its answer. Only hashes
 * of the two link secrets are stored.
 */
export const newsletterSignups = pgTable(
  "newsletter_signups",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    siteId: uuid("site_id")
      .notNull()
      .references(() => sites.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull(),
    ownerId: text("owner_id").notNull(),
    formKey: text("form_key").notNull(),
    /** Trimmed and lower-cased. */
    email: text("email").notNull(),
    lang: text("lang"),
    status: text("status", { enum: ["pending", "confirmed"] }).notNull().default("pending"),
    confirmHash: text("confirm_hash").notNull().unique(),
    unsubscribeHash: text("unsubscribe_hash").notNull().unique(),
    submissionId: uuid("submission_id").references(() => formSubmissions.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("newsletter_signups_address_uq").on(t.siteId, t.formKey, t.email),
    index("newsletter_signups_pending_idx").on(t.status, t.createdAt),
    // Deleting an answer finds its sign-up (the cascade) without a scan.
    index("newsletter_signups_submission_idx").on(t.submissionId).where(sql`${t.submissionId} is not null`),
  ],
);

/**
 * Details the owner edits in the dashboard without AI or a rebuild (contact, hours, banner),
 * and the Google and share preview applied on the next publish. One row per project.
 */
export const siteSettings = pgTable("site_settings", {
  projectId: uuid("project_id")
    .primaryKey()
    .references(() => projects.id, { onDelete: "cascade" }),
  ownerId: text("owner_id").notNull(),
  business: jsonb("business").$type<Record<string, unknown>>(),
  seo: jsonb("seo").$type<Record<string, unknown>>(),
  /** "Get customers" steps the owner marked done, e.g. { "done": ["google", "telegram"] }. */
  growth: jsonb("growth").$type<Record<string, unknown>>(),
  updatedAt: updatedAt(),
});

/**
 * Items the owner marked sold out on their live site (one row each; deleting it is "back in
 * stock"). Owner access goes through `projects.owner_id` (no copied owner column). `item_key` is the template's stable key (templates/site/src/lib/items.ts). Publishing
 * removes rows for items the new version no longer has.
 */
export const soldOutItems = pgTable(
  "sold_out_items",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    itemKey: text("item_key").notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.itemKey] })],
);

/**
 * Orders from a published site's basket (lib/orders). No owner column: owner access goes through
 * `projects.owner_id`. `seq` is the site's own running number ("A-0042"), taken from
 * `order_counters` in the same statement that inserts the order. The tracking link's secret is
 * stored only as a SHA-256 hash. Name, phone, address, note and transaction reference are cleared
 * 180 days after the order (`anonymised_at`); lines and totals stay for the owner's books.
 */
export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    tokenHash: text("token_hash").notNull(),
    status: text("status", { enum: ["placed", "payment_claimed", "confirmed", "paid", "ready", "delivered", "cancelled"] }).notNull().default("placed"),
    /** [{ key, name: { en?, am? }, unitMinor, qty }]: names and prices from the published catalogue when ordered. */
    lines: jsonb("lines").$type<{ key: string; name: { en?: string; am?: string }; unitMinor: number; qty: number }[]>().notNull(),
    currency: text("currency").notNull(),
    totalMinor: bigint("total_minor", { mode: "number" }).notNull(),
    lang: text("lang"),
    method: text("method", { enum: ["pickup", "delivery"] }).notNull(),
    customerName: text("customer_name"),
    customerPhone: text("customer_phone"),
    address: text("address"),
    note: text("note"),
    txRef: text("tx_ref"),
    /** The same ID as compared: capitals, letters and digits only ("ft-24123 abc12" → "FT24123ABC12"). */
    txRefNorm: text("tx_ref_norm"),
    /** How many transaction IDs the customer has sent (at most 3; counted under the row lock). */
    claims: integer("claims").notNull().default(0),
    txMethod: text("tx_method", { enum: ["telebirr", "cbe", "other"] }),
    createdAt: createdAt(),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    /** Reserved for a payment provider's verified webhook (Chapa, postponed); never set by a customer. */
    paidAt: timestamp("paid_at", { withTimezone: true }),
    readyAt: timestamp("ready_at", { withTimezone: true }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    anonymisedAt: timestamp("anonymised_at", { withTimezone: true }),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("orders_project_seq_uq").on(t.projectId, t.seq),
    // The dashboard's lists: open orders newest first, and one status (delivered, cancelled).
    index("orders_open_idx").on(t.projectId, t.seq.desc()).where(sql`${t.status} in ('placed', 'payment_claimed', 'confirmed', 'paid', 'ready')`),
    index("orders_project_status_idx").on(t.projectId, t.status, t.seq.desc()),
    index("orders_retention_idx").on(t.createdAt).where(sql`${t.anonymisedAt} is null`),
    // One transfer claimed on two orders is flagged to the owner (lib/orders).
    index("orders_project_tx_ref_idx").on(t.projectId, t.txRefNorm).where(sql`${t.txRefNorm} is not null`),
    // "A-0001" … "Z-9999" (lib/orders/number.ts MAX_SEQ): a site can't run past the last number.
    check("orders_seq_range", sql`${t.seq} between 1 and 239976`),
  ],
);

/** Each site's last order number (one row per site; bumped in the statement that inserts the order). */
export const orderCounters = pgTable("order_counters", {
  projectId: uuid("project_id")
    .primaryKey()
    .references(() => projects.id, { onDelete: "cascade" }),
  last: integer("last").notNull(),
  /** Orders refused by the site's limits on `blocked_on` (an Addis day), shown to the owner as a signal. */
  blockedOn: date("blocked_on"),
  blocked: integer("blocked").notNull().default(0),
});

/** What happened to an order and who did it (audit trail; personal data only in a claim's `ref`). */
export const orderEvents = pgTable(
  "order_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    actor: text("actor", { enum: ["customer", "owner", "provider"] }).notNull(),
    kind: text("kind").notNull(),
    fromStatus: text("from_status"),
    toStatus: text("to_status").notNull(),
    /** A claim's transaction ID (so the owner sees changes); cleared with the order's personal fields. */
    ref: text("ref"),
    createdAt: createdAt(),
  },
  (t) => [index("order_events_order_idx").on(t.orderId, t.createdAt)],
);

/**
 * The owner's booking setup (lib/bookings/settings.ts): on/off, and weekly hours, slot step,
 * capacity, lead time, horizon, cancel cut-off and days off as checked JSON. One row per site.
 */
export const bookingSettings = pgTable("booking_settings", {
  projectId: uuid("project_id")
    .primaryKey()
    .references(() => projects.id, { onDelete: "cascade" }),
  enabled: boolean("enabled").notNull().default(false),
  config: jsonb("config").$type<Record<string, unknown>>().notNull(),
  updatedAt: updatedAt(),
});

/** What customers can book on a site: name, how long, an optional price (integer minor units). */
export const bookingServices = pgTable(
  "booking_services",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    /** The site's own `id`, else the English (or only) name as a slug (templates/site/src/lib/booking-keys.ts). */
    key: text("key").notNull(),
    name: jsonb("name").$type<{ en?: string; am?: string }>().notNull(),
    durationMin: integer("duration_min").notNull(),
    priceMinor: bigint("price_minor", { mode: "number" }),
    currency: text("currency", { enum: ["ETB", "USD"] }),
    position: integer("position").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("booking_services_project_key_uq").on(t.projectId, t.key)],
);

/**
 * Bookings (lib/bookings). No owner column: owner access goes through `projects.owner_id`. `seq` is
 * the site's own running number ("B-0042") from `booking_counters`, taken in the statement that
 * stores the booking. The private link's secret is stored only as a SHA-256 hash. The service is a
 * snapshot. Name, phone and note are cleared 180 days after the booking's time (`anonymised_at`).
 */
export const bookings = pgTable(
  "bookings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    tokenHash: text("token_hash").notNull(),
    status: text("status", { enum: ["requested", "confirmed", "done", "no_show", "cancelled", "expired"] }).notNull().default("requested"),
    serviceKey: text("service_key").notNull(),
    /** { key, name: { en?, am? }, durationMin, price: { amountMinor, currency } | null } when booked. */
    service: jsonb("service").$type<Record<string, unknown>>().notNull(),
    /** The Addis Ababa date and the start in minutes after its midnight. */
    day: date("day").notNull(),
    startMin: integer("start_min").notNull(),
    startAt: timestamp("start_at", { withTimezone: true }).notNull(),
    endAt: timestamp("end_at", { withTimezone: true }).notNull(),
    /** The 5-minute cells [cell_from, cell_to) of `day` its people take in `booking_load`. */
    cellFrom: integer("cell_from").notNull(),
    cellTo: integer("cell_to").notNull(),
    people: integer("people").notNull(),
    customerName: text("customer_name"),
    customerPhone: text("customer_phone"),
    /** The phone's last 9 digits (open requests per phone, the block list); cleared with the personal fields. */
    phoneNorm: text("phone_norm"),
    /** HMAC of the sender's network (IPv4 or IPv6 /48) with a server secret: open requests per sender; cleared at retention. */
    senderHash: text("sender_hash"),
    note: text("note"),
    lang: text("lang"),
    /** An unconfirmed request lets its places go at this moment (the owner's hold time, or the start minus the lead time). */
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    cancelledBy: text("cancelled_by", { enum: ["owner", "customer"] }),
    createdAt: createdAt(),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    doneAt: timestamp("done_at", { withTimezone: true }),
    noShowAt: timestamp("no_show_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    expiredAt: timestamp("expired_at", { withTimezone: true }),
    anonymisedAt: timestamp("anonymised_at", { withTimezone: true }),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("bookings_project_seq_uq").on(t.projectId, t.seq),
    // The owner's day and upcoming lists, and the slot lookups.
    index("bookings_project_start_idx").on(t.projectId, t.startAt),
    // Holds that lapse (expiry), open requests per phone and per sender, and every site's day (the morning digest).
    index("bookings_requested_expiry_idx").on(t.expiresAt).where(sql`${t.status} = 'requested'`),
    index("bookings_requested_phone_idx").on(t.projectId, t.phoneNorm).where(sql`${t.status} = 'requested'`),
    index("bookings_requested_sender_idx").on(t.projectId, t.senderHash).where(sql`${t.status} = 'requested'`),
    index("bookings_day_open_idx").on(t.day).where(sql`${t.status} in ('requested', 'confirmed')`),
    index("bookings_retention_idx").on(t.startAt).where(sql`${t.anonymisedAt} is null`),
    check("bookings_seq_range", sql`${t.seq} between 1 and 999999`),
    check("bookings_cells", sql`${t.cellFrom} >= 0 and ${t.cellTo} <= 288 and ${t.cellFrom} < ${t.cellTo} and ${t.people} >= 1`),
  ],
);

/** Each site's last booking number (bumped in the statement that stores the booking). */
export const bookingCounters = pgTable("booking_counters", {
  projectId: uuid("project_id")
    .primaryKey()
    .references(() => projects.id, { onDelete: "cascade" }),
  last: integer("last").notNull(),
  /** Requests refused on `refused_on` (an Addis day): limits, full or busy days, blocked phones; shown to the owner. */
  refusedOn: date("refused_on"),
  refused: integer("refused").notNull().default(0),
  /** The Addis day this site's morning digest was last sent to its owner (sent once, marked after it went). */
  digestOn: date("digest_on"),
});

/** Phones the owner blocked from booking on their site (last 9 digits). */
export const bookingBlocks = pgTable(
  "booking_blocks",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    phoneNorm: text("phone_norm").notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.phoneNorm] })],
);

/**
 * People booked per 5-minute cell of one Addis day (288 integers), per site: the capacity check.
 * A booking adds its people to its cells only when every one of them has room, in the same UPDATE
 * (the row lock makes two requests for the last place wait for each other; one wins).
 */
export const bookingLoad = pgTable(
  "booking_load",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    /** smallint: at most 50 people a cell (capacity), 288 × 2 bytes a day. */
    cells: smallint("cells").array().notNull(),
    /** People × minutes held by unconfirmed requests that day (at most half the day's capacity-minutes). */
    heldMinutes: integer("held_minutes").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.day] })],
);

/** What happened to a booking and who did it (audit trail; no personal data). */
export const bookingEvents = pgTable(
  "booking_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "cascade" }),
    actor: text("actor", { enum: ["customer", "owner", "system"] }).notNull(),
    kind: text("kind").notNull(),
    fromStatus: text("from_status"),
    toStatus: text("to_status").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("booking_events_booking_idx").on(t.bookingId, t.createdAt)],
);

/** Visits per site per Addis Ababa day, rolled up from Redis (no IPs, no visitor ids). */
export const siteVisitsDaily = pgTable(
  "site_visits_daily",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    views: integer("views").notNull().default(0),
    visitors: integer("visitors").notNull().default(0),
    referrers: jsonb("referrers").$type<Record<string, number>>().notNull().default({}),
    devices: jsonb("devices").$type<Record<string, number>>().notNull().default({}),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("site_visits_daily_uq").on(t.projectId, t.day)],
);

/** Owner-uploaded photos (re-encoded WebP). Stored here until R2 is set up. */
export const projectAssets = pgTable(
  "project_assets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    ownerId: text("owner_id").notNull(),
    name: text("name").notNull(),
    mime: text("mime").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    size: integer("size").notNull(),
    data: bytea("data").notNull(),
    /** Copies 480 and 800 px wide for phones (lib/cloud/images.ts photoSizes). Made on upload; older photos get them on their next build. Not counted in `size`. */
    data480: bytea("data_480"),
    data800: bytea("data_800"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("project_assets_name_uq").on(t.projectId, t.name)],
);

/**
 * The picture on a site's card in the owner's "Your sites" list, from the newest version: the home
 * page photo (~640 px WebP), colours and headline. Remade when the project changes.
 */
export const projectCards = pgTable("project_cards", {
  projectId: uuid("project_id")
    .primaryKey()
    .references(() => projects.id, { onDelete: "cascade" }),
  ownerId: text("owner_id").notNull(),
  versionNumber: integer("version_number").notNull(),
  heading: text("heading"),
  primaryColor: text("primary_color"),
  backgroundColor: text("background_color"),
  textColor: text("text_color"),
  thumb: bytea("thumb"),
  thumbKey: text("thumb_key"),
  updatedAt: updatedAt(),
});

/** An owner's Telegram chat, linked through a one-time code from the dashboard. */
export const telegramLinks = pgTable("telegram_links", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  chatId: text("chat_id").notNull().unique(),
  username: text("username"),
  locale: text("locale", { enum: ["en", "am"] }).notNull(),
  /** Which site bot edits apply to (the owner picks with /sites). */
  activeProjectId: uuid("active_project_id"),
  /** A bigger bot edit waiting for the owner's "yes" (request, size, when asked). */
  pendingEdit: jsonb("pending_edit").$type<{ projectId: string; text: string; size: "medium" | "large"; cost: number; at: string }>(),
  /** An admin asked for admin alerts (feedback, payments, special-section checks) here; still checked against ADMIN_EMAILS/ADMIN_PHONES when sending. */
  adminAlerts: boolean("admin_alerts").notNull().default(false),
  linkedAt: createdAt(),
});

export const telegramLinkCodes = pgTable("telegram_link_codes", {
  /** SHA-256 of the code; the code itself is only in the deep link. */
  codeHash: text("code_hash").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  locale: text("locale", { enum: ["en", "am"] }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  /** Made from Admin → Settings: the chat it links gets admin alerts. */
  admin: boolean("admin").notNull().default(false),
});

/** Telegram may deliver an update more than once; each is handled once. */
export const telegramUpdates = pgTable("telegram_updates", {
  updateId: bigint("update_id", { mode: "number" }).primaryKey(),
  receivedAt: createdAt(),
});

/** The plan a user pays for. No row = Free. */
export const subscriptions = pgTable("subscriptions", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  plan: text("plan", { enum: ["starter", "business"] }).notNull(),
  period: text("period", { enum: ["month", "year"] }).notNull(),
  currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }).notNull(),
  updatedAt: updatedAt(),
});

/** AI edit credits: balance = sum(delta). Grants are idempotent per (user, reason, ref). */
export const creditLedger = pgTable(
  "credit_ledger",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    delta: integer("delta").notNull(),
    reason: text("reason", { enum: ["monthly_grant", "topup", "ai_edit", "refund", "admin", "first_build", "referral"] }).notNull(),
    ref: text("ref").notNull(),
    /** AI changes: how big the request was (small, medium, large), for the owner's history. */
    size: text("size", { enum: ["small", "medium", "large"] }),
    /** A short description shown in the owner's history (the start of the request). */
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("credit_ledger_ref_uq").on(t.userId, t.reason, t.ref), index("credit_ledger_user_time_idx").on(t.userId, t.createdAt)],
);

/** Running balance kept beside the ledger so a debit is one atomic `balance >= 1` update. */
export const creditBalances = pgTable("credit_balances", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  balance: integer("balance").notNull().default(0),
  /** Changes given back today (refund_day, UTC), so the daily refund cap is checked in the same atomic update. */
  refundDay: date("refund_day", { mode: "string" }),
  refundUsed: integer("refund_used").notNull().default(0),
  /** What the last refund gave (read back by the same statement that wrote it). */
  refundLast: integer("refund_last").notNull().default(0),
});

/** Manual Birr payments (Telebirr / bank transfer) waiting for or after admin review. */
export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    product: text("product", { enum: ["starter_month", "starter_year", "business_month", "business_year", "topup"] }).notNull(),
    amountMinor: integer("amount_minor").notNull(),
    currency: text("currency", { enum: ["ETB"] }).notNull(),
    method: text("method", { enum: ["telebirr", "cbe", "other"] }).notNull(),
    reference: text("reference").notNull(),
    receipt: bytea("receipt"),
    status: text("status", { enum: ["pending", "approved", "rejected"] }).notNull(),
    reviewedBy: text("reviewed_by"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    note: text("note"),
    /** Price before a discount (null when none applied); amount_minor is what the customer pays. */
    originalAmountMinor: integer("original_amount_minor"),
    discountMinor: integer("discount_minor"),
    /** "code" (a discount code) or "offer" (the site-wide launch offer). */
    discountSource: text("discount_source", { enum: ["code", "offer"] }),
    discountCode: text("discount_code"),
    createdAt: createdAt(),
  },
  (t) => [index("payments_status_idx").on(t.status, t.createdAt), index("payments_user_idx").on(t.userId, t.createdAt), uniqueIndex("payments_reference_uq").on(t.reference)],
);

/** Who did what, for money and moderation actions. Append-only. */
export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorId: text("actor_id").notNull(),
    action: text("action").notNull(),
    targetType: text("target_type").notNull(),
    targetId: text("target_id").notNull(),
    data: jsonb("data").$type<Record<string, unknown>>(),
    createdAt: createdAt(),
  },
  (t) => [index("audit_log_target_idx").on(t.targetType, t.targetId)],
);

/** Reports from the public (anyone can report a site; no account needed). */
export const abuseReports = pgTable(
  "abuse_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    siteId: uuid("site_id")
      .notNull()
      .references(() => sites.id, { onDelete: "cascade" }),
    reason: text("reason", { enum: ["phishing", "scam", "adult", "illegal_goods", "violence_hate", "impersonation", "copyright", "other"] }).notNull(),
    details: text("details"),
    contact: text("contact"),
    /** Salted hash of the reporter's network, to spot floods without storing IPs. */
    reporterKey: text("reporter_key").notNull(),
    status: text("status", { enum: ["open", "dismissed", "actioned"] }).notNull(),
    reviewedBy: text("reviewed_by"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("abuse_reports_status_idx").on(t.status, t.createdAt),
    index("abuse_reports_site_idx").on(t.siteId),
    uniqueIndex("abuse_reports_open_uq").on(t.siteId, t.reporterKey).where(sql`${t.status} = 'open'`),
  ],
);

/** Settings the founder changes from the admin page (prices, payment accounts). */
export const appSettings = pgTable("app_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").$type<Record<string, unknown>>().notNull(),
  updatedBy: text("updated_by"),
  updatedAt: updatedAt(),
});

/** Discount codes made by admins. Never deleted (payments keep the code); switched off instead. */
export const discountCodes = pgTable("discount_codes", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** Upper case A–Z and 0–9, 3 to 20 characters. */
  code: text("code").notNull().unique(),
  /** Exactly one of percent_off (1–90) or amount_off_minor (santim) is set. */
  percentOff: integer("percent_off"),
  amountOffMinor: integer("amount_off_minor"),
  products: jsonb("products").$type<string[]>().notNull(),
  maxUses: integer("max_uses"),
  /** Counted when a payment with the code is approved. */
  uses: integer("uses").notNull().default(0),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  firstPaymentOnly: boolean("first_payment_only").notNull().default(false),
  /** Each customer can use the code once (on by default). */
  perCustomerOnce: boolean("per_customer_once").notNull().default(true),
  active: boolean("active").notNull().default(true),
  createdBy: text("created_by").notNull(),
  createdAt: createdAt(),
});

/** Feedback owners send from the app (idea, problem, praise, question), and the team's reply. */
export const feedback = pgTable(
  "feedback",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    type: text("type", { enum: ["idea", "problem", "praise", "question"] }).notNull(),
    message: text("message").notNull(),
    /** "How easy is Gojoline?" 1–5, optional. */
    rating: integer("rating"),
    /** The path it was sent from, e.g. /en/build/<id>. */
    page: text("page"),
    locale: text("locale", { enum: ["en", "am"] }).notNull(),
    device: text("device", { enum: ["phone", "tablet", "computer"] }).notNull(),
    /** Trimmed to 200 characters. */
    userAgent: text("user_agent"),
    /** Re-encoded WebP (at most 1600 px); never served as uploaded. Cleared after 90 days. */
    screenshot: bytea("screenshot"),
    /** About 480 px wide WebP for lists. Cleared with the screenshot. */
    thumbnail: bytea("thumbnail"),
    /** Size of the stored screenshot, for the per-owner storage caps (kept after clearing). */
    screenshotBytes: integer("screenshot_bytes").notNull().default(0),
    status: text("status", { enum: ["new", "seen", "planned", "done", "wont_do"] }).notNull().default("new"),
    reply: text("reply"),
    repliedBy: text("replied_by"),
    repliedAt: timestamp("replied_at", { withTimezone: true }),
    replyReadAt: timestamp("reply_read_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("feedback_owner_idx").on(t.ownerId, t.createdAt),
    index("feedback_status_idx").on(t.status, t.createdAt),
    // The menu badge on every signed-in page: unread replies per owner.
    index("feedback_unread_idx").on(t.ownerId).where(sql`${t.reply} is not null and ${t.replyReadAt} is null`),
  ],
);

/** Where each owner first came from (first touch, recorded at sign-up; 2026-11-18). */
export const signupSources = pgTable(
  "signup_sources",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    /** The overview's bucket (lib/growth/attribution.ts SOURCES). Plain text in the database: new buckets need no migration. */
    source: text("source", { enum: ["badge", "referral", "telegram", "instagram", "tiktok", "facebook", "youtube", "google", "linkedin", "qr", "other", "direct"] }).notNull(),
    ref: text("ref"),
    utmSource: text("utm_source"),
    utmMedium: text("utm_medium"),
    utmCampaign: text("utm_campaign"),
    referrerHost: text("referrer_host"),
    /** When the visitor first arrived with it (from the cookie). */
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }),
    /** Keyed hash of the sign-up network (IPv4, or the IPv6 /64); never the address itself. */
    ipHash: text("ip_hash"),
    /** Keyed hash of the browser's user agent: a device hint. */
    deviceHash: text("device_hash"),
    createdAt: createdAt(),
  },
  (t) => [index("signup_sources_ip_idx").on(t.ipHash)],
);

/** Each owner's invite code (/?ref=u_<code>), made the first time they see their link. */
export const referralCodes = pgTable("referral_codes", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  code: text("code").notNull().unique(),
  createdAt: createdAt(),
});

/**
 * Who invited whom: one row per invited owner (so one reward at most). Rewards are given when the
 * invited owner's first real payment is approved; blocked rows record why no reward can come.
 */
export const referrals = pgTable(
  "referrals",
  {
    referredId: text("referred_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    referrerId: text("referrer_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    status: text("status", { enum: ["pending", "rewarded", "blocked"] }).notNull(),
    /** same_user, same_email, same_domain, same_phone, same_device. */
    blockReason: text("block_reason"),
    paymentId: uuid("payment_id"),
    /** Changes given to each side (the inviter's is 0 past the monthly cap). */
    referrerCredits: integer("referrer_credits").notNull().default(0),
    referredCredits: integer("referred_credits").notNull().default(0),
    rewardedAt: timestamp("rewarded_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("referrals_referrer_idx").on(t.referrerId, t.rewardedAt), index("referrals_time_idx").on(t.createdAt)],
);

/** Inviter rewards per calendar month (UTC): the cap is checked on this row, under its lock. */
export const referralRewardsMonthly = pgTable(
  "referral_rewards_monthly",
  {
    referrerId: text("referrer_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** YYYY-MM (UTC). */
    month: text("month").notNull(),
    rewards: integer("rewards").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.referrerId, t.month] })],
);

/**
 * What the showcase shows for a site, saved at each publish from the published version only
 * (content that passed the publish checks): its name and a ~640 px WebP of its hero photo.
 */
export const siteShowcase = pgTable(
  "site_showcase",
  {
    siteId: uuid("site_id")
      .primaryKey()
      .references(() => sites.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** The area from the published business address ("Bole, Addis Ababa"), shown only with sites.placeConsentAt. */
    place: text("place"),
    /** The hero photo is the owner's own (not a library sample): only those cards go on the home page. */
    ownPhoto: boolean("own_photo").notNull().default(false),
    /** The site's language (en, am): the name and place are read in it. */
    locale: text("locale"),
    thumb: bytea("thumb"),
    /** Content hash of the thumbnail: its address, so it can be cached for a long time (two sites may share one). */
    thumbKey: text("thumb_key"),
    thumbWidth: integer("thumb_width"),
    thumbHeight: integer("thumb_height"),
    updatedAt: updatedAt(),
  },
  (t) => [index("site_showcase_thumb_idx").on(t.thumbKey)],
);

/**
 * Admin analytics counters per Addis Ababa day: clicks on key builder links (`click`, key = the
 * link's name from lib/analytics/clicks.ts) and publishes (`publish`, key `first` or `update`).
 * Counts only: no user ids, no IPs (migration 0021).
 */
export const analyticsDaily = pgTable(
  "analytics_daily",
  {
    day: date("day").notNull(),
    event: text("event", { enum: ["click", "publish", "post_visit", "link_visit"] }).notNull(),
    key: text("key").notNull(),
    n: integer("n").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.day, t.event, t.key] })],
);

/**
 * Gojoline's own daily social posts (Admin → Posts): planned per Addis day, captioned in both
 * languages, approved by an admin, then sent to our channels. Results per network in `results`.
 */
export const socialPosts = pgTable(
  "social_posts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    day: text("day").notNull(),
    time: text("time").notNull(),
    kind: text("kind").notNull(),
    subject: text("subject"),
    status: text("status").notNull().default("draft"),
    captionEn: text("caption_en").notNull().default(""),
    captionAm: text("caption_am").notNull().default(""),
    hashtags: text("hashtags").notNull().default(""),
    media: jsonb("media").$type<Record<string, string> | null>(),
    channels: jsonb("channels").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    results: jsonb("results").$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    postedAt: timestamp("posted_at", { withTimezone: true }),
  },
  (t) => [index("social_posts_day_idx").on(t.day), index("social_posts_due_idx").on(t.status, t.day)],
);

/** One-time reminders sent to an owner (e.g. "your site is ready to publish"), so none repeats. */
export const nudges = pgTable(
  "nudges",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.kind] })],
);

/**
 * Every try at writing a custom section (pilot, docs/DECISIONS.md 2026-12-01): which check it
 * reached, its problems and its AI cost, so the first-try pass rate and the cost per section can
 * be measured and good sections turned into template components (scripts/custom-sections.mts).
 */
export const customSectionAttempts = pgTable(
  "custom_section_attempts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** One call of the tool: its tries share it. */
    runId: uuid("run_id").notNull(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    sectionId: text("section_id").notNull(),
    sectionName: text("section_name"),
    /** 1 to 3. */
    attempt: integer("attempt").notNull(),
    /** Where it stopped: answer, static, content, safety, build; "passed" when it built. */
    stage: text("stage").notNull(),
    ok: boolean("ok").notNull(),
    /** On the last try: "passed", "fallback" (a standard section instead) or "failed"; null before. */
    outcome: text("outcome"),
    /** The problems fed back to the AI (clipped). */
    problems: text("problems"),
    model: text("model").notNull(),
    inputTokens: integer("input_tokens").notNull(),
    outputTokens: integer("output_tokens").notNull(),
    cacheReadTokens: integer("cache_read_tokens").notNull(),
    cacheWriteTokens: integer("cache_write_tokens").notNull(),
    /** Integer nano-USD (1e-9 USD). */
    costNanoUsd: bigint("cost_nano_usd", { mode: "number" }).notNull(),
    codeBytes: integer("code_bytes").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("custom_section_attempts_created_idx").on(t.createdAt), index("custom_section_attempts_project_idx").on(t.projectId, t.sectionId)],
);

/**
 * The human check on special sections: one row per project and hash of their code and content.
 * A version with special sections is published only when its hash is approved here.
 */
export const customSectionReviews = pgTable(
  "custom_section_reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    ownerId: text("owner_id").notNull(),
    slug: text("slug").notNull(),
    hash: text("hash").notNull(),
    /** pending, approved, rejected, or superseded (a newer request for the project replaced it). */
    status: text("status").notNull().default("pending"),
    /** The sections' code, content and fallback as checked (ReviewSection[]). */
    sections: jsonb("sections").$type<unknown[]>().notNull(),
    /** Their prerendered HTML (en, am) and the site's CSS, for the admin's preview. */
    preview: jsonb("preview").$type<Record<string, unknown>>().notNull(),
    note: text("note"),
    reviewedBy: text("reviewed_by"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    /** When admins were emailed about it (at most one email per project an hour). */
    notifiedAt: timestamp("notified_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("custom_section_reviews_project_hash_uq").on(t.projectId, t.hash), index("custom_section_reviews_status_idx").on(t.status, t.createdAt)],
);

/**
 * Customer reviews written on a live site (lib/reviews). The owner approves, hides or deletes each
 * one; approved ones are baked into the site at the next publish. No owner column: owner scope
 * through `projects.owner_id`, as orders and bookings. The private contact and the sender's hash
 * are cleared after 180 days (`anonymised_at`); a deleted review keeps no words.
 */
export const reviews = pgTable(
  "reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    status: text("status", { enum: ["pending", "approved", "hidden", "deleted"] }).notNull().default("pending"),
    /** The customer's name as they wrote it (null once deleted). */
    name: text("name"),
    /** The site shows only the name's initials. */
    initialsOnly: boolean("initials_only").notNull().default(false),
    /** 1-5, or null without a rating. */
    rating: smallint("rating"),
    text: text("text"),
    lang: text("lang"),
    /** A phone or email for the owner only (never on the site); cleared after the retention period. */
    contact: text("contact"),
    /** HMAC of the sender's network (IPv4 or IPv6 /48) with a server secret; cleared after the retention period. */
    senderHash: text("sender_hash"),
    /** The Addis day the review was sent (one pending review per sender per site per day). */
    senderDay: date("sender_day").notNull(),
    /** The owner's short public answer. */
    reply: text("reply"),
    createdAt: createdAt(),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    repliedAt: timestamp("replied_at", { withTimezone: true }),
    anonymisedAt: timestamp("anonymised_at", { withTimezone: true }),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("reviews_project_seq_uq").on(t.projectId, t.seq),
    // At most one pending review per sender per site per Addis day, checked by the insert itself.
    uniqueIndex("reviews_pending_sender_day_uq").on(t.projectId, t.senderHash, t.senderDay).where(sql`${t.status} = 'pending'`),
    // What a publish bakes: the newest approved reviews of a site.
    index("reviews_approved_idx").on(t.projectId, t.createdAt.desc()).where(sql`${t.status} = 'approved'`),
    index("reviews_retention_idx").on(t.createdAt).where(sql`${t.anonymisedAt} is null`),
    check("reviews_rating_range", sql`${t.rating} is null or ${t.rating} between 1 and 5`),
  ],
);

/** Each site's last review number (bumped in the statement that stores the review). */
export const reviewCounters = pgTable("review_counters", {
  projectId: uuid("project_id")
    .primaryKey()
    .references(() => projects.id, { onDelete: "cascade" }),
  last: integer("last").notNull(),
});
