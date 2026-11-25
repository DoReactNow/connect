/**
 * Home (Phase 5): items someone snoozed on their Home "Needs you" list. Protected by row-level security (migration 0012).
 */
import { index, integer, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { organizations, users } from "./auth";

export const inboxSnoozes = pgTable(
  "inbox_snoozes",
  {
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    itemKey: text("item_key").notNull(), // "mention:<messageId>", "dm:<conversationId>:<seq>", "review:<taskId>", "lead:<leadId>"
    until: timestamp("until", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.organizationId, t.userId, t.itemKey] }), index("inbox_snoozes_user_idx").on(t.userId, t.until)],
);

/**
 * Things a person pinned for themselves (migration 0021): conversations pinned to the top of the chat list and ★
 * favourite projects in Tasks. Saved to the account so they follow the person to every browser and the phone.
 * Protected by row-level security.
 */
export const userPins = pgTable(
  "user_pins",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").$type<"conversation" | "project" | "message">().notNull(), // message = Save for later
    targetId: text("target_id").notNull(), // conversations.id / projects.id / messages.id
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("user_pins_unique").on(t.organizationId, t.userId, t.kind, t.targetId)],
);
