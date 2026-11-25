import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { audit, getDb } from "@connect/db";
import { exportStatus, getExport, hasPermission } from "@connect/db/people";
import { clientIp } from "@/lib/access";
import { requireOrg } from "@/lib/session";

export const dynamic = "force-dynamic";

/** Download a finished workspace export (the person who asked, or an owner) while it's within its 7 days. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { org, role, user } = await requireOrg();
  const { id } = await ctx.params;
  if (!(await hasPermission(getDb(), org.id, user.id, "export_data"))) return new Response("Forbidden", { status: 403 });
  const job = await getExport(org.id, id);
  if (!job || (job.requestedBy !== user.id && role !== "owner")) return new Response("Not found", { status: 404 });
  if (exportStatus(job) !== "done" || !job.fileKey || job.fileKey.includes("..")) return new Response("This export has expired or isn’t ready.", { status: 410 });
  const root = path.resolve(/*turbopackIgnore: true*/ process.env.FILES_DIR ?? path.join(/*turbopackIgnore: true*/ process.cwd(), ".data/files"));
  const file = path.join(/*turbopackIgnore: true*/ root, job.fileKey);
  const info = await stat(file).catch(() => null);
  if (!info) return new Response("The export file is missing — start a new export.", { status: 410 });
  await audit(getDb(), { organizationId: org.id, actorUserId: user.id, action: "export.downloaded", targetType: "export", targetId: job.id, ipAddress: await clientIp() });
  const name = `${org.slug}-export-${job.createdAt.toISOString().slice(0, 10)}.zip`;
  return new Response(Readable.toWeb(createReadStream(file)) as ReadableStream, {
    headers: { "content-type": "application/zip", "content-length": String(info.size), "content-disposition": `attachment; filename="${name}"`, "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
  });
}
