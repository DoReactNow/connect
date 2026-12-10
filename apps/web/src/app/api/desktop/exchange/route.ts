import { and, eq, gt, isNull } from "drizzle-orm";
import { audit, getDb, schema } from "@connect/db";
import { logError } from "@connect/shared";
import { clientIp } from "@/lib/access";
import { auth } from "@/lib/auth";
import { rateLimit, tooMany } from "@/lib/rate-limit";
import { hashCode, isCode, isSecret, secretMatches, serializeCookie, signedCookieValue } from "@/app/desktop/sign-in/handoff";

export const dynamic = "force-dynamic";

const fail = (status: number, error: string) => Response.json({ ok: false, error }, { status, headers: { "cache-control": "no-store" } });

/**
 * POST { code, secret } — the desktop app's half of the browser sign-in hand-off (app/desktop/sign-in/handoff.ts).
 * The code (from connect://auth?code=…) is used up on the first try, right or wrong. If sha256(secret) matches the
 * challenge the app sent at the start, and the browser session that made the code is still signed in, the app gets
 * a NEW session of its own for the same person (set as the usual Better Auth session cookie). The browser session
 * only exists if that sign-in passed every rule (Require SSO, free-email block, provider checks), so nothing new is
 * allowed here; office network lock, IP rules and 2-step set-up still apply on every page as usual.
 */
export async function POST(req: Request) {
  const ip = await clientIp();
  const rl = await rateLimit(`desktop-exchange:${ip ?? "unknown"}`, 10, 60);
  if (!rl.ok) return tooMany(rl.retryAfter);
  // Only our own pages call this (the app runs it from its sign-in page); the secret is the real proof
  const origin = req.headers.get("origin");
  const ours = process.env.BETTER_AUTH_URL ? new URL(process.env.BETTER_AUTH_URL).origin : null;
  if (origin && origin !== "null" && ours && origin !== ours) return fail(403, "origin");
  const body = (await req.json().catch(() => null)) as { code?: unknown; secret?: unknown } | null;
  const code = body?.code;
  const secret = body?.secret;
  if (!isCode(code) || !isSecret(secret)) return fail(400, "invalid");

  const db = getDb();
  const now = new Date();
  // Single use: mark it used in the same statement that finds it (two tries at once can't both win)
  const [row] = await db
    .update(schema.desktopHandoffs)
    .set({ usedAt: now })
    .where(and(eq(schema.desktopHandoffs.codeHash, hashCode(code)), isNull(schema.desktopHandoffs.usedAt), gt(schema.desktopHandoffs.expiresAt, now)))
    .returning();
  if (!row) return fail(400, "expired");
  if (!secretMatches(secret, row.challenge)) {
    await audit(db, { actorUserId: row.userId, action: "auth.desktop_handoff_refused", ipAddress: ip, data: { reason: "secret" } }).catch(() => {});
    return fail(400, "expired");
  }
  const browser = await db.query.sessions.findFirst({ where: and(eq(schema.sessions.id, row.sessionId), gt(schema.sessions.expiresAt, now)) });
  if (!browser || browser.userId !== row.userId) return fail(401, "signed_out");

  try {
    const ctx = await auth.$context;
    // Runs Connect's session hooks too (active organisation, "auth.sign_in" in the audit log)
    const created = await ctx.internalAdapter.createSession(row.userId, false, {
      ipAddress: ip ?? "",
      userAgent: req.headers.get("user-agent") ?? "",
      ...(browser.activeOrganizationId ? { activeOrganizationId: browser.activeOrganizationId } : {}),
    });
    if (!created) return fail(500, "session");
    const cookie = ctx.authCookies.sessionToken;
    const setCookie = serializeCookie(cookie.name, signedCookieValue(created.token, ctx.secret), { ...cookie.attributes, maxAge: ctx.sessionConfig.expiresIn });
    await audit(db, {
      organizationId: (created as { activeOrganizationId?: string | null }).activeOrganizationId ?? browser.activeOrganizationId ?? null,
      actorUserId: row.userId,
      action: "auth.desktop_handoff",
      ipAddress: ip,
      data: { userAgent: req.headers.get("user-agent") ?? null },
    }).catch((err) => logError("web", "audit failed", err));
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json", "cache-control": "no-store", "set-cookie": setCookie } });
  } catch (err) {
    logError("web", "desktop sign-in hand-off failed", err);
    return fail(500, "session");
  }
}
