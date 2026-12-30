import Link from "next/link";
import { withOrg } from "@connect/db";
import { activityPreview, activityTypesFor, activityUnread, listActivity, type ActivityType } from "@connect/db/home";
import { and, eq, isNull } from "drizzle-orm";
import { schema } from "@connect/db";
import { Icon, type IconName } from "@/components/icons";
import { btn } from "@/components/ui";
import { requireOrg } from "@/lib/session";
import { activityAccess } from "@/lib/team-activity";
import { userTimezone } from "@/lib/tasks";
import { Initials } from "@/components/home/avatar";
import { photosFor } from "@/lib/photos";
import { MarkAllRead } from "./mark-all-read";
import { MarkOneRead, MarkShownRead } from "./mark-read";
import { ActivityReply } from "./reply-box";
import { getTimePrefs } from "@/lib/time-prefs";
import { fmtTime } from "@/lib/time-format";
import { PendingReminders } from "./reminders";
import { listMyReminders } from "@connect/db/chat";
import { notificationsRead } from "@/lib/effects";
import { getT } from "@/lib/i18n/server";
import type { TFn, TKey } from "@/lib/i18n/core";

export const dynamic = "force-dynamic";

const KIND_LABEL = (k: string, t: TFn) =>
  t(k.startsWith("team.") ? "activity.kindTeam" : k.startsWith("lead.") ? "activity.kindLead" : k === "chat.mention" || k === "task.mention" ? "activity.kindMention" : k === "chat.thread" ? "activity.kindThread" : k === "chat.dm" ? "activity.kindDm" : k.startsWith("task.") ? "activity.kindTask" : k === "chat.keyword" ? "activity.kindKeyword" : k === "chat.reaction" ? "activity.kindReaction" : k === "chat.reminder" ? "activity.kindReminder" : "activity.kindNotice");
const TYPE_KEY: Record<ActivityType, TKey> = { all: "activity.typeAll", mentions: "activity.typeMentions", tasks: "activity.typeTasks", team: "activity.typeTeam", leads: "activity.kindLead", reactions: "activity.typeReactions" };

/** Kind → badge icon + colour (design: avatar with a small coloured badge — @ mention, reply, done, due change…). */
const KIND = (k: string): { icon: IconName; cls: string } =>
  k.startsWith("lead.") ? { icon: "target", cls: "bg-danger" }
  : k === "team.done" ? { icon: "check", cls: "bg-success" }
  : k === "team.sale" ? { icon: "target", cls: "bg-success" }
  : k === "team.review" ? { icon: "checks", cls: "bg-warning" }
  : k === "team.sent_back" ? { icon: "reply", cls: "bg-warning" }
  : k === "team.blocked" ? { icon: "clock", cls: "bg-danger" }
  : k === "team.comment" ? { icon: "chat", cls: "bg-info" }
  : k === "team.joined" ? { icon: "users", cls: "bg-brand" }
  : k === "team.channel" ? { icon: "hash", cls: "bg-brand" }
  : k.startsWith("team.lead_") ? { icon: "target", cls: "bg-warning" }
  : k.startsWith("team.") ? { icon: "tasks", cls: "bg-info" }
  : k === "chat.mention" || k === "task.mention" ? { icon: "at", cls: "bg-brand" }
  : k === "chat.thread" ? { icon: "reply", cls: "bg-success" }
  : k === "chat.dm" ? { icon: "chat", cls: "bg-success" }
  : k === "task.completed" || k === "task.approved" || k === "task.change_accepted" ? { icon: "check", cls: "bg-success" }
  : k === "task.due_changed" ? { icon: "edit", cls: "bg-warning" }
  : k === "task.review" ? { icon: "checks", cls: "bg-warning" }
  : k === "task.sent_back" || k === "task.change_request" || k === "task.change_declined" ? { icon: "reply", cls: "bg-warning" }
  : k === "task.overdue" ? { icon: "clock", cls: "bg-danger" }
  : k === "task.due_soon" ? { icon: "clock", cls: "bg-warning" }
  : k === "task.comment" ? { icon: "chat", cls: "bg-info" }
  : k === "task.automation" ? { icon: "zap", cls: "bg-info" }
  : k.startsWith("task.") ? { icon: "tasks", cls: "bg-info" }
  : k === "chat.keyword" ? { icon: "search", cls: "bg-warning" }
  : k === "chat.reminder" ? { icon: "bell", cls: "bg-brand" }
  : k === "chat.reaction" ? { icon: "smile", cls: "bg-info" }
  : k.startsWith("integration.") || k.startsWith("webhook.") ? { icon: "code", cls: "bg-danger" }
  : { icon: "bell", cls: "bg-text2" };

