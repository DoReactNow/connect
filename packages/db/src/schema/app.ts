/**
 * Connect's own tables. Rule: every row that belongs to a company carries organization_id.
 */
import { boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { organizations, sessions, users } from "./auth";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const orgId = () =>
  text("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" });

/** Email domains that auto-join an organisation (e.g. jdfusion.in → JD Fusion). */
export const organizationDomains = pgTable("organization_domains", {
  domain: text("domain").primaryKey(), // lower-case, e.g. "jdfusion.in"
  organizationId: orgId(),
  defaultRole: text("default_role").notNull().default("member"),
  createdAt: createdAt(),
});

/** Per-organisation feature switches (e.g. "leads" on for JD Fusion only). Keys: FEATURES in ../features.ts */
export const orgFeatures = pgTable(
  "org_features",
  {
    organizationId: orgId(),
    feature: text("feature").notNull(),
    enabled: boolean("enabled").notNull().default(false),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    updatedBy: text("updated_by").references(() => users.id, { onDelete: "set null" }),
  },
  (t) => [primaryKey({ columns: [t.organizationId, t.feature] })],
);

/** Who did what, when. Append-only. organization_id is null only for sign-in events before an org is chosen. */
export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: text("organization_id").references(() => organizations.id, { onDelete: "cascade" }),
    actorUserId: text("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action").notNull(), // e.g. "auth.sign_in", "member.joined", "feature.toggled"
    targetType: text("target_type"),
    targetId: text("target_id"),
    data: jsonb("data").$type<Record<string, unknown>>(),
    ipAddress: text("ip_address"),
    createdAt: createdAt(),
  },
  (t) => [index("audit_log_org_created_idx").on(t.organizationId, t.createdAt.desc()), index("audit_log_org_action_idx").on(t.organizationId, t.action)],
);

/** In-app notifications (the bell). Also delivered by Web Push and realtime. */
export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: orgId(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    actorId: text("actor_id").references(() => users.id, { onDelete: "set null" }), // who caused it (Activity avatar); null = system
    kind: text("kind").notNull(), // "system.test", later "message.mention", "task.assigned", "lead.new"…
    priority: text("priority").notNull().default("normal"), // "low" | "normal" | "high" (calls later = "urgent")
    title: text("title").notNull(),
    body: text("body"),
    url: text("url"),
    readAt: timestamp("read_at", { withTimezone: true }),
    emailedAt: timestamp("emailed_at", { withTimezone: true }), // included in a "missed mentions" email
    createdAt: createdAt(),
  },
  (t) => [index("notifications_user_created_idx").on(t.userId, t.createdAt.desc())],
);

/** Browser / desktop Web Push subscriptions, one per device. */
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
    lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("push_subscriptions_endpoint_uniq").on(t.endpoint), index("push_subscriptions_user_idx").on(t.userId)],
);

/** Phone app installs (Phase 4) — push goes through Expo's push service to Apple (APNs) / Google (FCM). */
export const mobileDevices = pgTable(
  "mobile_devices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token: text("token").notNull(), // ExponentPushToken[…]
    // The sign-in this phone registered with. Signing out from Devices, session expiry/timeout or account deletion
    // removes the session → this row goes too, so the phone stops getting lock-screen previews (P0-11).
    // Null only for phones registered before 2026-12-10 (cleaned up when the person has no sign-in left).
    sessionId: text("session_id").references(() => sessions.id, { onDelete: "cascade" }),
    platform: text("platform").notNull(), // "ios" | "android"
    deviceName: text("device_name"),
    appVersion: text("app_version"),
    createdAt: createdAt(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
    lastError: text("last_error"),
  },
  (t) => [uniqueIndex("mobile_devices_token_uniq").on(t.token), index("mobile_devices_user_idx").on(t.userId), index("mobile_devices_session_idx").on(t.sessionId)],
);

/**
 * Crash / error reports (our own, instead of Sentry): website, phone, desktop and server errors. Platform-wide (not
 * tenant data): written by the server as the owner role and only read on /platform/errors, so no row-level security —
 * same as audit_log. Text is scrubbed before it's stored (@connect/shared/client-errors). The same error (fingerprint)
 * within 24 h bumps count + last_seen_at instead of adding a row. Rows older than 30 days are deleted by the worker.
 */
export const clientErrors = pgTable(
  "client_errors",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    createdAt: createdAt(),
    source: text("source").notNull(), // "web" | "phone" | "desktop" | "server"
    organizationId: text("organization_id").references(() => organizations.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    message: text("message").notNull(), // ≤ 2 KB
    stack: text("stack"), // ≤ 16 KB
    url: text("url"),
    release: text("release"), // web build version; phone "1.0.3 · update <id>"
    platform: text("platform"), // browser user agent, "iOS 18.1", "Android 15", "web · Node v22…"
    extra: jsonb("extra").$type<Record<string, unknown>>(),
    count: integer("count").notNull().default(1),
    fingerprint: text("fingerprint").notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("client_errors_fingerprint_idx").on(t.fingerprint, t.lastSeenAt.desc()), index("client_errors_last_seen_idx").on(t.lastSeenAt.desc())],
);

