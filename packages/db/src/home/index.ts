/**
 * Phase 5 — Home smart inbox, full search, manager dashboard, AI catch-up input.
 * Database only. Call inside withOrg(orgId, …) unless a function says otherwise.
 */
import { and, eq, gt, ilike, inArray, isNull, lt, notInArray, or, sql, type SQL } from "drizzle-orm";
import { MESSAGE_NOTIFICATION_KINDS } from "@connect/shared";
import * as schema from "../schema/index";
import type { Db } from "../index";
import type { Tx } from "../leads/core";
import { leadLabel, leadSummary, leadUrl } from "../leads/core";
import { leadScopeOf, leadScopeWhere, maskLeadNames } from "../leads/access";
import { conversationUrl, listMyConversations, searchFiles, searchMessages } from "../chat/core";
import { blockedIdsOf, notBlockedBy } from "../chat/blocks";
import { clipText, MENTION_RE, plainText } from "../chat/text";
import { listTeamActivity, type TeamAccess } from "./team-feed";
import { listTasks, taskUrl, taskPrefix, type TaskRow, type Viewer } from "../tasks/core";

// ---------- time zones ----------

function partsIn(tz: string, d: Date) {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short" }).formatToParts(d);
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return { y: Number(g("year")), m: Number(g("month")), d: Number(g("day")), h: Number(g("hour")), min: Number(g("minute")), wd: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(g("weekday")) + 1 };
}

/** Midnight of the calendar day (y, m, d) in `tz`, as a UTC instant. */
export function zonedMidnight(tz: string, y: number, m: number, d: number): Date {
  const guess = Date.UTC(y, m - 1, d, 0, 0);
  const p = partsIn(tz, new Date(guess));
  const off = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min) - guess;
  return new Date(guess - off);
}

/** Days since the start of the week (Settings → Appearance → Week starts on). wd: 1 = Monday … 7 = Sunday. */
const intoWeek = (wd: number, weekStartsOn: "mon" | "sun") => (weekStartsOn === "sun" ? wd % 7 : wd - 1);

/** Start of today and of this week (Monday, or Sunday if the person chose it) in the person's time zone. */
export function dayBounds(tz: string, now = new Date(), weekStartsOn: "mon" | "sun" = "mon") {
  const p = partsIn(tz, now);
  const start = zonedMidnight(tz, p.y, p.m, p.d);
  const end = zonedMidnight(tz, p.y, p.m, p.d + 1);
  const weekStart = zonedMidnight(tz, p.y, p.m, p.d - intoWeek(p.wd, weekStartsOn));
  return { start, end, weekStart };
}

const ids = (xs: string[]) => sql.join((xs.length ? xs : ["-"]).map((x) => sql`${x}`), sql`, `);

async function namesOf(tx: Tx, userIds: string[]) {
  const uniq = [...new Set(userIds.filter(Boolean))];
  if (!uniq.length) return new Map<string, string>();
  const rows = await tx.select({ id: schema.users.id, name: schema.users.name, email: schema.users.email }).from(schema.users).where(inArray(schema.users.id, uniq));
  return new Map(rows.map((r) => [r.id, r.name || r.email]));
}

// ---------- Home: "Needs you" ----------

export type InboxKind = "mention" | "dm" | "review" | "lead" | "assigned";
export interface InboxItem {
  kind: InboxKind;
  key: string; // stable id used for snoozing
  at: Date;
  actorId: string | null;
  actorName: string | null;
  action: string; // "mentioned you in", "is waiting for your reply", "sent for your review", "lead past the reply limit"
  context: string | null; // "#sales", "JD-12", "LD-2041"
  body: string | null;
  url: string;
  late?: boolean;
  dueAt?: Date | null;
  conversationId?: string;
  taskId?: string;
  leadId?: string;
}

export interface InboxOptions {
  leadsOn: boolean;
  tasksOn: boolean;
  now?: Date;
  /** Look back this far for mentions and DMs (default 7 days). */
  days?: number;
  /** Also "X assigned you a task" (web Home; the phone app doesn't show this kind yet). */
  includeAssigned?: boolean;
}

/**
 * Things that need this person: @mentions they haven't opened yet (gone once they open the chat or thread, reply or
 * react), tasks waiting on their review, and their leads past (or within 5 minutes of) the first-reply limit.
 * Ordinary chat messages are not listed here: they show as unread in Chats. Snoozed items are left out.
 */
