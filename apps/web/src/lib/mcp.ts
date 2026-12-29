import "server-only";
import { and, asc, desc, eq, inArray, isNull, lt, sql, type SQL } from "drizzle-orm";
import { isFeatureOn, schema, type Tx } from "@connect/db";
import { newChatEffects, normalizeChannelName, postBotMessage } from "@connect/db/chat";
import type { ApiKey } from "@connect/db/integrations";
import { leadLabel } from "@connect/db/leads";
import { memberAccess } from "@connect/db/people";
import { TASK_PRIORITIES, TASK_STATUSES, type ApiScope, type TaskPriority, type TaskStatus } from "@connect/db/schema";
import { createTask, findTask, getTaskForUpdate, listTasks, newTaskEffects, setStatus, taskPrefix, viewerFor, type Viewer } from "@connect/db/tasks";
import { leadScopeOf, leadScopeWhere, maskLead, maskLeadNames, type LeadScope } from "@connect/db/leads";

/**
 * Connect's MCP tools (R2-9) — what an AI assistant (Claude, ChatGPT…) can do with an organisation API key.
 * Every tool needs a scope on the key, and sees only what the person who made the key can see:
 *   - conversations: public channels + private channels they're in. Direct messages are never exposed.
 *     (A guest/client key owner: only the channels they're in.)
 *   - tasks: their task visibility (D08); "my tasks" = assigned to them.
 *   - leads: only with Leads on, never for guests; members only their own leads unless their role has "See all leads".
 * Messages are posted as the key's bot (like POST /api/v1/messages), into public channels.
 */

export type McpCtx = {
  key: ApiKey;
  orgId: string;
  tx: Tx;
  owner: { userId: string; role: string; external: boolean; leadScope: LeadScope; viewer: Viewer; useTasks: boolean };
  after: (f: () => Promise<void>) => void;
};
export type McpEffects = { chat: ReturnType<typeof newChatEffects>[]; tasks: ReturnType<typeof newTaskEffects>[] };

type Json = Record<string, unknown>;
type Tool = { name: string; title: string; description: string; scope: ApiScope; inputSchema: Json; readOnly: boolean; run: (args: Json, c: McpCtx, fx: McpEffects) => Promise<unknown> };

export class ToolError extends Error {}

const s = (v: unknown, max = 500) => (typeof v === "string" ? v.trim().slice(0, max) : undefined);
const n = (v: unknown, def: number, min: number, max: number) => Math.min(Math.max(Math.floor(Number(v ?? def)) || def, min), max);
const restricted = (c: McpCtx) => c.owner.role === "guest" || c.owner.external;
/** Task tools: not for guests / clients, and only while the owner has "Use tasks" (Settings → Roles). */
const noTasks = (c: McpCtx) => restricted(c) || !c.owner.useTasks;

/** Conversations this key may read: public channels (not for guests/clients) + private channels the owner is in. */
function readableConvs(c: McpCtx): SQL {
  const me = c.owner.userId;
  return sql`(${schema.conversations.organizationId} = ${c.orgId} and ${schema.conversations.kind} in ('channel', 'private') and (
    ${restricted(c) ? sql`false` : sql`${schema.conversations.kind} = 'channel'`}
    or exists (select 1 from conversation_members x where x.conversation_id = ${schema.conversations.id} and x.user_id = ${me})))`;
}

async function findChannel(c: McpCtx, ref: string) {
  const isId = /^[0-9a-f-]{36}$/i.test(ref);
  const name = isId ? null : normalizeChannelName(ref);
  const [conv] = await c.tx
    .select()
    .from(schema.conversations)
    .where(and(readableConvs(c), isId ? eq(schema.conversations.id, ref) : eq(schema.conversations.name, name ?? "")))
    .limit(1);
  return conv ?? null;
}

async function names(c: McpCtx, ids: (string | null)[]) {
  const list = [...new Set(ids.filter((x): x is string => Boolean(x)))];
  if (!list.length) return new Map<string, string>();
  const rows = await c.tx.select({ id: schema.users.id, name: schema.users.name, email: schema.users.email }).from(schema.users).where(inArray(schema.users.id, list));
  return new Map(rows.map((r) => [r.id, r.name || r.email]));
}

