import { apiAuth } from "@/lib/access";
import { getFile } from "@/lib/storage";

export const dynamic = "force-dynamic";

const TYPES = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" } as const;

/** A person's profile photo, for signed-in people (the ?v= in the link changes when the photo does, so it caches long). */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const { id } = await ctx.params;
  if (!/^[\w-]{1,80}$/.test(id)) return new Response("Not found", { status: 404 });
  for (const [ext, type] of Object.entries(TYPES)) {
    const f = await getFile(`avatars/${id}.${ext}`).catch(() => null);
    if (f) return new Response(new Uint8Array(f.data), { headers: { "Content-Type": type, "Cache-Control": "private, max-age=604800, immutable", "X-Content-Type-Options": "nosniff" } });
  }
  return new Response("Not found", { status: 404 });
}