export async function needsYou(tx: Tx, organizationId: string, v: Viewer, opts: InboxOptions): Promise<InboxItem[]> {
  const me = v.userId;
  const now = opts.now ?? new Date();
  const since = new Date(now.getTime() - (opts.days ?? 7) * 86400_000);
  const guest = v.role === "guest";

  const mentions = await tx.execute<{ id: string; conversation_id: string; thread_root_id: string | null; author_id: string | null; body: string; created_at: string; kind: string; name: string | null }>(sql`
    select m.id, m.conversation_id, m.thread_root_id, m.author_id, m.body, m.created_at, c.kind, c.name
    from messages m
    join conversations c on c.id = m.conversation_id
    join conversation_members cm on cm.conversation_id = m.conversation_id and cm.user_id = ${me}
    where m.organization_id = ${organizationId} and ${me} = any(m.mentions) and m.author_id is distinct from ${me}
      and ${notBlockedBy(me, sql`m.author_id`)}
      and m.deleted_at is null and c.archived_at is null and m.created_at > ${since.toISOString()}::timestamptz
      and not exists (select 1 from messages r where r.conversation_id = m.conversation_id and r.author_id = ${me} and r.deleted_at is null
        and r.created_at > m.created_at
        and (case when m.thread_root_id is null then (r.thread_root_id is null or r.thread_root_id = m.id) else r.thread_root_id = m.thread_root_id end))
      and not exists (select 1 from reactions x where x.message_id = m.id and x.user_id = ${me})
      and (case when m.thread_root_id is null then m.seq > cm.last_read_seq
        else not exists (select 1 from thread_follows tf where tf.root_id = m.thread_root_id and tf.user_id = ${me} and tf.last_read_at >= m.created_at) end)
    order by m.created_at desc limit 20`);

  let reviews: TaskRow[] = [];
  if (opts.tasksOn && !guest) reviews = await listTasks(tx, organizationId, v, { scope: "review", limit: 20 });

  // Tasks someone else gave me in the last 3 days that are still untouched (to do)
  let assigned: { task: TaskRow; actorId: string | null; at: Date }[] = [];
  if (opts.includeAssigned && opts.tasksOn && !guest) {
    const ev = await tx.execute<{ task_id: string; actor_id: string | null; created_at: string }>(sql`
      select distinct on (a.task_id) a.task_id, a.actor_id, a.created_at from task_activity a
      where a.organization_id = ${organizationId} and a.created_at > ${new Date(now.getTime() - 3 * 86400_000).toISOString()}::timestamptz
        and a.actor_id is distinct from ${me}
        and ((a.type = 'created' and coalesce(a.data->'assignees', '[]'::jsonb) ? ${me}) or (a.type = 'assignees' and coalesce(a.data->'added', '[]'::jsonb) ? ${me}))
      order by a.task_id, a.created_at desc limit 40`);
    const evs = [...ev];
    const rows = evs.length ? await listTasks(tx, organizationId, v, { scope: "my", ids: evs.map((e) => e.task_id), limit: 40 }) : [];
    assigned = rows
      .filter((r) => r.status === "todo" && !r.completedAt)
      .map((r) => {
        const e = evs.find((x) => x.task_id === r.id)!;
        return { task: r, actorId: e.actor_id, at: new Date(e.created_at) };
      });
  }

  let leads: { id: string; number: number; name: string | null; partType: string | null; vehicle: string | null; state: string | null; replyDueAt: Date | null; receivedAt: Date }[] = [];
  if (opts.leadsOn && !guest) {
    const rows = await tx
      .select({ id: schema.leads.id, number: schema.leads.number, name: schema.leads.name, partType: schema.leads.partType, vehicle: schema.leads.vehicle, state: schema.leads.state, replyDueAt: schema.leads.replyDueAt, receivedAt: schema.leads.receivedAt, firstReplyAt: schema.leads.firstReplyAt, callBy: schema.leads.callBy })
      .from(schema.leads)
      .where(
        and(
          eq(schema.leads.organizationId, organizationId),
          eq(schema.leads.assignedTo, me),
          isNull(schema.leads.deletedAt),
          notInArray(schema.leads.status, ["won", "lost"]),
          eq(schema.leads.timed, true),
          isNull(schema.leads.firstReplyAt),
          lt(schema.leads.replyDueAt, new Date(now.getTime() + 5 * 60_000)),
        ),
      )
      .limit(20);
    leads = rows.length ? maskLeadNames(await leadScopeOf(tx, organizationId, me), rows) : [];
  }

  const mentioned = [...mentions].flatMap((m) => [...m.body.matchAll(MENTION_RE)].map((x) => x[1]!));
  const names = await namesOf(tx, [...mentioned, ...[...mentions].map((m) => m.author_id ?? ""), ...reviews.flatMap((r) => r.assigneeIds), ...assigned.map((a) => a.actorId ?? "")]);
  const prefix = reviews.length || assigned.length ? await taskPrefix(tx, organizationId) : "T";
  const items: InboxItem[] = [];
  const convLabel = (kind: string, name: string | null, members?: string[]) =>
    kind === "channel" || kind === "private" ? `#${name}` : kind === "group" ? name || (members ?? []).filter((u) => u !== me).map((u) => names.get(u)?.split(" ")[0]).join(", ") : "a direct message";
  for (const m of mentions)
    items.push({
      kind: "mention",
      key: `mention:${m.id}`,
      at: new Date(m.created_at),
      actorId: m.author_id,
      actorName: names.get(m.author_id ?? "") ?? "Someone",
      action: m.thread_root_id ? "mentioned you in a thread in" : "mentioned you in",
      context: convLabel(m.kind, m.name),
      body: clipText(plainText(m.body, names), 200),
      url: conversationUrl(m.conversation_id, m.thread_root_id ?? m.id),
      conversationId: m.conversation_id,
    });
  for (const r of reviews)
    items.push({
      kind: "review",
      key: `review:${r.id}`,
      at: new Date(r.createdAt),
      actorId: r.assigneeIds[0] ?? null,
      actorName: r.assigneeIds[0] ? (names.get(r.assigneeIds[0]) ?? null) : null,
      action: "sent a task for your review",
      context: r.key,
      body: r.title,
      url: taskUrl(prefix, r.number),
      taskId: r.id,
      dueAt: r.dueAt ? new Date(r.dueAt) : null,
    });
  for (const a of assigned)
    items.push({
      kind: "assigned",
      key: `assigned:${a.task.id}`,
      at: a.at,
      actorId: a.actorId,
      actorName: a.actorId ? (names.get(a.actorId) ?? "Someone") : "JD Connect",
      action: "assigned you",
      context: a.task.key,
      body: a.task.title,
      url: taskUrl(prefix, a.task.number),
      taskId: a.task.id,
      dueAt: a.task.dueAt ? new Date(a.task.dueAt) : null,
    });
  for (const l of leads)
    items.push({
      kind: "lead",
      key: `lead:${l.id}`,
      at: l.receivedAt,
      actorId: null,
      actorName: null,
      action: l.replyDueAt && l.replyDueAt < now ? "Lead past the reply limit" : "Lead reply limit is close",
      context: leadLabel(l),
      body: leadSummary(l),
      url: leadUrl(l),
      leadId: l.id,
      late: Boolean(l.replyDueAt && l.replyDueAt < now),
      dueAt: l.replyDueAt,
    });

  const snoozed = new Set(
    (await tx.select({ k: schema.inboxSnoozes.itemKey }).from(schema.inboxSnoozes).where(and(eq(schema.inboxSnoozes.organizationId, organizationId), eq(schema.inboxSnoozes.userId, me), gt(schema.inboxSnoozes.until, now)))).map((r) => r.k),
  );
  // Late leads first, then newest
  return items.filter((i) => !snoozed.has(i.key)).sort((a, b) => Number(Boolean(b.late)) - Number(Boolean(a.late)) || b.at.getTime() - a.at.getTime());
}

