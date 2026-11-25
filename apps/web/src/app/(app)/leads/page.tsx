import Link from "next/link";
import { withOrg } from "@connect/db";
import { TZ_LABEL, leadLabel } from "@connect/db/leads";
import { AssignControl, LeadMoreMenu, LogReplyButtons, UpdateForm } from "@/components/leads/lead-controls";
import { ReplyTimer } from "@/components/leads/timer";
import { LeadsShift, LeadsTabs, SiteBadge } from "@/components/leads/leads-head";
import { Icon } from "@/components/icons";
import { btn } from "@/components/ui";
import {
  assignableMembers,
  fmtTime,
  getLeadDetail,
  KIND_LABEL,
  leadCounts,
  listLeads,
  requireLeads,
  STATUS_LABEL,
  VIEW_LABEL,
  VIEWS,
  type LeadView,
} from "@/lib/leads";
import { schema } from "@connect/db";
import { eq } from "drizzle-orm";
import { getTimePrefs } from "@/lib/time-prefs";
import type { Clock } from "@/lib/time-format";

export const dynamic = "force-dynamic";

const TZ = "Asia/Kolkata";

function qs(base: Record<string, string | undefined>, patch: Record<string, string | undefined>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...base, ...patch })) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `/leads?${s}` : "/leads";
}

const initials = (n?: string | null) => (n || "?").split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

function describe(e: { type: string; data: unknown; actor: string | null; actorName: string | null }, clock: Clock) {
  const d = (e.data ?? {}) as Record<string, unknown>;
  const who = e.actorName || e.actor || "System";
  switch (e.type) {
    case "received":
      return `Received via ${e.actor ?? "website"} (${KIND_LABEL[String(d.kind)] ?? d.kind})${d.test ? " — test lead" : ""}`;
    case "duplicate":
      return `Same customer as ${d.label} in the last 24 h`;
    case "assigned":
      return `Assigned to ${d.toName ?? "someone"}${d.reason === "round_robin" ? " (round-robin)" : d.reason === "reassigned_after_miss" ? " (moved after missed limit)" : ` by ${who}`}`;
    case "unassigned":
      return `Unassigned by ${who}`;
    case "replied":
      return `${who} replied${d.channel === "call" ? " by phone" : d.channel === "sms" ? " by text" : ""}${d.first && typeof d.minutes === "number" ? ` — first reply after ${d.minutes} min` : ""}`;
    case "status":
      return `${who}: ${STATUS_LABEL[String(d.from)] ?? d.from} → ${STATUS_LABEL[String(d.to)] ?? d.to}`;
    case "note":
      return `${who}: “${String(d.text ?? "")}”`;
    case "follow_up":
      return d.at ? `${who} set a follow-up for ${fmtTime(String(d.at), TZ, true, clock)} IST` : `${who} cleared the follow-up`;
    case "missed":
      return `Past the ${d.limit}-minute limit (${d.assignee ? `with ${d.assignee}` : "unassigned"})${d.movedTo ? ` — moved to ${d.movedTo}` : ""}`;
    case "site_update": {
      const st = d.status as { to?: string } | undefined;
      return `Updated on the website${st?.to ? `: status ${STATUS_LABEL[st.to] ?? st.to}` : ""}${d.statusIgnored ? " (Connect kept its status)" : ""}`;
    }
    case "sync_failed":
      return `Couldn't update the website: ${String(d.error ?? "")}`;
    case "deleted":
      return "Removed on the website";
    default:
      return e.type;
  }
}

