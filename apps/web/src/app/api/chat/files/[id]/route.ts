import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { schema, withOrg } from "@connect/db";
import { readableConversation } from "@connect/db/chat";
import { auth } from "@/lib/auth";
import { getFile } from "@/lib/storage";

export const dynamic = "force-dynamic";

/** Download a file — only for people who can read that conversation. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const s = await auth.api.getSession({ headers: await headers() });
  const orgId = s?.session.activeOrganizationId;
  if (!s || !orgId) return new Response("Sign in", { status: 401 });
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const a = await withOrg(orgId, async (tx) => {
    const row = await tx.query.attachments.findFirst({ where: eq(schema.attachments.id, id) });
    if (!row) return null;
    // Unsent uploads are visible only to the uploader
    if (!row.messageId && row.uploaderId !== s.user.id) return null;
    return (await readableConversation(tx, row.conversationId, s.user.id)) ? row : null;
  });
  if (!a) return new Response("Not found", { status: 404 });
  const file = await getFile(a.storageKey).catch(() => null);
  if (!file) return new Response("File missing", { status: 410 });
  const inline = a.mime.startsWith("image/") || a.mime === "application/pdf";
  const download = new URL(req.url).searchParams.get("download") === "1";
  return new Response(new Uint8Array(file.data), {
    headers: {
      "content-type": a.mime,
      "content-length": String(file.size),
      "content-disposition": `${inline && !download ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(a.name)}`,
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      "cache-control": "private, max-age=86400",
    },
  });
}