export async function snoozeItem(tx: Tx, organizationId: string, userId: string, itemKey: string, until: Date) {
  if (!/^(mention|dm|review|lead|assigned|catchup):[0-9a-f:-]{36,60}$/i.test(itemKey)) throw new Error("bad item");
  await tx
    .insert(schema.inboxSnoozes)
    .values({ organizationId, userId, itemKey, until })
    .onConflictDoUpdate({ target: [schema.inboxSnoozes.organizationId, schema.inboxSnoozes.userId, schema.inboxSnoozes.itemKey], set: { until } });
  // tidy up old ones
  await tx.delete(schema.inboxSnoozes).where(and(eq(schema.inboxSnoozes.userId, userId), sql`${schema.inboxSnoozes.until} < now() - interval '7 days'`));
}

// ---------- Home: due today, this week ----------

/** My tasks due by the end of today (overdue included) plus those I finished today. */
export async function dueToday(tx: Tx, organizationId: string, v: Viewer, tz: string, now = new Date()) {
  const { start, end } = dayBounds(tz, now);
  return listTasks(tx, organizationId, v, { scope: "my", dueTo: end, doneSince: start, limit: 50 });
}

/** My open tasks due in the next 7 days, counted per day (in my time zone). */
export async function weekStrip(tx: Tx, organizationId: string, v: Viewer, tz: string, now = new Date()) {
  const { start } = dayBounds(tz, now);
  const p = partsIn(tz, now);
  const days = Array.from({ length: 7 }, (_, i) => ({ start: zonedMidnight(tz, p.y, p.m, p.d + i), end: zonedMidnight(tz, p.y, p.m, p.d + i + 1) }));
  const rows = await listTasks(tx, organizationId, v, { scope: "my", dueFrom: start, dueTo: days[6]!.end, limit: 300 });
  return days.map((d) => ({ ...d, count: rows.filter((r) => r.dueAt && new Date(r.dueAt) >= d.start && new Date(r.dueAt) < d.end).length }));
}

export interface WeekDay {
  start: Date;
  end: Date;
  count: number;
  tasks: { id: string; key: string; title: string; dueAt: string | null; dueAllDay: boolean; completedAt: string | null; priority: string }[];
}

/**
 * Home "This week": the 7 days (from the person's week start, Monday by default) of the week `offset` weeks from now (0 = this week), my tasks due each day
 * (open ones, plus those already done), in my time zone.
 */
export async function weekOf(tx: Tx, organizationId: string, v: Viewer, tz: string, offset = 0, now = new Date(), weekStartsOn: "mon" | "sun" = "mon"): Promise<WeekDay[]> {
  const p = partsIn(tz, now);
  const monday = p.d - intoWeek(p.wd, weekStartsOn) + 7 * Math.max(-52, Math.min(52, Math.trunc(offset)));
  const days = Array.from({ length: 7 }, (_, i) => ({ start: zonedMidnight(tz, p.y, p.m, monday + i), end: zonedMidnight(tz, p.y, p.m, monday + i + 1) }));
  const rows = await listTasks(tx, organizationId, v, { scope: "my", dueFrom: days[0]!.start, dueTo: days[6]!.end, includeDone: true, limit: 300 });
  return days.map((d) => {
    const ts = rows.filter((r) => r.dueAt && new Date(r.dueAt) >= d.start && new Date(r.dueAt) < d.end);
    return {
      ...d,
      count: ts.filter((r) => !r.completedAt).length,
      tasks: ts.map((r) => ({ id: r.id, key: r.key, title: r.title, dueAt: r.dueAt, dueAllDay: r.dueAllDay, completedAt: r.completedAt, priority: r.priority })),
    };
  });
}

/** When the unread messages in these channels start (Home "Catch up · since you were last active"). */
export async function unreadSince(tx: Tx, userId: string, conversationIds: string[]): Promise<Date | null> {
  if (!conversationIds.length) return null;
  const rows = await tx.execute<{ at: string | null }>(sql`
    select min(m.created_at) as at from messages m
    join conversation_members cm on cm.conversation_id = m.conversation_id and cm.user_id = ${userId}
    where m.conversation_id in (${ids(conversationIds)}) and m.seq > cm.last_read_seq and m.thread_root_id is null
      and m.deleted_at is null and m.author_id is distinct from ${userId} and ${notBlockedBy(userId, sql`m.author_id`)}`);
  const at = [...rows][0]?.at;
  return at ? new Date(at) : null;
}

// ---------- Home: threads you follow, channels to catch up on ----------

export interface FollowedThread {
  rootId: string;
  conversationId: string;
  conversationName: string;
  body: string;
  newCount: number;
  authors: { id: string; name: string }[];
  lastReplyAt: Date;
  url: string;
}

