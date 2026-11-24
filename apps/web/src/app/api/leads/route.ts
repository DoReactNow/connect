import { withOrg } from "@connect/db";
import { leadCounts, listLeads, VIEWS, type LeadView } from "@/lib/leads";
import { apiLeads } from "@/lib/mobile";

export const dynamic = "force-dynamic";

/** Lead list for the phone app — same views and visibility as the Leads inbox (D06). */
export async function GET(req: Request) {
  const a = await apiLeads();
  if (a instanceof Response) return a;
  const p = new URL(req.url).searchParams;
  const allowed: readonly LeadView[] = a.canManage ? VIEWS : VIEWS.filter((v) => v !== "unassigned");
  const view = (allowed.includes(p.get("view") as LeadView) ? p.get("view") : "open") as LeadView;
  const data = await withOrg(a.orgId, async (tx) => ({
    counts: await leadCounts(tx, a.s.user.id, a.onlyUserId),
    leads: await listLeads(tx, { view, userId: a.s.user.id, onlyUserId: a.onlyUserId, q: p.get("q") ?? undefined }),
  }));
  return Response.json({ ...data, view, canManage: a.canManage });
}
