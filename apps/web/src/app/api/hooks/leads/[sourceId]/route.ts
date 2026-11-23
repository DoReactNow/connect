import { eq } from "drizzle-orm";
import { getDb, schema } from "@connect/db";
import { handleSiteEvent, verify } from "@connect/db/leads";
import { logError } from "@connect/shared";
import { runEffects } from "@/lib/effects";

export const dynamic = "force-dynamic";

const MAX_BODY = 64 * 1024;

/** Website → Connect lead events. Contract: docs/LEAD_SYNC_API.md */
export async function POST(req: Request, ctx: { params: Promise<{ sourceId: string }> }) {
  const { sourceId } = await ctx.params;
  const raw = await req.text();
  if (raw.length > MAX_BODY) return Response.json({ ok: false, error: "too large" }, { status: 413 });

  const db = getDb();
  const source = await db.query.leadSources.findFirst({ where: eq(schema.leadSources.id, sourceId) });
  if (!source || !source.enabled) return Response.json({ ok: false, error: "unknown source" }, { status: 404 });

  if (!verify(source.secret, req.headers.get("x-connect-timestamp"), req.headers.get("x-connect-signature"), raw))
    return Response.json({ ok: false, error: "bad signature" }, { status: 401 });

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return Response.json({ ok: false, error: "invalid json" }, { status: 422 });
  }

  // Each event id is processed once (sites retry with the same id).
  const eventId = req.headers.get("x-connect-event-id")?.slice(0, 100);
  if (eventId) {
    const inserted = await db.insert(schema.leadWebhookEvents).values({ eventId: `${sourceId}:${eventId}`, sourceId }).onConflictDoNothing().returning();
    if (!inserted.length) return Response.json({ ok: true, duplicate: true });
  }

  try {
    const r = await handleSiteEvent(db, source, payload);
    if (r.status !== 200 && eventId) await db.delete(schema.leadWebhookEvents).where(eq(schema.leadWebhookEvents.eventId, `${sourceId}:${eventId}`));
    void runEffects(r.fx);
    return Response.json(r.body, { status: r.status });
  } catch (err) {
    if (eventId) await db.delete(schema.leadWebhookEvents).where(eq(schema.leadWebhookEvents.eventId, `${sourceId}:${eventId}`)).catch(() => {});
    logError("web", "lead webhook failed", err, { sourceId });
    return Response.json({ ok: false, error: "server error" }, { status: 500 });
  }
}
