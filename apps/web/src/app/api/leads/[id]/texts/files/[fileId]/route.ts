import { schema, withOrg } from "@connect/db";
import { canSeeLead, type Lead } from "@connect/db/leads";
import { and, eq } from "drizzle-orm";
import { apiLeads } from "@/lib/mobile";
import { getFile } from "@/lib/storage";

export const dynamic = "force-dynamic";

/** A picture or PDF staff texted to this customer. For whoever can see the lead. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string; fileId: string }> }) {
  const a = await apiLeads();
  if (a instanceof Response) return a;
  const { id, fileId } = await ctx.params;
  if (![id, fileId].every((x) => /^[0-9a-f-]{36}$/i.test(x))) return new Response("Not found", { status: 404 });
  const row = await withOrg(a.orgId, async (tx) => {
    const lead = (await tx.query.leads.findFirst({ where: eq(schema.leads.id, id) })) as Lead | undefined;
    if (!lead || lead.deletedAt || !canSeeLead(a.scope, lead)) return null;
    return tx.query.leadTextFiles.findFirst({ where: and(eq(schema.leadTextFiles.id, fileId), eq(schema.leadTextFiles.leadId, id)) });
  });
  if (!row) return new Response("Not found", { status: 404 });
  const file = await getFile(row.storageKey).catch(() => null);
  if (!file) return new Response("File missing", { status: 410 });
  const download = new URL(req.url).searchParams.get("download") === "1";
  return new Response(new Uint8Array(file.data), {
    headers: {
      "content-type": row.mime,
      "content-disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(row.name)}`,
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      "cache-control": "private, max-age=86400",
    },
  });
}
