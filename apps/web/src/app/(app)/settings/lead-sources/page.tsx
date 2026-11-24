import { redirect } from "next/navigation";
import { count, eq, gte, and } from "drizzle-orm";
import { isAdminRole, schema, withOrg } from "@connect/db";
import { ActionButton, ActionForm } from "@/components/action-form";
import { SecretReveal } from "@/components/secret-reveal";
import { field } from "@/components/ui";
import { Icon } from "@/components/icons";
import { SiteBadge } from "@/components/leads/leads-head";
import { assignableMembers, fmtTime, requireLeads } from "@/lib/leads";
import { regenerateSecret, revealSecret, saveSource, sendTestLead } from "../lead-actions";

const TZ = "Asia/Kolkata";

function ago(d: Date | null) {
  if (!d) return null;
  const m = Math.round((Date.now() - d.getTime()) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} days ago`;
}

export default async function LeadSourcesPage() {
  const { org, role } = await requireLeads();
  if (!isAdminRole(role)) redirect("/leads");
  const appUrl = (process.env.BETTER_AUTH_URL ?? "").replace(/\/$/, "");
  const since = new Date(Date.now() - 24 * 3600_000);
  const { sources, members, rotation, today } = await withOrg(org.id, async (tx) => ({
    sources: await tx.select().from(schema.leadSources).where(eq(schema.leadSources.organizationId, org.id)).orderBy(schema.leadSources.name),
    members: await assignableMembers(tx, org.id),
    rotation: await tx.select().from(schema.leadSourceMembers),
    today: await tx.select({ sourceId: schema.leads.sourceId, n: count() }).from(schema.leads).where(and(gte(schema.leads.receivedAt, since), eq(schema.leads.test, false))).groupBy(schema.leads.sourceId),
  }));

  const chip = (ok: boolean | null, text: string) => (
    <span className={`rounded-full px-2 py-0.5 text-[12px] font-semibold ${ok === null ? "bg-well text-muted" : ok ? "bg-success-tint text-success" : "bg-danger-tint text-danger"}`}>{text}</span>
  );

  const pill = (tone: "success" | "warning" | "danger" | "neutral", text: string) => (
    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${tone === "success" ? "bg-success-tint text-success" : tone === "warning" ? "bg-warn-tint text-warning" : tone === "danger" ? "bg-danger-tint text-danger" : "bg-hover text-text2"}`}>{text}</span>
  );
  const ini = (n: string) => n.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

  return (
    // Design board "Settings · Lead sources": a summary card per website, then each site's intake + assignment settings
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-[24px] leading-[30px] font-bold">Lead sources</h1>
        <p className="mt-0.5 text-[13px] text-text2">Websites that send leads into Connect</p>
      </div>
      <div className="flex items-center gap-2 rounded-xl bg-tint px-4 py-2.5 text-[13px] font-medium text-brand-text">
        <Icon name="info" size={16} />Lead sources is switched on for {org.name} only. Other organisations on Connect don’t see it.
      </div>
      <div className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-3">
        {sources.map((s) => {
          const syncBad = s.syncEnabled && s.lastSyncErrorAt && (!s.lastSyncOkAt || s.lastSyncErrorAt > s.lastSyncOkAt);
          const pool = members.filter((m) => rotation.some((r) => r.sourceId === s.id && r.userId === m.userId));
          return (
            <article key={s.id} className="flex flex-col gap-3 rounded-[14px] border border-border bg-surface p-4">
              <div className="flex items-center gap-3">
                <SiteBadge short={s.short} name={s.name} size={40} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[15px] font-bold">{s.name}</div>
                  <div className="truncate text-[12px] text-text2">{s.domain}</div>
                </div>
                {pill(s.enabled ? "success" : "neutral", s.enabled ? "Active" : "Paused")}
              </div>
              <div className="flex flex-col gap-1.5 text-[13px]">
                <div className="flex items-center gap-2"><Icon name="zap" size={14} strokeWidth={2} className={s.lastReceivedAt ? "text-success" : "text-muted"} /><span className="flex-1">Website form</span>{pill(s.lastReceivedAt ? "success" : "neutral", s.lastReceivedAt ? `Receiving · ${ago(s.lastReceivedAt)}` : "Nothing yet")}</div>
                <div className="flex items-center gap-2"><Icon name="mail" size={14} strokeWidth={2} className="text-muted" /><span className="flex-1">Email backup</span>{pill("neutral", "Not set up")}</div>
                <div className="flex items-center gap-2"><Icon name="reply" size={14} strokeWidth={2} className="text-text2" /><span className="flex-1">Sync to site dashboard</span>{pill(!s.syncEnabled ? "neutral" : syncBad ? "danger" : s.lastSyncOkAt ? "success" : "neutral", !s.syncEnabled ? "Off" : syncBad ? "Failing · retrying" : s.lastSyncOkAt ? `Synced ${ago(s.lastSyncOkAt)}` : "On")}</div>
              </div>
              <div className="flex items-center gap-2 border-t border-border pt-2.5">
                <span className="flex -space-x-1.5">{pool.slice(0, 4).map((m) => <span key={m.userId} title={m.name || m.email} className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-tint text-[9px] font-bold text-brand-text ring-2 ring-surface">{ini(m.name || m.email)}</span>)}</span>
                <span className="flex-1 text-[12px] text-text2">{s.assignmentMode === "round_robin" ? `${pool.length} in rotation` : "Manual assignment"}</span>
                <span className="tnum text-[12px] font-bold">{today.find((t) => t.sourceId === s.id)?.n ?? 0} today</span>
              </div>
            </article>
          );
        })}
      </div>
      {sources.map((s) => {
        const syncOk = s.syncEnabled ? (s.lastSyncErrorAt && (!s.lastSyncOkAt || s.lastSyncErrorAt > s.lastSyncOkAt) ? false : s.lastSyncOkAt ? true : null) : null;
        const inRotation = new Set(rotation.filter((r) => r.sourceId === s.id).map((r) => r.userId));
        return (
          <section key={s.id} className="rounded-2xl border border-border bg-surface p-5">
            <div className="flex flex-wrap items-center gap-3">
              <SiteBadge short={s.short} name={s.name} size={36} />
              <div className="mr-auto">
                <h2 className="text-[15px] font-bold">Intake · {s.name}</h2>
                <div className="text-[13px] text-text2">{s.domain} · {today.find((t) => t.sourceId === s.id)?.n ?? 0} leads in the last 24 h</div>
              </div>
              {chip(s.lastReceivedAt ? true : null, s.lastReceivedAt ? `Receiving · last ${ago(s.lastReceivedAt)}` : "No leads received yet")}
              {chip(syncOk, !s.syncEnabled ? "Sync to site: off" : syncOk === false ? `Sync failing · ${ago(s.lastSyncErrorAt)}` : syncOk ? `Synced ${ago(s.lastSyncOkAt)}` : "Sync on · nothing sent yet")}
            </div>
            {syncOk === false && s.lastSyncError && <p className="mt-2 text-[13px] text-danger">Last error: {s.lastSyncError}</p>}

            <dl className="mt-4 grid gap-3 text-[14px]">
              <div>
                <dt className="text-[12px] font-semibold text-muted">Webhook URL (CONNECT_LEAD_WEBHOOK_URL on the website)</dt>
                <dd><code className="rounded bg-well px-2 py-1 font-mono text-[12px] break-all">{appUrl}/api/hooks/leads/{s.id}</code></dd>
              </div>
              <div>
                <dt className="text-[12px] font-semibold text-muted">Secret (CONNECT_LEAD_SECRET on the website)</dt>
                <dd className="flex flex-wrap items-center gap-3">
                  <SecretReveal reveal={revealSecret.bind(null, s.id)} />
                  <ActionButton action={regenerateSecret.bind(null, s.id)} label="Make a new secret" confirm={`Make a new secret for ${s.name}? The website stops sending leads until its CONNECT_LEAD_SECRET is updated.`} className="text-[13px] font-semibold text-danger" />
                </dd>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <ActionButton action={sendTestLead.bind(null, s.id)} label="Send test lead" />
                <span className="text-[12px] text-muted">Creates a lead marked “test” through the same path as a real one (not sent back to the site).</span>
              </div>
            </dl>

            <ActionForm action={saveSource.bind(null, s.id)} submitLabel="Save" className="mt-5 flex flex-col gap-4 border-t border-border pt-4">
              <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" name="enabled" defaultChecked={s.enabled} className="h-4 w-4 accent-[var(--c-brand)]" />Accept leads from this website</label>
              <fieldset className="flex flex-col gap-2">
                <legend className="text-[14px] font-bold">Sync back to the website dashboard</legend>
                <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" name="syncEnabled" defaultChecked={s.syncEnabled} className="h-4 w-4 accent-[var(--c-brand)]" />Send status, assignee, follow-up and notes to {s.domain}</label>
                <label className="text-[13px] font-semibold" htmlFor={`sync-${s.id}`}>Site endpoint</label>
                <input id={`sync-${s.id}`} name="syncUrl" defaultValue={s.syncUrl ?? ""} placeholder={`https://${s.domain}/api/connect/sync`} className={`${field} h-9 text-[14px]`} />
                <p className="text-[12px] text-muted">Retries for 24 hours if the site is down. Turn on only after the website’s Connect update is live.</p>
              </fieldset>
              <fieldset className="flex flex-col gap-2">
                <legend className="text-[14px] font-bold">Assignment</legend>
                <label className="flex items-center gap-2 text-[14px]"><input type="radio" name="assignmentMode" value="manual" defaultChecked={s.assignmentMode === "manual"} className="accent-[var(--c-brand)]" />Manual — new leads stay Unassigned until an admin assigns them</label>
                <label className="flex items-center gap-2 text-[14px]"><input type="radio" name="assignmentMode" value="round_robin" defaultChecked={s.assignmentMode === "round_robin"} className="accent-[var(--c-brand)]" />Round-robin among the people below who are on shift and not Away</label>
                <div className="text-[13px] font-semibold">Rotation (also used when “move to the next person” is on in Leads settings)</div>
                <div className="flex flex-wrap gap-3">
                  {members.map((m) => (
                    <label key={m.userId} className="flex items-center gap-2 text-[14px]">
                      <input type="checkbox" name="rotation" value={m.userId} defaultChecked={inRotation.has(m.userId)} className="h-4 w-4 accent-[var(--c-brand)]" />
                      {m.name || m.email}{m.status === "away" ? <span className="text-muted"> (away)</span> : null}
                    </label>
                  ))}
                </div>
              </fieldset>
            </ActionForm>
            {s.lastSyncOkAt && <p className="mt-2 text-[12px] text-muted">Last successful sync {fmtTime(s.lastSyncOkAt, TZ, true)} IST</p>}
          </section>
        );
      })}
    </div>
  );
}
