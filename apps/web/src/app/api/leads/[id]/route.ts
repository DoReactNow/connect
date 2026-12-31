import { and, eq } from "drizzle-orm";
import { schema, withOrg } from "@connect/db";
import { markLeadRead, unreadText } from "@connect/db/leads";
import { assignableMembers, getLeadDetail } from "@/lib/leads";
import { apiLeads } from "@/lib/mobile";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const a = await apiLeads();
  if (a instanceof Response) return a;
  const { id } = await ctx.params;
  const data = await withOrg(a.orgId, async (tx) => {
    const d = await getLeadDetail(tx, id, a.scope);
    const newText = d ? (await tx.select({ id: schema.leads.id }).from(schema.leads).where(and(eq(schema.leads.id, d.lead.id), unreadText(a.s.user.id)))).length > 0 : false; // before it is marked seen
    if (d) await markLeadRead(tx, a.orgId, d.lead.id, a.s.user.id); // opened on the phone = seen
    return d && { ...d, newText, members: a.canManage ? (await assignableMembers(tx, a.orgId)).filter((m) => a.scope.userIds === null || a.scope.userIds.includes(m.userId)) : [] };
  });
  if (!data) return Response.json({ error: "Lead not found" }, { status: 404 });
  const { lead, source, events, related, members, call, texts, newText } = data;
  return Response.json({
    // Lead access "hide contact details": the phone app gets no number/email (so no Call / Text buttons)
    lead: { ...lead, rawPayload: undefined, ...("masked" in lead && lead.masked ? { phone: null, email: null, adminUrl: null } : {}) },
    source: { id: source.id, name: source.name, short: source.short },
    events,
    call, // tap to call: null when switched off or the customer already has a reply
    texts, // text chat: null when texting is off for this website. The messages come from ./texts
    newText, // the customer's newest text was unread: the phone opens on the texts
    related,
    members: members.map((m) => ({ ...m, id: m.userId, name: m.name || m.email })),
    canEdit: a.canManage || lead.assignedTo === a.s.user.id,
    canManage: a.canManage,
  });
}