/** <@userId> → @Name so the assistant reads real names. */
function readable(body: string, nm: Map<string, string>) {
  return body.replace(/<@([A-Za-z0-9_-]+)>/g, (_m, id: string) => `@${nm.get(id) ?? "someone"}`);
}
const mentionIds = (bodies: string[]) => bodies.flatMap((b) => [...b.matchAll(/<@([A-Za-z0-9_-]+)>/g)].map((m) => m[1]!));

async function leadsAllowed(c: McpCtx) {
  if (restricted(c)) throw new ToolError("Leads aren’t available for this key’s owner.");
  if (!(await isFeatureOn(c.tx as never, c.orgId, "leads"))) throw new ToolError("Leads are switched off for this organisation.");
}
/** Lead access: a key sees exactly the leads its owner may see (Settings → Lead access). */
const leadVisible = (c: McpCtx) => leadScopeWhere(c.owner.leadScope);

export const TOOLS: Tool[] = [
  {
    name: "list_channels",
    title: "List channels",
    description: "List the JD Connect channels this assistant can read (public channels, plus private channels the key's owner is in). Returns id, name, topic and whether it's private.",
    scope: "channels:read",
    readOnly: true,
    inputSchema: { type: "object", properties: { query: { type: "string", description: "Only channels whose name contains this" } } },
    run: async (a, c) => {
      const q = s(a.query, 80);
      const rows = await c.tx
        .select({ id: schema.conversations.id, name: schema.conversations.name, topic: schema.conversations.topic, kind: schema.conversations.kind, lastMessageAt: schema.conversations.lastMessageAt })
        .from(schema.conversations)
        .where(and(readableConvs(c), isNull(schema.conversations.archivedAt), q ? sql`${schema.conversations.name} ilike ${`%${q.replace(/[%_]/g, "")}%`}` : undefined))
        .orderBy(asc(schema.conversations.name))
        .limit(200);
      return { channels: rows.map((r) => ({ id: r.id, name: `#${r.name}`, topic: r.topic, private: r.kind === "private", lastMessageAt: r.lastMessageAt })) };
    },
  },
  {
    name: "read_channel",
    title: "Read a channel",
    description: "Read the most recent messages of a channel (oldest first). Use list_channels to find it. Thread replies are left out unless thread_id is given.",
    scope: "channels:read",
    readOnly: true,
    inputSchema: {
      type: "object",
      properties: {
        channel: { type: "string", description: "Channel name (\"sales\" or \"#sales\") or id" },
        limit: { type: "integer", minimum: 1, maximum: 100, default: 30 },
        before: { type: "string", description: "ISO date-time: only messages before this" },
        thread_id: { type: "string", description: "Message id of a thread's first message, to read its replies" },
      },
      required: ["channel"],
    },
    run: async (a, c) => {
      const ref = s(a.channel, 80);
      if (!ref) throw new ToolError("channel is required");
      const conv = await findChannel(c, ref);
      if (!conv) throw new ToolError("Channel not found, or this key can't read it.");
      const before = s(a.before, 40) ? new Date(String(a.before)) : null;
      const thread = s(a.thread_id, 40);
      const rows = await c.tx
        .select()
        .from(schema.messages)
        .where(
          and(
            eq(schema.messages.conversationId, conv.id),
            isNull(schema.messages.deletedAt),
            thread && /^[0-9a-f-]{36}$/i.test(thread) ? sql`(${schema.messages.threadRootId} = ${thread} or ${schema.messages.id} = ${thread})` : isNull(schema.messages.threadRootId),
            before && !Number.isNaN(before.getTime()) ? lt(schema.messages.createdAt, before) : undefined,
          ),
        )
        .orderBy(desc(schema.messages.seq))
        .limit(n(a.limit, 30, 1, 100));
      const nm = await names(c, [...rows.map((m) => m.authorId), ...mentionIds(rows.map((m) => m.body))]);
      return {
        channel: { id: conv.id, name: `#${conv.name}`, topic: conv.topic },
        messages: rows.reverse().map((m) => ({
          id: m.id,
          author: m.authorId ? nm.get(m.authorId) ?? "someone" : ((m.data as { bot?: { name?: string } } | null)?.bot?.name ?? "JD Connect"),
          text: m.kind === "system" ? `(${String((m.data as { event?: string } | null)?.event ?? "notice")})` : readable(m.body, nm),
          at: m.createdAt,
          replies: m.replyCount || undefined,
        })),
      };
    },
  },
  {
    name: "search_messages",
    title: "Search messages",
    description: "Full-text search over messages in the channels this assistant can read. Newest and best matches first.",
    scope: "channels:read",
    readOnly: true,
    inputSchema: {
      type: "object",
      properties: { query: { type: "string", description: "Words to find" }, channel: { type: "string", description: "Limit to one channel (name or id)" }, limit: { type: "integer", minimum: 1, maximum: 50, default: 20 } },
      required: ["query"],
    },
    run: async (a, c) => {
      const q = s(a.query, 200);
      if (!q) throw new ToolError("query is required");
      const only = s(a.channel, 80) ? await findChannel(c, String(a.channel)) : null;
      if (s(a.channel, 80) && !only) throw new ToolError("Channel not found, or this key can't read it.");
      const rows = await c.tx.execute<{ id: string; conversation_id: string; author_id: string | null; body: string; created_at: string; thread_root_id: string | null; name: string }>(sql`
        select m.id, m.conversation_id, m.author_id, m.body, m.created_at, m.thread_root_id, c.name
        from messages m join conversations c on c.id = m.conversation_id
        where m.organization_id = ${c.orgId} and m.deleted_at is null and m.kind = 'text'
          and c.kind in ('channel', 'private') and (${restricted(c) ? sql`false` : sql`c.kind = 'channel'`} or exists (select 1 from conversation_members x where x.conversation_id = c.id and x.user_id = ${c.owner.userId}))
          ${only ? sql`and m.conversation_id = ${only.id}` : sql``}
          and (m.body_tsv @@ websearch_to_tsquery('simple', ${q}) or m.body ilike ${`%${q.replace(/[%_]/g, "")}%`})
        order by ts_rank(m.body_tsv, websearch_to_tsquery('simple', ${q})) desc, m.created_at desc
        limit ${n(a.limit, 20, 1, 50)}`);
      const list = [...rows];
      const nm = await names(c, [...list.map((r) => r.author_id), ...mentionIds(list.map((r) => r.body))]);
      return { results: list.map((r) => ({ id: r.id, channel: `#${r.name}`, channelId: r.conversation_id, author: r.author_id ? nm.get(r.author_id) ?? "someone" : "bot", text: readable(r.body, nm), at: r.created_at, inThread: Boolean(r.thread_root_id) })) };
    },
  },
  {
    name: "send_message",
    title: "Send a message",
    description: "Post a message into a public channel, as this key's bot (its name shows as the sender). Keep it short and clear; @mentions aren't resolved.",
    scope: "messages:write",
    readOnly: false,
    inputSchema: { type: "object", properties: { channel: { type: "string", description: "Public channel name or id" }, text: { type: "string", description: "Message text (Markdown-style *bold* and links work)" } }, required: ["channel", "text"] },
    run: async (a, c, fx) => {
      const ref = s(a.channel, 80);
      const text = typeof a.text === "string" ? a.text.slice(0, 8000) : "";
      if (!ref || !text.trim()) throw new ToolError("channel and text are required");
      const conv = await findChannel(c, ref);
      if (!conv || conv.kind !== "channel") throw new ToolError("Public channel not found (assistants post to public channels only).");
      const cfx = newChatEffects();
      const m = await postBotMessage(c.tx, cfx, { conversationId: conv.id, text, bot: { name: c.key.name, via: "api", id: c.key.id } });
      fx.chat.push(cfx);
      return { sent: true, messageId: m.id, channel: `#${conv.name}` };
    },
  },
  {
    name: "list_my_tasks",
    title: "List my tasks",
    description: "Open tasks assigned to the person who made this key (or all tasks they can see with scope='all'). Includes key (e.g. JD-12), status, priority and due date.",
    scope: "tasks:read",
    readOnly: true,
    inputSchema: {
      type: "object",
      properties: {
        scope: { type: "string", enum: ["mine", "all"], default: "mine" },
        status: { type: "string", enum: [...TASK_STATUSES], description: "Only this status" },
        query: { type: "string", description: "Words in the title" },
        include_done: { type: "boolean", default: false },
        limit: { type: "integer", minimum: 1, maximum: 100, default: 30 },
      },
    },
    run: async (a, c) => {
      if (noTasks(c)) throw new ToolError("Tasks aren’t available for this key’s owner.");
      const st = typeof a.status === "string" && (TASK_STATUSES as readonly string[]).includes(a.status) ? [a.status as TaskStatus] : undefined;
      const rows = await listTasks(c.tx, c.orgId, c.owner.viewer, { scope: a.scope === "all" ? undefined : "my", statuses: st, q: s(a.query, 100), includeDone: Boolean(a.include_done) || st?.[0] === "done", limit: n(a.limit, 30, 1, 100) });
      const nm = await names(c, rows.flatMap((t) => t.assigneeIds));
      return { tasks: rows.map((t) => ({ key: t.key, id: t.id, title: t.title, status: t.status, priority: t.priority, project: t.projectName, assignees: t.assigneeIds.map((i) => nm.get(i) ?? i), dueAt: t.dueAt, completedAt: t.completedAt })) };
    },
  },
  {
    name: "create_task",
    title: "Create a task",
    description: "Create a task. Assign it by email address; leave assignees empty to assign it to the key's owner.",
    scope: "tasks:write",
    readOnly: false,
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string" },
        description: { type: "string" },
        assignees: { type: "array", items: { type: "string" }, description: "Email addresses of people in the organisation" },
        due_at: { type: "string", description: "ISO date-time, e.g. 2026-12-01T18:00:00+05:30" },
        priority: { type: "string", enum: [...TASK_PRIORITIES] },
      },
      required: ["title"],
    },
    run: async (a, c, fx) => {
      if (noTasks(c)) throw new ToolError("Tasks aren’t available for this key’s owner.");
      const title = s(a.title, 300);
      if (!title) throw new ToolError("title is required");
      const emails = Array.isArray(a.assignees) ? a.assignees.filter((x): x is string => typeof x === "string").map((e) => e.trim().toLowerCase()).slice(0, 20) : [];
      let assigneeIds = [c.owner.userId];
      if (emails.length) {
        const rows = await c.tx
          .select({ id: schema.users.id })
          .from(schema.members)
          .innerJoin(schema.users, eq(schema.users.id, schema.members.userId))
          .where(and(eq(schema.members.organizationId, c.orgId), inArray(schema.users.email, emails), isNull(schema.members.deactivatedAt)));
        if (rows.length < emails.length) throw new ToolError("An assignee isn't an active member of this organisation.");
        assigneeIds = rows.map((r) => r.id);
      }
      const dueAt = s(a.due_at, 40) ? new Date(String(a.due_at)) : null;
      if (dueAt && Number.isNaN(dueAt.getTime())) throw new ToolError("due_at must be an ISO date-time");
      const priority = typeof a.priority === "string" && (TASK_PRIORITIES as readonly string[]).includes(a.priority) ? (a.priority as TaskPriority) : undefined;
      const tfx = newTaskEffects();
      const t = await createTask(c.tx, tfx, c.orgId, { id: c.owner.userId, label: `AI · ${c.key.name}` }, { title, description: s(a.description, 20_000) ?? null, assigneeIds, dueAt, priority });
      fx.tasks.push(tfx);
      const prefix = await taskPrefix(c.tx, c.orgId);
      return { created: true, key: `${prefix}-${t.number}`, id: t.id, title: t.title, status: t.status };
    },
  },
  {
    name: "update_task_status",
    title: "Change a task's status",
    description: "Move a task (by key like JD-12, or id) to todo, in_progress, in_review, done or another status. With review switched on, 'done' may go to 'in_review' first.",
    scope: "tasks:write",
    readOnly: false,
    inputSchema: { type: "object", properties: { task: { type: "string", description: "Task key (JD-12) or id" }, status: { type: "string", enum: [...TASK_STATUSES] } }, required: ["task", "status"] },
    run: async (a, c, fx) => {
      if (noTasks(c)) throw new ToolError("Tasks aren’t available for this key’s owner.");
      const ref = s(a.task, 60);
      const to = typeof a.status === "string" && (TASK_STATUSES as readonly string[]).includes(a.status) ? (a.status as TaskStatus) : null;
      if (!ref || !to) throw new ToolError(`task and status (${TASK_STATUSES.join(", ")}) are required`);
      const found = await findTask(c.tx, c.orgId, c.owner.viewer, ref);
      if (!found) throw new ToolError("Task not found, or the key's owner can't see it.");
      const task = await getTaskForUpdate(c.tx, found.id);
      if (!task) throw new ToolError("Task not found");
      const tfx = newTaskEffects();
      const out = await setStatus(c.tx, tfx, task, to, { id: c.owner.userId, label: `AI · ${c.key.name}` }, { isAdmin: c.owner.role === "owner" || c.owner.role === "admin" });
      fx.tasks.push(tfx);
      return { updated: true, status: out.status };
    },
  },
  {
    name: "list_leads",
    title: "List leads",
    description: "Recent leads (sales enquiries) the key's owner can see. Only when Leads is switched on for the organisation.",
    scope: "leads:read",
    readOnly: true,
    inputSchema: { type: "object", properties: { status: { type: "string", enum: ["new", "contacted", "quoted", "won", "lost"] }, limit: { type: "integer", minimum: 1, maximum: 100, default: 25 } } },
    run: async (a, c) => {
      await leadsAllowed(c);
      const status = typeof a.status === "string" ? a.status : undefined;
      const rows = await c.tx
        .select()
        .from(schema.leads)
        .where(and(eq(schema.leads.organizationId, c.orgId), isNull(schema.leads.deletedAt), eq(schema.leads.test, false), leadVisible(c), status ? sql`${schema.leads.status} = ${status}` : undefined))
        .orderBy(desc(schema.leads.receivedAt))
        .limit(n(a.limit, 25, 1, 100));
      const nm = await names(c, rows.map((l) => l.assignedTo));
      return { leads: maskLeadNames(c.owner.leadScope, rows).map((l) => ({ id: l.id, label: leadLabel(l), status: l.status, kind: l.kind, name: l.name, part: l.partType, vehicle: l.vehicle, state: l.state, assignedTo: l.assignedTo ? nm.get(l.assignedTo) ?? null : null, receivedAt: l.receivedAt, firstReplyAt: l.firstReplyAt })) };
    },
  },
  {
    name: "get_lead",
    title: "Get a lead",
    description: "Full details of one lead (by id or number like LD-120), including contact details and the latest history.",
    scope: "leads:read",
    readOnly: true,
    inputSchema: { type: "object", properties: { lead: { type: "string", description: "Lead id or number (LD-120)" } }, required: ["lead"] },
    run: async (a, c) => {
      await leadsAllowed(c);
      const ref = s(a.lead, 60) ?? "";
      const num = Number(ref.replace(/^LD-/i, ""));
      const where = /^[0-9a-f-]{36}$/i.test(ref) ? eq(schema.leads.id, ref) : Number.isInteger(num) && num > 0 ? eq(schema.leads.number, num) : null;
      if (!where) throw new ToolError("Give a lead id or number like LD-120");
      const [l] = await c.tx.select().from(schema.leads).where(and(where, eq(schema.leads.organizationId, c.orgId), isNull(schema.leads.deletedAt), leadVisible(c))).limit(1);
      if (!l) throw new ToolError("Lead not found, or the key's owner can't see it.");
      const events = await c.tx.select().from(schema.leadEvents).where(eq(schema.leadEvents.leadId, l.id)).orderBy(desc(schema.leadEvents.createdAt)).limit(20);
      const nm = await names(c, [l.assignedTo, ...events.map((e) => e.actorUserId ?? null)]);
      const m = maskLead(c.owner.leadScope, l);
      return {
        lead: {
          id: l.id, label: leadLabel(l), status: l.status, kind: l.kind, name: m.name, phone: m.phone, email: m.email, part: l.partType, vehicle: l.vehicle, vin: l.vin,
          zip: l.zip, city: l.city, state: l.state, message: m.message, assignedTo: l.assignedTo ? nm.get(l.assignedTo) ?? null : null, receivedAt: l.receivedAt, firstReplyAt: l.firstReplyAt,
        },
        history: events.map((e) => ({ type: e.type, by: e.actorUserId ? nm.get(e.actorUserId) ?? e.actorLabel : e.actorLabel, at: e.createdAt })),
      };
    },
  },
];

/** The key owner as the tools see them. Null if they left or were deactivated (the key then can't act). */
export async function mcpOwner(tx: Tx, key: ApiKey) {
  if (!key.createdBy) return null;
  const acc = await memberAccess(tx, key.organizationId, key.createdBy);
  if (!acc) return null;
  return { userId: key.createdBy, role: acc.role, external: acc.external, leadScope: await leadScopeOf(tx, key.organizationId, key.createdBy), viewer: await viewerFor(tx, key.organizationId, key.createdBy, acc.role), useTasks: acc.permissions.has("use_tasks") };
}

