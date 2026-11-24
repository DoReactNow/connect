import { and, eq, isNull, sql } from "drizzle-orm";
import { getDb, schema, withOrg } from "@connect/db";
import { ChatError, newChatEffects, postBotMessage } from "@connect/db/chat";
import { parseIncoming, WEBHOOK_TOKEN_RE } from "@connect/db/integrations";
import { logError } from "@connect/shared";
import { runChatEffects } from "@/lib/effects";
import { rateLimit, tooMany } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const MAX_BODY = 64 * 1024;
const WEBHOOK_LIMIT_PER_MIN = 30;

/** Incoming webhook: POST JSON {text} (or a Slack-style body) → a bot message in the webhook's channel. docs/API.md */
export async function POST(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  if (!WEBHOOK_TOKEN_RE.test(token)) return Response.json({ ok: false, error: "unknown webhook" }, { status: 404 });
  const raw = await req.text();
  if (raw.length > MAX_BODY) return Response.json({ ok: false, error: "too large" }, { status: 413 });

  const db = getDb();
  const hook = await db.query.incomingWebhooks.findFirst({ where: and(eq(schema.incomingWebhooks.token, token), isNull(schema.incomingWebhooks.revokedAt)) });
  if (!hook) return Response.json({ ok: false, error: "unknown webhook" }, { status: 404 });

  const rl = await rateLimit(`hook:${hook.id}`, WEBHOOK_LIMIT_PER_MIN, 60);
  if (!rl.ok) return tooMany(rl.retryAfter);

  let payload: unknown;
  try {
    // Slack also accepts form posts with a `payload=` field
    payload = (req.headers.get("content-type") ?? "").includes("application/x-www-form-urlencoded") ? JSON.parse(new URLSearchParams(raw).get("payload") ?? "") : JSON.parse(raw);
  } catch {
    return Response.json({ ok: false, error: "invalid json" }, { status: 400 });
  }
  const msg = parseIncoming(payload);
  if ("error" in msg) return Response.json({ ok: false, error: msg.error }, { status: 400 });

  const fx = newChatEffects();
  try {
    const p = await withOrg(hook.organizationId, (tx) => postBotMessage(tx, fx, { conversationId: hook.conversationId, text: msg.text, bot: { name: msg.username ?? hook.name, via: "webhook", id: hook.id } }));
    await db.update(schema.incomingWebhooks).set({ lastUsedAt: new Date(), useCount: sql`${schema.incomingWebhooks.useCount} + 1` }).where(eq(schema.incomingWebhooks.id, hook.id));
    await runChatEffects(fx);
    return Response.json({ ok: true, messageId: p.id });
  } catch (err) {
    if (err instanceof ChatError) return Response.json({ ok: false, error: err.message }, { status: err.status });
    logError("web", "incoming webhook failed", err, { webhookId: hook.id });
    return Response.json({ ok: false, error: "server error" }, { status: 500 });
  }
}