export async function followedThreads(tx: Tx, organizationId: string, userId: string, limit = 10): Promise<FollowedThread[]> {
  const rows = await tx.execute<{ root_id: string; conversation_id: string; body: string; kind: string; name: string | null; new_count: number; authors: string[] | null; last_reply_at: string }>(sql`
    select f.root_id, r.conversation_id, r.body, c.kind, c.name, r.last_reply_at,
      (select count(*)::int from messages x where x.thread_root_id = f.root_id and x.deleted_at is null and x.author_id is distinct from ${userId} and ${notBlockedBy(userId, sql`x.author_id`)}
         and x.created_at > coalesce(f.last_read_at, '-infinity')) as new_count,
      (select array_agg(distinct x.author_id) from messages x where x.thread_root_id = f.root_id and x.deleted_at is null and x.author_id is distinct from ${userId} and ${notBlockedBy(userId, sql`x.author_id`)}
         and x.created_at > coalesce(f.last_read_at, '-infinity')) as authors
    from thread_follows f
    join messages r on r.id = f.root_id
    join conversations c on c.id = r.conversation_id
    where f.user_id = ${userId} and f.organization_id = ${organizationId} and r.deleted_at is null and c.archived_at is null and ${notBlockedBy(userId, sql`r.author_id`)}
      and r.last_reply_at > coalesce(f.last_read_at, '-infinity')
      and exists (select 1 from conversation_members cm where cm.conversation_id = r.conversation_id and cm.user_id = ${userId})
    order by r.last_reply_at desc limit ${limit * 2}`);
  const list = [...rows].filter((r) => Number(r.new_count) > 0).slice(0, limit);
  const names = await namesOf(tx, [...list.flatMap((r) => r.authors ?? []), ...list.flatMap((r) => [...r.body.matchAll(MENTION_RE)].map((x) => x[1]!))]);
  return list.map((r) => ({
    rootId: r.root_id,
    conversationId: r.conversation_id,
    conversationName: r.kind === "channel" || r.kind === "private" ? `#${r.name}` : r.kind === "group" ? (r.name ?? "group") : "direct message",
    body: clipText(plainText(r.body, names), 140),
    newCount: Number(r.new_count),
    authors: (r.authors ?? []).filter(Boolean).map((id) => ({ id, name: names.get(id) ?? "?" })),
    lastReplyAt: new Date(r.last_reply_at),
    url: conversationUrl(r.conversation_id, r.root_id),
  }));
}

/** Opening a thread counts as reading it (Home "Threads you follow"). */
export async function markThreadRead(tx: Tx, rootId: string, userId: string, at = new Date()) {
  await tx.update(schema.threadFollows).set({ lastReadAt: at }).where(and(eq(schema.threadFollows.rootId, rootId), eq(schema.threadFollows.userId, userId)));
}

/** Channels with unread messages (not muted), most unread first. DMs are left out on purpose (decision R08). */
export async function channelsToCatchUp(tx: Tx, organizationId: string, userId: string, limit = 6) {
  const convs = await listMyConversations(tx, organizationId, userId);
  return convs
    .filter((c) => (c.kind === "channel" || c.kind === "private") && !c.muted && c.unread > 0)
    .sort((a, b) => b.mentions - a.mentions || b.unread - a.unread)
    .slice(0, limit)
    .map((c) => ({ id: c.id, name: c.name ?? "", kind: c.kind, unread: Number(c.unread), mentions: Number(c.mentions), lastMessageAt: c.last_message_at ? new Date(c.last_message_at) : null, url: conversationUrl(c.id) }));
}

// ---------- AI catch-up: the messages to summarise ----------

export interface SummaryInput {
  title: string;
  unread: boolean; // false = nothing unread, these are the latest messages
  messages: { id: string; author: string; at: Date; text: string }[];
}

/**
 * Messages to summarise for one person: unread top-level messages of a channel (or unread replies of a thread),
 * or the latest ones when nothing is unread. Only channels / private channels the person belongs to — never DMs.
 * Returns null when the person can't read it.
 */
export async function messagesForSummary(tx: Tx, userId: string, target: { conversationId: string; threadRootId?: string }, max = 150): Promise<SummaryInput | null> {
  if (!/^[0-9a-f-]{36}$/i.test(target.conversationId) || (target.threadRootId && !/^[0-9a-f-]{36}$/i.test(target.threadRootId))) return null;
  const conv = await tx.query.conversations.findFirst({ where: eq(schema.conversations.id, target.conversationId) });
  if (!conv || (conv.kind !== "channel" && conv.kind !== "private")) return null;
  const member = await tx.query.conversationMembers.findFirst({ where: and(eq(schema.conversationMembers.conversationId, conv.id), eq(schema.conversationMembers.userId, userId)) });
  if (!member) return null;
  const m = schema.messages;
  const base = and(eq(m.conversationId, conv.id), isNull(m.deletedAt), eq(m.kind, "text"), notBlockedBy(userId, sql`${m.authorId}`));
  let where: SQL | undefined;
  let fallback: SQL | undefined;
  if (target.threadRootId) {
    const follow = await tx.query.threadFollows.findFirst({ where: and(eq(schema.threadFollows.rootId, target.threadRootId), eq(schema.threadFollows.userId, userId)) });
    const inThread = or(eq(m.id, target.threadRootId), eq(m.threadRootId, target.threadRootId));
    fallback = and(base, inThread);
    where = and(base, eq(m.threadRootId, target.threadRootId), follow?.lastReadAt ? gt(m.createdAt, follow.lastReadAt) : undefined);
  } else {
    fallback = and(base, isNull(m.threadRootId));
    where = and(base, isNull(m.threadRootId), gt(m.seq, member.lastReadSeq));
  }
  let rows = await tx.select().from(m).where(where).orderBy(sql`${m.createdAt} desc`).limit(max);
  let unread = rows.length > 0;
  if (!unread) rows = await tx.select().from(m).where(fallback).orderBy(sql`${m.createdAt} desc`).limit(40);
  if (target.threadRootId && unread) {
    const root = await tx.query.messages.findFirst({ where: and(eq(m.id, target.threadRootId), notBlockedBy(userId, sql`${m.authorId}`)) });
    if (root && !root.deletedAt) rows.push(root); // context for the replies
  }
  rows.reverse();
  rows.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const names = await namesOf(tx, [...rows.map((r) => r.authorId ?? ""), ...rows.flatMap((r) => r.mentions)]);
  if (!rows.length) unread = false;
  return {
    title: target.threadRootId ? `a thread in #${conv.name}` : `#${conv.name}`,
    unread,
    messages: rows.map((r) => ({ id: r.id, author: names.get(r.authorId ?? "") ?? "Someone", at: r.createdAt, text: clipText(plainText(r.body, names), 1500) })),
  };
}

// ---------- Full search ----------

export const SEARCH_TYPES = ["messages", "files", "people", "channels", "tasks", "leads"] as const;
export type SearchType = (typeof SEARCH_TYPES)[number];

