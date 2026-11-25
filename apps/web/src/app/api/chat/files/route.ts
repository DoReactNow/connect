import { apiAuth } from "@/lib/access";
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
  if (b(0) === 0x1a && b(1) === 0x45 && b(2) === 0xdf && b(3) === 0xa3) return "audio/webm"; // EBML (WebM / Matroska)
  if (b(4) === 0x66 && b(5) === 0x74 && b(6) === 0x79 && b(7) === 0x70) return "audio/mp4"; // ISO media "ftyp" (Safari's recorder)
  if (b(0) === 0x4f && b(1) === 0x67 && b(2) === 0x67 && b(3) === 0x53) return "audio/ogg";
  return null;
}

/** Upload one file (≤ 2 MB) into a conversation; it is attached when the message is sent. */
export async function POST(req: Request) {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const { s, orgId } = a;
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
  const declared = (file.type || "application/octet-stream").split(";")[0]!.trim();
  // Voice messages (website recorder): audio only when the bytes really are audio; the length rides in `width`
  const voice = declared.startsWith("audio/") || declared === "video/webm" ? (sniffed && VOICE_MIME[sniffed] ? sniffed : null) : null;
  if ((declared.startsWith("audio/") || declared === "video/webm") && !voice) return Response.json({ error: "This recording couldn't be read — try again" }, { status: 415 });
  if (voice) {
    const duration = Math.min(600, Math.max(0, Math.round(Number(form?.get("duration")) || 0)));
    return store(s.user.id, orgId, conversationId, buf, { name: file.name || "Voice message", mime: voice, ext: VOICE_MIME[voice]!, size: file.size, width: duration || null, height: null });
  }
  if (sniffed && VOICE_MIME[sniffed]) return Response.json({ error: "This file type isn't allowed (images, PDF, Office documents, text, CSV, ZIP)" }, { status: 415 });
  const mime = sniffed ?? declared;
  // Images/PDF must really be what they claim; other allowed types must not pretend to be images.
  if (!ALLOWED_MIME[mime] || (declared.startsWith("image/") && !sniffed?.startsWith("image/"))) return Response.json({ error: "This file type isn't allowed (images, PDF, Office documents, text, CSV, ZIP)" }, { status: 415 });
  const width = Number(form?.get("width")) || null;
  const height = Number(form?.get("height")) || null;
  return store(s.user.id, orgId, conversationId, buf, { name: file.name || "file", mime, ext: ALLOWED_MIME[mime]!, size: file.size, width: mime.startsWith("image/") ? width : null, height: mime.startsWith("image/") ? height : null });
}

/** Voice messages: WebM/Opus (Chrome, Firefox, the desktop app), MP4/AAC (Safari), Ogg. Played inline, never run. */
const VOICE_MIME: Record<string, string> = { "audio/webm": "webm", "audio/mp4": "m4a", "audio/ogg": "ogg" };

async function store(userId: string, orgId: string, conversationId: string, buf: Uint8Array, f: { name: string; mime: string; ext: string; size: number; width: number | null; height: number | null }) {
  const name = f.name.replace(/[\u0000-\u001f\\/]/g, "_").slice(0, 120);
  const row = await withOrg(orgId, async (tx) => {
    const r = await readableConversation(tx, conversationId, userId);
    if (!r?.member || r.conv.archivedAt) return null;
    const id = randomUUID();
    const key = `${orgId.replace(/[^a-z0-9_-]/gi, "")}/${new Date().toISOString().slice(0, 7)}/${id}.${f.ext}`;
    await putFile(key, buf);
    const [a] = await tx
      .insert(schema.attachments)
      .values({ id, organizationId: orgId, conversationId, uploaderId: userId, name, mime: f.mime, size: f.size, width: f.width, height: f.height, storageKey: key })
      .returning();
    return a!;
  });
  if (!row) return Response.json({ error: "Conversation not found" }, { status: 404 });
  return Response.json({ id: row.id, name: row.name, mime: row.mime, size: row.size, width: row.width, height: row.height });
}
