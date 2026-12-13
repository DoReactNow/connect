/**
 * Chat (Phase 2): channels, private channels, direct messages and groups.
 * Every table carries organization_id and is protected by row-level security (migration 0005).
 */
import { sql } from "drizzle-orm";
import { bigint, boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { organizations, users } from "./auth";

const ts = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => ts("created_at").notNull().defaultNow();
const orgId = () =>
  text("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" });

export const CONVERSATION_KINDS = ["channel", "private", "dm", "group"] as const;
export type ConversationKind = (typeof CONVERSATION_KINDS)[number];

export const conversations = pgTable(
  "conversations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: orgId(),
    kind: text("kind").$type<ConversationKind>().notNull(),
    name: text("name"), // channels: "sales" (no #); groups: optional title
    topic: text("topic"),
    description: text("description"),
    dmKey: text("dm_key"), // DMs: sorted member ids joined by ":" — one DM per pair
    isDefault: boolean("is_default").notNull().default(false), // new members join automatically
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    archivedAt: ts("archived_at"),
    lastSeq: bigint("last_seq", { mode: "number" }).notNull().default(0),
    lastMessageAt: ts("last_message_at"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("conversations_org_channel_name_uniq").on(t.organizationId, t.name).where(sql`${t.kind} in ('channel','private')`),
    uniqueIndex("conversations_org_dm_uniq").on(t.organizationId, t.dmKey).where(sql`${t.dmKey} is not null`),
    index("conversations_org_idx").on(t.organizationId),
  ],
);

export const conversationMembers = pgTable(
  "conversation_members",
  {
    organizationId: orgId(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").notNull().default("member"), // "admin" (can rename, add/remove) | "member"
    lastReadSeq: bigint("last_read_seq", { mode: "number" }).notNull().default(0),
    muted: boolean("muted").notNull().default(false),
    /** My own sidebar section for this conversation (chat_sections), or null = the usual Channels / DMs groups. */
    sectionId: uuid("section_id"),
    joinedAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.conversationId, t.userId] }), index("conversation_members_user_idx").on(t.organizationId, t.userId)],
);

export const MESSAGE_KINDS = ["text", "system", "card"] as const;
export type MessageKind = (typeof MESSAGE_KINDS)[number];

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: orgId(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    seq: bigint("seq", { mode: "number" }).notNull(), // increases per conversation; used for unread + catch-up
    authorId: text("author_id").references(() => users.id, { onDelete: "set null" }),
    kind: text("kind").$type<MessageKind>().notNull().default("text"),
    body: text("body").notNull().default(""), // plain text with <@userId> mentions
    clientId: text("client_id"), // sender's optimistic id (dedupe)
    threadRootId: uuid("thread_root_id"), // null = top level
    replyCount: integer("reply_count").notNull().default(0),
    lastReplyAt: ts("last_reply_at"),
    mentions: text("mentions").array().notNull().default(sql`'{}'::text[]`),
    mentionAll: boolean("mention_all").notNull().default(false), // @channel / @here
    data: jsonb("data").$type<Record<string, unknown>>(), // link preview, system/card payload
    editedAt: ts("edited_at"),
    deletedAt: ts("deleted_at"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("messages_conv_seq_uniq").on(t.conversationId, t.seq),
    index("messages_thread_idx").on(t.threadRootId, t.createdAt).where(sql`${t.threadRootId} is not null`),
    index("messages_org_created_idx").on(t.organizationId, t.createdAt.desc()),
    index("messages_mentions_idx").using("gin", t.mentions),
  ],
);