export interface SearchQuery {
  q: string;
  from?: string;
  in?: string;
  after?: Date;
  before?: Date;
  hasFile?: boolean;
  mentionsMe?: boolean;
}
export interface SearchAccess {
  leadsOn: boolean;
  tasksOn: boolean;
}

/** Which result types this person may search. Guests: messages, files, people, channels only. */
export function searchableTypes(role: string, access: SearchAccess): SearchType[] {
  const guest = role === "guest";
  return SEARCH_TYPES.filter((t) => (t === "tasks" ? access.tasksOn && !guest : t === "leads" ? access.leadsOn && !guest : true));
}

const like = (q: string) => `%${q.replace(/[%_\\]/g, "")}%`;

/**
 * Search everything one person may see. Messages + files: conversations they belong to. Channels: public ones
 * (not for guests) and private ones they're in. People: everyone in the org (guests: only people they share a
 * conversation with). Tasks: the Phase 3 visibility rules. Leads: only with the leads feature, not for guests,
 * members see only leads assigned to them.
 */
export async function searchEverything(tx: Tx, organizationId: string, v: Viewer, query: SearchQuery, access: SearchAccess) {
  const me = v.userId;
  const q = query.q.trim().slice(0, 200);
  const types = searchableTypes(v.role, access);
  const guest = v.role === "guest";
  const msgFilters = Boolean(query.from || query.in || query.after || query.before || query.hasFile || query.mentionsMe);
  const empty = { messages: [], files: [], people: [], channels: [], tasks: [], leads: [] };
  if (!q && !msgFilters) return { types, ...empty };

  const messages = await searchMessages(tx, organizationId, me, { text: q, fromUserId: query.from, conversationId: query.in, hasFile: query.hasFile, mentionsMe: query.mentionsMe, after: query.after, before: query.before, limit: 50 });
  const files = q && !query.from && !query.mentionsMe ? (await searchFiles(tx, organizationId, me, q, query.in)).map((r) => ({ ...r.a, convName: r.convName, convKind: r.convKind })) : [];

  const people = q
    ? await tx
        .select({ id: schema.users.id, name: schema.users.name, email: schema.users.email, role: schema.members.role, title: schema.memberProfiles.title })
        .from(schema.members)
        .innerJoin(schema.users, eq(schema.users.id, schema.members.userId))
        .leftJoin(schema.memberProfiles, and(eq(schema.memberProfiles.organizationId, organizationId), eq(schema.memberProfiles.userId, schema.members.userId)))
        .where(
          and(
            eq(schema.members.organizationId, organizationId),
            or(
              ilike(schema.users.name, like(q)),
              ilike(schema.memberProfiles.title, like(q)),
              ilike(schema.memberProfiles.department, like(q)),
              // Email only when the person shows it (Settings → Profile → who can see it), or to admins / themselves
              and(
                ilike(schema.users.email, like(q)),
                ["owner", "admin"].includes(v.role)
                  ? undefined
                  : sql`(coalesce(${schema.memberProfiles.emailVisibility}, 'everyone') = 'everyone' or ${schema.users.id} = ${me})`,
              ),
            ),
            guest
              ? sql`(${schema.users.id} = ${me} or exists (select 1 from conversation_members a join conversation_members b on a.conversation_id = b.conversation_id
                    where a.user_id = ${me} and b.user_id = ${schema.users.id} and a.organization_id = ${organizationId}))`
              : undefined,
          ),
        )
        .limit(20)
    : [];

  const channels = q
    ? await tx.execute<{ id: string; kind: string; name: string; topic: string | null; members: number; is_member: boolean }>(sql`
        select c.id, c.kind, c.name, c.topic,
          (select count(*)::int from conversation_members x where x.conversation_id = c.id) as members,
          exists (select 1 from conversation_members x where x.conversation_id = c.id and x.user_id = ${me}) as is_member
        from conversations c
        where c.organization_id = ${organizationId} and c.archived_at is null and c.kind in ('channel', 'private')
          and (c.name ilike ${like(q)} or c.topic ilike ${like(q)} or c.description ilike ${like(q)})
          and (${guest ? sql`false` : sql`c.kind = 'channel'`} or exists (select 1 from conversation_members x where x.conversation_id = c.id and x.user_id = ${me}))
        order by c.name limit 20`)
    : [];

  const tasks = q && types.includes("tasks") ? await listTasks(tx, organizationId, v, { q, includeDone: true, limit: 30 }) : [];

  let leads: { id: string; number: number; name: string | null; partType: string | null; vehicle: string | null; state: string | null; status: string; receivedAt: Date; assignedTo: string | null }[] = [];
  if (q && types.includes("leads")) {
    const n = Number(q.replace(/^LD-/i, ""));
    const scope = await leadScopeOf(tx, organizationId, me);
    const rows = await tx
      .select({ id: schema.leads.id, number: schema.leads.number, name: schema.leads.name, partType: schema.leads.partType, vehicle: schema.leads.vehicle, state: schema.leads.state, status: schema.leads.status, receivedAt: schema.leads.receivedAt, assignedTo: schema.leads.assignedTo, firstReplyAt: schema.leads.firstReplyAt, callBy: schema.leads.callBy })
      .from(schema.leads)
      .where(
        and(
          eq(schema.leads.organizationId, organizationId),
          isNull(schema.leads.deletedAt),
          leadScopeWhere(scope),
          or(
            ilike(schema.leads.name, like(q)),
            ilike(schema.leads.phone, like(q)),
            ilike(schema.leads.email, like(q)),
            ilike(schema.leads.vehicle, like(q)),
            ilike(schema.leads.ref, like(q)),
            Number.isInteger(n) && n > 0 ? eq(schema.leads.number, n) : undefined,
          ),
        ),
      )
      .orderBy(sql`${schema.leads.receivedAt} desc`)
      .limit(30);
    leads = maskLeadNames(scope, rows);
  }

  return {
    types,
    messages,
    files,
    people: people.map((p) => ({ ...p, name: p.name || p.email })),
    channels: [...channels].map((c) => ({ ...c, members: Number(c.members) })),
    tasks,
    leads: leads.map((l) => ({ ...l, label: leadLabel(l), summary: leadSummary(l), url: leadUrl(l) })),
  };
}
export type SearchResults = Awaited<ReturnType<typeof searchEverything>>;

