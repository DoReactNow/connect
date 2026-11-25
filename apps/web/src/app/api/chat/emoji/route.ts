import { randomUUID } from "node:crypto";
import { apiAuth } from "@/lib/access";
import { audit, getDb, isAdminRole, withOrg } from "@connect/db";
import { addCustomEmoji, ChatError, checkNewCustomEmoji, CUSTOM_EMOJI_MAX_BYTES, CUSTOM_EMOJI_TYPES, listCustomEmoji } from "@connect/db/chat";
import { aiConfigured } from "@/lib/ai";
import { gifsConfigured } from "@/lib/gifs";
import { putFile, removeFile } from "@/lib/storage";

export const dynamic = "force-dynamic";

/**
 * The team's custom emoji + which optional message features this server has (web + phone ask once per visit):
 * { emoji: [{ name, url }], canManage, features: { gifs, translate } }.
 */
export async function GET() {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const rows = await withOrg(a.orgId, (tx) => listCustomEmoji(tx, a.orgId));
  return Response.json({
    emoji: rows.map((r) => ({ name: r.name, url: `/api/chat/emoji/${r.name}` })),
    canManage: isAdminRole(a.role),
    features: { gifs: gifsConfigured(), translate: aiConfigured() },
  });
}

function sniff(b: Uint8Array): string | null {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return "image/gif";
  return null;
}

/** Add one (owners/admins): multipart { file (PNG/GIF/JPEG ≤ 256 KB), name }. */
export async function POST(req: Request) {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  if (!isAdminRole(a.role)) return Response.json({ error: "Only owners and admins can add emoji" }, { status: 403 });
  if (Number(req.headers.get("content-length") ?? 0) > CUSTOM_EMOJI_MAX_BYTES + 16 * 1024) return Response.json({ error: "Emoji images can be up to 256 KB" }, { status: 413 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || !file.size) return Response.json({ error: "Choose an image" }, { status: 400 });
  const buf = new Uint8Array(await file.arrayBuffer());
  const type = sniff(buf); // what it really is — SVG and anything else are refused
  if (!type) return Response.json({ error: "Use a PNG, GIF or JPEG image" }, { status: 415 });
  const key = `${a.orgId.replace(/[^a-z0-9_-]/gi, "")}/emoji/${randomUUID()}.${CUSTOM_EMOJI_TYPES[type]}`;
  try {
    const row = await withOrg(a.orgId, async (tx) => {
      const name = await checkNewCustomEmoji(tx, a.orgId, { name: String(form?.get("name") ?? ""), contentType: type, size: buf.byteLength });
      await putFile(key, buf);
      try {
        return await addCustomEmoji(tx, { organizationId: a.orgId, name, fileKey: key, contentType: type, createdBy: a.s.user.id });
      } catch (err) {
        await removeFile(key).catch(() => {});
        throw err;
      }
    });
    await audit(getDb(), { organizationId: a.orgId, actorUserId: a.s.user.id, action: "chat.emoji_added", targetType: "custom_emoji", targetId: row.id, data: { name: row.name } });
    return Response.json({ name: row.name, url: `/api/chat/emoji/${row.name}` });
  } catch (err) {
    if (err instanceof ChatError) return Response.json({ error: err.message }, { status: err.status });
    throw err;
  }
}
