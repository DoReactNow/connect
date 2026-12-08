import { eq } from "drizzle-orm";
import { schema, withOrg } from "@connect/db";
import { canSeeTask, viewerFor } from "@connect/db/tasks";
import { apiTasks } from "@/lib/tasks";
import { getFile } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const au = await apiTasks(); // "Use tasks" (Settings → Roles), else 403
  if (au instanceof Response) return au;
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const f = await withOrg(au.orgId, async (tx) => {
    const row = await tx.query.taskAttachments.findFirst({ where: eq(schema.taskAttachments.id, id) });
    if (!row) return null;
    return (await canSeeTask(tx, await viewerFor(tx, au.orgId, au.s.user.id, au.role), row.taskId)) ? row : null;
  });
  if (!f) return new Response("Not found", { status: 404 });
  const file = await getFile(f.storageKey).catch(() => null);
  if (!file) return new Response("File missing", { status: 410 });
  const inline = (f.mime.startsWith("image/") || f.mime === "application/pdf") && new URL(req.url).searchParams.get("download") !== "1";
  return new Response(new Uint8Array(file.data), {
    headers: {
      "content-type": f.mime,
      "content-disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(f.name)}`,
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      "cache-control": "private, max-age=86400",
    },
  });
}
