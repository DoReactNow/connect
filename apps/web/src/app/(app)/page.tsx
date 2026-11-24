import Link from "next/link";
import { getDb, isFeatureOn, withOrg } from "@connect/db";
import { channelsToCatchUp, dueToday, followedThreads, needsYou, weekStrip, type InboxItem } from "@connect/db/home";
import { viewerFor } from "@connect/db/tasks";
import { Initials } from "@/components/home/avatar";
import { CatchUpSummary, DigestCard, MarkDoneButton, PaletteButton, SnoozeMenu, TaskCheck, ThreadReadButton } from "@/components/home/home-client";
import { Icon, type IconName } from "@/components/icons";
import { getDigestPrefs } from "@connect/db/home/digest";
import { PushControls } from "@/components/push-controls";
import { btn } from "@/components/ui";
import { requireOrg } from "@/lib/session";
import { userTimezone } from "@/lib/tasks";
import { sendTestNotification } from "./actions";

export const dynamic = "force-dynamic";

const fmt = (d: Date, tz: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-IN", { timeZone: tz, ...o }).format(d);
const sameDay = (a: Date, b: Date, tz: string) => fmt(a, tz, { dateStyle: "short" }) === fmt(b, tz, { dateStyle: "short" });
function when(d: Date, tz: string, now: Date) {
  return sameDay(d, now, tz) ? fmt(d, tz, { hour: "numeric", minute: "2-digit" }) : fmt(d, tz, { day: "numeric", month: "short" });
}
function ago(d: Date, now: Date) {
  const m = Math.max(0, Math.round((now.getTime() - d.getTime()) / 60000));
  return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} hours ago` : `${Math.round(m / 1440)} days ago`;
}

export default async function Home() {
  const { user, org, role } = await requireOrg();
  const db = getDb();
  const [leadsOn, tasksOn, aiOn] = await Promise.all([isFeatureOn(db, org.id, "leads"), isFeatureOn(db, org.id, "tasks"), isFeatureOn(db, org.id, "ai_summaries")]);
  const now = new Date();
  const guest = role === "guest";
  const data = await withOrg(org.id, async (tx) => {
    const v = await viewerFor(tx, org.id, user.id, role);
    const tz = await userTimezone(tx, user.id);
    const showTasks = tasksOn && !guest;
    return {
      tz,
      inbox: await needsYou(tx, org.id, v, { leadsOn, tasksOn, now }),
      due: showTasks ? await dueToday(tx, org.id, v, tz, now) : [],
      week: showTasks ? await weekStrip(tx, org.id, v, tz, now) : [],
      threads: await followedThreads(tx, org.id, user.id),
      channels: await channelsToCatchUp(tx, org.id, user.id),
    };
  });
  const digest = await getDigestPrefs(db, org.id, user.id);
  const { tz } = data;
  const hour = Number(fmt(now, tz, { hour: "numeric", hourCycle: "h23" }));
  const greeting = hour < 5 ? "Working late" : hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const openDue = data.due.filter((t) => !t.completedAt);
  const first = user.name?.split(" ")[0] || user.email;

  const H = ({ id, children }: { id: string; children: React.ReactNode }) => <h2 id={id} className="text-[15px] leading-[22px] font-bold">{children}</h2>;
  const cardCls = "rounded-2xl border border-border bg-surface";
  const head = "flex items-center gap-2 px-5 pt-[18px] pb-1.5";
  const dueLabel = (t: (typeof data.due)[number]) => {
    const due = t.dueAt ? new Date(t.dueAt) : null;
    const late = due && !t.completedAt && due < now;
    const days = due ? Math.floor((now.getTime() - due.getTime()) / 86400000) : 0;
    return {
      late,
      text: t.completedAt ? "Done" : late ? (days >= 1 ? `Overdue ${days}d` : "Overdue") : due && !t.dueAllDay ? fmt(due, tz, { hour: "numeric", minute: "2-digit" }) : "Today",
      cls: t.completedAt ? "bg-success-tint text-success" : late ? "bg-danger-tint text-danger" : "bg-hover text-text2",
    };
  };
  const prioColor = { urgent: "text-danger", high: "text-danger", medium: "text-warning", low: "text-muted", none: "" } as Record<string, string>;

  return (
    // Design board "Home · smart inbox": greeting, then a wide column (Needs you, Tasks, Catch up, Threads) + a 320–360px column (This week, Daily digest)
    <div className="mx-auto max-w-[1240px] sm:px-2 sm:pt-2">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <h1 className="text-[24px] leading-[30px] font-bold sm:text-[28px] sm:leading-[34px]">{greeting}, {first}</h1>
          <p className="tnum mt-1 text-[14px] text-text2">
            {fmt(now, tz, { weekday: "long", day: "numeric", month: "long" })} · {data.inbox.length} {data.inbox.length === 1 ? "thing needs" : "things need"} you
            {!guest && tasksOn ? `, ${openDue.length} ${openDue.length === 1 ? "task" : "tasks"} due today` : ""}
          </p>
        </div>
        <div className="flex gap-2">
          <PaletteButton />
          <Link href="/chat" className={`${btn.primary} h-[38px] shrink-0 gap-2 px-3.5 text-[13px]`}><Icon name="compose" size={16} strokeWidth={2} />New message</Link>
        </div>
      </div>

      <div className="flex flex-wrap items-start gap-5">
        <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-5">
          <NeedsYou items={data.inbox} tz={tz} now={now} />

          {!guest && tasksOn && (
            <section className={cardCls} aria-labelledby="due-h">
              <header className={head}>
                <H id="due-h">Tasks due today</H>
                <Count n={openDue.length} />
                <span className="flex-1" />
                <Link href="/tasks" className="text-[13px] font-bold text-brand-text">Open My Tasks</Link>
              </header>
              <ul className="px-2 pt-1 pb-2.5">
                {data.due.map((t) => {
                  const d = dueLabel(t);
                  return (
                    <li key={t.id} className="flex items-center gap-3 rounded-[10px] px-3 py-[9px] hover:bg-hover">
                      <TaskCheck taskId={t.id} done={Boolean(t.completedAt)} title={t.title} />
                      <span className="tnum w-[52px] shrink-0 font-mono text-[11px] text-muted">{t.key}</span>
                      <Link href={`/tasks?t=${t.key}`} className={`min-w-0 flex-1 truncate text-[14px] font-semibold hover:text-brand-text ${t.completedAt ? "text-text2 line-through" : ""}`}>{t.title}</Link>
                      {t.projectName && (
                        <span className="hidden max-w-40 items-center gap-1.5 truncate text-[12px] text-text2 sm:flex">
                          <span className="h-2 w-2 shrink-0 rounded-[3px]" style={{ background: t.projectColor ?? "var(--c-brand)" }} />
                          {t.projectName}
                        </span>
                      )}
                      {t.priority && t.priority !== "none" && <span title={`${t.priority} priority`} className={`hidden sm:inline-flex ${prioColor[t.priority] ?? ""}`}><Icon name="flag" size={14} strokeWidth={2} /></span>}
                      <span className="flex w-[108px] shrink-0 justify-end"><span className={`tnum rounded-full px-2 py-0.5 text-[12px] font-semibold ${d.cls}`}>{d.text}</span></span>
                    </li>
                  );
                })}
                {!data.due.length && <li className="px-3 py-6 text-center text-[13px] text-muted">Nothing due today.</li>}
              </ul>
            </section>
          )}

          <section className={cardCls} aria-labelledby="cu-h">
            <header className="flex items-center gap-2 px-5 pt-[18px] pb-3">
              <H id="cu-h">Catch up</H>
              <span className="text-[12px] text-muted">channels with unread messages{aiOn ? " · AI summaries on" : ""}</span>
            </header>
            {data.channels.length ? (
              <div className="grid grid-cols-1 gap-3 px-5 pb-5 sm:grid-cols-2 xl:grid-cols-3">
                {data.channels.map((c) => (
                  <div key={c.id} className="flex flex-col gap-2 rounded-xl border border-border bg-well p-3.5">
                    <div className="flex items-center gap-1.5">
                      {c.kind === "private" ? <span className="text-[12px]">🔒</span> : <Icon name="hash" size={15} strokeWidth={2} className="text-text2" />}
                      <strong className="min-w-0 truncate text-[14px]">{c.name}</strong>
                      <span className="tnum shrink-0 text-[12px] text-text2">{c.unread} new</span>
                      {c.mentions > 0 && <Count n={c.mentions} />}
                    </div>
                    <CatchUpSummary conversationId={c.id} enabled={aiOn} />
                    <div className="mt-auto pt-1"><Link href={c.url} className={`${btn.secondary} h-[30px] px-3 text-[12px]`}>Open channel</Link></div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="px-5 pb-5 text-[13px] text-muted">You’re all caught up.</p>
            )}
          </section>

          <section className={cardCls} aria-labelledby="th-h">
            <header className={head}><H id="th-h">Threads you follow</H></header>
            <ul className="px-2 pt-1 pb-2.5">
              {data.threads.map((t) => (
                <li key={t.rootId} className="rounded-[10px] px-3 py-2.5 hover:bg-hover">
                  <div className="flex items-center gap-3">
                    <Icon name="thread" size={18} className="text-text2" />
                    <Link href={t.url} className="flex min-w-0 flex-1 flex-col">
                      <span className="text-[12px] text-text2">{t.conversationName}</span>
                      <span className="truncate text-[14px] font-semibold hover:text-brand-text">{t.body || "(attachment)"}</span>
                    </Link>
                    <span className="flex -space-x-1.5">{t.authors.slice(0, 3).map((a) => <span key={a.id} className="rounded-full ring-2 ring-surface"><Initials id={a.id} name={a.name} size={22} /></span>)}</span>
                    <span className="tnum shrink-0 rounded-full bg-tint px-2 py-0.5 text-[11px] font-bold text-brand-text">{t.newCount} new</span>
                    <ThreadReadButton rootId={t.rootId} />
                  </div>
                  <div className="pl-[30px]"><CatchUpSummary conversationId={t.conversationId} threadRootId={t.rootId} enabled={aiOn && t.conversationName.startsWith("#")} /></div>
                </li>
              ))}
              {!data.threads.length && <li className="px-3 py-4 text-[13px] text-muted">No new replies in threads you follow.</li>}
            </ul>
          </section>
        </div>

        <div className="flex w-full min-w-0 flex-[1_1_320px] flex-col gap-5 lg:max-w-[360px]">
          {!guest && tasksOn && (
            <section className={`${cardCls} p-[18px] pb-3.5`} aria-labelledby="wk-h">
              <div className="mb-3"><H id="wk-h">This week</H></div>
              <ol className="mb-3.5 grid grid-cols-7 gap-0.5 text-center">
                {data.week.map((d, i) => (
                  <li key={d.start.toISOString()} aria-label={`${fmt(d.start, tz, { weekday: "long" })} ${fmt(d.start, tz, { day: "numeric" })}, ${d.count} tasks due`}
                    className={`flex flex-col items-center gap-1 rounded-[10px] py-2 ${i === 0 ? "bg-brand text-on-brand" : "text-text"}`}>
                    <span className={`text-[11px] font-semibold ${i === 0 ? "text-on-brand" : "text-text2"}`}>{fmt(d.start, tz, { weekday: "short" })}</span>
                    <span className="tnum text-[15px] font-bold">{fmt(d.start, tz, { day: "numeric" })}</span>
                    <span className="flex h-[5px] gap-0.5">{Array.from({ length: Math.min(d.count, 3) }).map((_, k) => <span key={k} className={`h-[5px] w-[5px] rounded-full ${i === 0 ? "bg-on-brand" : "bg-brand"}`} />)}</span>
                  </li>
                ))}
              </ol>
              <div className="mb-1 text-[12px] font-bold tracking-[.04em] text-text2 uppercase">Today · {openDue.length} due</div>
              {openDue.slice(0, 5).map((t) => {
                const d = dueLabel(t);
                return (
                  <Link key={t.id} href={`/tasks?t=${t.key}`} className="flex items-center gap-2.5 border-t border-border py-[7px] hover:text-brand-text">
                    <span className={`tnum w-[60px] text-[12px] font-semibold ${d.late ? "text-danger" : "text-text2"}`}>{d.late ? "Overdue" : d.text}</span>
                    <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">{t.title}</span>
                  </Link>
                );
              })}
              {!openDue.length && <p className="border-t border-border py-2 text-[13px] text-muted">Nothing due today.</p>}
            </section>
          )}
          <DigestCard prefs={digest} />
        </div>
      </div>

      <details className={`${cardCls} mt-5 p-4`}>
        <summary className="cursor-pointer text-[14px] font-semibold">Desktop notifications on this device</summary>
        <p className="mt-2 mb-3 text-[13px] text-text2">Turn on desktop notifications for this browser, then send yourself a test. More options in <Link href="/settings/notifications" className="font-semibold text-brand-text">Settings → Notifications</Link>.</p>
        <PushControls vapidPublicKey={process.env.VAPID_PUBLIC_KEY ?? ""} sendTest={sendTestNotification} />
      </details>
    </div>
  );
}

function Count({ n }: { n: number }) {
  return <span className="tnum inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-brand px-[5px] text-[11px] font-bold text-on-brand">{n}</span>;
}

function NeedsYou({ items, tz, now }: { items: InboxItem[]; tz: string; now: Date }) {
  // Design: avatar with a small coloured badge for the kind (mention / DM / approval / task or lead)
  const badge: Record<InboxItem["kind"], { icon: IconName; cls: string }> = {
    mention: { icon: "at", cls: "bg-brand" },
    dm: { icon: "chat", cls: "bg-success" },
    review: { icon: "check", cls: "bg-warning" },
    lead: { icon: "target", cls: "bg-danger" },
  };
  return (
    <section className="rounded-2xl border border-border bg-surface" aria-labelledby="ny-h">
      <header className="flex items-center gap-2 px-5 pt-[18px] pb-1.5">
        <h2 id="ny-h" className="text-[15px] leading-[22px] font-bold">Needs you</h2>
        <Count n={items.length} />
        <span className="flex-1" />
        <Link href="/activity" className="text-[13px] font-bold text-brand-text">See all</Link>
      </header>
      <ul className="px-2 pt-1 pb-2.5">
        {items.map((it) => (
          <li key={it.key} className={`flex items-start gap-3 rounded-xl p-3 hover:bg-hover ${it.late ? "bg-danger-tint/40" : ""}`}>
            <span className="relative inline-flex">
              {it.actorId ? <Initials id={it.actorId} name={it.actorName ?? "?"} size={36} /> : <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-well text-text2"><Icon name={badge[it.kind].icon} size={16} /></span>}
              <span aria-hidden className={`absolute -right-1 -bottom-1 flex h-[18px] w-[18px] items-center justify-center rounded-full text-white ring-2 ring-surface ${badge[it.kind].cls}`}>
                <Icon name={badge[it.kind].icon} size={11} strokeWidth={2.4} />
              </span>
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2">
                <p className="min-w-0 flex-1 truncate text-[14px] text-text">
                  {it.actorName && <strong>{it.actorName} </strong>}
                  <span className={it.late ? "font-semibold text-danger" : ""}>{it.action}</span>
                  {it.context && <strong> {it.context}</strong>}
                </p>
                <time className="tnum shrink-0 text-[12px] text-muted" dateTime={it.at.toISOString()}>{when(it.at, tz, now)}</time>
              </div>
              {it.body && <p className="mt-0.5 truncate text-[13px] text-text2">{it.kind === "mention" || it.kind === "dm" ? `“${it.body}”` : it.body}{it.kind === "dm" && it.dueAt ? ` · ${ago(it.dueAt, now)}` : ""}{it.kind === "lead" && it.dueAt ? ` · limit ${fmt(it.dueAt, tz, { hour: "numeric", minute: "2-digit" })}` : ""}{it.kind === "review" && it.dueAt ? ` · due ${when(it.dueAt, tz, now)}` : ""}</p>}
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                {it.kind === "review" && it.taskId ? <MarkDoneButton taskId={it.taskId} approve /> : null}
                <Link href={it.url} className={`${it.kind === "review" ? btn.secondary : btn.primary} h-[30px] gap-1.5 px-2.5 text-[12px]`}>
                  {it.kind === "mention" || it.kind === "dm" ? <><Icon name="reply" size={14} strokeWidth={2} />Reply</> : it.kind === "review" ? "Open" : <><Icon name="phone" size={14} strokeWidth={2} />Open lead</>}
                </Link>
                <SnoozeMenu itemKey={it.key} />
              </div>
            </div>
          </li>
        ))}
        {!items.length && <li className="px-3 py-8 text-center text-[13px] text-muted">Nothing needs you right now. 🎉</li>}
      </ul>
    </section>
  );
}
