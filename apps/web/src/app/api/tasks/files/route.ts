import { randomUUID } from "node:crypto";

import { schema, withOrg } from "@connect/db";
import { canSeeTask, newTaskEffects, viewerFor } from "@connect/db/tasks";
import { apiTasks } from "@/lib/tasks";
import { ALLOWED_MIME, MAX_FILE_BYTES } from "@/lib/chat";
import { runTaskEffects } from "@/lib/effects";
import { putFile } from "@/lib/storage";

export const dynamic = "force-dynamic";

function sniff(b: Uint8Array): string | null {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return "image/gif";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45) return "image/webp";
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return "application/pdf";
  return null;
}

/** Attach a file (≤ 2 MB, same rules as chat) to a task. */
export async function POST(req: Request) {
  const a = await apiTasks(); // "Use tasks" (Settings → Roles), else 403
  if (a instanceof Response) return a;
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  const taskId = String(form?.get("taskId") ?? "");
  if (!(file instanceof File)) return Response.json({ error: "No file" }, { status: 400 });
  if (file.size > MAX_FILE_BYTES) return Response.json({ error: "Files can be up to 2 MB" }, { status: 413 });
  const buf = new Uint8Array(await file.arrayBuffer());
  const sniffed = sniff(buf);
  const mime = sniffed ?? (file.type || "application/octet-stream");
  if (!ALLOWED_MIME[mime] || (file.type.startsWith("image/") && !sniffed?.startsWith("image/"))) return Response.json({ error: "This file type isn't allowed" }, { status: 415 });
  const fx = newTaskEffects();
  const row = await withOrg(a.orgId, async (tx) => {
    const v = await viewerFor(tx, a.orgId, a.s.user.id, a.role);
    if (!/^[0-9a-f-]{36}$/i.test(taskId) || !(await canSeeTask(tx, v, taskId))) return null;
    const id = randomUUID();
    const key = `${a.orgId.replace(/[^a-z0-9_-]/gi, "")}/tasks/${new Date().toISOString().slice(0, 7)}/${id}.${ALLOWED_MIME[mime]}`;
    await putFile(key, buf);
    const [r] = await tx.insert(schema.taskAttachments).values({ id, organizationId: a.orgId, taskId, uploaderId: a.s.user.id, name: (file.name || "file").replace(/[\u0000-\u001f\\/]/g, "_").slice(0, 120), mime, size: file.size, storageKey: key }).returning();
    await tx.insert(schema.taskActivity).values({ organizationId: a.orgId, taskId, actorId: a.s.user.id, actorLabel: a.s.user.name || a.s.user.email, type: "file", data: { name: r!.name } });
    fx.emits.push({ rooms: [`org:${a.orgId}`], event: "task.changed", payload: { id: taskId } });
    return r!;
  });
  if (!row) return Response.json({ error: "Task not found" }, { status: 404 });
  await runTaskEffects(fx);
  return Response.json({ id: row.id, name: row.name, mime: row.mime, size: row.size });
}

