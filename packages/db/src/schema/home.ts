/**
 * Home (Phase 5): items someone snoozed on their Home "Needs you" list. Protected by row-level security (migration 0012).
 */
import { index, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";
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
