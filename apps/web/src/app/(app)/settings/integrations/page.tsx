import { redirect } from "next/navigation";
import { and, asc, count, desc, eq, gte, isNull, sql } from "drizzle-orm";
import { getDb, isAdminRole, isFeatureOn, schema, withOrg } from "@connect/db";
import { permissionsOf } from "@connect/db/people";
import { OUTGOING_EVENTS } from "@connect/db/schema";
import { ActionButton, ActionForm } from "@/components/action-form";
import { SecretReveal } from "@/components/secret-reveal";
import { card, field } from "@/components/ui";
import { PageHead, Pill } from "@/components/settings-ui";
import { requireOrg } from "@/lib/session";
import { Directory, type AppCard } from "./directory";
import { IntegrationTabs } from "./tabs";
import { createOutgoing, deleteOutgoing, pingOutgoing, revealOutgoingSecret, toggleOutgoing } from "../integration-actions";

export const dynamic = "force-dynamic";

const EVENT_LABEL: Record<(typeof OUTGOING_EVENTS)[number], string> = {
  "lead.created": "New lead (Leads must be on)",
  "task.created": "Task created",
  "task.completed": "Task done",
  "message.posted": "New message in a channel",
};

function ago(d: Date | null) {
  if (!d) return "never";
  const m = Math.round((Date.now() - d.getTime()) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} days ago`;
}


export default async function IntegrationsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const tab = (await searchParams).tab === "installed" ? "installed" : "directory";
  const { org, role, user } = await requireOrg();
  if (!(await permissionsOf(getDb(), org.id, user.id)).has("manage_integrations")) redirect("/settings/profile"); // "Manage integrations"
  const leadsOn = await isFeatureOn(getDb(), org.id, "leads");
  const leadSources = leadsOn && isAdminRole(role); // Settings → Lead sources stays with owners and admins
  const since = new Date(Date.now() - 24 * 3600_000);
  const { outgoing, failures, channels, incoming, keys, recent } = await withOrg(org.id, async (tx) => ({
    outgoing: await tx.select().from(schema.outgoingWebhooks).where(eq(schema.outgoingWebhooks.organizationId, org.id)).orderBy(desc(schema.outgoingWebhooks.createdAt)),
    failures: await tx
      .select({ webhookId: schema.webhookDeliveries.webhookId, n: count() })
      .from(schema.webhookDeliveries)
      .where(and(eq(schema.webhookDeliveries.organizationId, org.id), gte(schema.webhookDeliveries.createdAt, since), sql`${schema.webhookDeliveries.lastError} is not null`))
      .groupBy(schema.webhookDeliveries.webhookId),
    channels: await tx.select({ id: schema.conversations.id, name: schema.conversations.name }).from(schema.conversations).where(and(eq(schema.conversations.organizationId, org.id), eq(schema.conversations.kind, "channel"), isNull(schema.conversations.archivedAt))).orderBy(asc(schema.conversations.name)),
    incoming: (await tx.select({ n: count() }).from(schema.incomingWebhooks).where(and(eq(schema.incomingWebhooks.organizationId, org.id), isNull(schema.incomingWebhooks.revokedAt))))[0]?.n ?? 0,
    keys: (await tx.select({ n: count() }).from(schema.apiKeys).where(and(eq(schema.apiKeys.organizationId, org.id), isNull(schema.apiKeys.revokedAt))))[0]?.n ?? 0,
    recent: await tx.select().from(schema.webhookDeliveries).where(eq(schema.webhookDeliveries.organizationId, org.id)).orderBy(desc(schema.webhookDeliveries.createdAt)).limit(10),
  }));
  const failMap = new Map(failures.map((f) => [f.webhookId, f.n]));
  const attention = outgoing.filter((o) => o.enabled && o.lastErrorAt && (!o.lastOkAt || o.lastErrorAt > o.lastOkAt));

  const apps: AppCard[] = [
    { mark: "{ }", tone: "bg-text text-surface", name: "Webhooks", blurb: "Send and receive events to connect anything.", category: "Developer", state: incoming + outgoing.length > 0 ? "installed" : "add", href: "/settings/api" },
    { mark: "API", tone: "bg-brand text-on-brand", name: "REST API", blurb: "Organisation keys for scripts, CRMs and Zapier-style tools.", category: "Developer", state: keys > 0 ? "installed" : "add", href: "/settings/api" },
    ...(leadSources ? [{ mark: "LD", tone: "bg-warning text-on-brand", name: "Lead sources", blurb: "Websites that send leads into JD Connect (two-way sync).", category: "Sales", state: "installed" as const, href: "/settings/lead-sources" }] : []),
    { mark: "@", tone: "bg-success text-on-brand", name: "Email to channel", blurb: "Forward emails to a channel address.", category: "Files", state: "soon" },
    { mark: "G", tone: "bg-info text-on-brand", name: "Google Drive", blurb: "Share files with live previews and access checks.", category: "Files", state: "soon" },
    { mark: "GH", tone: "bg-text text-surface", name: "GitHub", blurb: "PR, issue and build updates in channels; create tasks from issues.", category: "Developer", state: "soon" },
    { mark: "R", tone: "bg-info text-on-brand", name: "Razorpay alerts", blurb: "Payment, refund and settlement alerts to #finance.", category: "Finance", state: "soon" },
    { mark: "RSS", tone: "bg-warning text-on-brand", name: "RSS", blurb: "Post new items from any feed into a channel.", category: "Files", state: "soon" },
    { mark: "JD", tone: "bg-brand text-on-brand", name: "JD CRM", blurb: "Lead and order updates; create follow-up tasks from deals.", category: "Sales", state: "soon" },
  ];
  const installedApps = apps.filter((a) => a.state === "installed");

  return (
    <div className="flex flex-col gap-4">
      <PageHead title="Apps & integrations" subtitle="JD Connect your tools to channels and tasks" />
      <IntegrationTabs active={tab} installed={installedApps.length} />

      <section className={`${card} rounded-2xl p-[22px]`}>
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 className="mr-auto text-[16px] font-bold">Integration health</h2>
          <Pill tone={attention.length ? "danger" : "success"}>{attention.length ? `${attention.length} need${attention.length === 1 ? "s" : ""} attention` : "All healthy"}</Pill>
        </div>
        <ul className="mt-3 flex flex-col divide-y divide-border">
          {outgoing.length === 0 && <li className="py-2 text-[14px] text-muted">No outgoing webhooks yet.</li>}
          {outgoing.map((o) => {
            const failing = attention.includes(o);
            return (
              <li key={o.id} className="flex flex-wrap items-center gap-2 py-2 text-[14px]">
                <span className="mr-auto"><span className="font-semibold">Webhook · {o.name}</span> <span className="text-text2">→ {new URL(o.url).host}</span><br />
                  <span className="text-[12px] text-muted">{failMap.get(o.id) ? `${failMap.get(o.id)} failures in 24 h · last error ${o.lastError}` : `Last delivered ${ago(o.lastOkAt)}`}</span></span>
                <Pill tone={!o.enabled ? "neutral" : failing ? "danger" : "success"}>{!o.enabled ? "Paused" : failing ? "Failing" : "Healthy"}</Pill>
              </li>
            );
          })}
        </ul>
      </section>

      {tab === "directory" ? (
        <section className={`${card} rounded-2xl p-[18px]`}>
          <Directory apps={apps} />
        </section>
      ) : (
        <section className={`${card} rounded-2xl p-[18px]`}>
          <h2 className="mb-3 text-[16px] font-bold">Installed ({installedApps.length})</h2>
          <Directory apps={installedApps} />
        </section>
      )}

      {tab === "installed" && (
      <section className={`${card} rounded-2xl p-[22px]`}>
        <h2 className="text-[16px] font-bold">Outgoing webhooks</h2>
        <p className="text-[13px] text-text2">JD Connect sends signed JSON to your URL when something happens — for a CRM, a sheet or Zapier/Make. Retries for about 2 hours if your server is down. JD Connect support can send your developer the message format and how to check the signature.</p>
        <div className="mt-4 flex flex-col gap-4">
          {outgoing.map((o) => (
            <div key={o.id} className="rounded-md border border-border p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="mr-auto text-[15px] font-bold">{o.name}</span>
                <code className="font-mono text-[12px] text-text2 break-all">{o.url}</code>
              </div>
              <div className="mt-2 flex flex-wrap gap-1">{o.events.map((e) => <code key={e} className="rounded bg-well px-1.5 font-mono text-[12px]">{e}{e === "message.posted" ? ` · #${channels.find((c) => c.id === o.conversationId)?.name ?? "?"}` : ""}</code>)}</div>
              <div className="mt-3 text-[14px]"><span className="text-[12px] font-semibold text-muted">Signing secret </span><SecretReveal reveal={revealOutgoingSecret.bind(null, o.id)} /></div>
              <div className="mt-3 flex flex-wrap gap-3">
                <ActionButton action={pingOutgoing.bind(null, o.id)} label="Send test" />
                <ActionButton action={toggleOutgoing.bind(null, o.id, !o.enabled)} label={o.enabled ? "Pause" : "Turn on"} />
                <ActionButton action={deleteOutgoing.bind(null, o.id)} label="Remove" confirm={`Remove “${o.name}”?`} className="text-[13px] font-semibold text-danger" />
              </div>
            </div>
          ))}
        </div>
        {recent.length > 0 && (
          <details className="mt-4">
            <summary className="cursor-pointer text-[13px] font-semibold">Recent deliveries</summary>
            <ul className="mt-2 grid gap-1 text-[13px]">
              {recent.map((d) => (
                <li key={d.id} className="flex flex-wrap gap-2">
                  <code className="font-mono text-[12px]">{d.event}</code>
                  <span className={d.status === "ok" ? "text-success" : d.status === "failed" ? "text-danger" : "text-text2"}>{d.status}{d.responseStatus ? ` · ${d.responseStatus}` : ""}{d.lastError && d.status !== "ok" ? ` · ${d.lastError}` : ""}</span>
                  <span className="text-muted">{ago(d.createdAt)} · {d.attempts} tries</span>
                </li>
              ))}
            </ul>
          </details>
        )}
        <ActionForm action={createOutgoing} submitLabel="Add outgoing webhook" className="mt-5 flex flex-col gap-3 border-t border-border pt-4">
          <h3 className="text-[14px] font-bold">New outgoing webhook</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-[13px] font-semibold">Name<input name="name" required maxLength={60} placeholder="CRM sync" className={`${field} h-9 text-[14px] font-normal`} /></label>
            <label className="flex flex-col gap-1 text-[13px] font-semibold">URL (https)<input name="url" required type="url" placeholder="https://example.com/connect-hook" className={`${field} h-9 text-[14px] font-normal`} /></label>
          </div>
          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1 text-[13px] font-semibold">Send when</legend>
            {OUTGOING_EVENTS.filter((e) => e !== "lead.created" || leadsOn).map((e) => (
              <label key={e} className="flex items-center gap-2 text-[14px]"><input type="checkbox" name="events" value={e} className="h-4 w-4 accent-[var(--c-brand)]" />{EVENT_LABEL[e]}</label>
            ))}
          </fieldset>
          <label className="flex flex-col gap-1 text-[13px] font-semibold sm:max-w-xs">Channel (for “New message in a channel”)
            <select name="conversationId" className={`${field} h-9 text-[14px] font-normal`}>
              <option value="">—</option>
              {channels.map((c) => <option key={c.id} value={c.id}>#{c.name}</option>)}
            </select>
          </label>
        </ActionForm>
      </section>
      )}
    </div>
  );
}
