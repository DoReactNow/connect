/**
 * Activity → Team (Amit, 2026-12-30): what the people you manage did — finished tasks, comments, sales, new people —
 * instead of lead alerts, which already have the Leads page. Read straight from the task history, CRM sales and the
 * audit log, so nothing extra is stored and nothing here is ever "unread" or adds to the red number.
 */
import { and, eq, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import * as schema from "../schema/index";
import type { Db } from "../index";
import type { Tx } from "../leads/core";
import { leadLabel, leadUrl } from "../leads/core";
import { taskPrefix, taskUrl, visibleTasks, type Viewer } from "../tasks/core";
import { clipText, plainText } from "../chat/text";

/** What this person may see in the Team list. Undefined = no Team list. */
export interface TeamAccess {
  viewer: Viewer;
  tasksOn: boolean;
  leadsOn: boolean;
  /** From listOrgEvents(), loaded before withOrg(). */
  orgEvents: TeamRow[];
}
export interface TeamRow {
  id: string;
  kind: string; // team.done, team.comment, team.sale…
  title: string; // starts with the person's name: the phone app finds the avatar from it
  body: string | null;
  url: string | null;
  actorId: string | null;
  createdAt: Date;
}

/** Task history types worth a line; edits to dates, labels, checklists… stay in the task itself. */
const TASK_TYPES = ["created", "review_requested", "sent_back", "approved", "comment", "change_requested"];
/** Settings → Roles: owners and admins also see sales, new people, new channels, and leads deleted or downloaded. */
const AUDIT_ACTIONS = ["member.joined", "chat.channel_created", "leads.deleted", "leads.export"];

export async function listTeamActivity(tx: Tx, organizationId: string, a: TeamAccess, f: { before?: Date; limit: number }): Promise<TeamRow[]> {
  const me = a.viewer.userId;
  const admin = a.viewer.role === "owner" || a.viewer.role === "admin";
  const U = schema.users;
  const who = sql<string>`coalesce(nullif(${U.name}, ''), ${U.email})`;
  const out: TeamRow[] = [];

  if (a.tasksOn) {
    const A = schema.taskActivity;
    const T = schema.tasks;
    const C = schema.taskComments;
    const rows = await tx
      .select({ id: A.id, type: A.type, data: A.data, at: A.createdAt, actorId: A.actorId, who, number: T.number, title: T.title, comment: C.body, commentGone: C.deletedAt })
      .from(A)
      .innerJoin(T, eq(T.id, A.taskId))
      .innerJoin(U, eq(U.id, A.actorId))
      .leftJoin(C, sql`${A.type} = 'comment' and ${C.id}::text = ${A.data}->>'commentId'`)
      .where(and(eq(A.organizationId, organizationId), ne(A.actorId, me), isNull(T.deletedAt), visibleTasks(a.viewer), f.before ? lt(A.createdAt, f.before) : undefined,
        sql`not (${A.type} = 'created' and ${T.leadId} is not null)`, // follow-ups Connect adds for a lead: finishing one shows, adding one is lead noise
        or(inArray(A.type, TASK_TYPES), and(eq(A.type, "status"), sql`${A.data}->>'to' in ('done', 'blocked')`))))
      .orderBy(sql`${A.createdAt} desc`)
      .limit(f.limit);
    const prefix = rows.length ? await taskPrefix(tx, organizationId) : "";
    for (const r of rows) {
      const to = (r.data as { to?: string } | null)?.to;
      const reason = (r.data as { reason?: string } | null)?.reason;
      const [kind, did] =
        r.type === "created" ? ["team.created", "added a task"]
        : r.type === "review_requested" ? ["team.review", "sent a task for review"]
        : r.type === "sent_back" ? ["team.sent_back", "sent a task back"]
        : r.type === "approved" ? ["team.done", "approved a task"]
        : r.type === "comment" ? ["team.comment", "commented on a task"]
        : r.type === "change_requested" ? ["team.sent_back", "asked for a change on a task"]
        : to === "blocked" ? ["team.blocked", "marked a task blocked"]
        : ["team.done", "finished a task"];
      const extra = r.type === "comment" ? (r.comment && !r.commentGone ? plainText(r.comment, new Map()) : null) : (reason ?? null);
      out.push({ id: r.id, kind: kind!, title: `${r.who} ${did}`, body: extra ? `${r.title}: ${clipText(extra, 160)}` : r.title, url: taskUrl(prefix, r.number), actorId: r.actorId, createdAt: r.at });
    }
  }

  if (admin && a.leadsOn) {
    const S = schema.leadSales;
    const L = schema.leads;
    const rows = await tx
      .select({ id: S.id, amount: S.amount, at: S.soldAt, leadId: L.id, number: L.number, site: schema.leadSources.name, who: sql<string | null>`coalesce(nullif(${U.name}, ''), ${U.email})` })
      .from(S)
      .innerJoin(L, eq(L.id, S.leadId))
      .leftJoin(schema.leadSources, eq(schema.leadSources.id, L.sourceId))
      .leftJoin(U, eq(U.id, L.assignedTo))
      .where(and(eq(S.organizationId, organizationId), isNull(L.deletedAt), f.before ? lt(S.soldAt, f.before) : undefined))
      .orderBy(sql`${S.soldAt} desc`)
      .limit(f.limit);
    for (const r of rows) {
      const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(r.amount);
      out.push({ id: r.id, kind: "team.sale", title: `New sale · ${money}`, body: [r.site, leadLabel(r), r.who].filter(Boolean).join(" · "), url: leadUrl({ id: r.leadId }), actorId: null, createdAt: r.at });
    }
  }

  out.push(...a.orgEvents);
  return out.sort((x, y) => y.createdAt.getTime() - x.createdAt.getTime()).slice(0, f.limit);
}

/**
 * New people, new channels, and leads deleted or downloaded, for owners and admins. The audit log is closed to the
 * tenant role withOrg() uses, so this runs on the main db, before withOrg, and filters by organisation itself.
 */
export async function listOrgEvents(db: Db, organizationId: string, a: Pick<TeamAccess, "viewer" | "leadsOn">, f: { before?: Date } = {}): Promise<TeamRow[]> {
  if (a.viewer.role !== "owner" && a.viewer.role !== "admin") return [];
  const U = schema.users;
  const who = sql<string>`coalesce(nullif(${U.name}, ''), ${U.email})`;
  const G = schema.auditLog;
  const rows = await db
    .select({ id: G.id, action: G.action, data: G.data, targetId: G.targetId, at: G.createdAt, actorId: G.actorUserId, who })
    .from(G)
    .innerJoin(U, eq(U.id, G.actorUserId))
    .where(and(eq(G.organizationId, organizationId), ne(G.actorUserId, a.viewer.userId), inArray(G.action, a.leadsOn ? AUDIT_ACTIONS : AUDIT_ACTIONS.filter((x) => !x.startsWith("leads."))), sql`(${G.action} <> 'chat.channel_created' or ${G.data}->>'kind' = 'channel')`, f.before ? lt(G.createdAt, f.before) : undefined))
    .orderBy(sql`${G.createdAt} desc`)
    .limit(201);
  const out: TeamRow[] = [];
  for (const r of rows) {
    const d = (r.data ?? {}) as { name?: string; lead?: string; rows?: number };
    const [kind, did, body, url] =
      r.action === "member.joined" ? ["team.joined", "joined", null, null]
      : r.action === "chat.channel_created" ? ["team.channel", "created a channel", d.name ? `#${d.name}` : null, r.targetId ? `/chat/${r.targetId}` : null]
      : r.action === "leads.deleted" ? ["team.lead_deleted", "deleted a lead", d.lead ?? null, null]
      : ["team.lead_export", "downloaded the leads", d.rows == null ? null : `${d.rows} ${d.rows === 1 ? "lead" : "leads"}`, null];
    out.push({ id: r.id, kind: kind!, title: `${r.who} ${did}`, body: body ?? null, url: url ?? null, actorId: r.actorId, createdAt: r.at });
  }
  return out;
}
