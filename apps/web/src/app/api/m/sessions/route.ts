import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "@connect/db";
import { apiAuth } from "@/lib/access";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { deviceLabel } from "@/app/(app)/settings/device-label";

export const dynamic = "force-dynamic";

/**
 * "Where you're signed in" on the phone (phone parity C5, 2026-12-09): your live sessions, newest first, this phone
 * marked. Signing out of one / all others goes through rpc "me.signOutSession" / "me.signOutOthers".
 */
export async function GET() {
  const a = await apiAuth({ allowMissing2fa: true });
  if (a instanceof Response) return a;
  const s = await auth.api.getSession({ headers: await headers() });
  const rows = await getDb().select().from(schema.sessions).where(eq(schema.sessions.userId, a.s.user.id)).orderBy(desc(schema.sessions.updatedAt));
  const now = Date.now();
  return Response.json({
    sessions: rows
      .filter((r) => r.expiresAt.getTime() > now)
      .map((r) => ({ id: r.id, device: deviceLabel(r.userAgent), ip: r.ipAddress, lastActive: r.updatedAt.toISOString(), createdAt: r.createdAt.toISOString(), current: r.id === s?.session.id })),
  });
}