export const reactions = pgTable(
  "reactions",
  {
    organizationId: orgId(),
    messageId: uuid("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    emoji: text("emoji").notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.messageId, t.userId, t.emoji] })],
);

export const pins = pgTable(
  "pins",
  {
    organizationId: orgId(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    messageId: uuid("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    pinnedBy: text("pinned_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.conversationId, t.messageId] })],
);

export const attachments = pgTable(
  "attachments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: orgId(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    messageId: uuid("message_id").references(() => messages.id, { onDelete: "set null" }),
    uploaderId: text("uploader_id").references(() => users.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    mime: text("mime").notNull(),
    size: integer("size").notNull(),
    width: integer("width"),
    height: integer("height"),
    storageKey: text("storage_key").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("attachments_conv_idx").on(t.conversationId, t.createdAt.desc()), index("attachments_message_idx").on(t.messageId)],
);

/** People following a thread: root author, repliers, people mentioned in it. */
export const threadFollows = pgTable(
  "thread_follows",
  {
    organizationId: orgId(),
    rootId: uuid("root_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    lastReadAt: ts("last_read_at"),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.rootId, t.userId] })],
);

/** Personal notification settings (Settings → Notifications). */
export const notificationPrefs = pgTable(
  "notification_prefs",
  {
    organizationId: orgId(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    dms: boolean("dms").notNull().default(true),
    mentions: boolean("mentions").notNull().default(true),
    threadReplies: boolean("thread_replies").notNull().default(true),
    allChannelMessages: boolean("all_channel_messages").notNull().default(false),
    keywords: text("keywords").array().notNull().default(sql`'{}'::text[]`),
    emailMissed: boolean("email_missed").notNull().default(false), // email a summary of mentions unread for 2 h
    // Notification kinds (e.g. "chat.mention", "task.assigned") the person doesn't want on their phone / desktop push.
    // The in-app bell still shows them. Settings → Notifications → Desktop / Mobile columns.
    // "reactions" starts off for both (in the bell only, until the person turns pushes on) — migration 0020.
    mobileOff: text("mobile_off").array().notNull().default(sql`'{reactions}'::text[]`),
    desktopOff: text("desktop_off").array().notNull().default(sql`'{reactions}'::text[]`),
    taskAssigned: boolean("task_assigned").notNull().default(true),
    taskDueSoon: boolean("task_due_soon").notNull().default(true), // 1 hour before
    taskOverdue: boolean("task_overdue").notNull().default(true), // once, 10:00 next day (own time zone)
    taskComments: boolean("task_comments").notNull().default(true), // comments + @mentions on my tasks
    taskReview: boolean("task_review").notNull().default(true), // review requested / sent back / approved
    reactions: boolean("reactions").notNull().default(true), // someone reacted to my message (Activity → Reactions)
    dndEnabled: boolean("dnd_enabled").notNull().default(false),
    dndStart: text("dnd_start").notNull().default("22:00"),
    dndEnd: text("dnd_end").notNull().default("08:00"),
    dndDays: integer("dnd_days").array().notNull().default(sql`'{1,2,3,4,5,6,7}'::integer[]`),
    timezone: text("timezone").notNull().default("Asia/Kolkata"),
    // Daily digest (Home → Daily digest): weekdays 9:00 in this time zone; off until the person turns it on
    dailyDigest: boolean("daily_digest").notNull().default(false),
    digestInApp: boolean("digest_in_app").notNull().default(true),
    digestEmail: boolean("digest_email").notNull().default(true),
    digestSentOn: text("digest_sent_on"), // local date (YYYY-MM-DD) of the last digest, so it goes once a day
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.organizationId, t.userId] })],
);

/**
 * "Remind me about this message" (web More menu, phone long-press). Only the person who set it gets the reminder;
 * the worker's 30-second tick sends it once (sent_at) — skipped when the message is deleted or the person lost access.
 */
export const messageReminders = pgTable(
  "message_reminders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: orgId(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    messageId: uuid("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    remindAt: ts("remind_at").notNull(),
    sentAt: ts("sent_at"),
    createdAt: createdAt(),
  },
  (t) => [
    index("message_reminders_due_idx").on(t.remindAt).where(sql`${t.sentAt} is null`),
    index("message_reminders_user_idx").on(t.organizationId, t.userId, t.remindAt),
  ],
);

