import { getDb, isFeatureOn, withOrg } from "@connect/db";
import { permissionsOf } from "@connect/db/people";
import { listMyConversations, plainText } from "@connect/db/chat";
import { dayBounds, searchEverything } from "@connect/db/home";
import { viewerFor } from "@connect/db/tasks";
import { apiAuth } from "@/lib/access";
import { orgDirectory } from "@/lib/chat";
import { userTimezone } from "@/lib/tasks";

export const dynamic = "force-dynamic";

/**
 * Phone search across everything (phone parity C3, 2026-12-09): messages, files, people, channels, tasks and leads —
 * the same search and visibility rules as the website's Search page. Query: q, from (user id), in (conversation
 * id), date (today | 7d | 30d), has=file, mentions=me.
 */
export async function GET(req: Request) {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const sp = new URL(req.url).searchParams;
  const q = (sp.get("q") ?? "").trim().slice(0, 200);
  const db = getDb();
  const [leadsFeature, tasksFeature, perms] = await Promise.all([isFeatureOn(db, a.orgId, "leads"), isFeatureOn(db, a.orgId, "tasks"), permissionsOf(db, a.orgId, a.s.user.id)]);
  // Settings → Roles: tasks only with "Use tasks", leads only with "Work on leads"
  const tasksOn = tasksFeature && perms.has("use_tasks");
  const leadsOn = leadsFeature && perms.has("use_leads");
  const out = await withOrg(a.orgId, async (tx) => {
    const v = await viewerFor(tx, a.orgId, a.s.user.id, a.role);
    const tz = await userTimezone(tx, a.s.user.id);
    const { start } = dayBounds(tz);
    const date = sp.get("date");
    const after = date === "today" ? start : date === "7d" ? new Date(start.getTime() - 6 * 86400000) : date === "30d" ? new Date(start.getTime() - 29 * 86400000) : undefined;
    const convs = await listMyConversations(tx, a.orgId, a.s.user.id);
    const inId = sp.get("in");
    const people = await orgDirectory(tx, a.orgId, a.s.user.id, a.role);
    const res = await searchEverything(
      tx,
      a.orgId,
      v,
      { q, from: sp.get("from") || undefined, in: inId && convs.some((c) => c.id === inId) ? inId : undefined, after, hasFile: sp.get("has") === "file", mentionsMe: sp.get("mentions") === "me" },
      { leadsOn, tasksOn },
    );
    const names = new Map(people.map((p) => [p.id, p.name]));
    // People results: the directory already blanks emails people chose to hide and has their photos
    const dir = new Map(people.map((p) => [p.id, p]));
    return {
      types: res.types,
      messages: res.messages.map((m) => ({ ...m, text: plainText(m.body, names).slice(0, 300) })),
      // Files: no internal storage path or organisation id (opening goes through the file link)
      files: res.files.map(({ storageKey: _k, organizationId: _o, ...f }) => f),
      people: res.people.map((p) => ({ ...p, email: dir.get(p.id)?.email ?? "", image: dir.get(p.id)?.image ?? null })),
      channels: res.channels,
      tasks: res.tasks,
      leads: res.leads,
    };
  });
  return Response.json(out);
}