// ---------- Manager dashboard ----------

/**
 * Whose numbers a person may see. Owners/admins: everyone except guests. Managers: their direct reports — people
 * who are members (not managers) of a team they manage. Anyone else: nobody.
 */
export async function dashboardScope(tx: Tx, organizationId: string, userId: string, role: string): Promise<{ mode: "everyone" | "reports" | "none"; userIds: string[] }> {
  if (role === "owner" || role === "admin") {
    const rows = await tx.select({ u: schema.members.userId }).from(schema.members).where(and(eq(schema.members.organizationId, organizationId), sql`${schema.members.role} <> 'guest'`));
    return { mode: "everyone", userIds: rows.map((r) => r.u) };
  }
  if (role === "guest") return { mode: "none", userIds: [] };
  if (role !== "manager") {
    // A member given "See the manager dashboards" (Settings → Roles, 2026-12-09): the people in their own teams.
    // Callers check the permission first.
    const mates = await tx.execute<{ user_id: string }>(sql`
      select distinct tm.user_id from team_members tm
      join members mem on mem.user_id = tm.user_id and mem.organization_id = ${organizationId} and mem.role <> 'guest'
      where tm.organization_id = ${organizationId} and tm.user_id <> ${userId}
        and tm.team_id in (select t.team_id from team_members t where t.organization_id = ${organizationId} and t.user_id = ${userId})`);
    return { mode: "reports", userIds: [...mates].map((r) => r.user_id) };
  }
  const rows = await tx.execute<{ user_id: string }>(sql`
    select distinct tm.user_id from team_members tm
    join members mem on mem.user_id = tm.user_id and mem.organization_id = ${organizationId} and mem.role <> 'guest'
    where tm.organization_id = ${organizationId} and tm.role = 'member' and tm.user_id <> ${userId}
      and tm.team_id in (select t.team_id from team_members t where t.organization_id = ${organizationId} and t.user_id = ${userId} and t.role = 'manager')`);
  return { mode: "reports", userIds: [...rows].map((r) => r.user_id) };
}

export interface PersonStats {
  userId: string;
  name: string;
  email: string;
  role: string;
  title: string | null;
  teams: string[];
  open: number;
  overdue: number;
  inReview: number;
  doneWeek: number;
  leadsOpen: number;
  leadsReplied: number;
  leadsMissed: number;
  avgReplySecs: number | null;
}

/** Per-person numbers for the manager dashboard. `since` = start of this week in the viewer's time zone. */
export async function peopleStats(tx: Tx, organizationId: string, userIds: string[], opts: { since: Date; leadsOn: boolean }): Promise<PersonStats[]> {
  if (!userIds.length) return [];
  const since = sql`${opts.since.toISOString()}::timestamptz`;
  const rows = await tx.execute<{
    user_id: string; name: string; email: string; role: string; title: string | null; teams: string[] | null;
    open: number; overdue: number; in_review: number; done_week: number;
  }>(sql`
    select u.id as user_id, coalesce(nullif(u.name, ''), u.email) as name, u.email, mem.role, mp.title,
      (select array_agg(t.name order by t.name) from team_members tm join teams t on t.id = tm.team_id where tm.user_id = u.id and tm.organization_id = ${organizationId}) as teams,
      (select count(*)::int from task_assignees a join tasks t on t.id = a.task_id where a.user_id = u.id and t.organization_id = ${organizationId} and t.deleted_at is null and t.completed_at is null) as open,
      (select count(*)::int from task_assignees a join tasks t on t.id = a.task_id where a.user_id = u.id and t.organization_id = ${organizationId} and t.deleted_at is null and t.completed_at is null and t.due_at < now()) as overdue,
      (select count(*)::int from task_assignees a join tasks t on t.id = a.task_id where a.user_id = u.id and t.organization_id = ${organizationId} and t.deleted_at is null and t.status = 'in_review') as in_review,
      (select count(*)::int from task_assignees a join tasks t on t.id = a.task_id where a.user_id = u.id and t.organization_id = ${organizationId} and t.deleted_at is null and t.completed_at >= ${since}) as done_week
    from users u
    join members mem on mem.user_id = u.id and mem.organization_id = ${organizationId}
    left join member_profiles mp on mp.user_id = u.id and mp.organization_id = ${organizationId}
    where u.id in (${ids(userIds)})
    order by 2`);
  const leadRows = opts.leadsOn
    ? await tx.execute<{ user_id: string; open: number; replied: number; missed: number; avg_secs: string | null }>(sql`
        select l.assigned_to as user_id,
          count(*) filter (where l.status not in ('won', 'lost'))::int as open,
          count(*) filter (where l.first_reply_at >= ${since})::int as replied,
          count(*) filter (where l.missed_at >= ${since})::int as missed,
          avg(extract(epoch from (l.first_reply_at - l.received_at))) filter (where l.first_reply_at >= ${since} and l.timed) as avg_secs
        from leads l
        where l.organization_id = ${organizationId} and l.deleted_at is null and l.assigned_to in (${ids(userIds)})
        group by l.assigned_to`)
    : [];
  const leadBy = new Map([...leadRows].map((r) => [r.user_id, r]));
  return [...rows].map((r) => {
    const l = leadBy.get(r.user_id);
    return {
      userId: r.user_id, name: r.name, email: r.email, role: r.role, title: r.title, teams: r.teams ?? [],
      open: Number(r.open), overdue: Number(r.overdue), inReview: Number(r.in_review), doneWeek: Number(r.done_week),
      leadsOpen: Number(l?.open ?? 0), leadsReplied: Number(l?.replied ?? 0), leadsMissed: Number(l?.missed ?? 0),
      avgReplySecs: l?.avg_secs == null ? null : Math.round(Number(l.avg_secs)),
    };
  });
}

