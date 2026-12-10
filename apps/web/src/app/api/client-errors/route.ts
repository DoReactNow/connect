import { getDb } from "@connect/db";
import { recordError } from "@connect/db/client-errors";
import { ERROR_LIMITS, parseClientErrorReport } from "@connect/shared/client-errors";
import { clientIp } from "@/lib/access";
import { auth } from "@/lib/auth";
import { rateLimit, tooMany } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const bad = (status: number, error: string) => Response.json({ ok: false, error }, { status });

/** Read at most `max` bytes of the body (a bigger body is refused without reading it all). */
async function readCapped(req: Request, max: number): Promise<string | null> {
  if (Number(req.headers.get("content-length") ?? 0) > max) return null;
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/**
 * Crash / error reports from the website, phone and desktop apps (our own reporting, no Sentry). No sign-in needed —
 * errors on the sign-in page count too — but when the request carries a session, the person and their organisation
 * are attached. 30 reports a minute per IP; body ≤ 32 KB; text is scrubbed of tokens, codes, passwords and emails.
 * Body: { source: "web" | "phone" | "desktop", message, stack?, url?, release?, platform?, extra? } → 204.
 */
export async function POST(req: Request) {
  const ip = await clientIp();
  const rl = await rateLimit(`client-errors:${ip ?? "unknown"}`, 30, 60);
  if (!rl.ok) return tooMany(rl.retryAfter);

  const text = await readCapped(req, ERROR_LIMITS.body).catch(() => null);
  if (text == null) return bad(413, "body too large");
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return bad(400, "body must be JSON");
  }
  const parsed = parseClientErrorReport(body);
  if (!parsed.ok) return bad(400, parsed.error);

  const s = await auth.api.getSession({ headers: req.headers }).catch(() => null);
  const r = parsed.report;
  try {
    await recordError(getDb(), {
      ...r,
      // The website's build version, when the page didn't say
      release: r.release ?? (r.source === "web" ? (process.env.APP_VERSION ?? "dev") : null),
      platform: r.platform ?? req.headers.get("user-agent"),
      organizationId: s?.session.activeOrganizationId ?? null,
      userId: s?.user.id ?? null,
    });
  } catch (e) {
    // Not logError: storing this would fail the same way (and could loop)
    console.error(JSON.stringify({ level: "error", service: "web", message: "client error report not stored", error: e instanceof Error ? e.message : String(e), time: new Date().toISOString() }));
    return bad(503, "not stored");
  }
  return new Response(null, { status: 204 });
}