export default async function LeadsInbox({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { org, user, canManage } = await requireLeads();
  const { clock } = await getTimePrefs(user.id);
  const onlyUserId = canManage ? undefined : user.id; // agents see only their own leads
  const allowed: readonly LeadView[] = canManage ? VIEWS : VIEWS.filter((v) => v !== "unassigned");
  const view = (allowed.includes(sp.view as LeadView) ? sp.view : "open") as LeadView;
  const base = { view: sp.view, source: sp.source, q: sp.q };

  const data = await withOrg(org.id, async (tx) => {
    const sources = await tx.select().from(schema.leadSources).where(eq(schema.leadSources.organizationId, org.id));
    const [counts, rows, detail, members] = await Promise.all([
      leadCounts(tx, user.id, onlyUserId),
      listLeads(tx, { view, userId: user.id, onlyUserId, sourceId: sp.source, q: sp.q }),
      sp.id ? getLeadDetail(tx, sp.id, onlyUserId) : Promise.resolve(null),
      assignableMembers(tx, org.id),
    ]);
    return { sources, counts, rows, detail, members };
  });
  const { sources, counts, rows, detail, members } = data;
  const lead = detail?.lead;
  const canEdit = Boolean(lead && (canManage || lead.assignedTo === user.id));

  const statusTone: Record<string, string> = { new: "bg-tint text-brand-text", contacted: "bg-info-tint text-info", quoted: "bg-warn-tint text-warning", won: "bg-success-tint text-success", lost: "bg-danger-tint text-danger" };
  const StatusPill = ({ s }: { s: string }) => <span className={`inline-flex h-[22px] items-center rounded-full px-2 text-[12px] font-semibold ${statusTone[s] ?? "bg-hover text-text2"}`}>{STATUS_LABEL[s] ?? s}</span>;
  const lab = "mt-[18px] mb-2 text-[12px] font-bold tracking-[.04em] text-text2 uppercase";
  const kv = (k: string, v: React.ReactNode) => (
    <div className="flex border-b border-border py-1.5 text-[14px]"><span className="w-[120px] flex-none text-text2">{k}</span><span className="min-w-0 flex-1 font-medium break-words">{v}</span></div>
  );
  const assignee = lead ? members.find((m) => m.userId === lead.assignedTo) : undefined;
  // "Auto-assigned · round-robin" / "Assigned by Priya" / "Moved after the reply limit" from the latest assignment event
  const lastAssign = detail ? [...detail.events].reverse().find((e) => e.type === "assigned") : undefined;
  const reason = String(((lastAssign?.data ?? {}) as Record<string, unknown>).reason ?? "");
  const assignLine = !lead
    ? ""
    : !lead.assignedTo
      ? "Nobody has this lead yet — assign it before the reply limit"
      : reason === "round_robin"
        ? "Auto-assigned · round-robin among people on shift"
        : reason === "reassigned_after_miss"
          ? "Moved here automatically after the reply limit was missed"
          : lastAssign
            ? `Assigned by ${lastAssign.actorName || lastAssign.actor || "a manager"}`
            : "Assigned";
  const chip = (on: boolean) => `inline-flex h-[30px] items-center gap-1.5 rounded-full px-[11px] text-[12px] font-semibold ${on ? "bg-tint text-brand-text" : "text-text2 shadow-[inset_0_0_0_1px_var(--c-border)] hover:bg-hover hover:text-text"}`;

  return (
    // Design board "Leads inbox": a 500px list card + the lead card, full height beside the rail (like Chat)
    <div className="fixed inset-x-0 top-14 bottom-0 z-0 flex gap-3 bg-bg md:top-0 md:left-16 md:p-3">
      {/* List */}
      <section aria-label="Leads" className={`flex min-h-0 w-full flex-col overflow-hidden bg-surface md:rounded-2xl lg:w-[420px] lg:flex-none xl:w-[500px] md:border md:border-border ${lead ? "hidden lg:flex" : ""}`}>
        <div className="border-b border-border px-4 pt-4 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[18px] leading-6 font-bold">Leads</h1>
            <LeadsShift orgId={org.id} userId={user.id} />
            <span className="flex-1" />
            <LeadsTabs active="inbox" canManage={canManage} />
            {canManage && <Link href="/settings/lead-sources" title="Lead sources" className={`${btn.secondary} h-8 gap-1.5 px-2.5 text-[13px]`}><Icon name="settings" size={15} />Sources</Link>}
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5" role="tablist" aria-label="Lead views">
            {(canManage ? (["open", "unassigned", "late", "mine", "won"] as const) : (["open", "late", "won"] as const)).map((v) => (
              <Link key={v} role="tab" aria-selected={view === v} href={qs(base, { view: v === "open" ? undefined : v, id: undefined })} className={chip(view === v)}>
                {!canManage && v === "open" ? "My open leads" : VIEW_LABEL[v]}
                {counts[v] ? <span className={`tnum text-[11px] ${(v === "late" || v === "unassigned") && counts[v] ? "text-danger" : view === v ? "text-brand-text" : "text-muted"}`}>{counts[v]}</span> : null}
              </Link>
            ))}
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <Link href={qs(base, { source: undefined, id: undefined })} className={`${chip(!sp.source)} h-7`}>All sites</Link>
            {sources.map((s) => (
              <Link key={s.id} href={qs(base, { source: s.id, id: undefined })} title={s.name} className={`${chip(sp.source === s.id)} h-7 pr-2.5 pl-1`}>
                <SiteBadge short={s.short} name={s.name} size={18} />{s.name}
              </Link>
            ))}
          </div>
          <form action="/leads" className="relative mt-2.5">
            {sp.view && <input type="hidden" name="view" value={sp.view} />}
            {sp.source && <input type="hidden" name="source" value={sp.source} />}
            <label htmlFor="q" className="sr-only">Search leads</label>
            <Icon name="search" size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
            <input id="q" name="q" defaultValue={sp.q} placeholder="Search name, phone, vehicle" className="h-9 w-full rounded-[10px] border border-border bg-well pr-3 pl-8 text-[13px] outline-none focus:border-brand" />
          </form>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto px-2 py-1.5">
          {rows.length === 0 && <li className="p-8 text-center text-[13px] text-muted">{canManage ? "No leads here." : "No leads assigned to you here. New leads appear once an admin assigns them to you."}</li>}
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={qs(base, { id: r.id })} aria-current={sp.id === r.id ? "true" : undefined} className={`flex items-center gap-3 rounded-[10px] px-3 py-2.5 ${sp.id === r.id ? "bg-tint" : "hover:bg-hover"}`}>
                <SiteBadge short={r.sourceShort} size={30} />
                <span className="flex min-w-0 flex-1 flex-col gap-px">
                  <span className="flex items-baseline gap-2">
                    <strong className="truncate text-[14px]">{r.name || "Customer"}</strong>
                    {r.state && <span className="text-[12px] text-muted">{r.state}</span>}
                    {r.test && <span className="text-[11px] font-semibold text-muted">test</span>}
                    <span className="flex-1" />
                    <span className="tnum shrink-0 text-[12px] text-muted">{fmtTime(r.receivedAt, TZ, false, clock)}</span>
                  </span>
                  <span className="truncate text-[13px] text-text2">{[r.partType, r.vehicle].filter(Boolean).join(" · ") || KIND_LABEL[r.kind]}</span>
                  <span className="mt-[5px] flex items-center gap-2">
                    {r.assigneeId ? (
                      <span className="inline-flex min-w-0 items-center gap-1.5 text-[12px] font-semibold text-text">
                        <span className="inline-flex h-[22px] w-[22px] flex-none items-center justify-center rounded-full bg-tint text-[9px] font-bold text-brand-text">{initials(r.assignee)}</span>
                        <span className="truncate">{r.assignee}</span>
                      </span>
                    ) : (
                      <span className="text-[12px] font-bold text-danger">Unassigned</span>
                    )}
                    <span className="flex-1" />
                    <ReplyTimer timed={r.timed} receivedAt={r.receivedAt.toISOString()} dueAt={r.replyDueAt?.toISOString() ?? null} repliedAt={r.firstReplyAt?.toISOString() ?? null} closed={r.status === "won" || r.status === "lost"} />
                    <StatusPill s={r.status} />
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {/* Detail */}
      <main className={`flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-surface md:rounded-2xl md:border md:border-border ${lead ? "flex" : "hidden lg:flex"}`}>
        {!detail || !lead ? (
          <div className="flex h-full items-center justify-center text-[14px] text-muted">{sp.id ? "Lead not found." : "Select a lead to see it here."}</div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3 border-b border-border px-5 py-4">
              <Link href={qs(base, { id: undefined })} aria-label="All leads" className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] text-text2 hover:bg-hover lg:hidden"><Icon name="right" size={18} className="rotate-180" /></Link>
              <SiteBadge short={detail.source.short} name={detail.source.name} size={40} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h2 className="truncate text-[18px] font-bold">{lead.name || "Customer"}</h2>
                  <StatusPill s={lead.status} />
                </div>
                <div className="tnum truncate text-[13px] text-text2">
                  {leadLabel(lead)}{lead.ref ? ` · ${lead.ref}` : ""} · {KIND_LABEL[lead.kind]} from {detail.source.name} · {fmtTime(lead.receivedAt, TZ, true, clock)} IST
                  {lead.customerTimezone ? ` (${fmtTime(lead.receivedAt, lead.customerTimezone, false, clock)} ${TZ_LABEL[lead.customerTimezone] ?? ""})` : ""}
                </div>
              </div>
              <ReplyTimer size="md" timed={lead.timed} receivedAt={lead.receivedAt.toISOString()} dueAt={lead.replyDueAt?.toISOString() ?? null} repliedAt={lead.firstReplyAt?.toISOString() ?? null} closed={lead.status === "won" || lead.status === "lost"} />
              <LeadMoreMenu leadId={lead.id} adminUrl={lead.adminUrl} siteName={detail.source.name} canManage={canManage} />
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-1 pb-4">
              <div className={lab}>Request</div>
              {kv("Part", lead.partType || "—")}
              {kv("Vehicle", lead.vehicle || "—")}
              {lead.vin && kv("VIN", <span className="font-mono text-[13px]">{lead.vin}</span>)}
              {lead.message && kv("Customer note", <span className="whitespace-pre-wrap">“{lead.message}”</span>)}

              <div className={lab}>Contact</div>
              {kv("Phone", lead.phone ? <a className="text-brand-text" href={`tel:${lead.phone}`}>{lead.phone}</a> : "—")}
              {kv("Email", lead.email ? <a className="text-brand-text" href={`mailto:${lead.email}`}>{lead.email}</a> : "—")}
              {kv("Location", <>{[lead.city, lead.state, lead.zip].filter(Boolean).join(", ") || "—"}{lead.customerTimezone ? <span className="text-text2"> · {TZ_LABEL[lead.customerTimezone]} time ({fmtTime(new Date(), lead.customerTimezone, false, clock)} now)</span> : null}</>)}

              <div className={lab}>Assignment</div>
              <div className="flex flex-wrap items-center gap-2.5">
                {assignee ? (
                  <span className="inline-flex h-7 w-7 flex-none items-center justify-center rounded-full bg-tint text-[11px] font-bold text-brand-text">{initials(assignee.name || assignee.email)}</span>
                ) : (
                  <span className="inline-flex h-7 w-7 flex-none items-center justify-center rounded-full bg-danger-tint text-danger"><Icon name="users" size={14} /></span>
                )}
                <span className="min-w-0 flex-1">
                  <span className={`block text-[14px] font-semibold ${assignee ? "" : "text-danger"}`}>{assignee ? assignee.name || assignee.email : "Unassigned"}</span>
                  <span className="block text-[12px] text-text2">{assignLine}</span>
                </span>
                {canManage && <AssignControl asButton leadId={lead.id} current={lead.assignedTo} canManage={canManage} members={members.map((m) => ({ userId: m.userId, name: m.name || m.email, away: m.status === "away" }))} />}
              </div>
              {canEdit && <div className="mt-3"><LogReplyButtons leadId={lead.id} canEdit={canEdit} /></div>}

              {detail.related.length > 0 && (
                <p className="mt-3 text-[13px] text-text2">
                  Same customer:{" "}
                  {detail.related.map((r, i) => (
                    <span key={r.id}>{i ? ", " : ""}<Link className="font-semibold text-brand-text" href={qs(base, { id: r.id })}>LD-{r.number}</Link> ({STATUS_LABEL[r.status]})</span>
                  ))}
                </p>
              )}

              <div className={lab}>Timeline</div>
              <ol>
                {detail.events.map((e) => {
                  const icon = e.type === "received" ? "zap" : e.type === "assigned" || e.type === "unassigned" ? "users" : e.type === "replied" ? "reply" : e.type === "missed" ? "alert" : e.type === "note" ? "edit" : e.type === "follow_up" ? "calendar" : e.type === "site_update" || e.type === "sync_failed" ? "link" : "clock";
                  const tone = e.type === "missed" || e.type === "sync_failed" ? "text-danger" : e.type === "received" ? "text-brand-text" : "text-muted";
                  return (
                    <li key={e.id} className="flex gap-2.5 py-1.5 text-[13px] text-text2">
                      <Icon name={icon} size={15} className={`mt-0.5 ${tone}`} />
                      <span className={`flex-1 ${e.type === "missed" || e.type === "sync_failed" ? "text-danger" : ""}`}>{describe(e, clock)}</span>
                      <span className="tnum shrink-0 text-muted">{fmtTime(e.at, TZ, false, clock)}</span>
                    </li>
                  );
                })}
                {lead.timed && !lead.firstReplyAt && lead.status === "new" && lead.replyDueAt && (
                  <li className="flex gap-2.5 py-1.5 text-[13px] text-text2">
                    <Icon name="clock" size={15} className="mt-0.5 text-warning" />
                    <span className="flex-1">Reassigns to the next person at {fmtTime(lead.replyDueAt, TZ, false, clock)} IST if there’s no reply</span>
                    <span className="text-muted">pending</span>
                  </li>
                )}
              </ol>
            </div>

            <div className="border-t border-border bg-well px-5 pt-3.5 pb-4">
              {canEdit ? (
                <UpdateForm key={lead.id + lead.status} leadId={lead.id} status={lead.status} followUpAt={lead.followUpAt?.toISOString() ?? null} canEdit={canEdit} tz={TZ} siteName={detail.source.name} />
              ) : (
                <p className="text-[13px] text-muted">Only the assigned person or a manager can update this lead.</p>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