/**
 * Last time each person did something: signed-in session activity, a message or a task change in this org.
 * Runs outside withOrg (sessions aren't org data) — pass the main db and filter by org explicitly.
 */
export async function lastActive(db: Db, organizationId: string, userIds: string[]): Promise<Map<string, Date>> {
  if (!userIds.length) return new Map();
  const rows = await db.execute<{ user_id: string; at: string | null }>(sql`
    select u.id as user_id, greatest(
      (select max(s.updated_at) from sessions s where s.user_id = u.id),
      (select max(m.created_at) from messages m where m.author_id = u.id and m.organization_id = ${organizationId}),
      (select max(a.created_at) from task_activity a where a.actor_id = u.id and a.organization_id = ${organizationId})
    ) as at
    from users u where u.id in (${ids(userIds)})`);
  return new Map([...rows].filter((r) => r.at).map((r) => [r.user_id, new Date(r.at!)]));
}

// ---------- Activity feed ----------

export { listOrgEvents, type TeamAccess } from "./team-feed";
/** "leads" is only still answered for phone apps from before 2026-12-30: lead alerts live on the Leads page now. */
export const ACTIVITY_TYPES = { all: "All", team: "Team", mentions: "Mentions", tasks: "Tasks", leads: "Leads", reactions: "Reactions" } as const;
export type ActivityType = keyof typeof ACTIVITY_TYPES;

export function activityKindFilter(type: ActivityType): SQL | undefined {
  const k = schema.notifications.kind;
  switch (type) {
    case "mentions":
      return eq(k, "task.mention");
    case "tasks":
      return sql`${k} like 'task.%'`;
    case "leads":
      return sql`${k} like 'lead.%'`;
    case "reactions":
      return eq(k, "chat.reaction");
    default:
      return sql`${k} not like 'lead.%'`;
  }
}

/** Which Activity filters a person gets: no Tasks for guests, Team only with "See the manager dashboards". */
export function activityTypesFor(role: string, access: { tasksOn: boolean; team: boolean }): ActivityType[] {
  const guest = role === "guest";
  return (Object.keys(ACTIVITY_TYPES) as ActivityType[]).filter((t) => (t === "tasks" ? access.tasksOn && !guest : t === "team" ? access.team && !guest : t !== "leads"));
}

/** Reactions and other chat items from someone this person blocked stay out of Activity (tasks and leads still show). */
const activityNotBlocked = (userId: string) => sql`(${schema.notifications.kind} not like 'chat.%' or ${notBlockedBy(userId, sql`${schema.notifications.actorId}`)})`;

export async function listActivity(tx: Tx, organizationId: string, userId: string, f: { type: ActivityType; unreadOnly?: boolean; before?: Date; limit?: number; team?: TeamAccess }) {
  const n = schema.notifications;
  const limit = Math.min(f.limit ?? 60, 200);
  // What the team did: its own filter, and mixed into All. It has no unread state, so "Unread only" leaves it out.
  const team = f.team && !f.unreadOnly && (f.type === "team" || f.type === "all") ? await listTeamActivity(tx, organizationId, f.team, { before: f.before, limit: limit + 1 }) : [];
  const mine = f.type === "team" ? [] : await tx
    .select()
    .from(n)
    .where(and(eq(n.userId, userId), eq(n.organizationId, organizationId), notInArray(n.kind, [...MESSAGE_NOTIFICATION_KINDS]), activityNotBlocked(userId), activityKindFilter(f.type), f.unreadOnly ? isNull(n.readAt) : undefined, f.before ? lt(n.createdAt, f.before) : undefined))
    .orderBy(sql`${n.createdAt} desc`)
    .limit(limit + 1);
  // Told personally about the same thing ("Ravi completed a task")? Show that one, not the team line as well
  const told = mine.filter((m) => m.kind.startsWith("task.") && m.actorId);
  const extra = team.filter((t) => !told.some((m) => m.actorId === t.actorId && m.url === t.url && Math.abs(m.createdAt.getTime() - t.createdAt.getTime()) < 10_000));
  const rows = [...mine, ...extra.map((t) => ({ ...t, organizationId, userId, priority: "normal", readAt: t.createdAt }))].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const page = rows.slice(0, limit);
  // Who caused each item (avatar): stored on newer notifications; for chat ones, the author of the linked message
  const msgIds = page.filter((r) => !r.actorId).map((r) => r.url?.match(/^\/chat\/[0-9a-f-]{36}\?m=([0-9a-f-]{36})/i)?.[1]).filter((x): x is string => Boolean(x));
  const authors = msgIds.length ? await tx.select({ id: schema.messages.id, authorId: schema.messages.authorId }).from(schema.messages).where(inArray(schema.messages.id, [...new Set(msgIds)])) : [];
  const authorOf = new Map(authors.map((a) => [a.id, a.authorId]));
  const actorOf = (r: (typeof page)[number]) => r.actorId ?? authorOf.get(r.url?.match(/\?m=([0-9a-f-]{36})/i)?.[1] ?? "") ?? null;
  const nm = await namesOf(tx, page.map((r) => actorOf(r) ?? ""));
  return { rows: page.map((r) => ({ ...r, actorId: actorOf(r), actorName: nm.get(actorOf(r) ?? "") ?? null })), more: rows.length > limit || team.length > limit };
}

/** Unread count per Activity filter (no chat messages or lead alerts — those count on Chats and Leads). */
export async function activityUnread(tx: Tx, organizationId: string, userId: string): Promise<Record<ActivityType | "bell", number>> {
  const n = schema.notifications;
  const c = (type: ActivityType) => sql<number>`count(*) filter (where ${activityKindFilter(type) ?? sql`true`})`.mapWith(Number);
  const [r] = await tx
    .select({
      all: c("all"), team: sql<number>`0`.mapWith(Number), mentions: c("mentions"), tasks: c("tasks"), leads: sql<number>`0`.mapWith(Number), reactions: c("reactions"),
      bell: c("all"),
    })
    .from(n)
    .where(and(eq(n.userId, userId), eq(n.organizationId, organizationId), isNull(n.readAt), notInArray(n.kind, [...MESSAGE_NOTIFICATION_KINDS]), activityNotBlocked(userId)));
  return r!;
}

