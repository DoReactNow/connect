import Link from "next/link";
import { getDb, isFeatureOn, withOrg } from "@connect/db";
import { permissionsOf } from "@connect/db/people";
import { and, eq, gt, like } from "drizzle-orm";
import { schema } from "@connect/db";
import { calendarDaysBetween } from "@/components/chat/chat-time";
import { channelsToCatchUp, dueToday, followedThreads, needsYou, unreadSince, weekOf, type InboxItem } from "@connect/db/home";
import { viewerFor } from "@connect/db/tasks";
import { Initials } from "@/components/home/avatar";
import { photosFor } from "@/lib/photos";
import { CatchUpSummary, DeclineButton, DigestCard, DismissCatchUp, MarkDoneButton, PaletteButton, SnoozeMenu, TaskCheck, ThreadReadButton, WeekStrip } from "@/components/home/home-client";
import { aiConfigured } from "@/lib/ai";
import { Icon, type IconName } from "@/components/icons";
import { getDigestPrefs } from "@connect/db/home/digest";
import { PushControls } from "@/components/push-controls";
import { btn } from "@/components/ui";
import { requireOrg } from "@/lib/session";
import { userTimezone } from "@/lib/tasks";
import { getTimePrefs } from "@/lib/time-prefs";
import { fmtTime, type Clock } from "@/lib/time-format";
import { sendTestNotification } from "./actions";
import { getT } from "@/lib/i18n/server";
import type { TFn, TKey } from "@/lib/i18n/core";

export const dynamic = "force-dynamic";

// Day/month names follow the interface language (L = "en-IN" or Hindi with Western digits); same-day check stays en-IN
const fmt = (d: Date, tz: string, o: Intl.DateTimeFormatOptions, L = "en-IN") => new Intl.DateTimeFormat(L, { timeZone: tz, ...o }).format(d);
const sameDay = (a: Date, b: Date, tz: string) => fmt(a, tz, { dateStyle: "short" }) === fmt(b, tz, { dateStyle: "short" });
type Fx = { t: TFn; L: string };
function when(d: Date, tz: string, now: Date, clock: Clock, L: string) {
  return sameDay(d, now, tz) ? fmtTime(d, clock, tz, L) : fmt(d, tz, { day: "numeric", month: "short" }, L);
}
/** "Due today 6:00 PM", "Due Fri 27 Nov", "Overdue". */
function dueText(d: Date, tz: string, now: Date, clock: Clock, { t, L }: Fx) {
  if (d < now) return t("home.overdue");
  return sameDay(d, now, tz) ? t("home.dueTodayAt", { time: fmtTime(d, clock, tz, L) }) : t("home.dueOn", { date: fmt(d, tz, { weekday: "short", day: "numeric", month: "short" }, L) });
}
function ago(d: Date, now: Date, t: TFn) {
  const m = Math.max(0, Math.round((now.getTime() - d.getTime()) / 60000));
  return m < 60 ? t("home.minAgo", { count: m }) : m < 1440 ? t("home.hoursAgo", { count: Math.round(m / 60) }) : t("home.daysAgo", { count: Math.round(m / 1440) });
}
/** The inbox's action text comes from @connect/db/home in English — show it in the interface language. */
const ACTION_KEY: Record<string, TKey> = {
  "mentioned you in": "home.actMention",
  "mentioned you in a thread in": "home.actMentionThread",
  "sent a task for your review": "home.actReview",
  "assigned you": "home.actAssigned",
  "Lead past the reply limit": "home.actLeadLate",
  "Lead reply limit is close": "home.actLeadClose",
};

