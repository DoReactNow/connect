import Link from "next/link";
import { hideImpliedReplies } from "@connect/shared/lead-history";
import { withOrg } from "@connect/db";
import { TZ_LABEL, getLeadSettings, leadLabel } from "@connect/db/leads";
import { AssignControl, LeadMoreMenu, LogReplyButtons, UpdateForm } from "@/components/leads/lead-controls";
import { CallPanel, CallPill } from "@/components/leads/call-panel";
import { LeadBody } from "@/components/leads/lead-body";
import { TextsPanel } from "@/components/leads/texts-panel";
import { ReplyTimer } from "@/components/leads/timer";
import { LeadsShift, LeadsTabs, SiteBadge } from "@/components/leads/leads-head";
import { Icon } from "@/components/icons";
import { LeadFilterBar } from "@/components/leads/lead-filters";
import { LeadSearch } from "@/components/leads/lead-search";
import { LeadSeen } from "@/components/leads/lead-seen";
import {
  assignableMembers,
  filterOptions,
  filtersFrom,
  fmtListTime,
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
import { getTimePrefs } from "@/lib/time-prefs";
import { photosFor } from "@/lib/photos";
import { Photo } from "@/components/home/avatar";
import type { Clock } from "@/lib/time-format";
import { getT } from "@/lib/i18n/server";
import type { TFn, TKey } from "@/lib/i18n/core";

export const dynamic = "force-dynamic";

const TZ = "Asia/Kolkata";

function qs(base: Record<string, string | undefined>, patch: Record<string, string | undefined>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...base, ...patch })) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `/leads?${s}` : "/leads";
}

const initials = (n?: string | null) => (n || "?").split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

/** Lead status / kind / view in the person's language (lib/leads keeps the English maps for other callers). */
const labelOf = (t: TFn, group: "status" | "kind" | "view", map: Record<string, string>, k: unknown) => (String(k) in map ? t(`leads.${group}.${String(k)}` as TKey) : String(k ?? ""));

function describe(e: { type: string; data: unknown; actor: string | null; actorName: string | null }, clock: Clock, t: TFn, locale: string) {
  const d = (e.data ?? {}) as Record<string, unknown>;
  const who = e.actorName || e.actor || t("leads.ev.system");
  const st = (k: unknown) => labelOf(t, "status", STATUS_LABEL, k);
  switch (e.type) {
    case "received":
      return t("leads.ev.received", { via: e.actor ?? t("leads.ev.website"), kind: labelOf(t, "kind", KIND_LABEL, d.kind) }) + (d.test ? t("leads.ev.testLead") : "");
    case "duplicate":
      return t("leads.ev.duplicate", { label: String(d.label ?? "") });
    case "assigned":
      return t("leads.ev.assigned", { name: String(d.toName ?? t("leads.ev.someone")) }) + (d.reason === "round_robin" ? t("leads.ev.roundRobin") : d.reason === "repeat_customer" ? t("leads.ev.repeatCustomer") : d.reason === "reassigned_after_miss" ? t("leads.ev.afterMiss") : t("leads.ev.by", { name: who }));
    case "unassigned":
      return t("leads.ev.unassigned", { name: who });
    case "replied":
      return t("leads.ev.replied", { name: who }) + (d.channel === "call" ? t("leads.ev.byPhone") : d.channel === "sms" ? t("leads.ev.byText") : "") + (d.first && typeof d.minutes === "number" ? t("leads.ev.firstAfter", { minutes: d.minutes }) : "");
    case "status":
      return `${who}: ${st(d.from)} → ${st(d.to)}`;
    case "note":
      return `${who}: “${String(d.text ?? "")}”`;
    case "follow_up":
      return d.at ? t("leads.ev.followUpSet", { name: who, time: fmtTime(String(d.at), TZ, true, clock, locale) }) : t("leads.ev.followUpCleared", { name: who });
    case "missed":
      return t("leads.ev.missed", { limit: String(d.limit ?? ""), who: d.assignee ? t("leads.ev.withName", { name: String(d.assignee) }) : t("leads.unassigned") }) + (d.movedTo ? t("leads.ev.movedTo", { name: String(d.movedTo) }) : "");
    case "call": {
      const k = { started: d.incoming ? "evIncoming" : "evStarted", spoke: "evSpoke", no_answer: "evNoAnswer", wrong_number: "evWrong", ran_out: "evRanOut" }[String(d.action)];
      return k ? t(`leads.call.${k}` as TKey, { name: who }) : t("leads.call.onCall");
    }
    case "text":
      return t(d.reason === "customer_text" ? "leads.text.evAnswered" : "leads.text.evTexted", { name: who });
    case "site_update": {
      const s = d.status as { to?: string } | undefined;
      if (d.restored) return t("leads.ev.restored");
      return t("leads.ev.siteUpdate") + (s?.to ? t("leads.ev.siteStatus", { status: st(s.to) }) : "") + (d.statusIgnored ? t("leads.ev.keptStatus") : "");
    }
    case "sync_failed":
      return t("leads.ev.syncFailed", { error: String(d.error ?? "") });
    case "deleted":
      return t("leads.ev.deleted", { name: who });
    default:
      return e.type;
  }
}

