import { eq } from "drizzle-orm";
import { audit, getDb, schema } from "@connect/db";
import { apiAuth } from "@/lib/access";
import { putFile, removeFile } from "@/lib/storage";

export const dynamic = "force-dynamic";

const MAX = 2 * 1024 * 1024; // D07: 2 MB (the apps shrink photos before upload)
/** Real image bytes only (never trust the file name): JPEG, PNG or WebP. */
function kind(b: Uint8Array): "jpg" | "png" | "webp" | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "webp";
  return null;
}

/** Profile photo: upload (multipart field "photo") or remove (DELETE). Shown everywhere instead of initials. */
export async function POST(req: Request) {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const form = await req.formData().catch(() => null);
  const f = form?.get("photo");
  if (!(f instanceof File)) return Response.json({ error: "Choose a photo" }, { status: 400 });
  if (f.size > MAX) return Response.json({ error: "That photo is over 2 MB — pick a smaller one" }, { status: 400 });
  const bytes = new Uint8Array(await f.arrayBuffer());
  const ext = kind(bytes);
  if (!ext) return Response.json({ error: "Use a JPEG, PNG or WebP photo" }, { status: 400 });
  const uid = a.s.user.id;
  for (const e of ["jpg", "png", "webp"]) if (e !== ext) await removeFile(`avatars/${uid}.${e}`).catch(() => {});
  await putFile(`avatars/${uid}.${ext}`, bytes);
  const image = `/api/people/avatar/${uid}?v=${Date.now().toString(36)}`;
  const db = getDb();
  await db.update(schema.users).set({ image }).where(eq(schema.users.id, uid));
  await audit(db, { organizationId: a.orgId, actorUserId: uid, action: "user.photo_updated" });
  return Response.json({ ok: true, image });
}

export async function DELETE() {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const uid = a.s.user.id;
  for (const e of ["jpg", "png", "webp"]) await removeFile(`avatars/${uid}.${e}`).catch(() => {});
  await getDb().update(schema.users).set({ image: null }).where(eq(schema.users.id, uid));
  return Response.json({ ok: true });
}
