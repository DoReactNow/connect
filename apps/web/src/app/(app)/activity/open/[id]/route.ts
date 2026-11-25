import { and, eq } from "drizzle-orm";
import { schema, withOrg } from "@connect/db";
import { apiAuth } from "@/lib/access";
import { notificationsRead } from "@/lib/effects";

export const dynamic = "force-dynamic";

/** Open an Activity item: mark it read, then go to what it points at (only paths inside Connect). */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const a = await apiAuth();
  const base = new URL(req.url);
  if (a instanceof Response) return Response.redirect(new URL("/sign-in", base), 303);
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.redirect(new URL("/activity", base), 303);
  const n = await withOrg(a.orgId, async (tx) => {
    const [row] = await tx
      .update(schema.notifications)
      .set({ readAt: new Date() })
      .where(and(eq(schema.notifications.id, id), eq(schema.notifications.userId, a.s.user.id), eq(schema.notifications.organizationId, a.orgId)))
      .returning({ url: schema.notifications.url });
    return row;
  });
  notificationsRead(a.s.user.id);
  const url = n?.url && n.url.startsWith("/") && !n.url.startsWith("//") ? n.url : "/activity";
  return new Response(null, { status: 303, headers: { Location: url } });
}