/** Chat settings per organisation (Settings → Chat). */
export const chatSettings = pgTable("chat_settings", {
  organizationId: text("organization_id")
    .primaryKey()
    .references(() => organizations.id, { onDelete: "cascade" }),
  whoCanCreateChannels: text("who_can_create_channels").notNull().default("everyone"), // "everyone" | "admins"
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

/**
 * Custom sidebar sections (migration 0022), e.g. "Night shift" or "Clients": each person names and orders their
 * own; conversation_members.section_id says which section a conversation sits in. Same on web and phone.
 */
export const chatSections = pgTable(
  "chat_sections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: orgId(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    position: integer("position").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("chat_sections_user_idx").on(t.organizationId, t.userId, t.position)],
);

/**
 * Unsent message drafts (migration 0022), saved to the account so they follow the person between the website, the
 * desktop app and the phone. target = conversation id, or "<conversation id>:<thread root id>" for a thread reply.
 */
export const messageDrafts = pgTable(
  "message_drafts",
  {
    organizationId: orgId(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    target: text("target").notNull(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.organizationId, t.userId, t.target] })],
);

// ───────────── Round 2 (Steps 3–5, 2026-11-25) ─────────────

/** Edit history: the text a message had before each edit (newest edit last). "Edited" → View edits. */
export const messageEdits = pgTable(
  "message_edits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: orgId(),
    messageId: uuid("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    body: text("body").notNull(), // the text before this edit
    editedBy: text("edited_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("message_edits_msg_idx").on(t.messageId, t.createdAt)],
);

/** Links pinned at the top of a channel (Slack "bookmarks", Cliq "chat tabs"). */
export const channelBookmarks = pgTable(
  "channel_bookmarks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: orgId(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    url: text("url").notNull(),
    position: integer("position").notNull().default(0),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("channel_bookmarks_conv_idx").on(t.conversationId, t.position)],
);

/** The organisation's own emoji (company logo, inside jokes): used as :name: in messages and reactions. */
export const customEmoji = pgTable(
  "custom_emoji",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: orgId(),
    name: text("name").notNull(), // lowercase a-z 0-9 _ - (shown as :name:)
    fileKey: text("file_key").notNull(), // stored image (same storage as chat files)
    contentType: text("content_type").notNull(),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("custom_emoji_org_name_uniq").on(t.organizationId, t.name)],
);

/** Messages waiting to be sent later ("Schedule send"). The worker sends them at send_at. */
export const scheduledMessages = pgTable(
  "scheduled_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: orgId(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    threadRootId: uuid("thread_root_id"),
    authorId: text("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    sendAt: ts("send_at").notNull(),
    status: text("status").notNull().default("pending"), // pending | sent | cancelled | failed
    sentMessageId: uuid("sent_message_id"),
    error: text("error"),
    createdAt: createdAt(),
  },
  (t) => [index("scheduled_messages_due_idx").on(t.status, t.sendAt), index("scheduled_messages_author_idx").on(t.organizationId, t.authorId, t.status)],
);

/** A poll posted as a chat message (message kind "card" with data.poll = poll id). */
export const polls = pgTable(
  "polls",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: orgId(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    messageId: uuid("message_id").references(() => messages.id, { onDelete: "cascade" }),
    question: text("question").notNull(),
    options: jsonb("options").$type<{ id: string; text: string }[]>().notNull(),
    multiple: boolean("multiple").notNull().default(false),
    anonymous: boolean("anonymous").notNull().default(false),
    closesAt: ts("closes_at"),
    closedAt: ts("closed_at"),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("polls_message_idx").on(t.messageId)],
);

export const pollVotes = pgTable(
  "poll_votes",
  {
    organizationId: orgId(),
    pollId: uuid("poll_id")
      .notNull()
      .references(() => polls.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    optionId: text("option_id").notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.pollId, t.userId, t.optionId] })],
);

/**
 * Reports (store rules, 2026-12-12): anyone can report a message or a person; the organisation's owners/admins get a
 * notification and support (SUPPORT_EMAIL) an email. The text is copied so the report survives a later delete.
 */
export const REPORT_REASONS = ["spam", "harassment", "inappropriate", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const contentReports = pgTable(
  "content_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: orgId(),
    reporterId: text("reporter_id").references(() => users.id, { onDelete: "set null" }),
    targetUserId: text("target_user_id").references(() => users.id, { onDelete: "set null" }),
    messageId: uuid("message_id").references(() => messages.id, { onDelete: "set null" }),
    conversationId: uuid("conversation_id").references(() => conversations.id, { onDelete: "set null" }),
    reason: text("reason").notNull(), // ReportReason
    note: text("note"),
    excerpt: text("excerpt"), // the message text at report time (max 1000)
    status: text("status").notNull().default("open"), // "open" | "resolved"
    createdAt: createdAt(),
  },
  (t) => [index("content_reports_org_idx").on(t.organizationId, t.createdAt), index("content_reports_reporter_idx").on(t.reporterId, t.createdAt)],
);

/**
 * Blocked people (App Store 1.2, 2026-12-13): userId no longer sees messages from blockedId, per organisation.
 * Rules in chat/blocks.ts.
 */
export const userBlocks = pgTable(
  "user_blocks",
  {
    organizationId: orgId(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    blockedId: text("blocked_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.organizationId, t.userId, t.blockedId] }), index("user_blocks_blocked_idx").on(t.organizationId, t.blockedId)],
);
