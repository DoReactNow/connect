/**
 * Outgoing webhooks. Changes call queueOutgoing(tx, …) inside their own transaction (an "outbox" row per webhook),
 * so an event is never sent for a change that was rolled back. The worker calls deliverDue() every 15 seconds.
 * Body + headers: docs/API.md → "Outgoing webhooks".
 */
import { and, arrayContains, eq, inArray, lte, sql } from "drizzle-orm";
import type { Db } from "../index";
import type { Tx } from "../leads/core";
import { sign } from "../leads/signing";
import * as schema from "../schema/index";
import type { OutgoingEvent } from "../schema/integrations";

export const MAX_ATTEMPTS = 8; // ~1 min, 2, 4, 8, 16, 32, 64 min → gives up after about 2 hours
export const retryDelayMs = (attempt: number) => Math.min(60_000 * 2 ** (attempt - 1), 64 * 60_000);

/** Add one delivery per enabled webhook subscribed to `event`. message.posted only for that hook's channel. */
export async function queueOutgoing(tx: Tx | Db, organizationId: string, event: OutgoingEvent, data: Record<string, unknown>, opts: { conversationId?: string } = {}) {
  const hooks = await tx
    .select({ id: schema.outgoingWebhooks.id, conversationId: schema.outgoingWebhooks.conversationId })
    .from(schema.outgoingWebhooks)
    .where(and(eq(schema.outgoingWebhooks.organizationId, organizationId), eq(schema.outgoingWebhooks.enabled, true), arrayContains(schema.outgoingWebhooks.events, [event])));
  const targets = hooks.filter((h) => event !== "message.posted" || (h.conversationId && h.conversationId === opts.conversationId));
  if (!targets.length) return 0;
  const occurredAt = new Date().toISOString();
  await tx.insert(schema.webhookDeliveries).values(targets.map((h) => ({ organizationId, webhookId: h.id, event, payload: { event, occurredAt, organizationId, data } })));
  return targets.length;
}

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number }>;

/** Send what's due. Returns how many were attempted. Safe to run from several workers (SKIP LOCKED). */
export async function deliverDue(db: Db, opts: { fetch?: FetchLike; limit?: number; now?: Date } = {}) {
  const doFetch: FetchLike = opts.fetch ?? ((url, init) => fetch(url, init));
  const now = opts.now ?? new Date();
  return db.transaction(async (tx) => {
    const due = await tx
      .select()
      .from(schema.webhookDeliveries)
      .where(and(eq(schema.webhookDeliveries.status, "pending"), lte(schema.webhookDeliveries.nextAttemptAt, now)))
      .orderBy(schema.webhookDeliveries.nextAttemptAt)
      .limit(opts.limit ?? 25)
      .for("update", { skipLocked: true });
    if (!due.length) return 0;
    const hooks = await tx.select().from(schema.outgoingWebhooks).where(inArray(schema.outgoingWebhooks.id, [...new Set(due.map((d) => d.webhookId))]));
    const byId = new Map(hooks.map((h) => [h.id, h]));

    for (const d of due) {
      const hook = byId.get(d.webhookId);
      if (!hook || !hook.enabled) {
        await tx.update(schema.webhookDeliveries).set({ status: "failed", lastError: "webhook turned off" }).where(eq(schema.webhookDeliveries.id, d.id));
        continue;
      }
      const body = JSON.stringify({ id: d.id, ...d.payload });
      const timestamp = String(Math.floor(now.getTime() / 1000));
      const attempt = d.attempts + 1;
      let status: number | null = null;
      let error: string | null = null;
      try {
        const res = await doFetch(hook.url, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "user-agent": "Connect-Webhooks/1.0",
            "x-connect-event": d.event,
            "x-connect-event-id": d.id,
            "x-connect-timestamp": timestamp,
            "x-connect-signature": sign(hook.secret, timestamp, body),
          },
          body,
          signal: AbortSignal.timeout(10_000),
        });
        status = res.status;
        if (!res.ok) error = `HTTP ${res.status}`;
      } catch (err) {
        error = err instanceof Error ? err.message.slice(0, 200) : "request failed";
      }
      if (!error) {
        await tx.update(schema.webhookDeliveries).set({ status: "ok", attempts: attempt, responseStatus: status, lastError: null, deliveredAt: now }).where(eq(schema.webhookDeliveries.id, d.id));
        await tx.update(schema.outgoingWebhooks).set({ lastOkAt: now }).where(eq(schema.outgoingWebhooks.id, hook.id));
      } else {
        const giveUp = attempt >= MAX_ATTEMPTS || (status !== null && status >= 400 && status < 500 && status !== 408 && status !== 429);
        await tx
          .update(schema.webhookDeliveries)
          .set({ status: giveUp ? "failed" : "pending", attempts: attempt, responseStatus: status, lastError: error, nextAttemptAt: new Date(now.getTime() + retryDelayMs(attempt)) })
          .where(eq(schema.webhookDeliveries.id, d.id));
        await tx.update(schema.outgoingWebhooks).set({ lastErrorAt: now, lastError: error }).where(eq(schema.outgoingWebhooks.id, hook.id));
      }
    }
    return due.length;
  });
}

/** Keep the outbox small: delivered/failed rows older than 30 days go. */
export async function pruneDeliveries(db: Db) {
  await db.execute(sql`delete from webhook_deliveries where status <> 'pending' and created_at < now() - interval '30 days'`);
}

/** Webhook URLs: https only; http://localhost and *.test allowed outside production (local testing). */
export function validWebhookUrl(raw: string, production = process.env.NODE_ENV === "production"): string | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.username || u.password) return null;
  const h = u.hostname.replace(/^\[|\]$/g, "");
  // Not to our own network: no bare names (docker services), no private / loopback IP literals.
  const privateIp = /^(10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) || /^(::1?|f[cd][0-9a-f]{2}:|fe80:)/i.test(h);
  if (production && (!h.includes(".") || privateIp || h === "localhost" || h.endsWith(".internal") || h.endsWith(".local"))) return null;
  if (u.protocol === "https:") return u.toString();
  if (!production && u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname.endsWith(".test"))) return u.toString();
  return null;
}
