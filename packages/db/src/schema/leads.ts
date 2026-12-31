/**
 * Leads module (Phase 1). Switched on per organisation (feature "leads").
 * Every table carries organization_id and is protected by row-level security (see migration 0003).
 */
import { sql } from "drizzle-orm";
import { boolean, date, index, integer, jsonb, numeric, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { organizations, users } from "./auth";

const ts = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => ts("created_at").notNull().defaultNow();
const orgId = () =>
  text("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" });

export const LEAD_STATUSES = ["new", "contacted", "quoted", "won", "lost"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const LEAD_KINDS = ["quote", "order_request", "checkout", "abandoned_checkout", "price_text", "inbound_text", "other"] as const;
export type LeadKind = (typeof LEAD_KINDS)[number];

export const ASSIGNMENT_MODES = ["manual", "round_robin"] as const;
export type AssignmentMode = (typeof ASSIGNMENT_MODES)[number];

/**
 * How a call ended. "no_update": the timer ran out and nobody said what happened. "moved": the lead went to someone else.
 */
export const CALL_OUTCOMES = ["spoke", "no_answer", "wrong_number", "no_update", "moved"] as const;
export type CallOutcome = (typeof CALL_OUTCOMES)[number];

/** "test": she only texts the phone numbers listed in Settings → Leads. */
export const AI_MODES = ["off", "test", "on"] as const;
export type AiMode = (typeof AI_MODES)[number];

/** A website that sends leads (one per site). The id appears in the webhook URL. */
export const leadSources = pgTable(
  "lead_sources",
  {
    id: text("id").primaryKey(), // e.g. "src_junkyardgold"
    organizationId: orgId(),
    name: text("name").notNull(), // "Junkyard Gold"
    short: text("short").notNull(), // "JG"
    domain: text("domain").notNull(), // "junkyardgold.com"
    secret: text("secret").notNull(), // HMAC secret shared with the site
    enabled: boolean("enabled").notNull().default(true),
    assignmentMode: text("assignment_mode").$type<AssignmentMode>().notNull().default("manual"),
    rrLastUserId: text("rr_last_user_id"), // round-robin cursor
    syncUrl: text("sync_url"), // https://site/api/connect/sync
    syncEnabled: boolean("sync_enabled").notNull().default(false),
    lastReceivedAt: ts("last_received_at"),
    lastSyncOkAt: ts("last_sync_ok_at"),
    lastSyncErrorAt: ts("last_sync_error_at"),
    lastSyncError: text("last_sync_error"),
    // AI texts (2026-12-30, Amit): this website's own AI texts its customers when nobody does (leads/ai-texts.ts)
    aiMode: text("ai_mode").$type<AiMode>().notNull().default("off"),
    aiName: text("ai_name").notNull().default("Mia"), // may be the same on every website; her first text says "…, the AI assistant"
    aiSince: ts("ai_since"), // when the mode was last raised: customers from before that aren't texted
    aiBacklogBefore: ts("ai_backlog_before"), // the one-time catch-up of 2026-12-30: older messages than this are answered from 9 AM the customer's time
    createdAt: createdAt(),
  },
  (t) => [index("lead_sources_org_idx").on(t.organizationId)],
);

/** People in a source's round-robin rotation (only used when assignment_mode = round_robin). */
export const leadSourceMembers = pgTable(
  "lead_source_members",
  {
    organizationId: orgId(),
    sourceId: text("source_id")
      .notNull()
      .references(() => leadSources.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.sourceId, t.userId] })],
);

