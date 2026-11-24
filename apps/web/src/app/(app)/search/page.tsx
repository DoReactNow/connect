import Link from "next/link";
import { getDb, isFeatureOn, withOrg } from "@connect/db";
import { listMyConversations, plainText } from "@connect/db/chat";
import { dayBounds, searchEverything, type SearchType } from "@connect/db/home";
import { viewerFor } from "@connect/db/tasks";
import { Initials } from "@/components/home/avatar";
import { btn } from "@/components/ui";
import { orgDirectory } from "@/lib/chat";
import { Icon } from "@/components/icons";
import { requireOrg } from "@/lib/session";
import { userTimezone } from "@/lib/tasks";

export const dynamic = "force-dynamic";

type Tab = "all" | SearchType;
const LABEL: Record<Tab, string> = { all: "All", messages: "Messages", files: "Files", people: "People", channels: "Channels", tasks: "Tasks", leads: "Leads" };
const DATES = { "": "Any time", today: "Today", "7d": "Last 7 days", "30d": "Last 30 days" } as const;

type SP = { q?: string; type?: string; from?: string; in?: string; date?: string; after?: string; before?: string; has?: string; mentions?: string };

function Hl({ text, q }: { text: string; q: string }) {
  const words = q.trim().split(/\s+/).filter((w) => w.length > 1).map((w) => w.replace(/[.*+?^${}()|[\]\\"]/g, "\\$&"));
  if (!words.length) return <>{text}</>;
  const re = new RegExp(`(${words.join("|")})`, "gi");
  return <>{text.split(re).map((part, i) => (i % 2 ? <mark key={i} className="rounded-sm bg-warn-tint px-0.5 text-text">{part}</mark> : part))}</>;
}

export default async function SearchPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const { user, org, role } = await requireOrg();
  const db = getDb();
  const [leadsOn, tasksOn] = await Promise.all([isFeatureOn(db, org.id, "leads"), isFeatureOn(db, org.id, "tasks")]);
  const q = (sp.q ?? "").slice(0, 200);
  const dateOk = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

  const data = await withOrg(org.id, async (tx) => {
    const v = await viewerFor(tx, org.id, user.id, role);
    const tz = await userTimezone(tx, user.id);
    const { start } = dayBounds(tz);
    const after =
      sp.date === "today" ? start : sp.date === "7d" ? new Date(start.getTime() - 6 * 86400000) : sp.date === "30d" ? new Date(start.getTime() - 29 * 86400000) : dateOk(sp.after) ? new Date(`${sp.after}T00:00:00Z`) : undefined;
    const before = dateOk(sp.before) ? new Date(new Date(`${sp.before}T00:00:00Z`).getTime() + 86400000) : undefined;
    const convs = await listMyConversations(tx, org.id, user.id);
    const people = await orgDirectory(tx, org.id);
    const res = await searchEverything(
      tx,
      org.id,
      v,
      { q, from: sp.from || undefined, in: sp.in && convs.some((c) => c.id === sp.in) ? sp.in : undefined, after, before, hasFile: sp.has === "file", mentionsMe: sp.mentions === "me" },
      { leadsOn, tasksOn },
    );
    return { res, convs, people, tz };
  });
  const { res, convs, people, tz } = data;
  const names = new Map(people.map((p) => [p.id, p.name]));
  const convName = (id: string) => {
    const c = convs.find((x) => x.id === id);
    if (!c) return "conversation";
    if (c.kind === "channel" || c.kind === "private") return `#${c.name}`;
    const others = (c.member_ids ?? []).filter((u) => u !== user.id);
    return c.kind === "dm" ? (names.get(others[0] ?? "") ?? "Direct message") : c.name || others.map((u) => names.get(u)?.split(" ")[0]).join(", ");
  };
  const types: Tab[] = ["all", ...res.types];
  const tab: Tab = types.includes(sp.type as Tab) ? (sp.type as Tab) : "all";
  const count: Record<SearchType, number> = { messages: res.messages.length, files: res.files.length, people: res.people.length, channels: res.channels.length, tasks: res.tasks.length, leads: res.leads.length };
  const link = (patch: Partial<SP>) => {
    const p = new URLSearchParams();
    for (const [k, val] of Object.entries({ ...sp, ...patch })) if (val) p.set(k, String(val));
    return `/search?${p.toString()}`;
  };
  const fmtDay = (d: Date) => new Intl.DateTimeFormat("en-IN", { timeZone: tz, day: "numeric", month: "short", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" }).format(d);
  const fmtTime = (d: Date) => new Intl.DateTimeFormat("en-IN", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(d);
  const anything = q || sp.from || sp.mentions || sp.has;
  const total = Object.values(count).reduce((a, b) => a + b, 0);
  const sel = "h-8 cursor-pointer appearance-none rounded-full border border-border bg-surface pr-7 pl-3 text-[12px] font-semibold text-text2 hover:bg-hover bg-[length:12px] bg-[right_10px_center] bg-no-repeat bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%235A6275%22 stroke-width=%222%22><path d=%22m6 9 6 6 6-6%22/></svg>')]";
  const chipCheck = "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-border px-3 text-[12px] font-semibold text-text2 hover:bg-hover has-[:checked]:border-tint has-[:checked]:bg-tint has-[:checked]:text-brand-text";
  const show = (t: SearchType) => (tab === "all" || tab === t) && res.types.includes(t);
  const cap = (t: SearchType) => (tab === "all" ? 5 : 100);
  const more = (t: SearchType) => tab === "all" && count[t] > cap(t) ? <Link href={link({ type: t })} className="mt-2 inline-block text-[13px] font-semibold text-brand-text">All {count[t]} {LABEL[t].toLowerCase()} →</Link> : null;
  const h2 = "mb-2 text-[12px] font-bold tracking-wide text-muted uppercase";

  return (
    <div className="flex flex-col gap-4">
      {/* Design board "Search · results": big search field + Close, result tabs with counts, filter chips */}
      <form action="/search" className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <label htmlFor="sq" className="sr-only">Search</label>
          <div className="relative flex-1">
            <Icon name="search" size={18} className="absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" />
            <input id="sq" name="q" type="search" defaultValue={q} autoFocus placeholder={`Search messages, files, people, channels${res.types.includes("tasks") ? ", tasks" : ""}${res.types.includes("leads") ? ", leads" : ""}`}
              className="h-12 w-full rounded-xl border-2 border-brand bg-surface pr-4 pl-11 text-[15px] outline-none ring-[3px] ring-tint" />
          </div>
          <Link href="/" className="inline-flex items-center gap-2 text-[13px] font-semibold text-text2 hover:text-text">Close <kbd className="rounded-md border border-border2 bg-surface px-1.5 font-sans text-[11px]">Esc</kbd></Link>
        </div>
        {tab !== "all" && <input type="hidden" name="type" value={tab} />}
        <nav aria-label="Result types" className="flex gap-6 overflow-x-auto border-b border-border">
          {types.map((t) => (
            <Link key={t} href={link({ type: t === "all" ? "" : t })} aria-current={tab === t ? "page" : undefined} className={`-mb-px inline-flex h-10 shrink-0 items-center gap-1.5 border-b-2 px-0.5 text-[14px] font-semibold ${tab === t ? "border-brand text-text" : "border-transparent text-text2 hover:text-text"}`}>
              {LABEL[t]} {t !== "all" && anything ? <span className={`tnum rounded-full px-[7px] py-px text-[11px] font-bold ${tab === t ? "bg-tint text-brand-text" : "bg-hover text-text2"}`}>{count[t]}</span> : null}
            </Link>
          ))}
        </nav>
        <fieldset className="flex flex-wrap items-center gap-2" aria-label="Message filters">
          <select name="from" aria-label="From" defaultValue={sp.from ?? ""} className={`${sel} ${sp.from ? "border-tint bg-tint text-brand-text" : ""}`}>
            <option value="">From</option>
            {people.map((p) => <option key={p.id} value={p.id}>From: {p.id === user.id ? "me" : p.name}</option>)}
          </select>
          <select name="in" aria-label="In" defaultValue={sp.in ?? ""} className={`${sel} ${sp.in ? "border-tint bg-tint text-brand-text" : ""}`}>
            <option value="">In</option>
            {convs.map((c) => <option key={c.id} value={c.id}>In: {convName(c.id)}</option>)}
          </select>
          <select name="date" aria-label="Date" defaultValue={sp.date ?? ""} className={`${sel} ${sp.date ? "border-tint bg-tint text-brand-text" : ""}`}>
            {Object.entries(DATES).map(([k, l]) => <option key={k} value={k}>{k ? `Date: ${l}` : "Date"}</option>)}
          </select>
          <label className="flex items-center gap-1 text-[12px] font-semibold text-text2">After <input type="date" name="after" defaultValue={dateOk(sp.after) ?? ""} className="h-8 rounded-full border border-border bg-surface px-2.5 text-[12px]" /></label>
          <label className="flex items-center gap-1 text-[12px] font-semibold text-text2">Before <input type="date" name="before" defaultValue={dateOk(sp.before) ?? ""} className="h-8 rounded-full border border-border bg-surface px-2.5 text-[12px]" /></label>
          <label className={chipCheck}><input type="checkbox" name="has" value="file" defaultChecked={sp.has === "file"} className="sr-only" /><Icon name="file" size={13} />Has a file</label>
          <label className={chipCheck}><input type="checkbox" name="mentions" value="me" defaultChecked={sp.mentions === "me"} className="sr-only" /><Icon name="at" size={13} />Mentions me</label>
          <button className={`${btn.primary} h-8 px-3.5 text-[12px]`}>Apply</button>
          {(sp.from || sp.in || sp.date || sp.after || sp.before || sp.has || sp.mentions) && <Link href={link({ from: "", in: "", date: "", after: "", before: "", has: "", mentions: "" })} className="text-[12px] font-semibold text-text2 hover:text-text">Clear filters</Link>}
          {anything ? <span className="tnum ml-auto text-[12px] text-text2">{total} {total === 1 ? "result" : "results"}</span> : null}
        </fieldset>
      </form>

      {!anything ? (
        <p className="p-8 text-center text-[13px] text-muted">Type something and press Enter. Tip: use the filters to search one person’s messages or one channel.</p>
      ) : !total ? (
        <p className="p-8 text-center text-[13px] text-muted">Nothing matches “{q}”. Check the spelling, or try fewer filters.</p>
      ) : (
        <div className={`grid items-start gap-4 ${tab === "all" ? "lg:grid-cols-[minmax(0,1fr)_320px]" : ""}`}>
          <div className="flex min-w-0 flex-col gap-4">
            {show("messages") && res.messages.length > 0 && (
              <section aria-label="Messages">
                {tab === "all" && <h2 className={h2}>Messages</h2>}
                <ul className="flex flex-col gap-2">
                  {res.messages.slice(0, cap("messages")).map((m) => (
                    <li key={m.id} className="rounded-2xl border border-border bg-surface px-4 py-3.5">
                      <div className="mb-2 flex items-center gap-1.5 text-[12px] text-text2">
                        <Icon name="hash" size={13} strokeWidth={2} className="text-muted" />
                        <span className="font-semibold text-text">{convName(m.conversationId).replace(/^#/, "")}</span> <span className="text-muted">· {fmtDay(new Date(m.createdAt))}</span>
                        <Link href={`/chat/${m.conversationId}?m=${m.threadRootId ?? m.id}`} className="ml-auto inline-flex items-center gap-1 font-bold text-brand-text">Jump to message<Icon name="right" size={13} /></Link>
                      </div>
                      <div className="flex gap-2.5">
                        <Initials id={m.authorId ?? "x"} name={names.get(m.authorId ?? "") ?? "?"} size={28} />
                        <div className="min-w-0 text-[14px]">
                          <span className="font-bold">{names.get(m.authorId ?? "") ?? "Someone"}</span> <span className="tnum text-[12px] text-muted">{fmtTime(new Date(m.createdAt))}</span>
                          {m.threadRootId && <span className="ml-1 text-[12px] text-muted">· in a thread</span>}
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
              <section aria-label="Tasks" className={tab === "all" ? "" : `rounded-2xl border border-border bg-surface overflow-hidden`}>
                {tab === "all" && <h2 className={h2}>Tasks</h2>}
                <ul className={tab === "all" ? `rounded-2xl border border-border bg-surface overflow-hidden` : ""}>
                  {res.tasks.slice(0, cap("tasks")).map((t) => (
                    <li key={t.id} className="flex items-center gap-3 border-t border-border px-4 py-2.5 text-[13px] first:border-0">
                      <span className="w-14 shrink-0 font-mono text-[12px] text-muted">{t.key}</span>
                      <Link href={`/tasks?t=${t.key}`} className={`min-w-0 flex-1 truncate font-semibold hover:text-brand-text ${t.completedAt ? "text-muted line-through" : ""}`}><Hl text={t.title} q={q} /></Link>
                      {t.projectName && <span className="hidden truncate text-[12px] text-text2 sm:block">{t.projectName}</span>}
                      <span className="shrink-0 text-[12px] text-text2">{t.assigneeIds.map((a) => names.get(a)?.split(" ")[0]).filter(Boolean).join(", ") || "Unassigned"}</span>
                    </li>
                  ))}
                </ul>
                {more("tasks")}
              </section>
            )}
            {show("leads") && res.leads.length > 0 && (
              <section aria-label="Leads">
                {tab === "all" && <h2 className={h2}>Leads</h2>}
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
            {tab !== "all" && show("files") && <FileList files={res.files} convName={convName} q={q} names={names} />}
            {tab !== "all" && show("people") && <PeopleList people={res.people} q={q} />}
            {tab !== "all" && show("channels") && <ChannelList channels={res.channels} q={q} />}
            {tab === "all" && !res.messages.length && !res.tasks.length && !res.leads.length && <p className="p-6 text-center text-[13px] text-muted">No messages, tasks or leads match. See files, people and channels on the right.</p>}
          </div>
          {tab === "all" && (
            <aside className="flex min-w-0 flex-col gap-4">
              {res.files.length > 0 && <FileList files={res.files.slice(0, 5)} convName={convName} q={q} names={names} title moreHref={res.files.length > 5 ? link({ type: "files" }) : undefined} total={res.files.length} />}
              {res.people.length > 0 && <PeopleList people={res.people.slice(0, 5)} q={q} title />}
              {res.channels.length > 0 && <ChannelList channels={res.channels.slice(0, 5)} q={q} title />}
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

function FileList({ files, convName, q, names, title, moreHref, total }: { files: { id: string; name: string; size: number; conversationId: string; uploaderId: string | null }[]; convName: (id: string) => string; q: string; names: Map<string, string>; title?: boolean; moreHref?: string; total?: number }) {
  return (
    <Box title={title ? "Files" : undefined}>
      <ul className="flex flex-col gap-2">
        {files.map((f) => (
          <li key={f.id} className="flex items-center gap-2 text-[13px]">
            <span className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${/\.(png|jpe?g|gif|webp|heic)$/i.test(f.name) ? "bg-tint text-brand-text" : "bg-danger-tint text-danger"}`}><Icon name={/\.(png|jpe?g|gif|webp|heic)$/i.test(f.name) ? "image" : "file"} size={15} /></span>
            <div className="min-w-0">
              <a href={`/api/chat/files/${f.id}`} target="_blank" rel="noreferrer" className="block truncate font-semibold hover:text-brand-text"><Hl text={f.name} q={q} /></a>
              <span className="text-[12px] text-muted">{names.get(f.uploaderId ?? "")?.split(" ")[0] ?? "Someone"} · {convName(f.conversationId)} · {Math.max(1, Math.round(f.size / 1024))} KB</span>
            </div>
          </li>
        ))}
        {!files.length && <li className="text-[13px] text-muted">No files match.</li>}
      </ul>
      {moreHref && <Link href={moreHref} className="mt-2 inline-block text-[13px] font-semibold text-brand-text">All {total} files</Link>}
    </Box>
  );
}

function PeopleList({ people, q, title }: { people: { id: string; name: string; email: string; title: string | null }[]; q: string; title?: boolean }) {
  return (
    <Box title={title ? "People" : undefined}>
      <ul className="flex flex-col gap-2">
        {people.map((p) => (
          <li key={p.id} className="flex items-center gap-2 text-[13px]">
            <Initials id={p.id} name={p.name} size={28} />
            <div className="min-w-0">
              <div className="truncate font-semibold"><Hl text={p.name} q={q} /></div>
              <div className="truncate text-[12px] text-muted">{p.title ? `${p.title} · ` : ""}{p.email}</div>
            </div>
          </li>
        ))}
        {!people.length && <li className="text-[13px] text-muted">Nobody matches.</li>}
      </ul>
    </Box>
  );
}

function ChannelList({ channels, q, title }: { channels: { id: string; kind: string; name: string; members: number; is_member: boolean }[]; q: string; title?: boolean }) {
  return (
    <Box title={title ? "Channels" : undefined}>
      <ul className="flex flex-col gap-2">
        {channels.map((c) => (
          <li key={c.id} className="flex items-center justify-between gap-2 text-[13px]">
            <Link href={`/chat/${c.id}`} className="flex min-w-0 items-center gap-1.5 truncate font-semibold hover:text-brand-text">{c.kind === "private" ? <span className="text-[11px]">🔒</span> : <Icon name="hash" size={14} strokeWidth={2} className="text-muted" />}<Hl text={c.name} q={q} /></Link>
            <span className="shrink-0 text-[12px] text-muted">{c.members} members{c.is_member ? "" : " · not joined"}</span>
          </li>
        ))}
        {!channels.length && <li className="text-[13px] text-muted">No channels match.</li>}
      </ul>
    </Box>
  );
}