/** "Ravi reacted 👍 to your message" → "👍" (design: the reaction's emoji is the badge). */
const reactionEmoji = (kind: string, title: string) => (kind === "chat.reaction" ? (title.match(/ reacted (.+?) to your message$/)?.[1] ?? null) : null);

/** The avatar: the person who did it; for leads and system notices, an icon tile instead. */
function Who({ id, name, kind, size = 36, image }: { id: string | null; name: string | null; kind: string; size?: number; image?: string | null }) {
  if (id && name) return <Initials id={id} name={name} image={image} size={size} />;
  const k = KIND(kind);
  return <span aria-hidden className="inline-flex flex-none items-center justify-center rounded-[10px] bg-hover text-text2" style={{ width: size, height: size }}><Icon name={k.icon} size={18} strokeWidth={2} /></span>;
}

export default async function Activity({ searchParams }: { searchParams: Promise<{ tab?: string; unread?: string; before?: string; n?: string }> }) {
  const sp = await searchParams;
  const { org, user, role } = await requireOrg();
  const { clock, locale: L } = await getTimePrefs(user.id);
  const t = await getT();
  const before = sp.before && !Number.isNaN(Date.parse(sp.before)) ? new Date(sp.before) : undefined;
  const { tasksOn, team } = await activityAccess(org.id, user.id, before);
  const types = activityTypesFor(role, { tasksOn, team: Boolean(team) });
  // old links used ?tab=mentions|threads|leads — still work
  const tab = (sp.tab && types.includes(sp.tab as ActivityType) ? sp.tab : "all") as ActivityType;
  const unreadOnly = sp.unread === "1";
  const selId = sp.n && /^[0-9a-f-]{36}$/i.test(sp.n) ? sp.n : null;
  const { list, counts, tz, selected, preview, reminders } = await withOrg(org.id, async (tx) => {
    // Opening an item in the preview marks it read
    if (selId) await tx.update(schema.notifications).set({ readAt: new Date() }).where(and(eq(schema.notifications.id, selId), eq(schema.notifications.userId, user.id), isNull(schema.notifications.readAt)));
    const list = await listActivity(tx, org.id, user.id, { type: tab, unreadOnly, before, team });
    const selected = selId ? (list.rows.find((r) => r.id === selId) ?? (await tx.query.notifications.findFirst({ where: and(eq(schema.notifications.id, selId), eq(schema.notifications.userId, user.id)) })) ?? null) : null;
    return {
      list,
      counts: await activityUnread(tx, org.id, user.id),
      tz: await userTimezone(tx, user.id),
      selected,
      preview: selected ? await activityPreview(tx, org.id, user.id, selected.url) : null,
      // "Remind me" reminders still to come — shown above the feed on All (first page) with Cancel
      reminders: tab === "all" && !before && !unreadOnly ? await listMyReminders(tx, org.id, user.id) : [],
    };
  });
  const photos = await photosFor([...list.rows.map((r) => r.actorId), ...(preview?.messages.map((m) => m.authorId) ?? [])]);
  if (selId) notificationsRead(user.id); // bell + desktop badge drop straight away
  const href = (p: { tab?: ActivityType; unread?: boolean; before?: string; n?: string }) => {
    const q = new URLSearchParams();
    const t = p.tab ?? tab;
    if (t !== "all") q.set("tab", t);
    if (p.unread ?? unreadOnly) q.set("unread", "1");
    if (p.before ?? (p.n ? sp.before : undefined)) q.set("before", (p.before ?? sp.before)!);
    if (p.n) q.set("n", p.n);
    const s = q.toString();
    return `/activity${s ? `?${s}` : ""}`;
  };
  const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  const today = dayKey(new Date());
  const yesterday = dayKey(new Date(Date.now() - 86400000));
  const dayLabel = (d: Date) => {
    const k = dayKey(d);
    return k === today ? t("common.today") : k === yesterday ? t("common.yesterday") : new Intl.DateTimeFormat(L, { timeZone: tz, weekday: "long", day: "numeric", month: "short" }).format(d);
  };
  const groups: { label: string; items: typeof list.rows }[] = [];
  for (const n of list.rows) {
    const label = dayLabel(n.createdAt);
    if (groups.at(-1)?.label !== label) groups.push({ label, items: [] });
    groups.at(-1)!.items.push(n);
  }
  const unreadShown = list.rows.filter((n) => !n.readAt).map((n) => n.id);

  const time = (d: Date) => fmtTime(d, clock, tz, L);
  const focus = preview?.messages.find((m) => m.id === preview.focusId) ?? null;
  const replyTo = focus?.authorName && focus.authorId ? focus.authorName.split(" ")[0] : null;

  return (
    // Design board "Activity": the feed card (460px) + a preview of the selected item, full height beside the rail
    <div className="fixed inset-x-0 top-14 bottom-[var(--tabbar-h)] z-0 flex gap-3 bg-bg md:top-0 md:left-16 md:p-3">
      <section aria-label={t("activity.title")} className={`flex min-h-0 w-full flex-col overflow-hidden bg-surface md:rounded-2xl lg:w-[360px] lg:flex-none xl:w-[400px] md:border md:border-border ${selected ? "hidden lg:flex" : ""}`}>
        <div className="border-b border-border px-4 pt-4 pb-3">
          <div className="flex items-center gap-2">
            <h1 className="flex-1 text-[18px] leading-6 font-bold">{t("activity.title")}</h1>
            {tab !== "all" || unreadOnly ? <MarkShownRead ids={unreadShown} /> : null}
            <MarkAllRead />
            <Link href={href({ unread: !unreadOnly })} role="switch" aria-checked={unreadOnly} aria-label={t("activity.unreadOnly")} title={t("activity.unreadOnly")}
              className={`inline-flex h-8 w-8 items-center justify-center rounded-[10px] ${unreadOnly ? "bg-tint text-brand-text" : "text-text2 hover:bg-hover"}`}>
              <Icon name="list" size={16} />
            </Link>
            <Link href="/settings/notifications" aria-label={t("activity.notificationSettings")} title={t("activity.notificationSettings")} className="inline-flex h-8 w-8 items-center justify-center rounded-[10px] text-text2 hover:bg-hover hover:text-text">
              <Icon name="settings" size={17} />
            </Link>
          </div>
          <nav aria-label={t("activity.filterActivity")} className="mt-3 flex flex-wrap gap-1.5">
            {types.map((k) => (
              <Link key={k} href={href({ tab: k })} aria-current={tab === k ? "page" : undefined}
                className={`inline-flex h-7 items-center gap-1.5 rounded-full px-[11px] text-[12px] font-semibold ${tab === k ? "bg-tint text-brand-text" : "text-text2 shadow-[inset_0_0_0_1px_var(--c-border)] hover:bg-hover hover:text-text"}`}>
                {t(TYPE_KEY[k])}
                {counts[k] > 0 && <span className={`tnum text-[11px] ${tab === k ? "text-brand-text" : "text-muted"}`}>{counts[k]}</span>}
              </Link>
            ))}
          </nav>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
          <PendingReminders items={reminders} />
          {groups.map((g) => (
            <div key={g.label}>
              <h2 className="px-2.5 pt-4 pb-1.5 text-[12px] font-bold tracking-[.04em] text-text2 uppercase">{g.label}</h2>
              <ul>
                {g.items.map((n) => {
                  const k = KIND(n.kind);
                  const emoji = reactionEmoji(n.kind, n.title);
                  const on = selected?.id === n.id;
                  return (
                    <li key={n.id} className="group relative">
                      {!n.readAt && <span aria-hidden className="absolute top-1/2 left-0.5 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-brand" />}
                      <Link href={href({ n: n.id })} aria-current={on ? "true" : undefined} className={`flex gap-3 rounded-xl py-2.5 pr-3 pl-3.5 ${on ? "bg-tint" : "hover:bg-hover"}`}>
                        <span className="relative mt-0.5 inline-flex h-9 w-9 flex-none">
                          <Who id={n.actorId} name={n.actorName} kind={n.kind} image={n.actorId ? photos.get(n.actorId) : null} />
                          {emoji ? (
                            <span aria-hidden className="absolute -right-1 -bottom-1 flex h-5 w-5 items-center justify-center rounded-full bg-surface text-[11px] leading-none ring-2 ring-surface">{emoji}</span>
                          ) : (
                            <span aria-hidden className={`absolute -right-1 -bottom-1 flex h-[18px] w-[18px] items-center justify-center rounded-full text-white ring-2 ring-surface ${k.cls}`}><Icon name={k.icon} size={11} strokeWidth={2.4} /></span>
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-baseline gap-2">
                            <span className={`min-w-0 flex-1 text-[14px] leading-5 ${n.readAt ? "font-medium text-text" : "font-semibold text-text"}`}>{!n.readAt && <span className="sr-only">{t("activity.unreadPrefix")}</span>}{n.title}</span>
                            <span className="tnum shrink-0 text-[12px] text-muted">{time(n.createdAt)}</span>
                          </span>
                          {n.body && <span className="mt-0.5 block truncate text-[13px] text-text2">{n.body}</span>}
                        </span>
                      </Link>
                      {!n.readAt && !on && <span className="absolute top-2 right-2 hidden group-hover:block"><MarkOneRead id={n.id} /></span>}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          {!list.rows.length && <p className="p-8 text-center text-[13px] text-muted">{unreadOnly ? `${t("activity.noUnread")} ` : ""}{t(tab === "team" ? "activity.noTeam" : "activity.allCaughtUp")}</p>}
          {list.more && (
            <div className="py-3 text-center"><Link href={href({ before: list.rows.at(-1)!.createdAt.toISOString() })} className="text-[13px] font-semibold text-brand-text">{t("activity.older")}</Link></div>
          )}
        </div>
      </section>

      <main className={`min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-surface md:rounded-2xl md:border md:border-border ${selected ? "flex" : "hidden lg:flex"}`}>
        {!selected ? (
          <div className="flex h-full items-center justify-center text-[14px] text-muted">{t("activity.selectItem")}</div>
        ) : (
          <>
            <div className="flex items-center gap-3 border-b border-border px-5 py-3.5">
              <Link href={href({})} aria-label={t("activity.backToActivity")} className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] text-text2 hover:bg-hover lg:hidden"><Icon name="right" size={18} className="rotate-180" /></Link>
              {preview ? (preview.kind === "dm" || preview.kind === "group" ? <Icon name="chat" size={19} strokeWidth={2} className="text-text2" /> : <Icon name="hash" size={19} strokeWidth={2} className="text-text2" />) : <Icon name={KIND(selected.kind).icon} size={19} strokeWidth={2} className="text-text2" />}
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-[16px] font-bold">{preview ? preview.title.replace(/^#/, "") : selected.title}</h2>
                <p className="truncate text-[12px] text-text2">{KIND_LABEL(selected.kind, t)} · {dayLabel(selected.createdAt)}, {time(selected.createdAt)}</p>
              </div>
              {selected.url && <a href={selected.kind.startsWith("team.") ? selected.url : `/activity/open/${selected.id}`} className={`${btn.secondary} h-9 gap-1.5 px-3 text-[13px]`}><span className="whitespace-nowrap">{preview ? t("activity.jumpToMessage") : t("common.open")}</span><Icon name="right" size={15} /></a>}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto bg-well px-6 py-4">
              {preview ? (
                <div className="flex flex-col gap-1">
                  {preview.messages.map((m) => (
                    <div key={m.id} className={`-mx-3 flex gap-3 rounded-xl px-3 py-2 ${m.id === preview.focusId ? "bg-tint/70" : ""}`}>
                      {m.authorId ? <Initials id={m.authorId} name={m.authorName} image={photos.get(m.authorId)} size={36} /> : <span aria-hidden className="inline-flex h-9 w-9 flex-none items-center justify-center rounded-[10px] bg-surface text-text2 ring-1 ring-border"><Icon name="code" size={17} /></span>}
                      <div className="min-w-0 flex-1">
                        <div className="mb-1 flex items-baseline gap-2"><span className="text-[14px] font-bold">{m.authorName}</span><span className="tnum text-[12px] text-muted">{time(m.at)}</span></div>
                        <div className="inline-block max-w-[560px] rounded-[4px_14px_14px_14px] border border-border bg-surface px-3.5 py-2.5 text-[14px] leading-5 break-words whitespace-pre-wrap">{m.body || t("activity.attachment")}</div>
                        {m.reactions.length > 0 && <div className="mt-1.5 flex gap-1.5">{m.reactions.map((r) => <span key={r.emoji} className="inline-flex h-[26px] items-center gap-1.5 rounded-full bg-surface px-[9px] text-[12px] font-semibold text-text2 shadow-[inset_0_0_0_1px_var(--c-border)]"><span className="text-[14px]">{r.emoji}</span>{r.n}</span>)}</div>}
                      </div>
                    </div>
                  ))}
                  {!preview.messages.length && <p className="text-[13px] text-muted">{t("activity.messageGone")}</p>}
                </div>
              ) : (
                <div className="max-w-[560px] rounded-xl border border-border bg-surface p-4">
                  <div className="text-[15px] font-bold">{selected.title}</div>
                  {selected.body && <p className="mt-1 text-[14px] text-text2">{selected.body}</p>}
                </div>
              )}
            </div>
            {preview && (
              <ActivityReply
                key={selected.id}
                conversationId={preview.conversationId}
                threadRootId={preview.replyThreadId}
                placeholder={replyTo ? t("activity.replyTo", { name: replyTo }) : t("activity.replyIn", { where: preview.title })}
                where={preview.title}
                tasksOn={tasksOn && role !== "guest"}
                focus={focus ? { id: focus.id, body: focus.body, authorId: focus.authorId, authorName: focus.authorName } : null}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}
