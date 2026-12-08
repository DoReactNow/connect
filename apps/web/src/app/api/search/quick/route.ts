import { getDb, isFeatureOn, withOrg } from "@connect/db";
import { permissionsOf } from "@connect/db/people";
import { plainText } from "@connect/db/chat";
import { searchEverything } from "@connect/db/home";
import { viewerFor } from "@connect/db/tasks";
import { apiAuth } from "@/lib/access";
import { orgDirectory } from "@/lib/chat";

export const dynamic = "force-dynamic";

/**
 * Live results for the ⌘K quick switcher (as you type): a few messages, tasks and leads. People and channels come
 * from the palette's own list. Same visibility rules as the full Search page (searchEverything).
 */
export async function GET(req: Request) {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 100);
  if (q.length < 2) return Response.json({ messages: [], tasks: [], leads: [] });
  const db = getDb();
  const [leadsFeature, tasksFeature, perms] = await Promise.all([isFeatureOn(db, a.orgId, "leads"), isFeatureOn(db, a.orgId, "tasks"), permissionsOf(db, a.orgId, a.s.user.id)]);
  // Settings → Roles: tasks only with "Use tasks", leads only with "Work on leads"
  const tasksOn = tasksFeature && perms.has("use_tasks");
  const leadsOn = leadsFeature && perms.has("use_leads");
  const out = await withOrg(a.orgId, async (tx) => {
    const v = await viewerFor(tx, a.orgId, a.s.user.id, a.role);
    const r = await searchEverything(tx, a.orgId, v, { q }, { leadsOn, tasksOn });
    const names = new Map((await orgDirectory(tx, a.orgId)).map((p) => [p.id, p.name]));
    return {
      messages: r.messages.slice(0, 4).map((m) => ({
        id: m.id,
        conversationId: m.conversationId,
        threadRootId: m.threadRootId,
        author: m.authorId ? (names.get(m.authorId) ?? "Someone") : "Bot",
        authorId: m.authorId,
        text: plainText(m.body, names).slice(0, 140),
      })),
      tasks: r.tasks.slice(0, 3).map((t) => ({ id: t.id, key: t.key, title: t.title, status: t.status })),
      leads: r.leads.slice(0, 3).map((l) => ({ id: l.id, label: l.label, summary: l.summary, url: l.url })),
    };
  });
  return Response.json(out);
}
