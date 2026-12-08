import { getDb, isFeatureOn, withOrg } from "@connect/db";
import { getLeadSettings, leadScopeOf } from "@connect/db/leads";
import { apiAuth } from "@/lib/access";
import { filterOptions, filtersFrom } from "@/lib/leads";
import { leadStats, RANGES, type Range } from "@/lib/lead-stats";

export const dynamic = "force-dynamic";

/**
 * Leads dashboard on the phone (phone parity C4, 2026-12-09): the same numbers as /leads/dashboard. Only for people
 * who see more than their own leads; the numbers cover only the leads they can see. Query: range (shift | week |
 * month) and the website's lead filters (source, team, loc, agent, st, from, to).
 */
export async function GET(req: Request) {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const db = getDb();
  if (a.role === "guest" || !(await isFeatureOn(db, a.orgId, "leads"))) return Response.json({ error: "Leads aren't switched on" }, { status: 403 });
  const scope = await leadScopeOf(db, a.orgId, a.s.user.id);
  if (scope.level === "none" || scope.level === "own") return Response.json({ error: "The leads dashboard is for people who see more than their own leads" }, { status: 403 });
  const sp = Object.fromEntries(new URL(req.url).searchParams) as Record<string, string | undefined>;
  const range = (sp.range && sp.range in RANGES ? sp.range : "shift") as Range;
  const filters = { ...filtersFrom(sp), q: undefined, status: undefined };
  const data = await withOrg(a.orgId, async (tx) => {
    const settings = await getLeadSettings(tx, a.orgId);
    return { stats: await leadStats(tx, range, settings, scope, filters), limit: settings.replyLimitMinutes, options: await filterOptions(tx, a.orgId, scope) };
  });
  // Sources: only what the phone shows. The full rows hold each site's signing secret and sync address — never send those.
  const sources = data.stats.sources.map((x) => ({ id: x.id, name: x.name, short: x.short, lastReceivedAt: x.lastReceivedAt, syncEnabled: x.syncEnabled, lastSyncOkAt: x.lastSyncOkAt, lastSyncErrorAt: x.lastSyncErrorAt }));
  return Response.json({ range, ranges: Object.entries(RANGES).map(([id, label]) => ({ id, label })), ...data, stats: { ...data.stats, sources } });
}
