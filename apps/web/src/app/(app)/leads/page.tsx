import Link from "next/link";
import { withOrg } from "@connect/db";
import { TZ_LABEL, leadLabel } from "@connect/db/leads";
import { AssignControl, LogReplyButtons, UpdateForm } from "@/components/leads/lead-controls";
import { ReplyTimer } from "@/components/leads/timer";
import { card } from "@/components/ui";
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

export const dynamic = "force-dynamic";

const TZ = "Asia/Kolkata";

function qs(base: Record<string, string | undefined>, patch: Record<string, string | undefined>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...base, ...patch })) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `/leads?${s}` : "/leads";
}

const initials = (n?: string | null) => (n || "?").split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

function describe(e: { type: string; data: unknown; actor: string | null; actorName: string | null }) {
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
      return d.at ? `${who} set a follow-up for ${fmtTime(String(d.at), TZ, true)} IST` : `${who} cleared the follow-up`;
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

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(320px,420px)_1fr]">
      {/* List */}
      <section className={`${card} flex min-h-[60vh] flex-col overflow-hidden ${lead ? "hidden lg:flex" : ""}`}>
        <div className="flex flex-wrap gap-1 border-b border-border p-2" role="tablist" aria-label="Lead views">
          {(canManage ? (["open", "unassigned", "late", "mine", "won"] as const) : (["open", "late", "won"] as const)).map((v) => (
            <Link key={v} role="tab" aria-selected={view === v} href={qs(base, { view: v === "open" ? undefined : v, id: undefined })}
              className={`rounded-md px-2.5 py-1 text-[13px] font-semibold ${view === v ? "bg-tint text-brand-text" : "text-text2 hover:bg-hover"}`}>
              {!canManage && v === "open" ? "My open leads" : VIEW_LABEL[v]} <span className={`tnum ${v === "late" && counts.late ? "text-danger" : ""}`}>{counts[v]}</span>
            </Link>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1 border-b border-border p-2">
          <Link href={qs(base, { source: undefined, id: undefined })} className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${!sp.source ? "bg-tint text-brand-text" : "text-text2 shadow-[inset_0_0_0_1px_var(--c-border)]"}`}>All sites</Link>
          {sources.map((s) => (
            <Link key={s.id} href={qs(base, { source: s.id, id: undefined })} title={s.name}
              className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${sp.source === s.id ? "bg-tint text-brand-text" : "text-text2 shadow-[inset_0_0_0_1px_var(--c-border)]"}`}>
              {s.short}
            </Link>
          ))}
          <form action="/leads" className="ml-auto">
            {sp.view && <input type="hidden" name="view" value={sp.view} />}
            {sp.source && <input type="hidden" name="source" value={sp.source} />}
            <label htmlFor="q" className="sr-only">Search leads</label>
            <input id="q" name="q" defaultValue={sp.q} placeholder="Search name, phone, vehicle" className="h-8 w-[170px] rounded-md border border-border2 bg-surface px-2 text-[13px]" />
          </form>
        </div>
        <ul className="flex-1 overflow-y-auto">
          {rows.length === 0 && <li className="p-8 text-center text-[13px] text-muted">{canManage ? "No leads here." : "No leads assigned to you here. New leads appear once an admin assigns them to you."}</li>}
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={qs(base, { id: r.id })} className={`flex gap-3 border-b border-border px-3 py-2.5 hover:bg-hover ${sp.id === r.id ? "bg-tint" : ""}`}>
                <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-well text-[11px] font-bold text-text2">{r.sourceShort}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-semibold">{r.name || "Customer"}{r.state ? <span className="font-normal text-muted"> · {r.state}</span> : null}</span>
                    <span className="shrink-0 text-[12px] text-muted tnum">{fmtTime(r.receivedAt, TZ)}</span>
                  </div>
                  <div className="truncate text-[13px] text-text2">{[r.partType, r.vehicle].filter(Boolean).join(" · ") || KIND_LABEL[r.kind]}</div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <span className="text-[12px] text-text2">{r.assigneeId ? r.assignee : <span className="font-semibold text-warning">Unassigned</span>}</span>
                    <ReplyTimer timed={r.timed} receivedAt={r.receivedAt.toISOString()} dueAt={r.replyDueAt?.toISOString() ?? null} repliedAt={r.firstReplyAt?.toISOString() ?? null} closed={r.status === "won" || r.status === "lost"} />
                    <span className="rounded-full px-2 py-0.5 text-[12px] font-semibold text-text2 shadow-[inset_0_0_0_1px_var(--c-border)]">{STATUS_LABEL[r.status]}</span>
                    {r.test && <span className="text-[12px] text-muted">test</span>}
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {/* Detail */}
      <section className={`${card} p-5 ${lead ? "" : "hidden lg:block"}`}>
        {!detail || !lead ? (
          <div className="flex h-full min-h-[40vh] items-center justify-center text-[14px] text-muted">{sp.id ? "Lead not found." : "Select a lead to see it here."}</div>
        ) : (
          <div className="flex flex-col gap-5">
            <Link href={qs(base, { id: undefined })} className="text-[13px] font-semibold text-brand-text lg:hidden">← All leads</Link>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-[20px] leading-7 font-bold">{lead.name || "Customer"}</h2>
                <p className="text-[13px] text-text2">
                  {leadLabel(lead)}{lead.ref ? ` · ${lead.ref}` : ""} · {KIND_LABEL[lead.kind]} from {detail.source.name} · {fmtTime(lead.receivedAt, TZ, true)} IST
                  {lead.customerTimezone ? ` (${fmtTime(lead.receivedAt, lead.customerTimezone)} ${TZ_LABEL[lead.customerTimezone] ?? ""})` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <ReplyTimer size="md" timed={lead.timed} receivedAt={lead.receivedAt.toISOString()} dueAt={lead.replyDueAt?.toISOString() ?? null} repliedAt={lead.firstReplyAt?.toISOString() ?? null} closed={lead.status === "won" || lead.status === "lost"} />
                <span className="rounded-full bg-well px-2.5 py-1 text-[13px] font-semibold">{STATUS_LABEL[lead.status]}</span>
              </div>
            </div>

            <dl className="grid gap-x-6 gap-y-3 text-[14px] sm:grid-cols-2">
              <div><dt className="text-[12px] font-semibold text-muted">Part</dt><dd>{lead.partType || "—"}</dd></div>
              <div><dt className="text-[12px] font-semibold text-muted">Vehicle</dt><dd>{lead.vehicle || "—"}</dd></div>
              {lead.vin && <div><dt className="text-[12px] font-semibold text-muted">VIN</dt><dd className="font-mono text-[13px]">{lead.vin}</dd></div>}
              <div><dt className="text-[12px] font-semibold text-muted">Phone</dt><dd>{lead.phone ? <a className="text-brand-text" href={`tel:${lead.phone}`}>{lead.phone}</a> : "—"}</dd></div>
              <div><dt className="text-[12px] font-semibold text-muted">Email</dt><dd>{lead.email ? <a className="text-brand-text" href={`mailto:${lead.email}`}>{lead.email}</a> : "—"}</dd></div>
              <div>
                <dt className="text-[12px] font-semibold text-muted">Location</dt>
                <dd>
                  {[lead.city, lead.state, lead.zip].filter(Boolean).join(", ") || "—"}
                  {lead.customerTimezone ? <span className="text-text2"> · {TZ_LABEL[lead.customerTimezone]} time, now {fmtTime(new Date(), lead.customerTimezone)}</span> : null}
                </dd>
              </div>
              {lead.message && <div className="sm:col-span-2"><dt className="text-[12px] font-semibold text-muted">Customer note</dt><dd className="whitespace-pre-wrap">“{lead.message}”</dd></div>}
            </dl>

            <div className="flex flex-wrap items-center gap-3 rounded-md bg-well p-3">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-tint text-[12px] font-bold text-brand-text">{initials(members.find((m) => m.userId === lead.assignedTo)?.name || members.find((m) => m.userId === lead.assignedTo)?.email)}</span>
              <div className="min-w-0 flex-1">
                <div className="text-[12px] font-semibold text-muted">Assigned to</div>
                {canManage ? (
                  <AssignControl leadId={lead.id} current={lead.assignedTo} canManage={canManage} members={members.map((m) => ({ userId: m.userId, name: m.name || m.email, away: m.status === "away" }))} />
                ) : (
                  <div className="font-semibold">{(() => { const m = members.find((x) => x.userId === lead.assignedTo); return m ? m.name || m.email : "Unassigned"; })()}</div>
                )}
              </div>
              {lead.adminUrl && <a href={lead.adminUrl} target="_blank" rel="noreferrer" className="text-[13px] font-semibold text-brand-text hover:underline">Open on {detail.source.short} ↗</a>}
            </div>

            <div className="flex flex-col gap-2">
              <h3 className="text-[15px] font-bold">Update</h3>
              <LogReplyButtons leadId={lead.id} canEdit={canEdit} />
              <UpdateForm key={lead.id + lead.status} leadId={lead.id} status={lead.status} followUpAt={lead.followUpAt?.toISOString() ?? null} canEdit={canEdit} tz={TZ} siteName={detail.source.name} />
            </div>

            {detail.related.length > 0 && (
              <p className="text-[13px] text-text2">
                Same customer:{" "}
                {detail.related.map((r, i) => (
                  <span key={r.id}>{i ? ", " : ""}<Link className="font-semibold text-brand-text" href={qs(base, { id: r.id })}>LD-{r.number}</Link> ({STATUS_LABEL[r.status]})</span>
                ))}
              </p>
            )}

            <div>
              <h3 className="mb-2 text-[15px] font-bold">Timeline</h3>
              <ol className="flex flex-col gap-2 border-l-2 border-border pl-4">
                {detail.events.map((e) => (
                  <li key={e.id} className="text-[13px]">
                    <span className="text-muted tnum">{fmtTime(e.at, TZ)}</span> <span className={e.type === "missed" || e.type === "sync_failed" ? "text-danger" : ""}>{describe(e)}</span>
                  </li>
                ))}
                {lead.timed && !lead.firstReplyAt && lead.status === "new" && lead.replyDueAt && (
                  <li className="text-[13px] text-muted">Reply due by {fmtTime(lead.replyDueAt, TZ)} IST</li>
                )}
              </ol>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
