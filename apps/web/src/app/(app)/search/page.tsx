import { EscBack } from "./esc-back";
import Link from "next/link";
import { sql } from "drizzle-orm";
import { getDb, isFeatureOn, withOrg } from "@connect/db";
import { permissionsOf } from "@connect/db/people";
import { listMyConversations, plainText } from "@connect/db/chat";
import { dayBounds, searchEverything, type SearchType } from "@connect/db/home";
import { viewerFor } from "@connect/db/tasks";
import { Initials } from "@/components/home/avatar";
import { btn } from "@/components/ui";
import { orgDirectory } from "@/lib/chat";
import { Icon } from "@/components/icons";
import { requireOrg } from "@/lib/session";
import { localToUtc, userTimezone } from "@/lib/tasks";
import { SearchFilters } from "./filters";
import { getTimePrefs } from "@/lib/time-prefs";
import { fmtTime as fmtClock } from "@/lib/time-format";
import { getT } from "@/lib/i18n/server";
import type { TFn, TKey } from "@/lib/i18n/core";

export const dynamic = "force-dynamic";

type Tab = "all" | SearchType;
const LABEL: Record<Tab, TKey> = { all: "search.tabAll", messages: "search.tabMessages", files: "search.tabFiles", people: "search.tabPeople", channels: "search.tabChannels", tasks: "search.tabTasks", leads: "search.tabLeads" };
type SP = { q?: string; type?: string; from?: string; in?: string; date?: string; after?: string; before?: string; has?: string; mentions?: string; sort?: string };

