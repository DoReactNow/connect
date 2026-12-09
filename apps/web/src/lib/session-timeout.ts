import { eq, sql } from "drizzle-orm";
import { getDb, schema } from "@connect/db";

/** "token.signature" from Better Auth's session cookie (plain or __Secure- on https; the phone app sends the same cookie). */
function sessionToken(cookieHeader: string | null) {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(/;\s*/)) {
    const eq = part.indexOf("=");
    const name = part.slice(0, eq);
    if (name === "better-auth.session_token" || name === "__Secure-better-auth.session_token") {
      const value = decodeURIComponent(part.slice(eq + 1));
      return value.split(".")[0] || null;
    }
  }
  return null;
}

/**
 * Settings → Security → Session timeout. Better Auth bumps a session's updated_at when it's used (at most hourly), but
 * it does that inside getSession — so check the stored value *before* calling it. If this device hasn't been used for
 * longer than the org allows, delete the session: the caller then sees "signed out" as usual.
 */
export async function expireIfIdle(headers: Headers) {
  const token = sessionToken(headers.get("cookie"));
  if (!token) return;
  const [row] = await getDb()
    .select({ id: schema.sessions.id, updatedAt: schema.sessions.updatedAt, days: schema.orgSettings.sessionTimeoutDays })
    .from(schema.sessions)
    .leftJoin(schema.orgSettings, sql`${schema.orgSettings.organizationId} = ${schema.sessions.activeOrganizationId}`)
    .where(eq(schema.sessions.token, token))
    .limit(1);
  if (row?.days && Date.now() - row.updatedAt.getTime() > row.days * 864e5) {
    await getDb().delete(schema.sessions).where(eq(schema.sessions.id, row.id)); // its phone push token goes with it
  }
}