export default async function Home() {
  const { user, org, role } = await requireOrg();
  const db = getDb();
  const [leadsFeature, tasksFeature, aiOn, perms] = await Promise.all([isFeatureOn(db, org.id, "leads"), isFeatureOn(db, org.id, "tasks"), isFeatureOn(db, org.id, "ai_summaries"), permissionsOf(db, org.id, user.id)]);
  // Settings → Roles: no "Use tasks" = no tasks on Home; no "Work on leads" = no lead items
  const tasksOn = tasksFeature && perms.has("use_tasks");
  const leadsOn = leadsFeature && perms.has("use_leads");
  const now = new Date();
  const guest = role === "guest";
  const { clock, weekStart, locale: L } = await getTimePrefs(user.id);
  const t = await getT();
  const data = await withOrg(org.id, async (tx) => {
    const v = await viewerFor(tx, org.id, user.id, role);
    const tz = await userTimezone(tx, user.id);
    const showTasks = tasksOn && !guest;
    // Catch up cards dismissed with ✕ stay hidden until the channel has newer messages
    const dismissed = new Set(
      (await tx.select({ k: schema.inboxSnoozes.itemKey }).from(schema.inboxSnoozes).where(and(eq(schema.inboxSnoozes.userId, user.id), eq(schema.inboxSnoozes.organizationId, org.id), like(schema.inboxSnoozes.itemKey, "catchup:%"), gt(schema.inboxSnoozes.until, now)))).map((r) => r.k),
    );
    const channels = (await channelsToCatchUp(tx, org.id, user.id)).filter((c) => !dismissed.has(`catchup:${c.id}:${c.lastMessageAt?.getTime() ?? 0}`));
    return {
      tz,
      inbox: await needsYou(tx, org.id, v, { leadsOn, tasksOn, now, includeAssigned: true }),
      due: showTasks ? await dueToday(tx, org.id, v, tz, now) : [],
      week: showTasks ? await weekOf(tx, org.id, v, tz, 0, now, weekStart) : [],
      threads: await followedThreads(tx, org.id, user.id),
      channels,
      since: await unreadSince(tx, user.id, channels.map((c) => c.id)),
    };
  });
  const autoAi = aiOn && aiConfigured();
  const digest = await getDigestPrefs(db, org.id, user.id);
  const photos = await photosFor([...data.inbox.map((i) => i.actorId), ...data.threads.flatMap((th) => th.authors.map((a) => a.id))]);
  const { tz } = data;
  const hour = Number(fmt(now, tz, { hour: "numeric", hourCycle: "h23" }));
  const greetingKey: TKey = hour < 5 ? "home.workingLate" : hour < 12 ? "home.goodMorning" : hour < 17 ? "home.goodAfternoon" : "home.goodEvening";
  const openDue = data.due.filter((t) => !t.completedAt);
  const first = user.name?.split(" ")[0] || user.email;

  const H = ({ id, children }: { id: string; children: React.ReactNode }) => <h2 id={id} className="text-[15px] leading-[22px] font-bold">{children}</h2>;
  const cardCls = "rounded-2xl border border-border bg-surface";
  const head = "flex items-center gap-2 px-5 pt-[18px] pb-1.5";
  const tr = t;
  const dueLabel = (t: (typeof data.due)[number]) => {
    const due = t.dueAt ? new Date(t.dueAt) : null;
    const late = due && !t.completedAt && due < now;
    // Calendar days in my time zone, the same count the Tasks page shows (not 24-hour periods)
    const days = due ? calendarDaysBetween(due, now, tz) : 0;
    return {
      late,
      text: t.completedAt ? tr("home.done") : late ? (days >= 1 ? tr("home.overdueDays", { count: days }) : tr("home.overdue")) : due && !t.dueAllDay ? fmtTime(due, clock, tz, L) : tr("home.today"),
      cls: t.completedAt ? "bg-success-tint text-success" : late ? "bg-danger-tint text-danger" : "bg-hover text-text2",
    };
  };
  const prioColor = { urgent: "text-danger", high: "text-danger", medium: "text-warning", low: "text-muted", none: "" } as Record<string, string>;

  return (
    // Design board "Home · smart inbox": greeting, then a wide column (Needs you, Tasks, Catch up, Threads) + a 320–360px column (This week, Daily digest)
    <div className="mx-auto max-w-[1240px] sm:px-2 sm:pt-2">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <h1 className="text-[24px] leading-[30px] font-bold sm:text-[28px] sm:leading-[34px]">{t(greetingKey, { name: first })}</h1>
          <p className="tnum mt-1 text-[14px] text-text2">
            {fmt(now, tz, { weekday: "long", day: "numeric", month: "long" }, L)} · {t("home.thingsNeedYou", { count: data.inbox.length })}
            {!guest && tasksOn ? `, ${t("home.tasksDueToday", { count: openDue.length })}` : ""}
          </p>
        </div>
        <div className="flex gap-2">
          <PaletteButton />
          <Link href="/chat" className={`${btn.primary} h-[38px] shrink-0 gap-2 px-3.5 text-[13px]`}><Icon name="compose" size={16} strokeWidth={2} /><span className="whitespace-nowrap">{t("home.newMessage")}</span></Link>
        </div>
      </div>

      <div className="flex flex-wrap items-start gap-5">
        <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-5">
          <NeedsYou items={data.inbox} tz={tz} now={now} clock={clock} fx={{ t, L }} photos={photos} />

          {!guest && tasksOn && (
            <section className={cardCls} aria-labelledby="due-h">
              <header className={head}>
                <H id="due-h">{openDue.some((x) => dueLabel(x).late) ? t("home.tasksDueTodayOverdueTitle") : t("home.tasksDueTodayTitle")}</H>
                <Count n={openDue.length} />
                <span className="flex-1" />
                <Link href="/tasks" className="shrink-0 text-[13px] font-bold whitespace-nowrap text-brand-text">{t("home.openMyTasks")}</Link>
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
                      {t.priority && t.priority !== "none" && <span title={tr("home.priority", { priority: t.priority })} className={`hidden sm:inline-flex ${prioColor[t.priority] ?? ""}`}><Icon name="flag" size={14} strokeWidth={2} /></span>}
                      <span className="flex w-[108px] shrink-0 justify-end"><span className={`tnum rounded-full px-2 py-0.5 text-[12px] font-semibold ${d.cls}`}>{d.text}</span></span>
                    </li>
                  );
                })}
                {!data.due.length && <li className="px-3 py-6 text-center text-[13px] text-muted">{t("home.nothingDueToday")}</li>}
              </ul>
            </section>
          )}

          <section className={cardCls} aria-labelledby="cu-h">
            <header className="flex flex-wrap items-center gap-x-2 gap-y-0.5 px-5 pt-[18px] pb-3">
              <H id="cu-h">{t("home.catchUp")}</H>
              <span className="tnum text-[12px] text-muted">
                {data.since ? t("home.sinceLastActive", { when: when(data.since, tz, now, clock, L) }) : t("home.channelsUnread")}
              </span>
            </header>
            {data.channels.length ? (
              <div className="grid grid-cols-1 gap-3 px-5 pb-5 sm:grid-cols-2 xl:grid-cols-3">
                {data.channels.map((c) => (
                  <div key={c.id} className="flex flex-col gap-2 rounded-xl border border-border bg-well p-3.5">
                    <div className="flex items-center gap-1.5">
                      {c.kind === "private" ? <Icon name="lock" size={14} strokeWidth={2} className="text-text2" /> : <Icon name="hash" size={15} strokeWidth={2} className="text-text2" />}
                      <strong className="min-w-0 truncate text-[14px]">{c.name}</strong>
                      <span className="tnum shrink-0 text-[12px] text-text2">{t("home.newCount", { count: c.unread })}</span>
                      {c.mentions > 0 && <Count n={c.mentions} />}
                      <span className="flex-1" />
                      <DismissCatchUp conversationId={c.id} name={c.name} lastMessageAt={c.lastMessageAt?.getTime() ?? 0} />
                    </div>
                    <CatchUpSummary conversationId={c.id} enabled={aiOn} auto={autoAi} version={`${c.unread}:${c.lastMessageAt?.getTime() ?? 0}`} />
                    <div className="mt-auto pt-1"><Link href={c.url} className={`${btn.secondary} h-[30px] px-3 text-[12px]`}>{t("home.openChannel")}</Link></div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="px-5 pb-5 text-[13px] text-muted">{t("home.allCaughtUp")}</p>
            )}
          </section>

          <section className={cardCls} aria-labelledby="th-h">
            <header className={head}><H id="th-h">{t("home.threadsYouFollow")}</H></header>
            <ul className="px-2 pt-1 pb-2.5">
              {data.threads.map((t) => (
                <li key={t.rootId} className="rounded-[10px] px-3 py-2.5 hover:bg-hover">
                  <div className="flex items-center gap-3">
                    <Icon name="thread" size={18} className="text-text2" />
                    <Link href={t.url} className="flex min-w-0 flex-1 flex-col">
                      <span className="text-[12px] text-text2">{t.conversationName}</span>
                      <span className="truncate text-[14px] font-semibold hover:text-brand-text">{t.body || tr("home.attachment")}</span>
                    </Link>
                    <span className="flex -space-x-1.5">{t.authors.slice(0, 3).map((a) => <span key={a.id} className="rounded-full ring-2 ring-surface"><Initials id={a.id} name={a.name} image={photos.get(a.id)} size={22} /></span>)}</span>
                    <span className="tnum shrink-0 rounded-full bg-tint px-2 py-0.5 text-[11px] font-bold text-brand-text">{tr("home.newCount", { count: t.newCount })}</span>
                    <ThreadReadButton rootId={t.rootId} />
                  </div>
                  <div className="pl-[30px]"><CatchUpSummary conversationId={t.conversationId} threadRootId={t.rootId} enabled={aiOn && t.conversationName.startsWith("#")} /></div>
                </li>
              ))}
              {!data.threads.length && <li className="px-3 py-4 text-[13px] text-muted">{t("home.noThreadReplies")}</li>}
            </ul>
          </section>
        </div>

        <div className="flex w-full min-w-0 flex-[1_1_320px] flex-col gap-5 lg:max-w-[360px]">
          {!guest && tasksOn && (
            <WeekStrip
              tz={tz}
              initial={data.week.map((d) => ({ start: d.start.toISOString(), count: d.count, tasks: d.tasks }))}
              overdue={openDue.filter((t) => dueLabel(t).late).map((t) => ({ id: t.id, key: t.key, title: t.title, dueAt: t.dueAt, dueAllDay: t.dueAllDay, completedAt: t.completedAt, priority: t.priority }))}
            />
          )}
          <DigestCard prefs={digest} />
        </div>
      </div>

      {/* Browser notifications — hidden inside the desktop app, which shows system banners itself (globals.css) */}
      <details data-browser-push className={`${cardCls} mt-5 p-4`}>
        <summary className="cursor-pointer text-[14px] font-semibold">{t("home.desktopNotifs")}</summary>
        <p className="mt-2 mb-3 text-[13px] text-text2">{t("home.desktopNotifsBody")} <Link href="/settings/notifications" className="font-semibold text-brand-text">{t("home.settingsNotifications")}</Link>.</p>
        <PushControls vapidPublicKey={process.env.VAPID_PUBLIC_KEY ?? ""} sendTest={sendTestNotification} />
      </details>
    </div>
  );
}

function Count({ n }: { n: number }) {
  return <span className="tnum inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-brand px-[5px] text-[11px] font-bold text-on-brand">{n}</span>;
}

function NeedsYou({ items, tz, now, clock, fx, photos }: { items: InboxItem[]; tz: string; now: Date; clock: Clock; fx: Fx; photos: Map<string, string> }) {
  const { t, L } = fx;
  // Design: avatar with a small coloured badge for the kind (mention / DM / approval / task or lead)
  const badge: Record<InboxItem["kind"], { icon: IconName; cls: string }> = {
    mention: { icon: "at", cls: "bg-brand" },
    dm: { icon: "chat", cls: "bg-success" },
    review: { icon: "check", cls: "bg-warning" },
    lead: { icon: "target", cls: "bg-danger" },
    assigned: { icon: "tasks", cls: "bg-info" },
  };
  const isTask = (k: InboxItem["kind"]) => k === "review" || k === "assigned";
  return (
    <section className="rounded-2xl border border-border bg-surface" aria-labelledby="ny-h">
      <header className="flex items-center gap-2 px-5 pt-[18px] pb-1.5">
        <h2 id="ny-h" className="text-[15px] leading-[22px] font-bold">{t("home.needsYou")}</h2>
        <Count n={items.length} />
        <span className="flex-1" />
        <Link href="/activity" className="text-[13px] font-bold text-brand-text">{t("common.seeAll")}</Link>
      </header>
      <ul className="px-2 pt-1 pb-2.5">
        {items.map((it) => (
          <li key={it.key} className={`flex items-start gap-3 rounded-xl p-3 hover:bg-hover ${it.late ? "bg-danger-tint/40" : ""}`}>
            <span className="relative inline-flex">
              {it.actorId ? <Initials id={it.actorId} name={it.actorName ?? "?"} image={photos.get(it.actorId)} size={36} /> : <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-well text-text2"><Icon name={badge[it.kind].icon} size={16} /></span>}
              <span aria-hidden className={`absolute -right-1 -bottom-1 flex h-[18px] w-[18px] items-center justify-center rounded-full text-white ring-2 ring-surface ${badge[it.kind].cls}`}>
                <Icon name={badge[it.kind].icon} size={11} strokeWidth={2.4} />
              </span>
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2">
                <p className="min-w-0 flex-1 truncate text-[14px] text-text">
                  {it.actorName && <strong>{it.actorName} </strong>}
                  <span className={it.late ? "font-semibold text-danger" : ""}>{ACTION_KEY[it.action] ? t(ACTION_KEY[it.action]!) : it.action}</span>
                  {it.context && (isTask(it.kind) ? <Link href={it.url} className="font-bold hover:text-brand-text"> {it.context}</Link> : <strong> {it.context}</strong>)}
                </p>
                <time className="tnum shrink-0 text-[12px] text-muted" dateTime={it.at.toISOString()}>{when(it.at, tz, now, clock, L)}</time>
              </div>
              {it.body && <p className="mt-0.5 truncate text-[13px] text-text2">{it.kind === "mention" || it.kind === "dm" ? `“${it.body}”` : it.body}{it.kind === "dm" && it.dueAt ? ` · ${ago(it.dueAt, now, t)}` : ""}{it.kind === "lead" && it.dueAt ? ` · ${t("home.limitAt", { time: fmtTime(it.dueAt, clock, tz, L) })}` : ""}{isTask(it.kind) && it.dueAt ? ` · ${dueText(it.dueAt, tz, now, clock, fx)}` : ""}</p>}
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                {it.kind === "review" && it.taskId ? <><MarkDoneButton taskId={it.taskId} approve /><DeclineButton taskId={it.taskId} title={it.body ?? it.context ?? t("home.thisTask")} /></> : null}
                {it.kind === "assigned" && it.taskId ? <><MarkDoneButton taskId={it.taskId} /><Link href={it.url} className={`${btn.secondary} h-[30px] gap-1.5 px-2.5 text-[12px]`}>{t("common.open")}</Link></> : null}
                {!isTask(it.kind) && (
                  <Link href={it.url} className={`${btn.primary} h-[30px] gap-1.5 px-2.5 text-[12px]`}>
                    {it.kind === "mention" || it.kind === "dm" ? <><Icon name="reply" size={14} strokeWidth={2} />{t("home.reply")}</> : <><Icon name="phone" size={14} strokeWidth={2} />{t("home.openLead")}</>}
                  </Link>
                )}
                <SnoozeMenu itemKey={it.key} />
              </div>
            </div>
          </li>
        ))}
        {!items.length && <li className="px-3 py-8 text-center text-[13px] text-muted">{t("home.nothingNeedsYou")}</li>}
      </ul>
    </section>
  );
}
