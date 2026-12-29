/**
 * Integrations (Phase 6): incoming webhooks, organisation API keys, outgoing webhooks and their delivery queue.
 * Every table carries organization_id and is protected by row-level security (migration 0014).
 */
import { sql } from "drizzle-orm";
import { boolean, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { organizations, users } from "./auth";
import { conversations } from "./chat";

const ts = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => ts("created_at").notNull().defaultNow();
const orgId = () =>
  text("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" });

/** Secret URL that posts messages into one channel as a bot (POST /api/hooks/in/<token>). */
export const incomingWebhooks = pgTable(
  "incoming_webhooks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: orgId(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    name: text("name").notNull(), // shown as the bot's name on each message, e.g. "Deploy alerts"
    token: text("token").notNull(), // the secret part of the URL; regenerate = new token
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    lastUsedAt: ts("last_used_at"),
    useCount: integer("use_count").notNull().default(0),
    revokedAt: ts("revoked_at"),
  },
  (t) => [uniqueIndex("incoming_webhooks_token_uniq").on(t.token), index("incoming_webhooks_org_idx").on(t.organizationId)],
);

export const API_SCOPES = ["messages:write", "channels:read", "tasks:read", "tasks:write", "leads:read", "leads:write", "sales:write", "users:read"] as const;
export type ApiScope = (typeof API_SCOPES)[number];

/** Organisation API keys. Only a SHA-256 hash of the key is stored; the key itself is shown once. */
export const apiKeys = pgTable(
  "api_keys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: orgId(),
    name: text("name").notNull(), // "ci-deploy-bot" — also the bot name on messages it posts
    prefix: text("prefix").notNull(), // first characters, shown in the list ("cnk_7Fq2kP9x")
    keyHash: text("key_hash").notNull(),
    scopes: text("scopes").array().$type<ApiScope[]>().notNull().default(sql`'{}'::text[]`),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    lastUsedAt: ts("last_used_at"),
    lastUsedIp: text("last_used_ip"),
    revokedAt: ts("revoked_at"),
  },
  (t) => [uniqueIndex("api_keys_hash_uniq").on(t.keyHash), index("api_keys_org_idx").on(t.organizationId)],
);

export const OUTGOING_EVENTS = ["lead.created", "task.created", "task.completed", "message.posted"] as const;
export type OutgoingEvent = (typeof OUTGOING_EVENTS)[number];

/** Outgoing webhook: Connect POSTs signed JSON to the URL when one of the events happens. */
export const outgoingWebhooks = pgTable(
  "outgoing_webhooks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: orgId(),
    name: text("name").notNull(),
    url: text("url").notNull(), // https only (http://localhost allowed in development)
    secret: text("secret").notNull(), // HMAC-SHA256 signing secret ("whsec_…")
    events: text("events").array().$type<OutgoingEvent[]>().notNull().default(sql`'{}'::text[]`),
    conversationId: uuid("conversation_id").references(() => conversations.id, { onDelete: "set null" }), // message.posted: only this channel
    enabled: boolean("enabled").notNull().default(true),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    lastOkAt: ts("last_ok_at"),
    lastErrorAt: ts("last_error_at"),
    lastError: text("last_error"),
  },
  (t) => [index("outgoing_webhooks_org_idx").on(t.organizationId)],
);

/** Outbox: one row per (webhook, event). Written in the same transaction as the change; the worker sends it. */
export const webhookDeliveries = pgTable(
  "webhook_deliveries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: orgId(),
    webhookId: uuid("webhook_id")
      .notNull()
      .references(() => outgoingWebhooks.id, { onDelete: "cascade" }),
    event: text("event").$type<OutgoingEvent>().notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    status: text("status").$type<"pending" | "ok" | "failed">().notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: ts("next_attempt_at").notNull().defaultNow(),
    responseStatus: integer("response_status"),
    lastError: text("last_error"),
    createdAt: createdAt(),
    deliveredAt: ts("delivered_at"),
  },
  (t) => [
    index("webhook_deliveries_due_idx").on(t.nextAttemptAt).where(sql`${t.status} = 'pending'`),
    index("webhook_deliveries_hook_idx").on(t.webhookId, t.createdAt.desc()),
  ],
);
