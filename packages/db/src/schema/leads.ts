/**
 * Leads module (Phase 1). Switched on per organisation (feature "leads").
 * Every table carries organization_id and is protected by row-level security (see migration 0003).
 */
import { sql } from "drizzle-orm";
import { boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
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