// ───────────── Activity preview (design board "Activity": right-hand card) ─────────────

export interface ActivityPreview {
  conversationId: string;
  title: string; // "#sales" / "Ravi Kumar" / "Group"
  kind: string;
  focusId: string | null;
  /** Where a reply from the Activity preview goes: the focus message's thread, or null = the conversation itself. */
  replyThreadId: string | null;
  messages: { id: string; authorId: string | null; authorName: string; body: string; at: Date; reactions: { emoji: string; n: number }[] }[];
}

/**
 * The conversation around the message an Activity item points to (`/chat/<id>?m=<msgId>`): two messages before it,
 * the message, and one after — or, for a thread root, the root and its latest replies. Null when the link isn't a
 * chat link or the person can't read the conversation.
 */
export async function activityPreview(tx: Tx, organizationId: string, userId: string, url: string | null): Promise<ActivityPreview | null> {
  const m = url?.match(/^\/chat\/([0-9a-f-]{36})(?:\?m=([0-9a-f-]{36}))?/i);
  if (!m) return null;
  const [, convId, msgId] = m as unknown as [string, string, string | undefined];
  const conv = await tx.query.conversations.findFirst({ where: and(eq(schema.conversations.id, convId), eq(schema.conversations.organizationId, organizationId)) });
  if (!conv) return null;
  const member = await tx.query.conversationMembers.findFirst({ where: and(eq(schema.conversationMembers.conversationId, convId), eq(schema.conversationMembers.userId, userId)) });
  if (!member && conv.kind !== "channel") return null;

  let rows: (typeof schema.messages.$inferSelect)[] = [];
  const focus = msgId ? await tx.query.messages.findFirst({ where: and(eq(schema.messages.id, msgId), eq(schema.messages.conversationId, convId)) }) : undefined;
  if (focus && !focus.threadRootId && focus.replyCount > 0) {
    // thread root: the root + its latest replies
    const replies = await tx.select().from(schema.messages).where(eq(schema.messages.threadRootId, focus.id)).orderBy(sql`${schema.messages.seq} desc`).limit(3);
    rows = [focus, ...replies.reverse()];
  } else if (focus) {
    const scope = focus.threadRootId ? eq(schema.messages.threadRootId, focus.threadRootId) : isNull(schema.messages.threadRootId);
    const before = await tx.select().from(schema.messages).where(and(eq(schema.messages.conversationId, convId), scope, lt(schema.messages.seq, focus.seq))).orderBy(sql`${schema.messages.seq} desc`).limit(2);
    const after = await tx.select().from(schema.messages).where(and(eq(schema.messages.conversationId, convId), scope, gt(schema.messages.seq, focus.seq))).orderBy(sql`${schema.messages.seq} asc`).limit(1);
    rows = [...before.reverse(), focus, ...after];
  } else {
    rows = (await tx.select().from(schema.messages).where(and(eq(schema.messages.conversationId, convId), isNull(schema.messages.threadRootId))).orderBy(sql`${schema.messages.seq} desc`).limit(4)).reverse();
  }
  const blocked = new Set(await blockedIdsOf(tx, organizationId, userId));
  rows = rows.filter((r) => !r.deletedAt && r.kind !== "system" && !blocked.has(r.authorId ?? ""));

  const ids = new Set<string>();
  for (const r of rows) {
    if (r.authorId) ids.add(r.authorId);
    for (const x of r.body.matchAll(MENTION_RE)) ids.add(x[1]!);
  }
  const people = ids.size ? await tx.select({ id: schema.users.id, name: schema.users.name, email: schema.users.email }).from(schema.users).where(inArray(schema.users.id, [...ids])) : [];
  const names = new Map(people.map((p) => [p.id, p.name || p.email]));
  const rx = rows.length
    ? await tx.select({ messageId: schema.reactions.messageId, emoji: schema.reactions.emoji, n: sql<number>`count(*)::int` }).from(schema.reactions).where(inArray(schema.reactions.messageId, rows.map((r) => r.id))).groupBy(schema.reactions.messageId, schema.reactions.emoji)
    : [];
  let title = conv.name ? `#${conv.name}` : "Conversation";
  if (conv.kind === "dm" || conv.kind === "group") {
    const others = (await tx.select({ u: schema.conversationMembers.userId }).from(schema.conversationMembers).where(eq(schema.conversationMembers.conversationId, convId))).map((r) => r.u).filter((u) => u !== userId);
    const on = others.length ? await tx.select({ id: schema.users.id, name: schema.users.name, email: schema.users.email }).from(schema.users).where(inArray(schema.users.id, others)) : [];
    title = conv.name || on.map((p) => p.name || p.email).join(", ") || "Direct message";
  }
  return {
    conversationId: convId,
    title,
    kind: conv.kind,
    focusId: focus?.id ?? null,
    replyThreadId: focus ? (focus.threadRootId ?? (focus.replyCount > 0 ? focus.id : null)) : null,
    messages: rows.map((r) => ({
      id: r.id,
      authorId: r.authorId,
      authorName: r.authorId ? names.get(r.authorId) ?? "Former member" : (r.data as { bot?: { name?: string } } | null)?.bot?.name ?? "JD Connect",
      body: plainText(r.body, names).replace(/\*\*([^*\n]+)\*\*/g, "$1").replace(/(^|\s)_([^_\n]+)_(?=\s|$)/g, "$1$2").replace(/~([^~\n]+)~/g, "$1").replace(/`([^`\n]+)`/g, "$1"),
      at: r.createdAt,
      reactions: rx.filter((x) => x.messageId === r.id).map((x) => ({ emoji: x.emoji, n: x.n })),
    })),
  };
}
