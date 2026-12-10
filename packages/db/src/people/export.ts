/**
 * Full workspace export (Round 2, decision R2-7). Settings → Export → "Export everything".
 *
 * The web app records a job (export_jobs); the worker (apps/worker/src/export.ts) calls collectExport(), which
 * hands it one file at a time (as text chunks), zips them and stores the ZIP in file storage. The requester gets a
 * notification + email with a download link that works for 7 days.
 *
 * What's in it: one JSON per channel / private channel / DM / group (members + every message, with a list of its
 * files and their download links), tasks.csv, leads.csv (only if Leads is on), members.csv, files.csv, README.txt.
 * Private channels, DMs and groups: an owner's export has all of them; an admin's (or a custom role with "Export all
 * data") only those they're in — other people's private conversations stay private. leads.csv follows the requester's
 * Lead access (which leads, masked contact details).
 */
import { and, asc, desc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { audit, isFeatureOn, schema, withOrg, type Db } from "../index";
import { PeopleError } from "./core";
import { can } from "./permissions";
import { leadScopeOf, leadScopeWhere, maskLead } from "../leads/access";

export const EXPORT_LINK_DAYS = 7;
export const EXPORT_QUEUE = "exports"; // BullMQ queue (worker: apps/worker/src/export.ts)
export type ExportJob = typeof schema.exportJobs.$inferSelect;
export type ExportCounts = { channels: number; dms: number; messages: number; files: number; tasks: number; leads: number; members: number };

/** Start an export. One at a time per organisation. */
export async function requestExport(db: Db, orgId: string, actor: { userId: string; role: string; ip?: string | null }) {
  if (!(await can(db, orgId, actor.userId, "export_data"))) throw new PeopleError("Only owners and admins can export the workspace", 403);
  const job = await withOrg(orgId, async (tx) => {
    const busy = await tx
      .select({ id: schema.exportJobs.id })
      .from(schema.exportJobs)
      .where(and(eq(schema.exportJobs.organizationId, orgId), inArray(schema.exportJobs.status, ["queued", "running"]), gt(schema.exportJobs.createdAt, new Date(Date.now() - 6 * 3600_000))))
      .limit(1);
    if (busy.length) throw new PeopleError("An export is already being prepared — you’ll get a notification when it’s ready", 409);
    const [row] = await tx.insert(schema.exportJobs).values({ organizationId: orgId, requestedBy: actor.userId, allDms: actor.role === "owner" }).returning();
    return row!;
  });
  await audit(db, { organizationId: orgId, actorUserId: actor.userId, action: "export.requested", targetType: "export", targetId: job.id, ipAddress: actor.ip ?? null, data: { allDms: job.allDms } });
  return job;
}

export async function listExports(orgId: string, limit = 20) {
  return withOrg(orgId, (tx) =>
    tx
      .select({ job: schema.exportJobs, by: schema.users.name, byEmail: schema.users.email })
      .from(schema.exportJobs)
      .leftJoin(schema.users, eq(schema.users.id, schema.exportJobs.requestedBy))
      .where(eq(schema.exportJobs.organizationId, orgId))
      .orderBy(desc(schema.exportJobs.createdAt))
      .limit(limit),
  );
}

export async function getExport(orgId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return withOrg(orgId, async (tx) => (await tx.select().from(schema.exportJobs).where(and(eq(schema.exportJobs.id, id), eq(schema.exportJobs.organizationId, orgId))))[0] ?? null);
}

/** "done" but past its 7 days counts as expired. */
export function exportStatus(j: Pick<ExportJob, "status" | "expiresAt">, now = new Date()) {
  if (j.status === "done" && j.expiresAt && j.expiresAt.getTime() <= now.getTime()) return "expired";
  return j.status as "queued" | "running" | "done" | "failed" | "expired";
}

export const exportFileKey = (orgId: string, jobId: string) => `exports/${orgId.replace(/[^a-z0-9_-]/gi, "")}/${jobId}.zip`;

const csvCell = (v: unknown) => {
  const s = v == null ? "" : v instanceof Date ? v.toISOString() : String(v);
  return /[",\r\n]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) ? "'" : "") + s.replace(/"/g, '""')}"` : s; // ' stops spreadsheet formulas
};
const csvRow = (cells: unknown[]) => cells.map(csvCell).join(",") + "\r\n";
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "conversation";

type Emit = (path: string, chunks: AsyncIterable<string>) => Promise<void>;

/**
 * Write every file of the export through `emit`. Big conversations are read 2,000 messages at a time, so memory
 * stays small. `appUrl` is used for the file download links.
 */
export async function collectExport(db: Db, job: ExportJob, appUrl: string, emit: Emit): Promise<ExportCounts> {
  const orgId = job.organizationId;
  const counts: ExportCounts = { channels: 0, dms: 0, messages: 0, files: 0, tasks: 0, leads: 0, members: 0 };
  const org = await db.query.organizations.findFirst({ where: eq(schema.organizations.id, orgId) });
  const people = await db
    .select({ id: schema.users.id, name: schema.users.name, email: schema.users.email, role: schema.members.role, external: schema.members.external, joinedAt: schema.members.createdAt, deactivatedAt: schema.members.deactivatedAt })
    .from(schema.members)
    .innerJoin(schema.users, eq(schema.users.id, schema.members.userId))
    .where(eq(schema.members.organizationId, orgId))
    .orderBy(asc(schema.users.name));
  const nameOf = new Map(people.map((p) => [p.id, p.name || p.email]));
  const me = job.requestedBy ?? "";

  // ---- conversations
  const convs = await withOrg(orgId, (tx) =>
    tx
      .select()
      .from(schema.conversations)
      .where(
        and(
          eq(schema.conversations.organizationId, orgId),
          // Owners get everything; others get public channels plus the private channels / DMs / groups they're in
          job.allDms ? undefined : sql`(${schema.conversations.kind} = 'channel' or exists (select 1 from conversation_members x where x.conversation_id = ${schema.conversations.id} and x.user_id = ${me}))`,
        ),
      )
      .orderBy(asc(schema.conversations.createdAt)),
  );
  const fileRows: string[] = [csvRow(["file_id", "name", "type", "bytes", "conversation", "uploaded_by", "uploaded_at", "download_link"])];
  const used = new Set<string>();
  for (const c of convs) {
    const isDm = c.kind === "dm" || c.kind === "group";
    if (isDm) counts.dms++;
    else counts.channels++;
    const members = await withOrg(orgId, (tx) => tx.select({ userId: schema.conversationMembers.userId }).from(schema.conversationMembers).where(eq(schema.conversationMembers.conversationId, c.id)));
    const label = c.name ?? (isDm ? members.map((m) => nameOf.get(m.userId) ?? "someone").join(", ") : "conversation");
    let base = `${isDm ? "direct-messages" : "channels"}/${slug(label)}`;
    if (used.has(base)) base += `-${c.id.slice(0, 8)}`;
    used.add(base);
    const convName = isDm ? label : `#${c.name}`;
    await emit(
      `${base}.json`,
      (async function* () {
        yield JSON.stringify({ id: c.id, kind: c.kind, name: c.name, topic: c.topic, description: c.description, createdAt: c.createdAt, archivedAt: c.archivedAt, members: members.map((m) => ({ id: m.userId, name: nameOf.get(m.userId) ?? null })) }, null, 1).replace(/\n?}$/, ',\n "messages": [\n');
        let after = 0;
        let first = true;
        for (;;) {
          const batch = await withOrg(orgId, (tx) =>
            tx.select().from(schema.messages).where(and(eq(schema.messages.conversationId, c.id), gt(schema.messages.seq, after))).orderBy(asc(schema.messages.seq)).limit(2000),
          );
          if (!batch.length) break;
          after = batch[batch.length - 1]!.seq;
          const files = await withOrg(orgId, (tx) =>
            tx.select().from(schema.attachments).where(inArray(schema.attachments.messageId, batch.map((m) => m.id))),
          );
          const byMsg = new Map<string, typeof files>();
          for (const f of files) byMsg.set(f.messageId!, [...(byMsg.get(f.messageId!) ?? []), f]);
          let out = "";
          for (const m of batch) {
            counts.messages++;
            const fs = (byMsg.get(m.id) ?? []).map((f) => {
              counts.files++;
              const link = `${appUrl}/api/chat/files/${f.id}?download=1`;
              fileRows.push(csvRow([f.id, f.name, f.mime, f.size, convName, nameOf.get(f.uploaderId ?? "") ?? "", f.createdAt, link]));
              return { id: f.id, name: f.name, type: f.mime, bytes: f.size, link };
            });
            const bot = (m.data as { bot?: { name?: string } } | null)?.bot?.name;
            out +=
              (first ? "  " : ",\n  ") +
              JSON.stringify({
                id: m.id,
                seq: m.seq,
                kind: m.kind,
                author: m.authorId ? { id: m.authorId, name: nameOf.get(m.authorId) ?? null } : bot ? { bot } : null,
                text: m.deletedAt ? null : m.body,
                deleted: Boolean(m.deletedAt),
                threadRootId: m.threadRootId,
                createdAt: m.createdAt,
                editedAt: m.editedAt,
                ...(fs.length ? { files: fs } : {}),
              });
            first = false;
          }
          yield out;
          if (batch.length < 2000) break;
        }
        yield "\n ]\n}\n";
      })(),
    );
  }
  await emit("files.csv", (async function* () { yield fileRows.join(""); })());

  // ---- tasks
  const prefix = (await withOrg(orgId, (tx) => tx.query.orgSettings.findFirst({ where: eq(schema.orgSettings.organizationId, orgId) })))?.taskPrefix ?? "T";
  await emit(
    "tasks.csv",
    (async function* () {
      yield csvRow(["key", "title", "status", "priority", "project", "assignees", "creator", "due_at", "completed_at", "created_at", "labels", "description"]);
      let after = 0;
      for (;;) {
        const rows = await withOrg(orgId, (tx) =>
          tx
            .select({
              t: schema.tasks,
              project: schema.projects.name,
              assignees: sql<string[]>`coalesce((select array_agg(a.user_id) from task_assignees a where a.task_id = ${schema.tasks.id}), '{}')`,
            })
            .from(schema.tasks)
            .leftJoin(schema.projects, eq(schema.projects.id, schema.tasks.projectId))
            .where(and(eq(schema.tasks.organizationId, orgId), isNull(schema.tasks.deletedAt), gt(schema.tasks.number, after)))
            .orderBy(asc(schema.tasks.number))
            .limit(2000),
        );
        if (!rows.length) break;
        after = rows[rows.length - 1]!.t.number;
        let out = "";
        for (const { t, project, assignees } of rows) {
          counts.tasks++;
          out += csvRow([`${prefix}-${t.number}`, t.title, t.status, t.priority, project ?? "", assignees.map((a) => nameOf.get(a) ?? a).join("; "), nameOf.get(t.creatorId ?? "") ?? "", t.dueAt, t.completedAt, t.createdAt, t.labels.join("; "), t.description ?? ""]);
        }
        yield out;
        if (rows.length < 2000) break;
      }
    })(),
  );

  // ---- leads (only when the module is on)
  if (await isFeatureOn(db, orgId, "leads")) {
    // Same Lead access as the Leads page and its CSV export: only the leads they may see, contact details masked if set
    const scope = await leadScopeOf(db, orgId, me);
    await emit(
      "leads.csv",
      (async function* () {
        yield csvRow(["number", "received_at", "source", "kind", "status", "name", "phone", "email", "part", "vehicle", "vin", "zip", "city", "state", "assigned_to", "first_reply_at", "message"]);
        let offset = 0;
        for (;;) {
          const rows = await withOrg(orgId, (tx) =>
            tx
              .select({ l: schema.leads, source: schema.leadSources.name })
              .from(schema.leads)
              .leftJoin(schema.leadSources, eq(schema.leadSources.id, schema.leads.sourceId))
              .where(and(eq(schema.leads.organizationId, orgId), isNull(schema.leads.deletedAt), eq(schema.leads.test, false), leadScopeWhere(scope)))
              .orderBy(asc(schema.leads.receivedAt), asc(schema.leads.id))
              .limit(2000)
              .offset(offset),
          );
          if (!rows.length) break;
          offset += rows.length;
          let out = "";
          for (const { l, source } of rows) {
            counts.leads++;
            const c = maskLead(scope, { assignedTo: l.assignedTo, phone: l.phone, email: l.email });
            out += csvRow([l.number, l.receivedAt, source ?? "", l.kind, l.status, l.name, c.phone, c.email, l.partType, l.vehicle, l.vin, l.zip, l.city, l.state, nameOf.get(l.assignedTo ?? "") ?? "", l.firstReplyAt, l.message]);
          }
          yield out;
          if (rows.length < 2000) break;
        }
      })(),
    );
  }

  // ---- members
  counts.members = people.length;
  await emit(
    "members.csv",
    (async function* () {
      yield csvRow(["name", "email", "role", "external", "joined_at", "deactivated_at"]);
      yield people.map((p) => csvRow([p.name, p.email, p.role, p.external ? "yes" : "no", p.joinedAt, p.deactivatedAt])).join("");
    })(),
  );

  await emit(
    "README.txt",
    (async function* () {
      yield [
        `JD Connect export — ${org?.name ?? orgId}`,
        `Made ${new Date().toISOString()} for ${nameOf.get(me) ?? "an admin"}.`,
        "",
        "channels/          one JSON file per channel (members + every message)",
        "direct-messages/   direct messages and groups" + (job.allDms ? " (all of them — owner export)" : " (only the ones the person who asked was in)"),
        "files.csv          every file shared in those conversations, with a download link (sign in to JD Connect to use it;",
        "                   a link works for people who can see that conversation)",
        "tasks.csv          every task",
        ...(counts.leads || (await isFeatureOn(db, orgId, "leads")) ? ["leads.csv          every lead (test leads left out)"] : []),
        "members.csv        everyone in the organisation",
        "",
        `Totals: ${counts.channels} channels, ${counts.dms} direct conversations, ${counts.messages} messages, ${counts.files} files, ${counts.tasks} tasks, ${counts.leads} leads, ${counts.members} people.`,
        "Times are UTC (ISO 8601). Message text keeps mentions as <@userId>; members.csv and the members lists map ids to names.",
        "",
      ].join("\r\n");
    })(),
  );
  return counts;
}

/** Worker: mark running / done / failed. */
export async function markExport(db: Db, job: ExportJob, patch: Partial<Pick<ExportJob, "status" | "fileKey" | "sizeBytes" | "counts" | "error" | "finishedAt" | "expiresAt">>) {
  await withOrg(job.organizationId, (tx) => tx.update(schema.exportJobs).set(patch).where(eq(schema.exportJobs.id, job.id)));
  void db;
}

/** The finished export's notification for the person who asked (returns the notification id). */
export async function notifyExportReady(db: Db, job: ExportJob, ok: boolean) {
  if (!job.requestedBy) return null;
  const [n] = await withOrg(job.organizationId, (tx) =>
    tx
      .insert(schema.notifications)
      .values({
        organizationId: job.organizationId,
        userId: job.requestedBy!,
        kind: "system.export",
        title: ok ? "Your workspace export is ready" : "Your workspace export failed",
        body: ok ? `Download it within ${EXPORT_LINK_DAYS} days from Settings → Export.` : "Try again from Settings → Export. If it fails again, contact support.",
        url: "/settings/export",
      })
      .returning({ id: schema.notifications.id }),
  );
  void db;
  return n?.id ?? null;
}
