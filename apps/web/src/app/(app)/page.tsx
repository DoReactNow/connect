import Link from "next/link";
import { getDb, isFeatureOn, withOrg } from "@connect/db";
import { channelsToCatchUp, dueToday, followedThreads, needsYou, weekStrip, type InboxItem } from "@connect/db/home";
import { viewerFor } from "@connect/db/tasks";
import { Initials } from "@/components/home/avatar";
import { CatchUpSummary, MarkDoneButton, PaletteButton, SnoozeMenu, TaskCheck, ThreadReadButton } from "@/components/home/home-client";
import { PushControls } from "@/components/push-controls";
import { btn, card } from "@/components/ui";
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
  const { tz } = data;
  const hour = Number(fmt(now, tz, { hour: "numeric", hourCycle: "h23" }));
  const greeting = hour < 5 ? "Working late" : hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const openDue = data.due.filter((t) => !t.completedAt);
  const first = user.name?.split(" ")[0] || user.email;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[24px] leading-8 font-bold">{greeting}, {first}</h1>
          <p className="text-[13px] text-text2">
            {fmt(now, tz, { weekday: "long", day: "numeric", month: "long" })} · {data.inbox.length} {data.inbox.length === 1 ? "thing needs" : "things need"} you
            {!guest && tasksOn ? `, ${openDue.length} ${openDue.length === 1 ? "task" : "tasks"} due today` : ""}
          </p>
        </div>
        <div className="flex gap-2">
          <PaletteButton />
          <Link href="/chat" className={`${btn.primary} h-9 shrink-0 px-3 text-[13px]`}>✎ New message</Link>
        </div>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-4">
          <NeedsYou items={data.inbox} tz={tz} now={now} />
          {!guest && tasksOn && (
            <section className={`${card} overflow-hidden`} aria-labelledby="due-h">
              <header className="flex items-center gap-2 px-4 pt-4 pb-2">
                <h2 id="due-h" className="text-[16px] font-bold">Tasks due today</h2>
                <Count n={openDue.length} />
                <Link href="/tasks" className="ml-auto text-[13px] font-semibold text-brand-text">Open My Tasks</Link>
              </header>
              <ul>
                {data.due.map((t) => {
                  const due = t.dueAt ? new Date(t.dueAt) : null;
                  const late = due && !t.completedAt && due < now;
                  const days = due ? Math.floor((now.getTime() - due.getTime()) / 86400000) : 0;
                  return (
                    <li key={t.id} className="flex items-center gap-3 border-t border-border px-4 py-2.5 text-[13px]">
                      <TaskCheck taskId={t.id} done={Boolean(t.completedAt)} title={t.title} />
                      <span className="w-14 shrink-0 font-mono text-[12px] text-muted">{t.key}</span>
                      <Link href={`/tasks?t=${t.key}`} className={`min-w-0 flex-1 truncate font-semibold hover:text-brand-text ${t.completedAt ? "text-muted line-through" : ""}`}>{t.title}</Link>
                      {t.projectName && (
                        <span className="hidden max-w-40 items-center gap-1.5 truncate text-[12px] text-text2 sm:flex">
                          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: t.projectColor ?? "var(--c-brand)" }} />
                          {t.projectName}
                        </span>
                      )}
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[12px] font-semibold tnum ${t.completedAt ? "bg-success-tint text-success" : late ? "bg-danger-tint text-danger" : "bg-well text-text2"}`}>
                        {t.completedAt ? "Done" : late ? (days >= 1 ? `Overdue ${days}d` : "Overdue") : due && !t.dueAllDay ? fmt(due, tz, { hour: "numeric", minute: "2-digit" }) : "Today"}
                      </span>
                    </li>
                  );
                })}
                {!data.due.length && <li className="border-t border-border px-4 py-6 text-center text-[13px] text-muted">Nothing due today.</li>}
              </ul>
            </section>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <section className={`${card} p-4`} aria-labelledby="cu-h">
            <h2 id="cu-h" className="text-[16px] font-bold">Catch up</h2>
            <p className="mb-2 text-[12px] text-muted">Channels with unread messages{aiOn ? " · AI summaries on" : ""}</p>
            <ul className="flex flex-col">
              {data.channels.map((c) => (
                <li key={c.id} className="border-t border-border py-2.5 first:border-0">
                  <div className="flex items-center gap-2 text-[13px]">
                    <Link href={c.url} className="min-w-0 flex-1 truncate font-semibold hover:text-brand-text">{c.kind === "private" ? "🔒 " : "# "}{c.name}</Link>
                    <span className="shrink-0 text-[12px] text-text2 tnum">{c.unread} new</span>
                    {c.mentions > 0 && <span className="shrink-0 rounded-full bg-brand px-1.5 text-[11px] font-bold text-on-brand tnum" aria-label={`${c.mentions} mentions`}>@{c.mentions}</span>}
                  </div>
                  <CatchUpSummary conversationId={c.id} enabled={aiOn} />
                </li>
              ))}
              {!data.channels.length && <li className="py-3 text-[13px] text-muted">You’re all caught up.</li>}
            </ul>
          </section>

          <section className={`${card} p-4`} aria-labelledby="th-h">
            <h2 id="th-h" className="mb-2 text-[16px] font-bold">Threads you follow</h2>
            <ul className="flex flex-col">
              {data.threads.map((t) => (
                <li key={t.rootId} className="border-t border-border py-2.5 first:border-0">
                  <div className="text-[12px] font-semibold text-text2">{t.conversationName}</div>
                  <Link href={t.url} className="line-clamp-2 text-[13px] font-semibold hover:text-brand-text">{t.body || "(attachment)"}</Link>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="flex -space-x-1.5">{t.authors.slice(0, 3).map((a) => <Initials key={a.id} id={a.id} name={a.name} size={20} />)}</span>
                    <span className="rounded-full bg-tint px-1.5 text-[11px] font-bold text-brand-text tnum">{t.newCount} new</span>
                    <span className="ml-auto"><ThreadReadButton rootId={t.rootId} /></span>
                  </div>
                  <CatchUpSummary conversationId={t.conversationId} threadRootId={t.rootId} enabled={aiOn && t.conversationName.startsWith("#")} />
                </li>
              ))}
              {!data.threads.length && <li className="py-3 text-[13px] text-muted">No new replies in threads you follow.</li>}
            </ul>
          </section>

          {!guest && tasksOn && (
            <section className={`${card} p-4`} aria-labelledby="wk-h">
              <h2 id="wk-h" className="mb-2 text-[16px] font-bold">This week</h2>
              <ol className="grid grid-cols-7 gap-1 text-center">
                {data.week.map((d, i) => (
                  <li key={d.start.toISOString()} className={`rounded-md py-1.5 ${i === 0 ? "bg-tint text-brand-text" : "bg-well"}`}>
                    <div className="text-[11px] font-semibold text-muted">{fmt(d.start, tz, { weekday: "short" })}</div>
                    <div className="text-[15px] font-bold tnum">{fmt(d.start, tz, { day: "numeric" })}</div>
                    <div className={`text-[11px] tnum ${d.count ? "font-semibold text-text" : "text-muted"}`} aria-label={`${d.count} tasks due`}>{d.count ? `${d.count} due` : "—"}</div>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
      </div>

      <details className={`${card} p-4`}>
        <summary className="cursor-pointer text-[14px] font-semibold">Desktop notifications on this device</summary>
        <p className="mt-2 mb-3 text-[13px] text-text2">Turn on desktop notifications for this browser, then send yourself a test. More options in <Link href="/settings/notifications" className="font-semibold text-brand-text">Settings → Notifications</Link>.</p>
        <PushControls vapidPublicKey={process.env.VAPID_PUBLIC_KEY ?? ""} sendTest={sendTestNotification} />
      </details>
    </div>
  );
}

function Count({ n }: { n: number }) {
  return <span className="rounded-full bg-brand px-1.5 text-[11px] font-bold text-on-brand tnum">{n}</span>;
}

function NeedsYou({ items, tz, now }: { items: InboxItem[]; tz: string; now: Date }) {
  const icon = { mention: "@", dm: "✉", review: "☑", lead: "📋" } as const;
  return (
    <section className={`${card} overflow-hidden`} aria-labelledby="ny-h">
      <header className="flex items-center gap-2 px-4 pt-4 pb-2">
        <h2 id="ny-h" className="text-[16px] font-bold">Needs you</h2>
        <Count n={items.length} />
        <Link href="/activity" className="ml-auto text-[13px] font-semibold text-brand-text">See all</Link>
      </header>
      <ul>
        {items.map((it) => (
          <li key={it.key} className={`flex gap-3 border-t border-border px-4 py-3 ${it.late ? "bg-danger-tint/40" : ""}`}>
            <span className="relative">
              {it.actorId ? <Initials id={it.actorId} name={it.actorName ?? "?"} /> : <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-well text-[14px]">{icon[it.kind]}</span>}
              {it.actorId && <span aria-hidden className="absolute -right-1 -bottom-1 inline-flex h-4 w-4 items-center justify-center rounded-full border border-surface bg-raised text-[9px] font-bold text-brand-text">{icon[it.kind]}</span>}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2">
                <p className="min-w-0 flex-1 truncate text-[14px]">
                  {it.actorName && <strong>{it.actorName} </strong>}
                  <span className={it.late ? "font-semibold text-danger" : "text-text2"}>{it.action}</span>
                  {it.context && <strong> {it.context}</strong>}
                </p>
                <time className="shrink-0 text-[12px] text-muted" dateTime={it.at.toISOString()}>{when(it.at, tz, now)}</time>
              </div>
              {it.body && <p className="truncate text-[13px] text-text2">{it.kind === "mention" || it.kind === "dm" ? `“${it.body}”` : it.body}{it.kind === "dm" && it.dueAt ? ` · ${ago(it.dueAt, now)}` : ""}{it.kind === "lead" && it.dueAt ? ` · limit ${fmt(it.dueAt, tz, { hour: "numeric", minute: "2-digit" })}` : ""}{it.kind === "review" && it.dueAt ? ` · due ${when(it.dueAt, tz, now)}` : ""}</p>}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {it.kind === "review" && it.taskId ? <MarkDoneButton taskId={it.taskId} approve /> : null}
                <Link href={it.url} className={`${it.kind === "review" ? btn.secondary : btn.primary} h-7 px-2.5 text-[12px]`}>
                  {it.kind === "mention" || it.kind === "dm" ? "↩ Reply" : it.kind === "review" ? "Open" : "Open lead"}
                </Link>
                <SnoozeMenu itemKey={it.key} />
              </div>
            </div>
          </li>
        ))}
        {!items.length && <li className="border-t border-border px-4 py-8 text-center text-[13px] text-muted">Nothing needs you right now. 🎉</li>}
      </ul>
    </section>
  );
}