/** Per-organisation lead settings (Settings → Leads). One row per org. */
export const leadSettings = pgTable("lead_settings", {
  organizationId: text("organization_id")
    .primaryKey()
    .references(() => organizations.id, { onDelete: "cascade" }),
  timezone: text("timezone").notNull().default("Asia/Kolkata"),
  shiftStart: text("shift_start").notNull().default("20:00"), // HH:MM, local to timezone
  shiftEnd: text("shift_end").notNull().default("06:00"), // may be past midnight
  shiftDays: integer("shift_days").array().notNull().default(sql`'{1,2,3,4,5,6}'::integer[]`), // ISO weekday the shift STARTS on (1=Mon … 7=Sun)
  replyLimitMinutes: integer("reply_limit_minutes").notNull().default(15),
  alertOwners: boolean("alert_owners").notNull().default(true),
  alertUserIds: text("alert_user_ids").array().notNull().default(sql`'{}'::text[]`),
  alertAssignee: boolean("alert_assignee").notNull().default(true),
  reassignOnMiss: boolean("reassign_on_miss").notNull().default(false),
  repeatEveryMinutes: integer("repeat_every_minutes"), // null = alert once
  timedKinds: text("timed_kinds").array().notNull().default(sql`'{quote,order_request,checkout}'::text[]`),
  notifyAdminsOnNew: boolean("notify_admins_on_new").notNull().default(true),
  // Tap to call (2026-12-29, Amit): agents tap "Call customer" to see the number, and say how the call went (leads/calls.ts)
  tapToCallSince: ts("tap_to_call_since"), // switched on at; null = off
  callTapSeconds: integer("call_tap_seconds").notNull().default(30), // how fast a new lead should be called
  callMinutes: integer("call_minutes").notNull().default(5), // timer after the tap
  callExtendMinutes: integer("call_extend_minutes").notNull().default(10), // each "Still talking"
  callAlertMinutes: integer("call_alert_minutes").notNull().default(30), // managers hear about a call this long
  // AI texts (2026-12-30, Amit): the main switch; each website has its own mode too. null = off everywhere
  aiTextsSince: ts("ai_texts_since"),
  aiWaitSeconds: integer("ai_wait_seconds").notNull().default(30), // nobody tapped Call by then: she texts
  aiFollowUpsSince: ts("ai_follow_ups_since"), // follow-ups to customers who went quiet; null = off
  aiTestPhones: text("ai_test_phones").array().notNull().default(sql`'{}'::text[]`),
  updatedAt: ts("updated_at").notNull().defaultNow(),
  updatedBy: text("updated_by").references(() => users.id, { onDelete: "set null" }),
});

