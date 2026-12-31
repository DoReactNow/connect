import { randomUUID } from "node:crypto";
import { schema, withOrg } from "@connect/db";
import { canSeeLead, dropUnsentTextFiles, TEXT_FILES, type Lead } from "@connect/db/leads";
import { eq } from "drizzle-orm";
import { apiLeads } from "@/lib/mobile";
import { putFile, removeFile } from "@/lib/storage";

export const dynamic = "force-dynamic";

/** What the file really is, whatever its name says. */
function typeOf(b: Uint8Array): string | null {
  const starts = (...x: number[]) => x.every((v, i) => b[i] === v);
  return starts(0xff, 0xd8, 0xff) ? "image/jpeg" : starts(0x89, 0x50, 0x4e, 0x47) ? "image/png" : starts(0x47, 0x49, 0x46, 0x38) ? "image/gif" : starts(0x25, 0x50, 0x44, 0x46) ? "application/pdf" : null;
}

/** Adds a picture or PDF to the text an agent is writing. It goes to the customer only when they press Send. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const a = await apiLeads();
  if (a instanceof Response) return a;
  const { id: leadId } = await ctx.params;
  const file = (await req.formData().catch(() => null))?.get("file");
  if (!/^[0-9a-f-]{36}$/i.test(leadId)) return Response.json({ error: "Lead not found" }, { status: 404 });
  if (!(file instanceof File)) return Response.json({ error: "No file" }, { status: 400 });
  if (file.size > TEXT_FILES.bytes) return Response.json({ error: "This file is too big to text. The limit is 1.4 MB." }, { status: 413 });
  const data = new Uint8Array(await file.arrayBuffer());
  const mime = typeOf(data);
  if (!mime) return Response.json({ error: "You can text photos and PDF files" }, { status: 415 });
  const done = await withOrg(a.orgId, async (tx) => {
    const lead = (await tx.query.leads.findFirst({ where: eq(schema.leads.id, leadId) })) as Lead | undefined;
    if (!lead || lead.deletedAt || !canSeeLead(a.scope, lead) || !(a.canManage || lead.assignedTo === a.s.user.id)) return null;
    const id = randomUUID();
    const key = `${a.orgId.replace(/[^a-z0-9_-]/gi, "")}/lead-texts/${new Date().toISOString().slice(0, 7)}/${id}.${TEXT_FILES.types[mime]}`;
    await putFile(key, data);
    const [row] = await tx.insert(schema.leadTextFiles).values({ id, organizationId: a.orgId, leadId, uploaderId: a.s.user.id, name: (file.name || "file").replace(/[\u0000-\u001f\\/]/g, "_").slice(-120), mime, size: data.length, storageKey: key }).returning();
    return { row: row!, old: await dropUnsentTextFiles(tx, leadId) };
  });
  if (!done) return Response.json({ error: "Lead not found" }, { status: 404 });
  await Promise.all(done.old.map((key) => removeFile(key).catch(() => {})));
  const { id, name, size } = done.row;
  return Response.json({ id, name, mime, size });
}
