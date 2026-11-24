import { headers } from "next/headers";
import { randomUUID } from "node:crypto";
import { schema, withOrg } from "@connect/db";
import { readableConversation } from "@connect/db/chat";
import { auth } from "@/lib/auth";
import { ALLOWED_MIME, MAX_FILE_BYTES } from "@/lib/chat";
import { putFile } from "@/lib/storage";

export const dynamic = "force-dynamic";

function sniff(buf: Uint8Array): string | null {
  const b = (i: number) => buf[i];
  if (b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4e && b(3) === 0x47) return "image/png";
  if (b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff) return "image/jpeg";
  if (b(0) === 0x47 && b(1) === 0x49 && b(2) === 0x46) return "image/gif";
  if (b(0) === 0x52 && b(1) === 0x49 && b(2) === 0x46 && b(3) === 0x46 && b(8) === 0x57 && b(9) === 0x45 && b(10) === 0x42 && b(11) === 0x50) return "image/webp";
  if (b(0) === 0x25 && b(1) === 0x50 && b(2) === 0x44 && b(3) === 0x46) return "application/pdf";
  return null;
}

/** Upload one file (≤ 2 MB) into a conversation; it is attached when the message is sent. */
export async function POST(req: Request) {
  const s = await auth.api.getSession({ headers: await headers() });
  const orgId = s?.session.activeOrganizationId;
  if (!s || !orgId) return Response.json({ error: "unauthorized" }, { status: 401 });
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_FILE_BYTES + 64 * 1024) return Response.json({ error: "Files can be up to 2 MB" }, { status: 413 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  const conversationId = String(form?.get("conversationId") ?? "");
  if (!(file instanceof File)) return Response.json({ error: "No file" }, { status: 400 });
  if (file.size > MAX_FILE_BYTES) return Response.json({ error: `“${file.name}” is ${(file.size / 1048576).toFixed(1)} MB — files can be up to 2 MB` }, { status: 413 });
  if (!file.size) return Response.json({ error: "That file is empty" }, { status: 400 });
  const buf = new Uint8Array(await file.arrayBuffer());
  const sniffed = sniff(buf);
  const declared = file.type || "application/octet-stream";
  const mime = sniffed ?? declared;
  // Images/PDF must really be what they claim; other allowed types must not pretend to be images.
  if (!ALLOWED_MIME[mime] || (declared.startsWith("image/") && !sniffed?.startsWith("image/"))) return Response.json({ error: "This file type isn't allowed (images, PDF, Office documents, text, CSV, ZIP)" }, { status: 415 });
  const width = Number(form?.get("width")) || null;
  const height = Number(form?.get("height")) || null;
  const name = (file.name || "file").replace(/[\u0000-\u001f\\/]/g, "_").slice(0, 120);

  const row = await withOrg(orgId, async (tx) => {
    const r = await readableConversation(tx, conversationId, s.user.id);
    if (!r?.member || r.conv.archivedAt) return null;
    const id = randomUUID();
    const key = `${orgId.replace(/[^a-z0-9_-]/gi, "")}/${new Date().toISOString().slice(0, 7)}/${id}.${ALLOWED_MIME[mime]}`;
    await putFile(key, buf);
    const [a] = await tx
      .insert(schema.attachments)
      .values({ id, organizationId: orgId, conversationId, uploaderId: s.user.id, name, mime, size: file.size, width: mime.startsWith("image/") ? width : null, height: mime.startsWith("image/") ? height : null, storageKey: key })
      .returning();
    return a!;
  });
  if (!row) return Response.json({ error: "Conversation not found" }, { status: 404 });
  return Response.json({ id: row.id, name: row.name, mime: row.mime, size: row.size, width: row.width, height: row.height });
}
