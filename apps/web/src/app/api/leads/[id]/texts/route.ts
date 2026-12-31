import { schema, withOrg } from "@connect/db";
import { canSeeLead, hidePhonesIn, maskLead, siteThread, textsInfo, withCustomerPictures, withTextFiles, type Lead } from "@connect/db/leads";
import { eq } from "drizzle-orm";
import { apiLeads } from "@/lib/mobile";

export const dynamic = "force-dynamic";

/**
 * The text chat of one lead, read live from the website it came from (docs/AI_TEXTS.md). Only files staff sent are stored here.
 * `?pictures=1`: the caller can show a customer's pictures. A phone app from before that gets the line "[Picture from the customer]".
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const a = await apiLeads();
  if (a instanceof Response) return a;
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ error: "Lead not found" }, { status: 404 });
  const found = await withOrg(a.orgId, async (tx) => {
    const lead = (await tx.query.leads.findFirst({ where: eq(schema.leads.id, id) })) as Lead | undefined;
    if (!lead || lead.deletedAt || !canSeeLead(a.scope, lead)) return null;
    const source = (await tx.query.leadSources.findFirst({ where: eq(schema.leadSources.id, lead.sourceId) }))!;
    return { lead, source, texts: await textsInfo(tx, lead, source) };
  });
  if (!found?.texts) return Response.json({ error: "Lead not found" }, { status: 404 });
  try {
    const chat = await siteThread(found.source, found.lead);
    const thread = { ...chat, messages: await withOrg(a.orgId, (tx) => withTextFiles(tx, found.lead.id, chat.messages)) };
    if (new URL(req.url).searchParams.get("pictures") === "1") thread.messages = withCustomerPictures(thread.messages);
    const m = maskLead(a.scope, found.lead);
    return Response.json(m.tapHidden || m.masked ? hidePhonesIn(thread) : thread);
  } catch {
    return Response.json({ error: `Couldn't load the texts from ${found.source.name}` }, { status: 502 });
  }
}
