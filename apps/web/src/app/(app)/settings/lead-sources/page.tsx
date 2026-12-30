import Link from "next/link";
import { redirect } from "next/navigation";
import { and, count, desc, eq, gte, inArray, isNotNull, isNull } from "drizzle-orm";
import { isAdminRole, schema, withOrg } from "@connect/db";
import { getLeadSettings, isOnShift } from "@connect/db/leads";
import { ActionButton, ActionForm } from "@/components/action-form";
import { Icon } from "@/components/icons";
import { SiteBadge } from "@/components/leads/leads-head";
import { CopyField, SecretField } from "@/components/settings-copy";
import { Avatar, PageHead, Pill, Section, SRow } from "@/components/settings-ui";
import { SaveSwitch, Switch } from "@/components/switch";
import { btn, field } from "@/components/ui";
import { assignableMembers, fmtTime, KIND_LABEL, requireLeads } from "@/lib/leads";
import { SaveSegment } from "../appearance/appearance-controls";
import { regenerateSecret, revealSecret, saveSyncUrl, sendTestLead, setSourceEnabled, setSourceMode, setSourceAi, saveAiName, setSourceSync } from "../lead-actions";
import { RotationCheck } from "./rotation-check";
import { getTimePrefs } from "@/lib/time-prefs";
import { getUserTz } from "../user-tz";

export const dynamic = "force-dynamic";

