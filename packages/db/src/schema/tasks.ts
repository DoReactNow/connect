/**
 * Tasks (Phase 3). Every table carries organization_id and is protected by row-level security (migration 0007).
 */
import { sql } from "drizzle-orm";
import { boolean, doublePrecision, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { organizations, users } from "./auth";
import { conversations, messages } from "./chat";
import { leads } from "./leads";
import { teams } from "./org";

const ts = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => ts("created_at").notNull().defaultNow();
const orgId = () =>
  text("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" });

export const TASK_STATUSES = ["todo", "in_progress", "in_review", "done", "blocked"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
/** Assignee → reviewer "Send back" (design TaskSendBack): a reason, a type and maybe a new due date. */
export const CHANGE_REQUEST_TYPES = ["more_time", "need_info", "blocked", "cant_do"] as const;
export type ChangeRequestType = (typeof CHANGE_REQUEST_TYPES)[number];
export interface TaskChangeRequest {
  type: ChangeRequestType;
  reason: string;
  proposedDueAt: string | null; // ISO
  byUserId: string;
  toUserId: string | null; // the reviewer (or the creator when there's no reviewer)
  at: string; // ISO
}
export const TASK_PRIORITIES = ["urgent", "high", "medium", "low", "none"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];
export const PROJECT_VISIBILITY = ["org", "team", "private"] as const; // org = everyone; team = owner team; private = members only
export type ProjectVisibility = (typeof PROJECT_VISIBILITY)[number];

export interface CustomField {
  id: string;
  name: string;
  type: "text" | "number" | "select" | "date";
  options?: string[];
}
export interface Recurrence {
  freq: "daily" | "weekdays" | "weekly" | "monthly";
  interval?: number; // every N days/weeks/months
}

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: orgId(),
    name: text("name").notNull(),
    description: text("description"),
    color: text("color").notNull().default("#5B4FE9"),
    visibility: text("visibility").$type<ProjectVisibility>().notNull().default("org"),
    teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
    channelId: uuid("channel_id").references(() => conversations.id, { onDelete: "set null" }), // task cards go here
    fields: jsonb("fields").$type<CustomField[]>().notNull().default(sql`'[]'::jsonb`),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    archivedAt: ts("archived_at"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("projects_org_name_uniq").on(t.organizationId, t.name), index("projects_org_idx").on(t.organizationId)],
);

export const projectMembers = pgTable(
  "project_members",
  {
    organizationId: orgId(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").notNull().default("member"), // "admin" | "member"
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.userId] })],
);

export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: orgId(),
    number: integer("number").notNull(), // JD-<number>
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    parentId: uuid("parent_id"), // subtask of
    title: text("title").notNull(),
    description: text("description"),
    status: text("status").$type<TaskStatus>().notNull().default("todo"),
    priority: text("priority").$type<TaskPriority>().notNull().default("none"),
    startAt: ts("start_at"),
    dueAt: ts("due_at"),
    dueAllDay: boolean("due_all_day").notNull().default(false), // a date without a time (end of that day in dueTz)
    dueTz: text("due_tz"), // time zone the due date was set in (null = creator's)
    labels: text("labels").array().notNull().default(sql`'{}'::text[]`),
    requiresReview: boolean("requires_review").notNull().default(false),
    reviewerId: text("reviewer_id").references(() => users.id, { onDelete: "set null" }),
    creatorId: text("creator_id").references(() => users.id, { onDelete: "set null" }),
    position: doublePrecision("position").notNull().default(0), // board order within a status
    recurrence: jsonb("recurrence").$type<Recurrence | null>(),
    recurrenceFromId: uuid("recurrence_from_id"),
    customValues: jsonb("custom_values").$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
    sourceMessageId: uuid("source_message_id").references(() => messages.id, { onDelete: "set null" }),
    sourceConversationId: uuid("source_conversation_id").references(() => conversations.id, { onDelete: "set null" }),
    cardMessageId: uuid("card_message_id"), // the task card posted in chat
    leadId: uuid("lead_id").references(() => leads.id, { onDelete: "set null" }),
    estimateMinutes: integer("estimate_minutes"), // drawer "Estimate"
    loggedMinutes: integer("logged_minutes").notNull().default(0), // drawer "… logged"
    changeRequest: jsonb("change_request").$type<TaskChangeRequest | null>(), // assignee "Send back" waiting on the reviewer
    completedAt: ts("completed_at"),
    dueSoonNotifiedAt: ts("due_soon_notified_at"),
    overdueNotifiedAt: ts("overdue_notified_at"),
    deletedAt: ts("deleted_at"),
    createdAt: createdAt(),
    updatedAt: ts("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("tasks_org_number_uniq").on(t.organizationId, t.number),
    index("tasks_org_project_idx").on(t.organizationId, t.projectId),
    index("tasks_org_due_idx").on(t.organizationId, t.dueAt),
    index("tasks_parent_idx").on(t.parentId),
    index("tasks_lead_idx").on(t.leadId),
    index("tasks_open_due_idx").on(t.dueAt).where(sql`${t.completedAt} is null and ${t.deletedAt} is null`),
  ],
);

