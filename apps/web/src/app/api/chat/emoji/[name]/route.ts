import { apiAuth } from "@/lib/access";
import { withOrg } from "@connect/db";
import { getCustomEmoji } from "@connect/db/chat";
import { getFile } from "@/lib/storage";

export const dynamic = "force-dynamic";

/** One custom emoji image, for people in the organisation. Cached for an hour. */
export async function GET(_req: Request, ctx: { params: Promise<{ name: string }> }) {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const { name } = await ctx.params;
  const row = await withOrg(a.orgId, (tx) => getCustomEmoji(tx, a.orgId, decodeURIComponent(name)));
  if (!row) return new Response("Not found", { status: 404 });
  const file = await getFile(row.fileKey).catch(() => null);
  if (!file) return new Response("File missing", { status: 410 });
  return new Response(new Uint8Array(file.data), {
    headers: {
      "content-type": row.contentType,
      "content-length": String(file.size),
      "content-disposition": "inline",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox",
      "cache-control": "private, max-age=3600",
      etag: `"${row.id}"`,
    },
  });
}
