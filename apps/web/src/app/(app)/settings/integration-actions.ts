"use server";

import { and, eq, isNull } from "drizzle-orm";
import { audit, getDb, schema, withOrg } from "@connect/db";
import { permissionsOf } from "@connect/db/people";
import { NO_PERMISSION } from "@/lib/permission-gates";
import { newChatEffects, postBotMessage } from "@connect/db/chat";
import { createApiKey, newSigningSecret, newWebhookToken, revokeApiKey, validWebhookUrl } from "@connect/db/integrations";
import { sign } from "@connect/db/leads";
import { assertPublicUrl, publicRequest } from "@connect/shared/net";
import { OUTGOING_EVENTS, type OutgoingEvent } from "@connect/db/schema";
import { runChatEffects } from "@/lib/effects";
import { requireOrg } from "@/lib/session";

type Result = { ok: true; message?: string } | { ok: false; error: string };

/** Settings → Roles "Manage integrations" (owners and admins always have it). */
async function requireAdmin() {
  const ctx = await requireOrg();
  if (!(await permissionsOf(getDb(), ctx.org.id, ctx.user.id)).has("manage_integrations")) throw new Error(NO_PERMISSION.manage_integrations);
  return ctx;
}
const appUrl = () => (process.env.BETTER_AUTH_URL ?? "").replace(/\/$/, "");
const webhookUrl = (token: string) => `${appUrl()}/api/hooks/in/${token}`;

// ---------- incoming webhooks ----------

export async function createIncomingWebhook(form: FormData): Promise<Result> {
  const ctx = await requireAdmin();
  const name = String(form.get("name") ?? "").trim().slice(0, 60);
  const conversationId = String(form.get("conversationId") ?? "");
  if (!name) return { ok: false, error: "Give the webhook a name — it's shown on each message" };
  const conv = await withOrg(ctx.org.id, (tx) => tx.query.conversations.findFirst({ where: and(eq(schema.conversations.id, conversationId), eq(schema.conversations.organizationId, ctx.org.id)) }));
  if (!conv || (conv.kind !== "channel" && conv.kind !== "private") || conv.archivedAt) return { ok: false, error: "Pick a channel" };
  const [row] = await withOrg(ctx.org.id, (tx) => tx.insert(schema.incomingWebhooks).values({ organizationId: ctx.org.id, conversationId: conv.id, name, token: newWebhookToken(), createdBy: ctx.user.id }).returning());
  await audit(getDb(), { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: "integration.webhook_created", targetType: "incoming_webhook", targetId: row!.id, data: { name, channel: conv.name } });
  return { ok: true, message: `Webhook for #${conv.name} created — copy its URL below.` };
}

export async function revealWebhookUrl(id: string): Promise<{ ok: true; secret: string } | { ok: false; error: string }> {
  const ctx = await requireAdmin();
  const h = await withOrg(ctx.org.id, (tx) => tx.query.incomingWebhooks.findFirst({ where: and(eq(schema.incomingWebhooks.id, id), isNull(schema.incomingWebhooks.revokedAt)) }));
  if (!h) return { ok: false, error: "Not found" };
  return { ok: true, secret: webhookUrl(h.token) };
}

export async function regenerateWebhook(id: string): Promise<Result> {
  const ctx = await requireAdmin();
  const r = await withOrg(ctx.org.id, (tx) => tx.update(schema.incomingWebhooks).set({ token: newWebhookToken() }).where(and(eq(schema.incomingWebhooks.id, id), isNull(schema.incomingWebhooks.revokedAt))).returning());
  if (!r.length) return { ok: false, error: "Not found" };
  await audit(getDb(), { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: "integration.webhook_regenerated", targetType: "incoming_webhook", targetId: id });
  return { ok: true, message: "New URL made. The old one stopped working." };
}

export async function revokeWebhook(id: string): Promise<Result> {
  const ctx = await requireAdmin();
  const r = await withOrg(ctx.org.id, (tx) => tx.update(schema.incomingWebhooks).set({ revokedAt: new Date() }).where(and(eq(schema.incomingWebhooks.id, id), isNull(schema.incomingWebhooks.revokedAt))).returning());
  if (!r.length) return { ok: false, error: "Not found" };
  await audit(getDb(), { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: "integration.webhook_revoked", targetType: "incoming_webhook", targetId: id });
  return { ok: true, message: "Revoked." };
}

export async function sendTestWebhookMessage(id: string): Promise<Result> {
  const ctx = await requireAdmin();
  const fx = newChatEffects();
  try {
    await withOrg(ctx.org.id, async (tx) => {
      const h = await tx.query.incomingWebhooks.findFirst({ where: and(eq(schema.incomingWebhooks.id, id), isNull(schema.incomingWebhooks.revokedAt)) });
      if (!h) throw new Error("Not found");
      await postBotMessage(tx, fx, { conversationId: h.conversationId, text: `Test message from the “${h.name}” webhook — sent from Settings → API & webhooks.`, bot: { name: h.name, via: "webhook", id: h.id } });
    });
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Failed" };
  }
  await runChatEffects(fx);
  return { ok: true, message: "Sent — check the channel." };
}

// ---------- API keys ----------