export const taskAssignees = pgTable(
  "task_assignees",
  {
    organizationId: orgId(),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.taskId, t.userId] }), index("task_assignees_user_idx").on(t.organizationId, t.userId)],
);

export const taskWatchers = pgTable(
  "task_watchers",
  {
    organizationId: orgId(),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.taskId, t.userId] })],
);

export const taskChecklist = pgTable(
  "task_checklist",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: orgId(),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    done: boolean("done").notNull().default(false),
    position: doublePrecision("position").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("task_checklist_task_idx").on(t.taskId)],
);

export const taskDependencies = pgTable(
  "task_dependencies",
  {
    organizationId: orgId(),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    blockedById: uuid("blocked_by_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.taskId, t.blockedById] })],
);

export const taskComments = pgTable(
  "task_comments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: orgId(),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    authorId: text("author_id").references(() => users.id, { onDelete: "set null" }),
    body: text("body").notNull(),
    mentions: text("mentions").array().notNull().default(sql`'{}'::text[]`),
    editedAt: ts("edited_at"),
    deletedAt: ts("deleted_at"),
    createdAt: createdAt(),
  },
  (t) => [index("task_comments_task_idx").on(t.taskId, t.createdAt)],
);

export const taskAttachments = pgTable(
  "task_attachments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: orgId(),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    uploaderId: text("uploader_id").references(() => users.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    mime: text("mime").notNull(),
    size: integer("size").notNull(),
    storageKey: text("storage_key").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("task_attachments_task_idx").on(t.taskId)],
);

/** History shown in the drawer. */
export const taskActivity = pgTable(
  "task_activity",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: orgId(),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    actorId: text("actor_id").references(() => users.id, { onDelete: "set null" }),
    actorLabel: text("actor_label"),
    type: text("type").notNull(), // created, status, assigned, unassigned, due, priority, review_requested, sent_back, approved, comment, …
    data: jsonb("data").$type<Record<string, unknown>>(),
    createdAt: createdAt(),
  },
  (t) => [index("task_activity_task_idx").on(t.taskId, t.createdAt)],
);

export interface AutomationRule {
  when: { type: "status_changed"; to: TaskStatus } | { type: "created" } | { type: "overdue" } | { type: "assigned" };
  then:
    | { type: "notify"; userIds?: string[]; to?: "creator" | "assignees" | "reviewer" | "project_admins" | "team_managers" }
    | { type: "assign"; userId: string }
    | { type: "set_priority"; priority: TaskPriority }
    | { type: "add_watcher"; userId: string }
    | { type: "post_to_channel"; channelId: string };
}

export const taskAutomations = pgTable(
  "task_automations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: orgId(),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "cascade" }), // null = every task
    name: text("name").notNull(),
    rule: jsonb("rule").$type<AutomationRule>().notNull(),
    enabled: boolean("enabled").notNull().default(true),
    runs: integer("runs").notNull().default(0),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("task_automations_org_idx").on(t.organizationId)],
);

export interface TemplateData {
  title: string;
  description?: string | null;
  priority?: TaskPriority;
  labels?: string[];
  checklist?: string[];
  requiresReview?: boolean;
  dueInDays?: number | null;
}

export const taskTemplates = pgTable(
  "task_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: orgId(),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    data: jsonb("data").$type<TemplateData>().notNull(),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("task_templates_org_idx").on(t.organizationId)],
);