export const leads = pgTable(
  "leads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: orgId(),
    sourceId: text("source_id")
      .notNull()
      .references(() => leadSources.id, { onDelete: "restrict" }),
    externalId: text("external_id").notNull(), // the site's own lead id
    ref: text("ref"), // site label, e.g. JG-4K2P9Q
    number: integer("number").notNull(), // Connect's per-org number → "LD-2041"
    kind: text("kind").$type<LeadKind>().notNull().default("quote"),
    status: text("status").$type<LeadStatus>().notNull().default("new"),
    statusUpdatedAt: ts("status_updated_at").notNull().defaultNow(),
    statusSource: text("status_source").notNull().default("site"), // "site" | "connect"
    name: text("name"),
    phone: text("phone"),
    email: text("email"),
    partType: text("part_type"),
    vehicle: text("vehicle"),
    vin: text("vin"),
    zip: text("zip"),
    city: text("city"),
    state: text("state"),
    customerTimezone: text("customer_timezone"),
    message: text("message"),
    productUrl: text("product_url"),
    adminUrl: text("admin_url"),
    siteAssignedTo: text("site_assigned_to"), // free-text name the site reported
    assignedTo: text("assigned_to").references(() => users.id, { onDelete: "set null" }),
    assignedAt: ts("assigned_at"),
    duplicateOfId: uuid("duplicate_of_id"),
    timed: boolean("timed").notNull().default(false),
    replyDueAt: ts("reply_due_at"),
    firstReplyAt: ts("first_reply_at"),
    firstReplyBy: text("first_reply_by"),
    firstReplyChannel: text("first_reply_channel"),
    missedAt: ts("missed_at"),
    missCount: integer("miss_count").notNull().default(0),
    nextMissCheckAt: ts("next_miss_check_at"), // when the worker should check the limit again
    warnedForAt: ts("warned_for_at"), // the deadline the "5 min left" push was sent for (so it goes once per deadline)
    // Tap to call: the latest call, copied from lead_calls. callDueAt is set while the call still needs an answer.
    callBy: text("call_by").references(() => users.id, { onDelete: "set null" }), // tapped last = sees the number
    callStartedAt: ts("call_started_at"),
    callDueAt: ts("call_due_at"),
    callOutcome: text("call_outcome").$type<CallOutcome>(),
    lastCustomerTextAt: ts("last_customer_text_at"), // the customer's newest text, as told by the website
    customerTextInAt: ts("customer_text_in_at"), // when Connect heard of it: "unread" counts from here, because the website can be a minute behind
    lastStaffTextAt: ts("last_staff_text_at"),
    aiPaused: boolean("ai_paused").notNull().default(false), // an agent switched the AI off for this customer
    // Her follow-ups (2026-12-31): over until the customer writes again, and why ("stop", "bought", "not_interested", "no_texts")
    aiDoneAt: ts("ai_done_at"),
    aiDoneWhy: text("ai_done_why"),
    aiNotBefore: ts("ai_not_before"), // the website says another text went out a moment ago
    followUpAt: ts("follow_up_at"),
    followUpNotifiedAt: ts("follow_up_notified_at"),
    test: boolean("test").notNull().default(false),
    deletedAt: ts("deleted_at"), // the site deleted it
    receivedAt: ts("received_at").notNull().defaultNow(),
    createdAt: createdAt(),
    updatedAt: ts("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("leads_source_external_uniq").on(t.sourceId, t.externalId),
    uniqueIndex("leads_org_number_uniq").on(t.organizationId, t.number),
    index("leads_org_received_idx").on(t.organizationId, t.receivedAt.desc()),
    index("leads_org_assigned_idx").on(t.organizationId, t.assignedTo),
    index("leads_due_idx").on(t.nextMissCheckAt).where(sql`${t.firstReplyAt} is null and ${t.timed}`),
    index("leads_followup_idx").on(t.followUpAt).where(sql`${t.followUpNotifiedAt} is null`),
    index("leads_org_phone_idx").on(t.organizationId, t.phone),
    index("leads_org_email_idx").on(t.organizationId, t.email),
  ],
);

export const LEAD_EVENT_TYPES = [
  "received",
  "duplicate",
  "assigned",
  "unassigned",
  "replied",
  "status",
  "note",
  "follow_up",
  "missed",
  "call",
  "text",
  "synced",
  "sync_failed",
  "site_update",
  "deleted",
] as const;
export type LeadEventType = (typeof LEAD_EVENT_TYPES)[number];

/** Timeline of a lead. Notes are events of type "note" with data.text. */
export const leadEvents = pgTable(
  "lead_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: orgId(),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    type: text("type").$type<LeadEventType>().notNull(),
    actorUserId: text("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    actorLabel: text("actor_label"), // e.g. "Ravi (on site)", "system"
    data: jsonb("data").$type<Record<string, unknown>>(),
    syncedAt: ts("synced_at"), // notes: when sent to the site
    createdAt: createdAt(),
  },
  (t) => [index("lead_events_lead_idx").on(t.leadId, t.createdAt)],
);

/** Webhook idempotency: each X-Connect-Event-Id is processed once. */
export const leadWebhookEvents = pgTable("lead_webhook_events", {
  eventId: text("event_id").primaryKey(),
  sourceId: text("source_id").notNull(),
  receivedAt: createdAt(),
});

/** Availability + custom status inside an org. "away" is also skipped by lead round-robin. */
export const memberStatus = pgTable(
  "member_status",
  {
    organizationId: orgId(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("available"), // "available" | "away" | "busy" | "dnd" | "invisible" (set by the person)
    statusText: text("status_text"), // custom status, e.g. "In a meeting"
    statusEmoji: text("status_emoji"),
    statusExpiresAt: ts("status_expires_at"),
    // Out of office (Step 3): auto-reply to direct messages while away
    oooUntil: ts("ooo_until"),
    oooMessage: text("ooo_message"),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.organizationId, t.userId] })],
);

