import { apiAuth } from "@/lib/access";
import { and, eq, isNull } from "drizzle-orm";
import { schema, withOrg } from "@connect/db";
import { readableConversation } from "@connect/db/chat";
import { getDb } from "@connect/db";
import { verifyFileLink } from "@/lib/file-links";
import { getFile } from "@/lib/storage";

export const dynamic = "force-dynamic";

/** Shown inside the app (preview window, phone browser) when ?inline=1. Never HTML or SVG — those can run scripts. */
const PREVIEWABLE = new Set(["application/pdf", "image/png", "image/jpeg", "image/gif", "image/webp", "text/plain", "text/csv"]);

/**
 * Download a file — only for people who can read that conversation.
 * ?download=1 → always a download. ?inline=1 → shown in the browser for safe types (PDF, pictures, text, CSV).
 * &t= → a 10-minute link from the phone app (chat.fileLink), used where the session cookie can't be sent.
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const q = new URL(req.url).searchParams;
  let who: { userId: string; orgId: string };
  const token = q.get("t");
  if (token) {
    const v = await verifyFileLink(token, id);
    if (!v) return new Response("This link has expired — open the file again from the chat", { status: 401 });
    const m = await getDb().query.members.findFirst({ where: and(eq(schema.members.organizationId, v.orgId), eq(schema.members.userId, v.userId), isNull(schema.members.deactivatedAt)) });
    if (!m) return new Response("Not found", { status: 404 });
    who = v;
  } else {
    const au = await apiAuth();
    if (au instanceof Response) return au;
    who = { userId: au.s.user.id, orgId: au.orgId };
  }
  const a = await withOrg(who.orgId, async (tx) => {
    const row = await tx.query.attachments.findFirst({ where: eq(schema.attachments.id, id) });
    if (!row) return null;
    // Unsent uploads are visible only to the uploader
    if (!row.messageId && row.uploaderId !== who.userId) return null;
    return (await readableConversation(tx, row.conversationId, who.userId)) ? row : null;
  });
  if (!a) return new Response("Not found", { status: 404 });
  const file = await getFile(a.storageKey).catch(() => null);
  if (!file) return new Response("File missing", { status: 410 });
  const download = q.get("download") === "1";
  const preview = q.get("inline") === "1" && PREVIEWABLE.has(a.mime);
  const inline = !download && (preview || a.mime.startsWith("image/") || a.mime === "application/pdf" || a.mime.startsWith("audio/"));
  const text = a.mime === "text/plain" || a.mime === "text/csv";
  return new Response(new Uint8Array(file.data), {
    headers: {
      // Text and CSV previews show as plain text (never interpreted as a page)
      "content-type": text && preview ? "text/plain; charset=utf-8" : a.mime,
      "content-length": String(file.size),
      "content-disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(a.name)}`,
      "x-content-type-options": "nosniff",
      // Browsers' PDF viewers refuse to run in a sandboxed document, so PDFs get a CSP without "sandbox"
      "content-security-policy": a.mime === "application/pdf" && inline ? "default-src 'none'; img-src 'self' data: blob:; style-src 'unsafe-inline'; frame-ancestors 'self'" : "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox",
      "cache-control": "private, max-age=86400",
      "accept-ranges": "none",
    },
  });
}
