import { withOrg } from "@connect/db";
import { assignableMembers, getLeadDetail } from "@/lib/leads";
import { apiLeads } from "@/lib/mobile";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const a = await apiLeads();
  if (a instanceof Response) return a;
  const { id } = await ctx.params;
  const data = await withOrg(a.orgId, async (tx) => {
    const d = await getLeadDetail(tx, id, a.onlyUserId);
    return d && { ...d, members: a.canManage ? await assignableMembers(tx, a.orgId) : [] };
  });
  if (!data) return Response.json({ error: "Lead not found" }, { status: 404 });
  const { lead, source, events, related, members } = data;
  return Response.json({
    lead: { ...lead, rawPayload: undefined },
    source: { id: source.id, name: source.name, short: source.short },
    events,
    related,
    members,
    canEdit: a.canManage || lead.assignedTo === a.s.user.id,
    canManage: a.canManage,
  });
}