export default async function LeadsInbox({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { org, user, canManage, scope, isAdmin } = await requireLeads();
  const { clock, locale } = await getTimePrefs(user.id);
  const t = await getT();
  // Lead access (Settings → Lead access): which leads this person may see; "Unassigned" only if they may see those
  const allowed: readonly LeadView[] = scope.unassigned ? VIEWS : VIEWS.filter((v) => v !== "unassigned");
  const view = (allowed.includes(sp.view as LeadView) ? sp.view : "open") as LeadView;
  const base = { view: sp.view, source: sp.source, team: sp.team, loc: sp.loc, agent: sp.agent, status: sp.status, st: sp.st, from: sp.from, to: sp.to, q: sp.q };
  const filters = filtersFrom(sp);

  const data = await withOrg(org.id, async (tx) => {
    const [counts, rows, detail, members, options] = await Promise.all([
      leadCounts(tx, user.id, scope, new Date(), filters),
      listLeads(tx, { view, userId: user.id, scope, filters }),
      sp.id ? getLeadDetail(tx, sp.id, scope) : Promise.resolve(null),
      assignableMembers(tx, org.id),
      filterOptions(tx, org.id, scope),
    ]);
    return { counts, rows, detail, members, options, settings: await getLeadSettings(tx, org.id) };
  });
  const { counts, rows, detail, options, settings: shiftSettings } = data;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: TZ });
  const sameDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: TZ }) === today;
  // Managers limited to their team(s) can only hand leads to people they can see
  const members = scope.userIds === null ? data.members : data.members.filter((m) => scope.userIds!.includes(m.userId));
  const lead = detail?.lead;
  const canEdit = Boolean(lead && (canManage || lead.assignedTo === user.id));

  const statusTone: Record<string, string> = { new: "bg-tint text-brand-text", contacted: "bg-info-tint text-info", quoted: "bg-warn-tint text-warning", won: "bg-success-tint text-success", lost: "bg-danger-tint text-danger" };
  const StatusPill = ({ s }: { s: string }) => <span className={`inline-flex h-[22px] flex-none items-center whitespace-nowrap rounded-full px-2 text-[12px] font-semibold ${statusTone[s] ?? "bg-hover text-text2"}`}>{labelOf(t, "status", STATUS_LABEL, s)}</span>;
  const lab = "mt-[18px] mb-2 text-[12px] font-bold tracking-[.04em] text-text2 uppercase";
  const kv = (k: string, v: React.ReactNode) => (
    <div className="flex border-b border-border py-1.5 text-[14px]"><span className="w-[104px] flex-none truncate text-text2" title={k}>{k}</span><span className="min-w-0 flex-1 font-medium break-words">{v}</span></div>
  );
  const assignee = lead ? members.find((m) => m.userId === lead.assignedTo) : undefined;
  const photos = await photosFor([...rows.map((r) => r.assigneeId), assignee?.userId]);
  // "Auto-assigned · round-robin" / "Assigned by Priya" / "Moved after the reply limit" from the latest assignment event
  const lastAssign = detail ? [...detail.events].reverse().find((e) => e.type === "assigned") : undefined;
  const reason = String(((lastAssign?.data ?? {}) as Record<string, unknown>).reason ?? "");
  const assignLine = !lead
    ? ""
    : !lead.assignedTo
      ? t("leads.nobodyYet")
      : reason === "round_robin"
        ? t("leads.autoAssigned")
        : reason === "repeat_customer"
          ? t("leads.sameCustomerAgent")
          : reason === "reassigned_after_miss"
            ? t("leads.movedAfterMiss")
            : lastAssign
              ? t("leads.assignedBy", { name: lastAssign.actorName || lastAssign.actor || t("leads.aManager") })
              : t("leads.assigned");
  const chip = (on: boolean) => `inline-flex h-[30px] items-center whitespace-nowrap gap-1.5 rounded-full px-[11px] text-[12px] font-semibold ${on ? "bg-tint text-brand-text" : "text-text2 shadow-[inset_0_0_0_1px_var(--c-border)] hover:bg-hover hover:text-text"}`;

  return (
    // Design board "Leads inbox": a 500px list card + the lead card, full height beside the rail (like Chat)
    <div className="fixed inset-x-0 top-14 bottom-[var(--tabbar-h)] z-0 flex gap-3 bg-bg md:top-0 md:left-16 md:p-3">
      {/* List */}
      <section aria-label={t("leads.title")} className={`flex min-h-0 w-full flex-col overflow-hidden bg-surface md:rounded-2xl lg:w-[360px] lg:flex-none xl:w-[400px] md:border md:border-border ${lead ? "hidden lg:flex" : ""}`}>
        <div className="border-b border-border px-4 pt-4 pb-3">
          {/* Wraps instead of squeezing the tabs at ~1000-1100 px, where the list is 360 px wide */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
            <h1 className="text-[18px] leading-6 font-bold">{t("leads.title")}</h1>
            <span className="flex-1" />
            <LeadsTabs active="inbox" canManage={scope.level !== "own"} />
            {canManage && <Link href="/settings/lead-sources" title={t("leads.leadSources")} aria-label={t("leads.leadSources")} className="inline-flex h-8 w-8 flex-none items-center justify-center rounded-[10px] text-text2 hover:bg-hover hover:text-text"><Icon name="settings" size={17} /></Link>}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <LeadsShift orgId={org.id} userId={user.id} />
          </div>
          {/* Views on one line (scrolls sideways on narrow screens) */}
          <div className="-mx-4 mt-3 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none]" role="tablist" aria-label={t("leads.views")}>
            {(scope.level !== "own" ? (["unread", "new", "open", ...(scope.unassigned ? (["unassigned"] as const) : []), "late", "mine", "won"] as const) : (["unread", "new", "open", "late", "won"] as const)).map((v) => (
              <Link key={v} role="tab" aria-selected={view === v} href={qs(base, { view: v === "open" ? undefined : v, id: undefined })} className={`${chip(view === v)} flex-none`}>
                {scope.level === "own" && v === "open" ? t("leads.myOpen") : labelOf(t, "view", VIEW_LABEL, v)}
                {counts[v] ? (v === "new" || v === "unread" ? <span className="tnum inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-danger px-1 text-[11px] font-bold text-white">{counts[v]}</span> : <span className={`tnum text-[11px] ${(v === "late" || v === "unassigned") && counts[v] ? "text-danger" : view === v ? "text-brand-text" : "text-muted"}`}>{counts[v]}</span>) : null}
              </Link>
            ))}
          </div>
          <div className="mt-3">
            <LeadFilterBar path="/leads" keep={{ view: sp.view, q: sp.q }} values={{ source: sp.source, team: sp.team, loc: sp.loc, agent: sp.agent, status: sp.status, st: sp.st, from: sp.from, to: sp.to }} options={{ ...options, teams: scope.level === "own" ? [] : options.teams, locations: scope.level === "own" ? [] : options.locations, agents: scope.level === "own" ? [] : options.agents }}>
              <LeadSearch />
            </LeadFilterBar>
          </div>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto px-2 py-1.5">
          {rows.length === 0 && <li className="p-8 text-center text-[13px] text-muted">{scope.level !== "own" ? t("leads.noneHere") : t("leads.noneMine")}</li>}
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={qs(base, { id: r.id })} aria-current={sp.id === r.id ? "true" : undefined} data-unread={r.unread ? "true" : undefined}
                className={`relative flex items-center gap-3 rounded-[10px] px-3 py-2.5 ${sp.id === r.id ? "bg-tint" : r.unread ? "bg-brand/[0.09] hover:bg-hover" : "hover:bg-hover"}`}>
                {/* Not opened yet, or a text you haven't read: dot on the left + bold name (yours and unassigned ones count on the Leads icon) */}
                {(r.newText || (r.unread && sp.id !== r.id)) && <span role="img" aria-label={t(r.newText ? "leads.unreadText" : "leads.notOpened")} className="absolute top-1/2 left-[3px] h-2 w-2 -translate-y-1/2 rounded-full bg-brand" />}
                <SiteBadge short={r.sourceShort} size={30} />
                <span className="flex min-w-0 flex-1 flex-col gap-px">
                  <span className="flex min-w-0 items-baseline gap-2">
                    <strong className={`min-w-0 truncate text-[14px] ${r.unread ? "font-extrabold text-text" : ""}`} title={r.name || undefined}>{r.name || t("leads.customer")}</strong>
                    {r.state && <span className="min-w-0 shrink-[2] truncate text-[12px] text-muted">{r.state}</span>}
                    {r.test && <span className="text-[11px] font-semibold text-muted">{t("leads.test")}</span>}
                    <span className="flex-1" />
                    <span className="tnum shrink-0 text-[12px] text-muted" title={t("leads.lastAndCame", { last: fmtTime(r.lastMessageAt, TZ, true, clock, locale), came: fmtTime(r.receivedAt, TZ, true, clock, locale) })}>{fmtListTime(r.lastMessageAt, TZ, clock, locale)}</span>
                  </span>
                  <span className="truncate text-[13px] text-text2">{[r.partType, r.vehicle].filter(Boolean).join(" · ") || labelOf(t, "kind", KIND_LABEL, r.kind)}</span>
                  <span className="mt-[5px] flex items-center gap-2">
                    {r.assigneeId ? (
                      <span className="inline-flex min-w-0 shrink items-center gap-1.5 text-[12px] font-semibold text-text">
                        {photos.get(r.assigneeId) ? <Photo src={photos.get(r.assigneeId)!} size={22} /> : <span className="inline-flex h-[22px] w-[22px] flex-none items-center justify-center rounded-full bg-tint text-[9px] font-bold text-brand-text">{initials(r.assignee)}</span>}
                        <span className="truncate">{r.assignee}</span>
                      </span>
                    ) : (
                      <span className="whitespace-nowrap text-[12px] font-bold text-danger">{t("leads.unassigned")}</span>
                    )}
                    <span className="flex-1" />
                    <span className="flex flex-none items-center gap-2">
                    {r.callDueAt ? <CallPill dueAt={r.callDueAt.toISOString()} /> : r.newText && (r.firstReplyAt || !r.timed) ? null : <ReplyTimer timed={r.timed} receivedAt={r.receivedAt.toISOString()} dueAt={r.replyDueAt?.toISOString() ?? null} repliedAt={r.firstReplyAt?.toISOString() ?? null} closed={r.status === "won" || r.status === "lost"} />}
                    {r.newText && <span className="inline-flex h-[22px] flex-none items-center whitespace-nowrap rounded-full bg-brand px-2 text-[12px] font-bold text-white">{t("leads.newText")}</span>}
                    <StatusPill s={r.status} />
                    </span>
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
          <div className="flex h-full items-center justify-center text-[14px] text-muted">{sp.id ? t("leads.notFound") : t("leads.selectOne")}</div>
        ) : (
          <>
            <LeadSeen key={lead.id} leadId={lead.id} newest={(lead.customerTextInAt ?? lead.lastCustomerTextAt)?.toISOString() ?? null} />
            <div className="flex flex-wrap items-center gap-3 border-b border-border px-5 py-4">
              <Link href={qs(base, { id: undefined })} aria-label={t("leads.allLeads")} className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] text-text2 hover:bg-hover lg:hidden"><Icon name="right" size={18} className="rotate-180" /></Link>
              <SiteBadge short={detail.source.short} name={detail.source.name} size={40} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h2 className="truncate text-[18px] font-bold">{lead.name || t("leads.customer")}</h2>
                  <StatusPill s={lead.status} />
                </div>
                <div className="tnum truncate text-[13px] text-text2">
                  {leadLabel(lead)}{lead.ref ? ` · ${lead.ref}` : ""} · {t("leads.fromSite", { kind: labelOf(t, "kind", KIND_LABEL, lead.kind), site: detail.source.name })} · {fmtTime(lead.receivedAt, TZ, true, clock, locale)} IST
                  {lead.customerTimezone ? ` (${fmtTime(lead.receivedAt, lead.customerTimezone, false, clock, locale)} ${TZ_LABEL[lead.customerTimezone] ?? ""})` : ""}
                </div>
              </div>
              {/* Phone width: on its own line, so the customer's name isn't cut to one letter */}
              <span className="order-last flex w-full empty:hidden sm:order-none sm:w-auto"><ReplyTimer size="md" timed={lead.timed} receivedAt={lead.receivedAt.toISOString()} dueAt={lead.replyDueAt?.toISOString() ?? null} repliedAt={lead.firstReplyAt?.toISOString() ?? null} closed={lead.status === "won" || lead.status === "lost"} /></span>
              <LeadMoreMenu leadId={lead.id} adminUrl={lead.adminUrl} siteName={detail.source.name} canManage={canManage} canDelete={isAdmin} name={lead.name || leadLabel(lead)} listHref={qs(base, { id: undefined })} />
            </div>

            <LeadBody
              key={`b-${lead.id}`}
              needsYou={Boolean(detail.texts?.handOff || rows.find((r) => r.id === lead.id)?.newText)} // so an unread text is what opens first on a narrow screen
              call={detail.call && (
                <CallPanel
                  key={lead.id}
                  leadId={lead.id}
                  canEdit={canEdit}
                  phone={lead.phone}
                  call={{ ...detail.call, waitingSince: detail.call.waitingSince.toISOString(), startedAt: detail.call.startedAt?.toISOString() ?? null, dueAt: detail.call.dueAt?.toISOString() ?? null }}
                />
              )}
              texts={detail.texts && <TextsPanel leadId={lead.id} canEdit={canEdit} site={detail.source.name} texts={detail.texts} />}
              details={<>
                <div className={lab}>{t("leads.request")}</div>
                {kv(t("leads.part"), lead.partType || "—")}
                {kv(t("leads.vehicle"), lead.vehicle || "—")}
                {lead.vin && kv(t("leads.vin"), <span className="font-mono text-[13px]">{lead.vin}</span>)}
                {lead.productUrl && kv(t("leads.product"), (
                  <a href={lead.productUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 break-all text-brand-text hover:underline">
                    <span>{lead.productUrl.replace(/^https?:\/\//, "")}</span>
                    <Icon name="link" size={14} className="shrink-0" />
                  </a>
                ))}
                {lead.message && kv(t("leads.customerNote"), <span className="whitespace-pre-wrap">“{lead.message}”</span>)}

                <div className={lab}>{t("leads.contact")}</div>
                {lead.tapHidden ? kv(t("leads.phone"), <span className="text-text2">{t(canEdit ? "leads.call.hidden" : "leads.call.hiddenOther")}</span>) : "masked" in lead && lead.masked ? kv(t("leads.phone"), <span className="text-text2">{lead.phone ?? "—"} <span className="text-[12px] text-muted">· {t("leads.contactHidden")}</span></span>) : kv(t("leads.phone"), lead.phone ? <a className="text-brand-text" href={`tel:${lead.phone}`}>{lead.phone}</a> : "—")}
                {"masked" in lead && lead.masked ? kv(t("leads.email"), <span className="text-text2">{lead.email ?? "—"}</span>) : kv(t("leads.email"), lead.email ? <a className="text-brand-text" href={`mailto:${lead.email}`}>{lead.email}</a> : "—")}
                {kv(t("leads.location"), <>{[lead.city, lead.state, lead.zip].filter(Boolean).join(", ") || "—"}{lead.customerTimezone ? <span className="text-text2"> · {t("leads.customerTime", { zone: TZ_LABEL[lead.customerTimezone] ?? lead.customerTimezone, time: fmtTime(new Date(), lead.customerTimezone, false, clock, locale) })}</span> : null}</>)}

                <div className={lab}>{t("leads.assignment")}</div>
                <div className="flex flex-wrap items-center gap-2.5">
                  {assignee ? (
                    photos.get(assignee.userId) ? <Photo src={photos.get(assignee.userId)!} size={28} /> : <span className="inline-flex h-7 w-7 flex-none items-center justify-center rounded-full bg-tint text-[11px] font-bold text-brand-text">{initials(assignee.name || assignee.email)}</span>
                  ) : (
                    <span className="inline-flex h-7 w-7 flex-none items-center justify-center rounded-full bg-danger-tint text-danger"><Icon name="users" size={14} /></span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className={`block text-[14px] font-semibold ${assignee ? "" : "text-danger"}`}>{assignee ? assignee.name || assignee.email : t("leads.unassigned")}</span>
                    <span className="block text-[12px] text-text2">{assignLine}</span>
                  </span>
                  {canManage && <AssignControl asButton leadId={lead.id} current={lead.assignedTo} canManage={canManage} members={members.map((m) => ({ userId: m.userId, name: m.name || m.email, away: m.status === "away" }))} />}
                </div>
                {canEdit && (!detail.call || isAdmin) && <div className="mt-3"><LogReplyButtons leadId={lead.id} canEdit={canEdit} /></div>}

                {detail.related.length > 0 && (
                  <p className="mt-3 text-[13px] text-text2">
                    {t("leads.sameCustomer")}{" "}
                    {detail.related.map((r, i) => (
                      <span key={r.id}>{i ? ", " : ""}<Link className="font-semibold text-brand-text" href={qs(base, { id: r.id })}>LD-{r.number}</Link> ({labelOf(t, "status", STATUS_LABEL, r.status)})</span>
                    ))}
                  </p>
                )}
              </>}
              timeline={<>
                <p className="mb-2 text-[12px] text-muted">{t("leads.timesIn")}</p>
                <ol>
                  {hideImpliedReplies(detail.events).map((e) => {
                    const icon = e.type === "received" ? "zap" : e.type === "assigned" || e.type === "unassigned" ? "users" : e.type === "replied" ? "reply" : e.type === "call" ? "phone" : e.type === "text" ? "chat" : e.type === "missed" ? "alert" : e.type === "note" ? "edit" : e.type === "follow_up" ? "calendar" : e.type === "site_update" || e.type === "sync_failed" ? "link" : "clock";
                    const tone = e.type === "missed" || e.type === "sync_failed" ? "text-danger" : e.type === "received" ? "text-brand-text" : "text-muted";
                    return (
                      <li key={e.id} className="flex gap-2.5 py-1.5 text-[13px] text-text2">
                        <Icon name={icon} size={15} className={`mt-0.5 ${tone}`} />
                        <span className={`flex-1 ${e.type === "missed" || e.type === "sync_failed" ? "text-danger" : ""}`}>{describe(e, clock, t, locale)}</span>
                        <span className="tnum shrink-0 text-muted" title={fmtTime(e.type === "received" ? lead.receivedAt : e.at, TZ, true, clock, locale) + " IST"}>{fmtListTime(e.type === "received" ? lead.receivedAt : e.at, TZ, clock, locale)}{sameDay(e.type === "received" ? lead.receivedAt : e.at) ? "" : ` · ${fmtTime(e.type === "received" ? lead.receivedAt : e.at, TZ, false, clock, locale)}`}</span>
                      </li>
                    );
                  })}
                  {lead.timed && !lead.firstReplyAt && lead.status === "new" && lead.replyDueAt && (
                    <li className="flex gap-2.5 py-1.5 text-[13px] text-text2">
                      <Icon name="clock" size={15} className="mt-0.5 text-warning" />
                      {lead.replyDueAt.getTime() < Date.now() ? (
                        <span className="flex-1 text-danger">{t(shiftSettings.reassignOnMiss ? "leads.limitPassedMove" : "leads.limitPassed", { time: fmtListTime(lead.replyDueAt, TZ, clock, locale) + (sameDay(lead.replyDueAt) ? "" : ` ${fmtTime(lead.replyDueAt, TZ, false, clock, locale)}`) })}</span>
                      ) : (
                        <>
                          <span className="flex-1">{t("leads.reassignsAt", { time: fmtTime(lead.replyDueAt, TZ, false, clock, locale) })}</span>
                          <span className="text-muted">{t("leads.pending")}</span>
                        </>
                      )}
                    </li>
                  )}
                </ol>
              </>}
              update={canEdit ? (
                <UpdateForm key={lead.id} leadId={lead.id} status={lead.status} followUpAt={lead.followUpAt?.toISOString() ?? null} canEdit={canEdit} tz={TZ} siteName={detail.source.name} />
              ) : (
                <p className="text-[13px] text-muted">{t("leads.onlyAssigned")}</p>
              )}
            />
          </>
        )}
      </main>
    </div>
  );
}