function Hl({ text, q }: { text: string; q: string }) {
  const words = q.trim().split(/\s+/).filter((w) => w.length > 1).map((w) => w.replace(/[.*+?^${}()|[\]\\"]/g, "\\$&"));
  if (!words.length) return <>{text}</>;
  const re = new RegExp(`(${words.join("|")})`, "gi");
  return <>{text.split(re).map((part, i) => (i % 2 ? <mark key={i} className="rounded-sm bg-warn-tint px-0.5 text-text">{part}</mark> : part))}</>;
}

export default async function SearchPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const { user, org, role } = await requireOrg();
  const { clock, locale: L } = await getTimePrefs(user.id);
  const t = await getT();
  const db = getDb();
  const [leadsFeature, tasksFeature, perms] = await Promise.all([isFeatureOn(db, org.id, "leads"), isFeatureOn(db, org.id, "tasks"), permissionsOf(db, org.id, user.id)]);
  // Settings → Roles: tasks only with "Use tasks", leads only with "Work on leads"
  const tasksOn = tasksFeature && perms.has("use_tasks");
  const leadsOn = leadsFeature && perms.has("use_leads");
  const q = (sp.q ?? "").slice(0, 200);
  const dateOk = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

  const data = await withOrg(org.id, async (tx) => {
    const v = await viewerFor(tx, org.id, user.id, role);
    const tz = await userTimezone(tx, user.id);
    const { start } = dayBounds(tz);
    const after =
      sp.date === "today" ? start : sp.date === "7d" ? new Date(start.getTime() - 6 * 86400000) : sp.date === "30d" ? new Date(start.getTime() - 29 * 86400000) : dateOk(sp.after) ? (localToUtc(`${sp.after}T00:00`, tz) ?? undefined) : undefined; // custom From/To: midnight in my time zone, not UTC
    const dayAfter = (d: string) => new Date(new Date(`${d}T00:00:00Z`).getTime() + 86400000).toISOString().slice(0, 10);
    const before = dateOk(sp.before) ? (localToUtc(`${dayAfter(sp.before!)}T00:00`, tz) ?? undefined) : undefined;
    const convs = await listMyConversations(tx, org.id, user.id);
    const people = await orgDirectory(tx, org.id, user.id, role);
    const res = await searchEverything(
      tx,
      org.id,
      v,
      { q, from: sp.from || undefined, in: sp.in && convs.some((c) => c.id === sp.in) ? sp.in : undefined, after, before, hasFile: sp.has === "file", mentionsMe: sp.mentions === "me" },
      { leadsOn, tasksOn },
    );
    if (sp.sort === "new") res.messages.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    // Context line (design results board): the message just before each hit — the thread's parent for replies
    const hitIds = res.messages.slice(0, 40).map((m) => m.id);
    const context = hitIds.length
      ? [
          ...(await tx.execute<{ hit: string; author_id: string | null; body: string }>(sql`
            select h.id as hit, p.author_id, p.body from messages h
            join lateral (
              select x.author_id, x.body from messages x
              where x.conversation_id = h.conversation_id and x.deleted_at is null and x.kind = 'text' and x.id <> h.id
                and (case when h.thread_root_id is null then x.thread_root_id is null and x.seq < h.seq
                          else (x.id = h.thread_root_id or (x.thread_root_id = h.thread_root_id and x.created_at < h.created_at)) end)
              order by x.created_at desc limit 1) p on true
            where h.id in (${sql.join(hitIds.map((id) => sql`${id}::uuid`), sql`, `)})`)),
        ]
      : [];
    return { res, convs, people, tz, context: new Map(context.map((c) => [c.hit, c])) };
  });
  const { res, convs, people, tz, context } = data;
  const names = new Map(people.map((p) => [p.id, p.name]));
  // People results: the directory already blanks emails people chose to hide (privacy) and has their photos
  const dir = new Map(people.map((p) => [p.id, p]));
  const peopleHits = res.people.map((p) => ({ ...p, email: dir.get(p.id)?.email ?? "", image: dir.get(p.id)?.image ?? null }));
  const convName = (id: string) => {
    const c = convs.find((x) => x.id === id);
    if (!c) return t("search.conversation");
    if (c.kind === "channel" || c.kind === "private") return `#${c.name}`;
    const others = (c.member_ids ?? []).filter((u) => u !== user.id);
    return c.kind === "dm" ? (names.get(others[0] ?? "") ?? t("search.directMessage")) : c.name || others.map((u) => names.get(u)?.split(" ")[0]).join(", ");
  };
  const types: Tab[] = ["all", ...res.types];
  const tab: Tab = types.includes(sp.type as Tab) ? (sp.type as Tab) : "all";
  const count: Record<SearchType, number> = { messages: res.messages.length, files: res.files.length, people: res.people.length, channels: res.channels.length, tasks: res.tasks.length, leads: res.leads.length };
  const link = (patch: Partial<SP>) => {
    const p = new URLSearchParams();
    for (const [k, val] of Object.entries({ ...sp, ...patch })) if (val) p.set(k, String(val));
    return `/search?${p.toString()}`;
  };
  const fmtDay = (d: Date) => new Intl.DateTimeFormat(L, { timeZone: tz, day: "numeric", month: "short", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" }).format(d);
  const fmtTime = (d: Date) => fmtClock(d, clock, tz, L);
  const anything = q || sp.from || sp.mentions || sp.has;
  const total = Object.values(count).reduce((a, b) => a + b, 0);
  const filtered = Boolean(sp.from || sp.in || sp.date || sp.after || sp.before || sp.has || sp.mentions);
  const shownCount = tab === "all" ? total : count[tab];
  const fromName = sp.from ? (sp.from === user.id ? t("search.you") : names.get(sp.from)) : null;
  const summary = anything ? (fromName ? t("search.resultsFrom", { count: shownCount, name: fromName }) : t("search.results", { count: shownCount })) : null;
  const show = (t: SearchType) => (tab === "all" || tab === t) && res.types.includes(t);
  const cap = (t: SearchType) => (tab === "all" ? 5 : 100);
  const tr = t;
  const more = (t: SearchType) => tab === "all" && count[t] > cap(t) ? <Link href={link({ type: t })} className="mt-2 inline-block text-[13px] font-semibold text-brand-text">{tr("search.allOf", { count: count[t], type: tr(LABEL[t]).toLowerCase() })}</Link> : null;
  const h2 = "mb-2 text-[12px] font-bold tracking-wide text-muted uppercase";

  return (
    <div className="flex flex-col gap-4">
      <EscBack />
      {/* Design board "Search · results": big search field + Close, result tabs with counts, filter chips */}
      <form action="/search" className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <label htmlFor="sq" className="sr-only">{t("search.search")}</label>
          <div className="relative flex-1">
            <Icon name="search" size={18} className="absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" />
            <input id="sq" name="q" type="search" defaultValue={q} autoFocus placeholder={`${t("search.placeholder")}${res.types.includes("tasks") ? t("search.placeholderTasks") : ""}${res.types.includes("leads") ? t("search.placeholderLeads") : ""}`}
              className="h-12 w-full rounded-xl border-2 border-brand bg-surface pr-4 pl-11 text-[15px] outline-none ring-[3px] ring-tint" />
          </div>
          <Link href="/" className="inline-flex items-center gap-2 text-[13px] font-semibold text-text2 hover:text-text">{t("search.close")} <kbd className="rounded-md border border-border2 bg-surface px-1.5 font-sans text-[11px]">Esc</kbd></Link>
        </div>
        {tab !== "all" && <input type="hidden" name="type" value={tab} />}
        {(["from", "in", "date", "after", "before", "has", "mentions", "sort"] as const).map((k) => (sp[k] ? <input key={k} type="hidden" name={k} value={sp[k]} /> : null))}
        <nav aria-label={t("search.resultTypes")} className="flex gap-6 overflow-x-auto border-b border-border">
          {types.map((t) => (
            <Link key={t} href={link({ type: t === "all" ? "" : t })} title={tr(LABEL[t])} aria-current={tab === t ? "page" : undefined} className={`-mb-px inline-flex h-10 shrink-0 items-center gap-1.5 border-b-2 px-0.5 text-[14px] font-semibold ${tab === t ? "border-brand text-text" : "border-transparent text-text2 hover:text-text"}`}>
              {tr(LABEL[t])} {t !== "all" && anything ? <span className={`tnum rounded-full px-[7px] py-px text-[11px] font-bold ${tab === t ? "bg-tint text-brand-text" : "bg-hover text-text2"}`}>{count[t]}</span> : null}
            </Link>
          ))}
        </nav>
        <SearchFilters
          sp={{ ...sp }}
          meId={user.id}
          people={people.map((p) => ({ id: p.id, label: p.name }))}
          convs={convs.map((c) => ({ id: c.id, label: convName(c.id) }))}
          summary={summary}
        />
      </form>

      {!anything ? (
        <p className="p-8 text-center text-[13px] text-muted">{t("search.tip")}</p>
      ) : !total ? (
        // Design p4.py → empties "No search results": icon tile, title, help, actions
        <div className="flex flex-col items-center rounded-2xl border border-border bg-surface px-6 py-14 text-center">
          <span className="inline-flex h-16 w-16 items-center justify-center rounded-[20px] bg-tint text-brand-text"><Icon name="search" size={28} /></span>
          <h2 className="mt-[18px] mb-1.5 text-[18px] font-bold">{q ? t("search.noResultsFor", { q }) : t("search.noResults")}</h2>
          <p className="max-w-[340px] text-[14px] leading-[21px] text-text2">{t("search.checkSpelling")}</p>
          <div className="mt-[18px] flex flex-wrap justify-center gap-2">
            {filtered && <Link href={link({ from: "", in: "", date: "", after: "", before: "", has: "", mentions: "" })} className={`${btn.secondary} h-[34px] px-3.5 text-[13px]`}>{t("search.clearFilters")}</Link>}
            {sp.in && <Link href={link({ in: "" })} className={`${btn.ghost} h-[34px] px-3.5 text-[13px]`}>{t("search.searchAllChannels")}</Link>}
            {tab !== "all" && <Link href={link({ type: "" })} className={`${btn.ghost} h-[34px] px-3.5 text-[13px]`}>{t("search.searchEverything")}</Link>}
          </div>
        </div>
      ) : (
        <div className={`grid items-start gap-4 ${tab === "all" ? "lg:grid-cols-[minmax(0,1fr)_320px]" : ""}`}>
          <div className="flex min-w-0 flex-col gap-4">
            {show("messages") && res.messages.length > 0 && (
              <section aria-label={t("search.tabMessages")}>
                {tab === "all" && <h2 className={h2}>{t("search.tabMessages")}</h2>}
                <ul className="flex flex-col gap-2">
                  {res.messages.slice(0, cap("messages")).map((m) => (
                    <li key={m.id} className="rounded-2xl border border-border bg-surface px-4 py-3.5">
                      <div className="mb-2 flex items-center gap-1.5 text-[12px] text-text2">
                        <Icon name="hash" size={13} strokeWidth={2} className="text-muted" />
                        <span className="font-semibold text-text">{convName(m.conversationId).replace(/^#/, "")}</span> <span className="text-muted">· {fmtDay(new Date(m.createdAt))}</span>
                        <Link href={`/chat/${m.conversationId}?m=${m.id}`} className="ml-auto inline-flex items-center gap-1 shrink-0 font-bold whitespace-nowrap text-brand-text">{t("search.jumpToMessage")}<Icon name="right" size={13} /></Link>
                      </div>
                      {context.get(m.id) && (
                        <div className="mb-2 flex gap-2.5 text-[13px] text-text2 opacity-70">
                          <span className="w-8 flex-none" />
                          <p className="min-w-0 truncate"><strong className="font-semibold">{names.get(context.get(m.id)!.author_id ?? "") ?? t("search.someone")}:</strong> {plainText(context.get(m.id)!.body, names)}</p>
                        </div>
                      )}
                      <div className="flex gap-2.5">
                        <Initials id={m.authorId ?? "x"} name={names.get(m.authorId ?? "") ?? "?"} image={dir.get(m.authorId ?? "")?.image} size={32} />
                        <div className="min-w-0 text-[14px]">
                          <span className="font-bold">{names.get(m.authorId ?? "") ?? t("search.someone")}</span> <span className="tnum text-[12px] text-muted">{fmtTime(new Date(m.createdAt))}</span>
                          {m.threadRootId && <span className="ml-1 text-[12px] text-muted">{t("search.inThread")}</span>}
                          <p className="mt-0.5 break-words whitespace-pre-wrap"><Hl text={plainText(m.body, names)} q={q} /></p>
                          {m.attachments.length > 0 && <p className="mt-1 text-[12px] text-text2">📎 {m.attachments.map((a) => a.name).join(", ")}</p>}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
                {more("messages")}
              </section>
            )}
            {show("tasks") && res.tasks.length > 0 && (
              <section aria-label={t("search.tabTasks")} className={tab === "all" ? "" : `rounded-2xl border border-border bg-surface overflow-hidden`}>
                {tab === "all" && <h2 className={h2}>{t("search.tabTasks")}</h2>}
                <ul className={tab === "all" ? `rounded-2xl border border-border bg-surface overflow-hidden` : ""}>
                  {res.tasks.slice(0, cap("tasks")).map((t) => (
                    <li key={t.id} className="flex items-center gap-3 border-t border-border px-4 py-2.5 text-[13px] first:border-0">
                      <span className="w-14 shrink-0 font-mono text-[12px] text-muted">{t.key}</span>
                      <Link href={`/tasks?t=${t.key}`} className={`min-w-0 flex-1 truncate font-semibold hover:text-brand-text ${t.completedAt ? "text-muted line-through" : ""}`}><Hl text={t.title} q={q} /></Link>
                      {t.projectName && <span className="hidden truncate text-[12px] text-text2 sm:block">{t.projectName}</span>}
                      <span className="shrink-0 text-[12px] text-text2">{t.assigneeIds.map((a) => names.get(a)?.split(" ")[0]).filter(Boolean).join(", ") || tr("search.unassigned")}</span>
                    </li>
                  ))}
                </ul>
                {more("tasks")}
              </section>
            )}
            {show("leads") && res.leads.length > 0 && (
              <section aria-label={t("search.tabLeads")}>
                {tab === "all" && <h2 className={h2}>{t("search.tabLeads")}</h2>}
                <ul className={`rounded-2xl border border-border bg-surface overflow-hidden`}>
                  {res.leads.slice(0, cap("leads")).map((l) => (
                    <li key={l.id} className="flex items-center gap-3 border-t border-border px-4 py-2.5 text-[13px] first:border-0">
                      <span className="w-16 shrink-0 font-mono text-[12px] text-muted">{l.label}</span>
                      <Link href={l.url} className="min-w-0 flex-1 truncate font-semibold hover:text-brand-text"><Hl text={l.summary} q={q} /></Link>
                      <span className="shrink-0 text-[12px] text-text2 capitalize">{l.status}</span>
                      <span className="shrink-0 text-[12px] text-muted">{fmtDay(l.receivedAt)}</span>
                    </li>
                  ))}
                </ul>
                {more("leads")}
              </section>
            )}
            {tab !== "all" && show("files") && <FileList files={res.files} convName={convName} q={q} names={names} t={t} />}
            {tab !== "all" && show("people") && <PeopleList people={peopleHits} q={q} t={t} />}
            {tab !== "all" && show("channels") && <ChannelList channels={res.channels} q={q} t={t} />}
            {tab === "all" && !res.messages.length && !res.tasks.length && !res.leads.length && <p className="p-6 text-center text-[13px] text-muted">{t("search.noneMatchLeft")}</p>}
          </div>
          {tab === "all" && (
            <aside className="flex min-w-0 flex-col gap-4">
              {res.files.length > 0 && <FileList files={res.files.slice(0, 5)} convName={convName} q={q} names={names} t={t} title moreHref={res.files.length > 5 ? link({ type: "files" }) : undefined} total={res.files.length} />}
              {res.people.length > 0 && <PeopleList people={peopleHits.slice(0, 5)} q={q} t={t} title />}
              {res.channels.length > 0 && <ChannelList channels={res.channels.slice(0, 5)} q={q} t={t} title />}
            </aside>
          )}
        </div>
      )}
    </div>
  );
}

function Box({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-surface p-4">
      {title && <h2 className="mb-3 text-[12px] font-bold tracking-[.04em] text-text2 uppercase">{title}</h2>}
      {children}
    </section>
  );
}

function FileList({ files, convName, q, names, t, title, moreHref, total }: { t: TFn; files: { id: string; name: string; size: number; conversationId: string; uploaderId: string | null }[]; convName: (id: string) => string; q: string; names: Map<string, string>; title?: boolean; moreHref?: string; total?: number }) {
  return (
    <Box title={title ? t("search.tabFiles") : undefined}>
      <ul className="flex flex-col gap-2">
        {files.map((f) => (
          <li key={f.id} className="flex items-center gap-2 text-[13px]">
            <span className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${/\.(png|jpe?g|gif|webp|heic)$/i.test(f.name) ? "bg-tint text-brand-text" : "bg-danger-tint text-danger"}`}><Icon name={/\.(png|jpe?g|gif|webp|heic)$/i.test(f.name) ? "image" : "file"} size={15} /></span>
            <div className="min-w-0">
              <a href={`/api/chat/files/${f.id}`} target="_blank" rel="noreferrer" className="block truncate font-semibold hover:text-brand-text"><Hl text={f.name} q={q} /></a>
              <span className="text-[12px] text-muted">{names.get(f.uploaderId ?? "")?.split(" ")[0] ?? t("search.someone")} · {convName(f.conversationId)} · {Math.max(1, Math.round(f.size / 1024))} KB</span>
            </div>
          </li>
        ))}
        {!files.length && <li className="text-[13px] text-muted">{t("search.noFiles")}</li>}
      </ul>
      {moreHref && <Link href={moreHref} className="mt-2 inline-block text-[13px] font-semibold text-brand-text">{t("search.allFiles", { count: total ?? 0 })}</Link>}
    </Box>
  );
}

function PeopleList({ people, q, t, title }: { t: TFn; people: { id: string; name: string; email: string; title: string | null; image: string | null }[]; q: string; title?: boolean }) {
  return (
    <Box title={title ? t("search.tabPeople") : undefined}>
      <ul className="flex flex-col gap-2">
        {people.map((p) => (
          <li key={p.id} className="flex items-center gap-2 text-[13px]">
            <Initials id={p.id} name={p.name} image={p.image} size={28} />
            <div className="min-w-0">
              <div className="truncate font-semibold"><Hl text={p.name} q={q} /></div>
              <div className="truncate text-[12px] text-muted">{[p.title, p.email].filter(Boolean).join(" · ")}</div>
            </div>
          </li>
        ))}
        {!people.length && <li className="text-[13px] text-muted">{t("search.nobody")}</li>}
      </ul>
    </Box>
  );
}

function ChannelList({ channels, q, t, title }: { t: TFn; channels: { id: string; kind: string; name: string; members: number; is_member: boolean }[]; q: string; title?: boolean }) {
  return (
    <Box title={title ? t("search.tabChannels") : undefined}>
      <ul className="flex flex-col gap-2">
        {channels.map((c) => (
          <li key={c.id} className="flex items-center justify-between gap-2 text-[13px]">
            <Link href={`/chat/${c.id}`} className="flex min-w-0 items-center gap-1.5 truncate font-semibold hover:text-brand-text">{c.kind === "private" ? <Icon name="lock" size={13} strokeWidth={2} className="text-text2" /> : <Icon name="hash" size={14} strokeWidth={2} className="text-muted" />}<Hl text={c.name} q={q} /></Link>
            <span className="shrink-0 text-[12px] text-muted">{t("search.members", { count: c.members })}{c.is_member ? "" : t("search.notJoined")}</span>
          </li>
        ))}
        {!channels.length && <li className="text-[13px] text-muted">{t("search.noChannels")}</li>}
      </ul>
    </Box>
  );
}