// ───────────── Lead access (2026-11-26, Amit: "complete control on who sees which leads") ─────────────

export const LEAD_ACCESS_LEVELS = ["none", "own", "team", "location", "custom", "all"] as const;
export type LeadAccessLevel = (typeof LEAD_ACCESS_LEVELS)[number];

/**
 * Who sees which leads (Settings → Lead access). One row per subject:
 *  - subject_kind "role": subject_id = built-in role (admin | manager | member) — the default for that role
 *  - subject_kind "custom_role": subject_id = org_roles.id
 *  - subject_kind "user": subject_id = users.id — one person, beats their role
 * No row = built-in default (owners: all; admins: all; managers: their teams; members: own; guests: none).
 * team_ids / location_ids / user_ids widen "team" / "location" / "custom"; source_ids limits any level except
 * "own" to those websites ([] = every website). Owners always see everything.
 */
export const leadAccessRules = pgTable(
  "lead_access_rules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: orgId(),
    subjectKind: text("subject_kind").$type<"role" | "custom_role" | "user">().notNull(),
    subjectId: text("subject_id").notNull(),
    level: text("level").$type<LeadAccessLevel>().notNull(),
    teamIds: text("team_ids").array().notNull().default(sql`'{}'::text[]`),
    locationIds: text("location_ids").array().notNull().default(sql`'{}'::text[]`),
    userIds: text("user_ids").array().notNull().default(sql`'{}'::text[]`),
    sourceIds: text("source_ids").array().notNull().default(sql`'{}'::text[]`),
    seeUnassigned: boolean("see_unassigned"), // null = only people who can assign leads
    maskContact: boolean("mask_contact").notNull().default(false), // hide phone/email until the lead is theirs
    canExport: boolean("can_export"), // null = admins only
    updatedAt: ts("updated_at").notNull().defaultNow(),
    updatedBy: text("updated_by").references(() => users.id, { onDelete: "set null" }),
  },
  (t) => [uniqueIndex("lead_access_subject_uniq").on(t.organizationId, t.subjectKind, t.subjectId)],
);

/**
 * Who has opened which lead (2026-11-26, Amit): the Leads icon counts only leads still needing you — new, no
 * reply yet, and not opened by you since they came in or were given to you (like unread messages).
 */