function ago(d: Date | null) {
  if (!d) return null;
  const m = Math.round((Date.now() - d.getTime()) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} days ago`;
}

type LeadRow = typeof schema.leads.$inferSelect;
/** The lead contract's fields (docs/LEAD_SYNC_API.md) → what Connect saves them as. Fixed — not editable per site. */
const MAPPING: { key: keyof LeadRow; form: string; label: string }[] = [
  { key: "name", form: "name", label: "Customer name" },
  { key: "phone", form: "phone", label: "Phone" },
  { key: "email", form: "email", label: "Email" },
  { key: "partType", form: "partType", label: "Part" },
  { key: "vehicle", form: "vehicle", label: "Vehicle" },
  { key: "vin", form: "vin", label: "VIN" },
  { key: "zip", form: "zip", label: "ZIP (city and state worked out)" },
  { key: "message", form: "message", label: "Customer note" },
  { key: "kind", form: "kind", label: "Lead type" },
];

export default async function LeadSourcesPage() {
  const { org, role, user } = await requireLeads();
  const { clock } = await getTimePrefs(user.id);
  const tz = await getUserTz(user.id);
  if (!isAdminRole(role)) redirect("/leads");
  const appUrl = (process.env.BETTER_AUTH_URL ?? "").replace(/\/$/, "");
  const support = process.env.SUPPORT_EMAIL || "support@jdconnect.in";
  const since = new Date(Date.now() - 24 * 3600_000);
  const { sources, members, rotation, today, latest, openByPerson, settings } = await withOrg(org.id, async (tx) => {
    const sources = await tx.select().from(schema.leadSources).where(eq(schema.leadSources.organizationId, org.id)).orderBy(schema.leadSources.name);
    const latest = new Map<string, LeadRow>();
    for (const s of sources) {
      const [l] = await tx.select().from(schema.leads).where(eq(schema.leads.sourceId, s.id)).orderBy(desc(schema.leads.receivedAt)).limit(1);
      if (l) latest.set(s.id, l);
    }
    return {
      sources,
      latest,
      members: await assignableMembers(tx, org.id),
      rotation: await tx.select().from(schema.leadSourceMembers).where(eq(schema.leadSourceMembers.organizationId, org.id)),
      today: await tx.select({ sourceId: schema.leads.sourceId, n: count() }).from(schema.leads).where(and(gte(schema.leads.receivedAt, since), isNull(schema.leads.deletedAt), eq(schema.leads.test, false))).groupBy(schema.leads.sourceId),
      openByPerson: await tx
        .select({ userId: schema.leads.assignedTo, n: count() })
        .from(schema.leads)
        .where(and(eq(schema.leads.organizationId, org.id), isNotNull(schema.leads.assignedTo), isNull(schema.leads.deletedAt), inArray(schema.leads.status, ["new", "contacted", "quoted"])))
        .groupBy(schema.leads.assignedTo),
      settings: await getLeadSettings(tx, org.id),
    };
  });
  const onShift = isOnShift(settings);
  const open = (id: string) => openByPerson.find((o) => o.userId === id)?.n ?? 0;
  const todayN = (id: string) => today.find((t) => t.sourceId === id)?.n ?? 0;
  const syncState = (s: (typeof sources)[number]) =>
    !s.syncEnabled ? null : s.lastSyncErrorAt && (!s.lastSyncOkAt || s.lastSyncErrorAt > s.lastSyncOkAt) ? false : s.lastSyncOkAt ? true : undefined;

  return (
    // Design board "Settings · Lead sources": a summary card per website, then each site's intake + assignment
    <div className="flex flex-col gap-4">
      <PageHead
        title="Lead sources"
        subtitle="Websites that send leads into JD Connect"
        actions={<a href={`mailto:${support}?subject=${encodeURIComponent("Add a website to JD Connect Lead sources")}`} title="Adding a website needs a small change on that site — write to support and we’ll set it up" className={`${btn.primary} h-9 px-3 text-[13px]`}><Icon name="plus" size={15} />Add website</a>}
      />
      <div className="flex items-center gap-2.5 rounded-xl bg-tint px-3.5 py-3 text-[13px] font-semibold text-brand-text">
        <Icon name="info" size={16} strokeWidth={2} /><span className="flex-1">Lead sources is switched on for {org.name} only. Other organisations on JD Connect don’t see it. To add a website, write to {support} — it needs a small change on that site.</span>
      </div>

      <div className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-3">
        {sources.map((s) => {
          const sync = syncState(s);
          const pool = members.filter((m) => rotation.some((r) => r.sourceId === s.id && r.userId === m.userId));
          return (
            <article key={s.id} className="flex flex-col gap-3 rounded-[14px] border border-border bg-surface p-4">
              <div className="flex items-center gap-3">
                <SiteBadge short={s.short} name={s.name} size={40} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[15px] font-bold">{s.name}</div>
                  <div className="truncate text-[12px] text-text2">{s.domain}</div>
                </div>
                <SaveSwitch on={s.enabled} action={setSourceEnabled.bind(null, s.id)} label={`Accept leads from ${s.name}`} confirmOff={`Stop accepting leads from ${s.name}? New form submissions from the site will be refused until you switch it back on.`} />
              </div>
              <div className="flex flex-col gap-1.5 text-[13px]">
                <div className="flex items-center gap-2"><Icon name="zap" size={14} strokeWidth={2} className={s.lastReceivedAt ? "text-success" : "text-muted"} /><span className="flex-1">Website form</span><Pill small tone={!s.enabled ? "neutral" : s.lastReceivedAt ? "success" : "neutral"}>{!s.enabled ? "Paused" : s.lastReceivedAt ? `Receiving · ${ago(s.lastReceivedAt)}` : "Nothing yet"}</Pill></div>
                <div className="flex items-center gap-2"><Icon name="mail" size={14} strokeWidth={2} className="text-muted" /><span className="flex-1">Email backup</span><Pill small>Not set up</Pill></div>
                <div className="flex items-center gap-2"><Icon name="reply" size={14} strokeWidth={2} className="text-text2" /><span className="flex-1">Sync to site dashboard</span><Pill small tone={sync === null ? "neutral" : sync === false ? "danger" : sync ? "success" : "neutral"}>{sync === null ? "Off" : sync === false ? "Failing · retrying" : sync ? `Synced ${ago(s.lastSyncOkAt)}` : "On"}</Pill></div>
              </div>
              <div className="flex items-center gap-2 border-t border-border pt-2.5">
                <span className="flex -space-x-1.5">{pool.slice(0, 4).map((m) => <span key={m.userId} title={m.name || m.email} className="rounded-full ring-2 ring-surface"><Avatar name={m.name || m.email} size={24} /></span>)}</span>
                <span className="flex-1 text-[12px] text-text2">{s.assignmentMode === "round_robin" ? `${pool.length} in rotation` : "Manual assignment"}</span>
                <span className="tnum text-[12px] font-bold">{todayN(s.id)} today</span>
              </div>
            </article>
          );
        })}
      </div>

      {sources.map((s) => {
        const sync = syncState(s);
        const inRotation = new Set(rotation.filter((r) => r.sourceId === s.id).map((r) => r.userId));
        const last = latest.get(s.id);
        const value = (k: keyof LeadRow) => {
          const v = last?.[k];
          if (v === null || v === undefined || v === "") return "—";
          return k === "kind" ? (KIND_LABEL[String(v)] ?? String(v)) : String(v).slice(0, 60);
        };
        return (
          <div key={s.id} className="flex flex-col items-start gap-4 lg:flex-row">
            <div className="flex w-full min-w-0 flex-col gap-4 lg:flex-[1.15]">
              <Section title={`Intake · ${s.name}`} desc="The website sends each new form submission here straight away. Lead-alert emails as a backup aren’t set up yet." right={<ActionButton action={sendTestLead.bind(null, s.id)} label="Send test lead" />}>
                <div className="mt-3 flex flex-col gap-3">
                  <CopyField label="Form webhook URL (CONNECT_LEAD_WEBHOOK_URL)" value={`${appUrl}/api/hooks/leads/${s.id}`} />
                  <SecretField label="Secret (CONNECT_LEAD_SECRET)" reveal={revealSecret.bind(null, s.id)} />
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px] text-muted">
                  <span className="flex-1">A test lead goes through the same path as a real one, is marked “test” and isn’t sent back to the site.</span>
                  <ActionButton action={regenerateSecret.bind(null, s.id)} label="Make a new secret" confirm={`Make a new secret for ${s.name}? The website stops sending leads until its CONNECT_LEAD_SECRET is updated.`} className="text-[12px] font-semibold text-danger" />
                </div>
                <div className="-mx-[22px] mt-3.5 overflow-x-auto">
                  <table className="w-full text-[13px]">
                    <thead><tr className="text-left text-[12px] text-muted"><th className="px-[22px] py-2 font-semibold">Form field</th><th className="px-3 py-2 font-semibold">Last value received</th><th className="px-3 py-2 font-semibold">Saved as</th></tr></thead>
                    <tbody>
                      {MAPPING.map((m) => (
                        <tr key={m.form} className="border-t border-border">
                          <td className="px-[22px] py-2 font-mono text-[12px]">{m.form}</td>
                          <td className="max-w-[220px] truncate px-3 py-2 text-text2">{value(m.key)}</td>
                          <td className="px-3 py-2 font-semibold">{m.label}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-2.5 text-[12px] text-muted">
                  {last ? `Values from the latest lead (${fmtTime(last.receivedAt, tz, true, clock)}${last.test ? ", test" : ""}).` : "No leads yet — values appear after the first one."} The same customer (phone or email) within 24 hours is linked to the earlier lead.
                </p>
              </Section>

              <Section title={`AI texts · ${s.name}`} desc={`${s.aiName} knows only ${s.name}: its parts, prices and rules. She never names another website.`}>
                <SRow label="Who she texts" desc={settings.aiTextsSince ? "Test = only the test numbers in Leads settings" : <>Nobody yet: AI texts are switched off in <Link href="/settings/leads" className="font-semibold text-brand-text">Leads settings</Link></>}>
                  <SaveSegment label={`AI texts for ${s.name}`} options={[["off", "Off"], ["test", "Test"], ["on", "Everyone"]]} value={s.aiMode} action={setSourceAi.bind(null, s.id)} />
                </SRow>
                <div className="py-3.5">
                  <ActionForm action={saveAiName.bind(null, s.id)} submitLabel="Save name" className="flex flex-col gap-1.5">
                    <label className="text-[14px] font-semibold" htmlFor={`ai-${s.id}`}>Her name</label>
                    <input id={`ai-${s.id}`} name="aiName" defaultValue={s.aiName} maxLength={20} className={`${field} h-9 max-w-[220px]`} />
                    <span className="text-[12px] text-muted">Her first text says “{s.aiName}, the AI assistant”.</span>
                  </ActionForm>
                </div>
              </Section>

              <Section title="Sync back to the website dashboard" desc="Temporary — turn off once JD Connect is the only dashboard.">
                <SRow label={`Send status and notes to ${s.domain}`} desc="Every status change, assignee, follow-up and note is posted to the site so both dashboards match">
                  <SaveSwitch on={s.syncEnabled} action={setSourceSync.bind(null, s.id)} label={`Send status and notes to ${s.domain}`} disabled={!s.syncUrl && !s.syncEnabled} title={!s.syncUrl ? "Add the site endpoint first" : undefined} />
                </SRow>
                <div className="border-b border-border py-3.5">
                  <ActionForm action={saveSyncUrl.bind(null, s.id)} submitLabel="Save endpoint" className="flex flex-col gap-1.5">
                    <label className="text-[14px] font-semibold" htmlFor={`sync-${s.id}`}>Site endpoint</label>
                    <input id={`sync-${s.id}`} name="syncUrl" defaultValue={s.syncUrl ?? ""} placeholder={`https://${s.domain}/api/connect/sync`} className={`${field} h-9 font-mono text-[12px]`} />
                  </ActionForm>
                </div>
                <SRow label="Last sync" desc="Retries for 24 hours if the site is down" last>
                  <Pill tone={sync === false ? "danger" : sync ? "success" : "neutral"}>{sync === null ? "Off" : sync === false ? `Failing · ${ago(s.lastSyncErrorAt)}` : sync ? `OK · ${ago(s.lastSyncOkAt)}` : "Nothing sent yet"}</Pill>
                </SRow>
                {sync === false && s.lastSyncError && <p className="mt-1 text-[13px] text-danger">Last error: {s.lastSyncError}</p>}
              </Section>
            </div>

            <Section className="w-full lg:flex-1" title={`Assignment · ${s.name}`} desc="Who receives new leads from this site.">
              <ul className="mt-1">
                {members.map((m) => {
                  const away = m.status === "away";
                  return (
                    <li key={m.userId} className="flex items-center gap-3 border-b border-border py-2">
                      <RotationCheck sourceId={s.id} userId={m.userId} name={m.name || m.email} on={inRotation.has(m.userId)} />
                      <Avatar name={m.name || m.email} size={28} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-semibold">{m.name || m.email}</span>
                        <span className="block text-[12px] text-text2">{open(m.userId) ? `${open(m.userId)} open lead${open(m.userId) === 1 ? "" : "s"}` : "No open leads"}</span>
                      </span>
                      <Pill small tone={away ? "warning" : onShift ? "success" : "neutral"}>{away ? (inRotation.has(m.userId) ? "Away · skipped" : "Away") : onShift ? "On shift" : "Off shift"}</Pill>
                    </li>
                  );
                })}
                {members.length === 0 && <li className="py-3 text-[13px] text-muted">No one to assign yet — invite your sales team in Members.</li>}
              </ul>
              <SRow label="Rotation" desc={s.assignmentMode === "round_robin" ? "Round-robin among the ticked people. A customer who already has an agent here (same phone number) goes back to that agent." : "New leads stay Unassigned until someone assigns them"}>
                <SaveSegment label={`Assignment for ${s.name}`} options={[["round_robin", "Round-robin"], ["manual", "Manual"]]} value={s.assignmentMode} action={setSourceMode.bind(null, s.id)} />
              </SRow>
              <SRow label="Only people on shift" desc="Round-robin skips anyone Away or outside shift hours (a returning customer stays with their own agent)">
                <Switch checked disabled label="Only people on shift (always on)" title="Always on" />
              </SRow>
              <SRow label="Shift hours" desc={<>For all websites · change in <Link href="/settings/leads" className="font-semibold text-brand-text">Leads settings</Link></>}>
                <span className="tnum rounded-lg border border-border2 px-2.5 py-1.5 text-[13px] font-semibold">{settings.shiftStart} – {settings.shiftEnd} IST</span>
              </SRow>
              <SRow label="First reply time limit" desc={settings.reassignOnMiss ? "Then move to the next person and alert admins" : "Then alert admins"} last>
                <Link href="/settings/leads" className="tnum rounded-lg border border-border2 px-2.5 py-1.5 text-[13px] font-semibold hover:bg-hover">{settings.replyLimitMinutes} minutes</Link>
              </SRow>
            </Section>
          </div>
        );
      })}
    </div>
  );
}
