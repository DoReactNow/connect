import { withOrg } from "@connect/db";
import { filtersFrom, leadCounts, listLeads, VIEWS, type LeadView } from "@/lib/leads";
import { apiLeads } from "@/lib/mobile";

export const dynamic = "force-dynamic";

/** Lead list for the phone app — same views and visibility as the Leads inbox (D06). */
export async function GET(req: Request) {
  const a = await apiLeads();
  if (a instanceof Response) return a;
  const p = new URL(req.url).searchParams;
  const allowed: readonly LeadView[] = a.scope.unassigned ? VIEWS : VIEWS.filter((v) => v !== "unassigned");
  const view = (allowed.includes(p.get("view") as LeadView) ? p.get("view") : "open") as LeadView;
  const data = await withOrg(a.orgId, async (tx) => ({
    counts: await leadCounts(tx, a.s.user.id, a.scope),
    leads: await listLeads(tx, { view, userId: a.s.user.id, scope: a.scope, filters: filtersFrom(Object.fromEntries(p)) }),
  }));
  return Response.json({ ...data, view, canManage: a.canManage, seesOthers: a.scope.level !== "own", seesUnassigned: a.scope.unassigned });
}
