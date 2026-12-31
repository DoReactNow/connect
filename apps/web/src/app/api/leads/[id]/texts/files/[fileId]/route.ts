import { schema, withOrg } from "@connect/db";
import { canSeeLead, readPictureId, sitePicture, type Lead } from "@connect/db/leads";
import { and, eq } from "drizzle-orm";
import { typeOf } from "@/lib/file-type";
import { apiLeads } from "@/lib/mobile";
import { getFile, putFile } from "@/lib/storage";

export const dynamic = "force-dynamic";

/** What a browser may show in the page. Anything else a customer sends is only offered as a download. */
const SHOWN = ["image/jpeg", "image/png", "image/gif", "image/webp", "application/pdf"];

/**
 * A picture or PDF in the texts with this customer, for whoever can see the lead. Ours are stored here. A customer's own
 * ("in-…") is read from the website the first time somebody opens it, then kept: the phone company doesn't keep it for ever.
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string; fileId: string }> }) {
  const a = await apiLeads();
  if (a instanceof Response) return a;
  const { id, fileId } = await ctx.params;
  const theirs = readPictureId(fileId);
  if (!/^[0-9a-f-]{36}$/i.test(id) || !(theirs || /^[0-9a-f-]{36}$/i.test(fileId))) return new Response("Not found", { status: 404 });
  const found = await withOrg(a.orgId, async (tx) => {
    const lead = (await tx.query.leads.findFirst({ where: eq(schema.leads.id, id) })) as Lead | undefined;
    if (!lead || lead.deletedAt || !canSeeLead(a.scope, lead)) return null;
    if (theirs) return { lead, source: (await tx.query.leadSources.findFirst({ where: eq(schema.leadSources.id, lead.sourceId) }))!, row: null };
    const row = await tx.query.leadTextFiles.findFirst({ where: and(eq(schema.leadTextFiles.id, fileId), eq(schema.leadTextFiles.leadId, id)) });
    return row ? { lead, source: null, row } : null;
  });
  if (!found) return new Response("Not found", { status: 404 });
  let data: Uint8Array;
  let mime: string;
  let name: string;
  if (found.row) {
    const file = await getFile(found.row.storageKey).catch(() => null);
    if (!file) return new Response("File missing", { status: 410 });
    ({ mime, name } = found.row);
    data = file.data;
  } else {
    const key = `${a.orgId.replace(/[^a-z0-9_-]/gi, "")}/lead-texts/in/${id}/${theirs!.message}-${theirs!.n}.bin`;
    const kept = await getFile(key).catch(() => null);
    try {
      data = kept?.data ?? (await sitePicture(found.source, found.lead, theirs!.message, theirs!.n));
    } catch (e) {
      console.error(`[leads] picture from ${found.source.name} failed: ${(e as Error).message}`);
      return new Response("Couldn't get this picture from the website", { status: 502, headers: { "cache-control": "no-store" } });
    }
    if (!kept) await putFile(key, data).catch(() => {}); // two people opened it at once, or the disk is full: it still shows
    const type = typeOf(data);
    mime = type?.mime ?? "application/octet-stream";
    name = `from-customer-${theirs!.n + 1}.${type?.ext ?? "bin"}`;
  }
  const download = new URL(req.url).searchParams.get("download") === "1" || !SHOWN.includes(mime);
  return new Response(new Uint8Array(data), {
    headers: {
      "content-type": mime,
      "content-disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(name)}`,
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      "cache-control": "private, max-age=86400",
    },
  });
}
