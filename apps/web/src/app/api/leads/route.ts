import { and, asc, eq } from "drizzle-orm";
import { schema, withOrg } from "@connect/db";
import { getLeadSettings, isOnShift } from "@connect/db/leads";
import { filtersFrom, leadCounts, listLeads, VIEWS, type LeadView } from "@/lib/leads";
import { apiLeads } from "@/lib/mobile";

export const dynamic = "force-dynamic";

/**
 * Lead list for the phone app — same views, visibility, search and filters as the Leads inbox (D06).
 * Also my On shift / Away switch and the sites, for the phone's header and filter (Amit 2026-12-09: parity).
 */
export async function GET(req: Request) {
  const a = await apiLeads();
  if (a instanceof Response) return a;
  const p = new URL(req.url).searchParams;
  const allowed: readonly LeadView[] = a.scope.unassigned ? VIEWS : VIEWS.filter((v) => v !== "unassigned");
  const view = (allowed.includes(p.get("view") as LeadView) ? p.get("view") : "open") as LeadView;
  const data = await withOrg(a.orgId, async (tx) => {
    const settings = await getLeadSettings(tx, a.orgId);
    const mine = await tx.query.memberStatus.findFirst({ where: and(eq(schema.memberStatus.organizationId, a.orgId), eq(schema.memberStatus.userId, a.s.user.id)) });
    const sources = await tx
      .select({ id: schema.leadSources.id, name: schema.leadSources.name, short: schema.leadSources.short })
      .from(schema.leadSources)
      .where(eq(schema.leadSources.organizationId, a.orgId))
      .orderBy(asc(schema.leadSources.name));
    return {
      counts: await leadCounts(tx, a.s.user.id, a.scope),
      leads: await listLeads(tx, { view, userId: a.s.user.id, scope: a.scope, filters: filtersFrom(Object.fromEntries(p)) }),
      shift: { on: isOnShift(settings), start: settings.shiftStart, end: settings.shiftEnd },
      myStatus: mine?.status === "away" ? "away" : "available",
      sources,
    };
  });
  return Response.json({ ...data, view, canManage: a.canManage, seesOthers: a.scope.level !== "own", seesUnassigned: a.scope.unassigned });
}
