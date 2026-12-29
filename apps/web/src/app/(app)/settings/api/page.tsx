import { redirect } from "next/navigation";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { getDb, isFeatureOn, schema, withOrg } from "@connect/db";
import { permissionsOf } from "@connect/db/people";
import { API_SCOPES } from "@connect/db/schema";
import { ActionButton, ActionForm } from "@/components/action-form";
import { field } from "@/components/ui";
import { Icon } from "@/components/icons";
import { CopyButton, SecretField } from "@/components/settings-copy";
import { PageHead, Pill, Section } from "@/components/settings-ui";
import { btn } from "@/components/ui";
import { requireOrg } from "@/lib/session";
import { IntegrationTabs } from "../integrations/tabs";
import { createIncomingWebhook, regenerateWebhook, revealWebhookUrl, revokeKey, revokeWebhook, sendTestWebhookMessage } from "../integration-actions";
import { CreateKey } from "./create-key";
import { getUserTz } from "../user-tz";

export const dynamic = "force-dynamic";

function ago(d: Date | null) {
  if (!d) return "never";
  const m = Math.round((Date.now() - d.getTime()) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} days ago`;
}
const day = (d: Date, tz: string) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: tz });

export default async function ApiWebhooksPage() {
  const { org, user } = await requireOrg();
  if (!(await permissionsOf(getDb(), org.id, user.id)).has("manage_integrations")) redirect("/settings/profile"); // "Manage integrations"
  const tz = await getUserTz(user.id);
  const appUrl = (process.env.BETTER_AUTH_URL ?? "").replace(/\/$/, "");
  const sample = `curl -X POST <webhook URL> \\\n  -H "Content-Type: application/json" \\\n  -d '{"text":"Deploy #482 finished ✅"}'`;
  const leadsOn = await isFeatureOn(getDb(), org.id, "leads");
  const { hooks, channels, keys, outgoingN, people } = await withOrg(org.id, async (tx) => {
    const hooks = await tx
      .select({ h: schema.incomingWebhooks, channel: schema.conversations.name })
      .from(schema.incomingWebhooks)
      .innerJoin(schema.conversations, eq(schema.conversations.id, schema.incomingWebhooks.conversationId))
      .where(and(eq(schema.incomingWebhooks.organizationId, org.id), isNull(schema.incomingWebhooks.revokedAt)))
      .orderBy(desc(schema.incomingWebhooks.createdAt));
    const channels = await tx
      .select({ id: schema.conversations.id, name: schema.conversations.name, kind: schema.conversations.kind })
      .from(schema.conversations)
      .where(and(eq(schema.conversations.organizationId, org.id), inArray(schema.conversations.kind, ["channel", "private"]), isNull(schema.conversations.archivedAt)))
      .orderBy(asc(schema.conversations.name));
    const keys = await tx.select().from(schema.apiKeys).where(and(eq(schema.apiKeys.organizationId, org.id), isNull(schema.apiKeys.revokedAt))).orderBy(desc(schema.apiKeys.createdAt));
    const ids = [...new Set(keys.map((k) => k.createdBy).filter(Boolean) as string[])];
    const people = ids.length ? await tx.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(inArray(schema.users.id, ids)) : [];
    const outgoingN = (await tx.select({ id: schema.outgoingWebhooks.id }).from(schema.outgoingWebhooks).where(eq(schema.outgoingWebhooks.organizationId, org.id))).length;
    return { hooks, channels, keys, outgoingN, people: new Map(people.map((p) => [p.id, p.name])) };
  });

  return (
    <div className="flex flex-col gap-4">
      <PageHead title="Build your own" subtitle="Webhooks and API keys — post into channels from any system, or use JD Connect’s REST API" actions={<a href="#new-key" className={`${btn.primary} h-9 px-3 text-[13px]`}><Icon name="plus" size={15} />Create key</a>} />
      <IntegrationTabs active="build" installed={(hooks.length + outgoingN > 0 ? 1 : 0) + (keys.length > 0 ? 1 : 0) + (leadsOn ? 1 : 0)} />

      <Section title="Incoming webhooks" desc="Post messages into a channel from CI, monitoring or any tool. Anyone with the URL can post, so keep it secret. Up to 30 messages a minute per webhook.">
        <div className="mt-4 flex flex-col gap-4">
          {hooks.length === 0 && <p className="text-[14px] text-muted">No incoming webhooks yet.</p>}
          {hooks.map(({ h, channel }) => (
            <div key={h.id} className="rounded-[14px] border border-border p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span aria-hidden className="flex h-8 w-8 items-center justify-center rounded-[9px] bg-text font-mono text-[11px] font-extrabold text-surface">{"{ }"}</span>
                <span className="mr-auto text-[15px] font-bold">{h.name} → #{channel}</span>
                <span className="text-[12px] text-muted">{h.useCount} messages · last used {ago(h.lastUsedAt)}</span>
              </div>
              <div className="mt-3 flex flex-col gap-3">
                <SecretField label="Webhook URL" reveal={revealWebhookUrl.bind(null, h.id)} />
                <div>
                  <div className="mb-1.5 flex items-center gap-2"><span className="flex-1 text-[12px] font-bold text-text2">Sample request</span><CopyButton value={sample} label="sample request" text="Copy" /></div>
                  <pre className="overflow-x-auto rounded-lg border border-border bg-code p-3 font-mono text-[12px]">{sample}</pre>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-3">
                <ActionButton action={sendTestWebhookMessage.bind(null, h.id)} label="Send test message" />
                <ActionButton action={regenerateWebhook.bind(null, h.id)} label="Make a new URL" confirm={`Make a new URL for “${h.name}”? Tools using the old URL stop posting until you update them.`} className="text-[13px] font-semibold text-danger" />
                <ActionButton action={revokeWebhook.bind(null, h.id)} label="Revoke" confirm={`Revoke “${h.name}”? It stops posting into #${channel} straight away.`} className="text-[13px] font-semibold text-danger" />
              </div>
            </div>
          ))}
        </div>
        <ActionForm action={createIncomingWebhook} submitLabel="Create webhook" className="mt-5 flex flex-col gap-3 border-t border-border pt-4">
          <h3 className="text-[14px] font-bold">New incoming webhook</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-[13px] font-semibold">
              Name (shown on each message)
              <input name="name" required maxLength={60} placeholder="Deploy alerts" className={`${field} h-9 text-[14px] font-normal`} />
            </label>
            <label className="flex flex-col gap-1 text-[13px] font-semibold">
              Post to channel
              <select name="conversationId" required className={`${field} h-9 text-[14px] font-normal`}>
                {channels.map((c) => <option key={c.id} value={c.id}>{c.kind === "private" ? `${c.name} (private)` : `#${c.name}`}</option>)}
              </select>
            </label>
          </div>
        </ActionForm>
      </Section>

      <Section title="API keys" desc={`Keys act as a bot for ${org.name}. JD Connect stores only a fingerprint of each key — copy it when you create it. Unused keys are flagged after 90 days. Up to 120 requests a minute per key.`}>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-[14px]">
            <thead className="text-[12px] text-muted">
              <tr><th className="py-2 font-semibold">Name</th><th className="font-semibold">Scopes</th><th className="font-semibold">Created</th><th className="font-semibold">Last used</th><th /></tr>
            </thead>
            <tbody>
              {keys.length === 0 && <tr><td colSpan={5} className="py-3 text-muted">No API keys yet.</td></tr>}
              {keys.map((k) => {
                const stale = (k.lastUsedAt ?? k.createdAt).getTime() < Date.now() - 90 * 86400_000;
                return (
                  <tr key={k.id} className="border-t border-border align-top">
                    <td className="py-2"><div className="font-semibold">{k.name}</div><code className="font-mono text-[12px] text-muted">{k.prefix}…</code></td>
                    <td className="py-2"><div className="flex flex-wrap gap-1">{k.scopes.map((s) => <Pill key={s} small tone={s.endsWith(":write") ? "info" : "neutral"}>{s}</Pill>)}</div></td>
                    <td className="py-2 text-text2">{day(k.createdAt, tz)} · {people.get(k.createdBy ?? "") ?? "—"}</td>
                    <td className={`py-2 ${stale ? "font-semibold text-warning" : "text-text2"}`}>{ago(k.lastUsedAt)}{stale ? " · unused 90+ days" : ""}</td>
                    <td className="py-2 text-right"><ActionButton action={revokeKey.bind(null, k.id)} label="Revoke" confirm={`Revoke “${k.name}”? Anything using it stops working straight away.`} className="text-[13px] font-semibold text-danger" /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div id="new-key" className="mt-5 scroll-mt-4 border-t border-border pt-4">
          <h3 className="mb-2 text-[14px] font-bold">New API key</h3>
          <CreateKey scopes={API_SCOPES} />
        </div>
      </Section>

      <Section title="REST API v1" desc={<>Base URL <code className="rounded bg-well px-1.5 font-mono text-[12px]">{appUrl}/api/v1</code> · send <code className="rounded bg-well px-1.5 font-mono text-[12px]">Authorization: Bearer cnk_…</code></>} right={<CopyButton value={`${appUrl}/api/v1`} label="base URL" text="Copy base URL" />}>
        <ul className="mt-3 grid gap-1 font-mono text-[13px]">
          <li>GET  /me</li>
          <li>GET  /channels · channels:read</li>
          <li>POST /messages {"{ channel, text }"} · messages:write</li>
          <li>GET  /tasks · tasks:read — POST /tasks {"{ title, assignees, dueAt, priority }"} · tasks:write</li>
          <li>GET  /leads · leads:read — POST /leads {"{ source, name, phone, email }"} · leads:write</li>
          <li>POST /sales {"{ since, sales }"} · sales:write</li>
          <li>GET  /users · users:read</li>
        </ul>
        <p className="mt-3 text-[12px] text-muted">Outgoing webhooks (JD Connect → your server, signed) are under Apps &amp; integrations → Installed.</p>
      </Section>

      <Section
        id="mcp"
        title="JD Connect an AI assistant (MCP)"
        desc="Let Claude (or ChatGPT and other assistants that support MCP) search your channels, read conversations, post updates and work with tasks and leads — only what the person who made the key can see, never direct messages."
        right={<CopyButton value={`${appUrl}/api/mcp`} label="MCP URL" text="Copy MCP URL" />}
      >
        <div className="mt-2 flex flex-col gap-3 text-[13px] text-text2">
          <p>Server address: <code className="rounded bg-well px-1.5 font-mono text-[12px] text-text">{appUrl}/api/mcp</code></p>
          <ol className="flex list-decimal flex-col gap-1.5 pl-5">
            <li><strong className="text-text">Create a key above</strong> for the person whose access the assistant should have (it acts with their visibility). Pick only the scopes you want: <code className="font-mono text-[12px]">channels:read</code> to read and search, <code className="font-mono text-[12px]">messages:write</code> to post, <code className="font-mono text-[12px]">tasks:read</code> / <code className="font-mono text-[12px]">tasks:write</code>, <code className="font-mono text-[12px]">leads:read</code>.</li>
            <li><strong className="text-text">Claude Desktop or Claude Code:</strong> add a remote MCP server with the address above and the header <code className="font-mono text-[12px]">Authorization: Bearer cnk_…</code> (your key). In Claude Code: <code className="rounded bg-well px-1.5 font-mono text-[12px] text-text">claude mcp add --transport http connect {appUrl}/api/mcp --header &quot;Authorization: Bearer cnk_…&quot;</code></li>
            <li><strong className="text-text">claude.ai (Settings → Connectors → Add custom connector):</strong> needs a server that signs in with OAuth, which JD Connect doesn’t offer yet — use Claude Desktop / Claude Code, or a bridge such as <code className="font-mono text-[12px]">npx mcp-remote {appUrl}/api/mcp --header &quot;Authorization: Bearer cnk_…&quot;</code>.</li>
            <li>Ask something like “What did the sales channel decide yesterday?” or “Create a task for me to call the Delhi supplier on Friday”.</li>
          </ol>
          <p className="text-[12px] text-muted">Same limit as the REST API (120 requests a minute per key). Revoke the key above to cut the assistant off at once. Messages it posts show the key’s name as the sender.</p>
        </div>
      </Section>
    </div>
  );
}