export async function createKey(form: FormData): Promise<{ ok: true; key: string; name: string } | { ok: false; error: string }> {
  const ctx = await requireAdmin();
  try {
    const { key, row } = await withOrg(ctx.org.id, (tx) => createApiKey(tx, { organizationId: ctx.org.id, name: String(form.get("name") ?? ""), scopes: form.getAll("scopes").map(String), createdBy: ctx.user.id }));
    await audit(getDb(), { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: "integration.api_key_created", targetType: "api_key", targetId: row.id, data: { name: row.name, scopes: row.scopes } });
    return { ok: true, key, name: row.name };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Failed" };
  }
}

export async function revokeKey(id: string): Promise<Result> {
  const ctx = await requireAdmin();
  if (!(await revokeApiKey(getDb(), ctx.org.id, id))) return { ok: false, error: "Not found" };
  await audit(getDb(), { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: "integration.api_key_revoked", targetType: "api_key", targetId: id });
  return { ok: true, message: "Revoked — the key stops working now." };
}

// ---------- outgoing webhooks ----------

export async function createOutgoing(form: FormData): Promise<Result> {
  const ctx = await requireAdmin();
  const name = String(form.get("name") ?? "").trim().slice(0, 60);
  const url = validWebhookUrl(String(form.get("url") ?? ""));
  const events = form.getAll("events").map(String).filter((e): e is OutgoingEvent => (OUTGOING_EVENTS as readonly string[]).includes(e));
  const conversationId = String(form.get("conversationId") ?? "") || null;
  if (!name) return { ok: false, error: "Give it a name" };
  if (!url) return { ok: false, error: "The URL must start with https:// (and not point at a private network)" };
  // Early feedback only: the worker checks the address again on every send (DNS can change).
  if (process.env.NODE_ENV === "production" && !(await assertPublicUrl(new URL(url)).then(() => true, () => false)))
    return { ok: false, error: "The URL must be a public web address (not a private network)" };
  if (!events.length) return { ok: false, error: "Pick at least one event" };
  if (events.includes("message.posted") && !conversationId) return { ok: false, error: "Pick the channel for “New message in a channel”" };
  await withOrg(ctx.org.id, async (tx) => {
    if (conversationId) {
      const c = await tx.query.conversations.findFirst({ where: eq(schema.conversations.id, conversationId) });
      if (!c || c.kind !== "channel") throw new Error("Pick a public channel");
    }
    const [row] = await tx.insert(schema.outgoingWebhooks).values({ organizationId: ctx.org.id, name, url, secret: newSigningSecret(), events, conversationId, createdBy: ctx.user.id }).returning();
    await audit(getDb(), { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: "integration.outgoing_created", targetType: "outgoing_webhook", targetId: row!.id, data: { name, url, events } });
  });
  return { ok: true, message: "Outgoing webhook added." };
}

export async function revealOutgoingSecret(id: string): Promise<{ ok: true; secret: string } | { ok: false; error: string }> {
  const ctx = await requireAdmin();
  const h = await withOrg(ctx.org.id, (tx) => tx.query.outgoingWebhooks.findFirst({ where: eq(schema.outgoingWebhooks.id, id) }));
  return h ? { ok: true, secret: h.secret } : { ok: false, error: "Not found" };
}

export async function toggleOutgoing(id: string, enabled: boolean): Promise<Result> {
  const ctx = await requireAdmin();
  await withOrg(ctx.org.id, (tx) => tx.update(schema.outgoingWebhooks).set({ enabled }).where(eq(schema.outgoingWebhooks.id, id)));
  return { ok: true, message: enabled ? "Turned on." : "Paused." };
}

export async function deleteOutgoing(id: string): Promise<Result> {
  const ctx = await requireAdmin();
  await withOrg(ctx.org.id, (tx) => tx.delete(schema.outgoingWebhooks).where(eq(schema.outgoingWebhooks.id, id)));
  await audit(getDb(), { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: "integration.outgoing_deleted", targetType: "outgoing_webhook", targetId: id });
  return { ok: true, message: "Removed." };
}

/** Send one signed "ping" straight away and report the receiver's answer. */
export async function pingOutgoing(id: string): Promise<Result> {
  const ctx = await requireAdmin();
  const h = await withOrg(ctx.org.id, (tx) => tx.query.outgoingWebhooks.findFirst({ where: eq(schema.outgoingWebhooks.id, id) }));
  if (!h) return { ok: false, error: "Not found" };
  const body = JSON.stringify({ id: `ping-${Date.now()}`, event: "ping", occurredAt: new Date().toISOString(), organizationId: ctx.org.id, data: { message: "Test from JD Connect" } });
  const ts = String(Math.floor(Date.now() / 1000));
  try {
    // Same rules as real deliveries: public addresses only, redirects not followed
    const res = await publicRequest(h.url, {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": "Connect-Webhooks/1.0", "x-connect-event": "ping", "x-connect-timestamp": ts, "x-connect-signature": sign(h.secret, ts, body) },
      body,
      timeoutMs: 10_000,
      allowPrivate: process.env.NODE_ENV !== "production",
    });
    return res.ok ? { ok: true, message: `Delivered — the receiver answered ${res.status}.` } : { ok: false, error: `The receiver answered ${res.status}.` };
  } catch (err) {
    return { ok: false, error: `Couldn't reach it: ${err instanceof Error ? err.message : "failed"}` };
  }
}
