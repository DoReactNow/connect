import { headers } from "next/headers";
import { lt } from "drizzle-orm";
import { getDb, schema } from "@connect/db";
import { auth } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { expireIfIdle } from "@/lib/session-timeout";
import { appLink, CODE_TTL_MS, codeExpiry, hashCode, isChallenge, newCode } from "../handoff";
import { DesktopDone, DesktopProblem } from "../start";

export const dynamic = "force-dynamic";

/**
 * Back from Google / Microsoft / SSO in the browser: needs the browser's (new) session. Stores a one-time code
 * (sha256 only, ~60 s) bound to the desktop app's challenge and to this browser session, then opens
 * connect://auth?code=… The app trades it, with its secret, at /api/desktop/exchange (see ../handoff.ts).
 */
export default async function DesktopSignInDone({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const challenge = typeof sp.challenge === "string" ? sp.challenge : "";
  if (!isChallenge(challenge)) return <DesktopProblem title="This sign-in link isn’t complete" text="Go back to JD Connect and choose Continue with Google, Microsoft or SSO again." />;
  const h = await headers();
  await expireIfIdle(h);
  const s = await auth.api.getSession({ headers: h });
  if (!s) return <DesktopProblem title="Sign-in didn’t finish" text="Go back to JD Connect and start again: choose Continue with Google, Microsoft or SSO." />;
  const rl = await rateLimit(`desktop-handoff:${s.user.id}`, 10, 600);
  if (!rl.ok) return <DesktopProblem title="Too many tries" text="Wait a few minutes, then start again in JD Connect." />;
  const db = getDb();
  const code = newCode();
  await db.insert(schema.desktopHandoffs).values({ codeHash: hashCode(code), challenge, userId: s.user.id, sessionId: s.session.id, expiresAt: codeExpiry() });
  // Tidy up: codes are useless a minute after they're made
  void db.delete(schema.desktopHandoffs).where(lt(schema.desktopHandoffs.expiresAt, new Date(Date.now() - 3600_000))).catch(() => {});
  return <DesktopDone link={appLink(code)} email={s.user.email} ttlMs={CODE_TTL_MS} />;
}