export const leadReads = pgTable(
  "lead_reads",
  {
    organizationId: orgId(),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    readAt: ts("read_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.leadId, t.userId] }), index("lead_reads_user_idx").on(t.organizationId, t.userId)],
);

// ───────────── Real sales from JD CRM (2026-12-29, Amit: agents don't always mark a lead as won) ─────────────

/**
 * A CRM order that came from a website lead (POST /api/v1/sales, packages/db/src/leads/sales.ts). Only orders matched to
 * a lead are kept, and no customer details. Refunds and cancellations stay in the CRM (Amit, 2026-12-29).
 * The lead's own status is never changed by a sale: "won" is synced to the websites, and two of them then text the customer.
 */
export const leadSales = pgTable(
  "lead_sales",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: orgId(),
    externalId: text("external_id").notNull(), // the CRM's order id
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    matchedBy: text("matched_by").$type<"phone" | "email">().notNull(),
    amount: numeric("amount", { precision: 12, scale: 2, mode: "number" }).notNull().default(0), // USD charged
    orderDay: date("order_day").notNull(),
    soldAt: ts("sold_at").notNull(), // which period the sale counts in
    createdAt: createdAt(),
    updatedAt: ts("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (t) => [uniqueIndex("lead_sales_org_external_uniq").on(t.organizationId, t.externalId), index("lead_sales_lead_idx").on(t.leadId)],
);

// ───────────── Tap to call (2026-12-29, Amit: agents call from landlines Connect can't see) ─────────────

/** One row per tap on "Call customer" (or "They called us"). Timers and the call report read this. */
export const leadCalls = pgTable(
  "lead_calls",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: orgId(),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    incoming: boolean("incoming").notNull().default(false), // the customer rang first
    startedAt: ts("started_at").notNull(),
    waitedSeconds: integer("waited_seconds"), // from getting the lead to the first tap; null for later calls
    dueAt: ts("due_at").notNull(), // when the timer runs out
    extensions: integer("extensions").notNull().default(0), // times "Still talking" was tapped
    warnedForAt: ts("warned_for_at"), // the dueAt the "1 min left" push was sent for
    expiredForAt: ts("expired_for_at"), // the dueAt the "timer ran out" alert was sent for
    ranOut: integer("ran_out").notNull().default(0),
    managersAlertedAt: ts("managers_alerted_at"),
    outcome: text("outcome").$type<CallOutcome>(), // null = still open
    endedAt: ts("ended_at"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("lead_calls_open_uniq").on(t.leadId).where(sql`${t.endedAt} is null`), // one open call per lead
    index("lead_calls_due_idx").on(t.dueAt).where(sql`${t.endedAt} is null`),
    index("lead_calls_org_started_idx").on(t.organizationId, t.startedAt),
    index("lead_calls_lead_idx").on(t.leadId),
  ],
);

// ───────────── AI texts (2026-12-30, Amit: no customer left waiting) ─────────────

/** Why she texts: nobody tapped Call in time, no answer, the call timer ran out, the customer texted, they left checkout without ordering, or they went quiet. */
export const AI_TEXT_REASONS = ["no_tap", "no_answer", "ran_out", "customer_text", "left_checkout", "follow_up"] as const;
export type AiTextReason = (typeof AI_TEXT_REASONS)[number];
/** requested → writing → sending → sent. "dropped": a person took over or something newer replaced it. "nothing": nothing to answer. */
export const AI_TEXT_STATUSES = ["requested", "writing", "sending", "sent", "dropped", "nothing", "failed"] as const;
export type AiTextStatus = (typeof AI_TEXT_STATUSES)[number];

/** One row per text the AI writes. The chat itself stays on the website. */
export const leadAiTexts = pgTable(
  "lead_ai_texts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: orgId(),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    reason: text("reason").$type<AiTextReason>().notNull(),
    status: text("status").$type<AiTextStatus>().notNull().default("requested"),
    text: text("text"),
    name: text("name"), // the AI's name in this text; a customer keeps talking to the same name
    handOff: text("hand_off"), // why a person must answer (discount, test report…)
    escalatedAt: ts("escalated_at"), // managers were told nobody took it
    error: text("error"),
    attempts: integer("attempts").notNull().default(0),
    startedAt: ts("started_at"), // writing or sending since
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("lead_ai_texts_open_uniq").on(t.leadId).where(sql`${t.status} in ('requested','writing','sending')`), // one at a time per lead
    index("lead_ai_texts_lead_idx").on(t.leadId, t.createdAt),
    index("lead_ai_texts_todo_idx").on(t.createdAt).where(sql`${t.status} in ('requested','writing','sending')`),
  ],
);

/**
 * Pictures and PDFs staff text to a customer. The website sends them and keeps only the names; the file stays here, so
 * the chat can show it. send_id ties a file to the text it went out with (null: added, not sent).
 */
export const leadTextFiles = pgTable(
  "lead_text_files",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: orgId(),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    uploaderId: text("uploader_id").references(() => users.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    mime: text("mime").notNull(),
    size: integer("size").notNull(),
    storageKey: text("storage_key").notNull(),
    sendId: text("send_id"),
    sentAt: ts("sent_at"),
    createdAt: createdAt(),
  },
  (t) => [index("lead_text_files_lead_idx").on(t.leadId, t.sendId)],
);
