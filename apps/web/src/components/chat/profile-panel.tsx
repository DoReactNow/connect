"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { RealtimeEvent } from "@connect/shared";
import type { TaskRow } from "@connect/db/tasks";
import { openDirectAction } from "@/app/(app)/chat/actions";
import { setStatusAction } from "@/app/(app)/tasks/actions";
import { Icon, type IconName } from "../icons";
import { btn } from "../ui";
import { useRealtime } from "../realtime-provider";
import { CreateTaskModal } from "../tasks/create-task-modal";
import { dueChip } from "../tasks/task-card";
import { Avatar, dotLabel, presenceFrom, StatusDot, useChatMaybe } from "./chat-shell";
import { useTimePrefs } from "@/components/time-prefs";
import { fmtTime, type Clock } from "@/lib/time-format";
import { toast } from "@/components/toast";
import { tNow, useT } from "@/lib/i18n/client";

type Profile = {
  role: string;
  deactivated: boolean;
  title: string | null;
  teams: string[];
  location: string | null;
  timezone: string | null;
  sharedChannels: { id: string; name: string | null; kind: string }[];
  // Office profile — null when empty or hidden by the person's privacy choice
  department?: string | null;
  pronouns?: string | null;
  about?: string | null;
  image?: string | null;
  email?: string | null;
  workPhone?: string | null;
  mobilePhone?: string | null;
  birthday?: string | null;
};

function localTime(tz: string, clock: Clock, locale = "en-IN") {
  try {
    const now = new Date();
    const time = fmtTime(now, clock, tz, locale);
    const zone = new Intl.DateTimeFormat("en-IN", { timeZone: tz, timeZoneName: "short" }).formatToParts(now).find((p) => p.type === "timeZoneName")?.value;
    return `${tNow("chat.profile.localTime", { time })}${zone ? ` (${zone === "GMT+5:30" ? "IST" : zone})` : ""}`;
  } catch {
    return null;
  }
}

/** "03-12" → "12 Mar" (in the interface language). */
export function birthdayLabel(mmdd: string, locale = "en-IN") {
  const m = mmdd.match(/^(\d{2})-(\d{2})$/);
  if (!m) return mmdd;
  return new Intl.DateTimeFormat(locale, { timeZone: "UTC", day: "numeric", month: "short" }).format(new Date(Date.UTC(2000, Number(m[1]) - 1, Number(m[2]))));
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast(tNow("chat.profile.copied"), { tone: "success" });
  } catch {
    toast.error(null, tNow("chat.profile.copyFailed"));
  }
}

/**
 * Person profile (Slack / Zoho Cliq style): photo, name + pronouns, title · department, status, office + local time,
 * About, contact rows (email / work phone / mobile with copy buttons — only what the person lets you see), birthday,
 * teams, open tasks and shared channels. Opened from names and avatars in chat.
 * `preview` = Settings → Profile → "View as others see it": rendered outside the chat (no chat context), showing what
 * a colleague (not an admin) would see; no Message / Assign / tasks.
 */
export function ProfilePanel({ userId, onClose, preview }: { userId: string; onClose: () => void; preview?: { name: string; image: string | null } }) {
  const router = useRouter();
  const chat = useChatMaybe();
  const canTasks = chat?.can.tasks ?? true; // "Assign task" needs "Use tasks" (Settings → Roles)
  const { clock, locale } = useTimePrefs();
  const t = useT();
  const { socket } = useRealtime();
  const [profile, setProfile] = useState<Profile | null | false>(null);
  const [tasks, setTasks] = useState<TaskRow[] | null>(null);
  const [tick, setTick] = useState(0);
  const [assign, setAssign] = useState(false);
  const [pending, start] = useTransition();
  const [, setNow] = useState(0);
  const isPreview = Boolean(preview);
  const isMe = preview ? true : userId === chat?.me.id;
  const p = preview ? { id: userId, name: preview.name, image: preview.image } : chat?.people.get(userId);
  const pres = chat && !preview ? presenceFrom(chat, userId) : undefined;
  const st = chat && !preview ? chat.statuses[userId] : undefined;

  useEffect(() => {
    let live = true;
    setProfile(null);
    void fetch(`/api/chat/people/${userId}${isPreview ? "?preview=1" : ""}`, { cache: "no-store" }).then(async (r) => live && setProfile(r.ok ? await r.json() : false));
    return () => { live = false; };
  }, [userId, isPreview]);
  useEffect(() => {
    if (isPreview) return;
    let live = true;
    void fetch(`/api/tasks?scope=all&assignee=${encodeURIComponent(userId)}`, { cache: "no-store" }).then(async (r) => live && setTasks(r.ok ? ((await r.json()) as { tasks: TaskRow[] }).tasks.filter((t) => !t.completedAt) : []));
    return () => { live = false; };
  }, [userId, tick, isPreview]);
  useEffect(() => {
    if (!socket || isPreview) return;
    const on = () => setTick((t) => t + 1);
    socket.on(RealtimeEvent.TaskChanged, on);
    return () => { socket.off(RealtimeEvent.TaskChanged, on); };
  }, [socket, isPreview]);
  useEffect(() => {
    const i = setInterval(() => setNow((n) => n + 1), 60_000); // local time ticks
    return () => clearInterval(i);
  }, []);

  const roleName = profile && profile.role ? profile.role[0]!.toUpperCase() + profile.role.slice(1) : "";
  const sub = profile ? [profile.title, profile.department ?? profile.teams[0]].filter(Boolean).join(" · ") || roleName : "";
  const time = profile && profile.timezone ? localTime(profile.timezone, clock, locale) : null;
  const email = profile ? (profile.email ?? null) : null;
  const person = p ? { ...p, image: profile ? (profile.image ?? null) : (p.image ?? null) } : null;
  const lab = (s: string) => <h3 className="mb-2 text-[12px] font-bold tracking-[.04em] text-text2 uppercase">{s}</h3>;
  const sec = "border-t border-border px-5 py-4";
  const kv = (icon: IconName, k: string, v: React.ReactNode) => (
    <div className="flex items-center gap-2.5 py-[5px] text-[13px]">
      <Icon name={icon} size={16} className="text-muted" />
      <span className="w-[84px] shrink-0 text-text2">{k}</span>
      <span className="min-w-0 flex-1 truncate font-medium text-text">{v}</span>
    </div>
  );
  /** Contact row: icon tile, label above the value (a link), copy button on the right. */
  const contact = (icon: IconName, label: string, value: string, href: string) => (
    <div className="group flex items-center gap-3 rounded-[10px] px-2 py-1.5 -mx-2 hover:bg-hover">
      <span aria-hidden className="inline-flex h-8 w-8 flex-none items-center justify-center rounded-[9px] bg-tint text-brand-text"><Icon name={icon} size={16} /></span>
      <div className="min-w-0 flex-1">
        <div className="text-[11px] font-semibold text-muted">{label}</div>
        <a href={href} className="block truncate text-[13px] font-semibold text-brand-text hover:underline">{value}</a>
      </div>
      <button type="button" onClick={() => void copy(value)} aria-label={t("chat.profile.copyAria", { what: label })} title={t("chat.profile.copy")}
        className="inline-flex h-8 w-8 flex-none items-center justify-center rounded-[9px] text-muted hover:bg-surface hover:text-text focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100">
        <Icon name="copy" size={15} />
      </button>
    </div>
  );
  const tel = (n: string) => `tel:${n.replace(/[^\d+]/g, "")}`;
  const hasContact = Boolean(email || profile && (profile.workPhone || profile.mobilePhone || profile.birthday));
  const sorted = (tasks ?? []).slice().sort((a, b) => (a.dueAt ?? "9999").localeCompare(b.dueAt ?? "9999"));
  const label = pres ? dotLabel(pres) : "";
  const thirdAction = email
    ? <a href={`mailto:${email}`} className={`${btn.secondary} h-9 gap-1.5 text-[13px]`}><Icon name="mail" size={15} />{t("chat.profile.email")}</a>
    : profile && (profile.workPhone || profile.mobilePhone)
      ? <a href={tel((profile.workPhone || profile.mobilePhone)!)} className={`${btn.secondary} h-9 gap-1.5 text-[13px]`}><Icon name="phone" size={15} />{t("chat.profile.call")}</a>
      : null;

  return (
    <aside
      className={preview
        ? "flex max-h-[86vh] w-full max-w-[360px] flex-col overflow-y-auto rounded-2xl border border-border bg-surface shadow-overlay"
        : "flex w-full max-w-[340px] min-w-[280px] flex-col overflow-y-auto bg-surface max-md:fixed max-md:inset-x-0 max-md:top-14 max-md:bottom-0 max-md:z-30 max-md:max-w-none md:rounded-2xl md:border md:border-border md:max-xl:absolute md:max-xl:inset-y-0 md:max-xl:right-0 md:max-xl:z-20 md:max-xl:shadow-overlay"}
      aria-label={t("chat.profile.aria")}
    >
      <div className="flex items-center py-3 pr-3 pl-5">
        <h2 className="flex-1 text-[15px] font-bold">{preview ? t("chat.profile.previewTitle") : t("chat.profile.title")}</h2>
        <button type="button" onClick={onClose} aria-label={t("chat.profile.close")} className="inline-flex h-8 w-8 items-center justify-center rounded-[10px] text-text2 hover:bg-hover"><Icon name="x" size={17} /></button>
      </div>
      {preview && <p className="mx-5 mb-3 rounded-[10px] bg-info-tint px-3 py-2 text-[12px] leading-[17px] text-info">{t("chat.profile.previewNote")}</p>}
      <div className="mx-3 h-[88px] flex-none rounded-[14px] bg-[linear-gradient(120deg,var(--brand-100),var(--brand-200))] dark:bg-[linear-gradient(120deg,var(--brand-900),var(--brand-800))]" />
      <div className="-mt-11 px-5 pb-4">
        <span className="inline-flex rounded-full ring-4 ring-surface"><Avatar person={person} size={84} presence={pres} /></span>
        <div className="mt-2.5 flex flex-wrap items-baseline gap-x-1.5 text-[20px] leading-[26px] font-bold">
          <span>{p?.name ?? t("chat.formerMember")}</span>
          {profile && profile.pronouns && <span className="text-[13px] font-medium text-muted">({profile.pronouns})</span>}
          {isMe && !preview && <span className="text-[13px] font-semibold text-muted">{t("chat.you")}</span>}
        </div>
        {sub && <div className="mt-0.5 text-[14px] text-text2">{sub}</div>}
        {(pres || st?.text || st?.oooLabel || (profile && profile.deactivated)) && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {pres && (
              <span className={`inline-flex h-[26px] items-center gap-1.5 rounded-full px-2.5 text-[12px] font-bold ${pres === "online" ? "bg-success-tint text-success" : pres === "busy" || pres === "dnd" ? "bg-danger-tint text-danger" : "bg-hover text-text2"}`}>
                <StatusDot dot={pres} size={9} ring="border-transparent" />{label}
              </span>
            )}
            {st?.text && <span className="inline-flex h-[26px] items-center gap-1.5 rounded-full bg-hover px-2.5 text-[12px] font-semibold text-text">{st.emoji} {st.text}</span>}
            {st?.oooLabel && <span className="inline-flex h-[26px] items-center gap-1.5 rounded-full bg-warn-tint px-2.5 text-[12px] font-bold text-warning"><Icon name="clock" size={13} strokeWidth={2.2} />{t("chat.status.outOfOfficeUntil", { date: st.oooLabel })}</span>}
            {profile && profile.deactivated && <span className="inline-flex h-[26px] items-center rounded-full bg-danger-tint px-2.5 text-[12px] font-bold text-danger">{t("chat.profile.deactivated")}</span>}
          </div>
        )}
        {(profile && profile.location) || time ? (
          <div className="mt-2.5 flex flex-col gap-1 text-[13px] text-text2">
            {profile && profile.location && <div className="flex items-center gap-1.5"><Icon name="building" size={15} className="text-muted" />{profile.location}</div>}
            {time && <div className="tnum flex items-center gap-1.5"><Icon name="clock" size={15} className="text-muted" />{time}</div>}
          </div>
        ) : null}
        {isMe && !preview ? (
          <div className="mt-3.5 grid grid-cols-2 gap-2">
            <Link href="/settings/profile" className={`${btn.primary} h-9 gap-1.5 text-[13px]`}><Icon name="edit" size={15} />{t("chat.profile.editProfile")}</Link>
            {canTasks && <button type="button" onClick={() => setAssign(true)} className={`${btn.secondary} h-9 gap-1.5 text-[13px]`}><Icon name="newtask" size={15} />{t("chat.profile.assign")}</button>}
          </div>
        ) : !preview ? (
          <div className={`mt-3.5 grid gap-2 ${["grid-cols-1", "grid-cols-2", "grid-cols-3"][(thirdAction ? 1 : 0) + (canTasks ? 1 : 0)]}`}>
            <button type="button" disabled={pending || chat?.blockedIds.has(userId)} onClick={() => start(async () => { const r = await openDirectAction([userId]); if (r.ok) router.push(`/chat/${r.data.id}`); })} className={`${btn.primary} h-9 gap-1.5 text-[13px]`}>
              <Icon name="chat" size={15} strokeWidth={2} />{t("chat.profile.message")}
            </button>
            {canTasks && <button type="button" onClick={() => setAssign(true)} className={`${btn.secondary} h-9 gap-1.5 text-[13px]`}><Icon name="newtask" size={15} />{t("chat.profile.assign")}</button>}
            {thirdAction}
          </div>
        ) : null}
      </div>
      {profile === null && (
        <div className={`${sec} flex flex-col gap-2`} aria-hidden>
          <span className="h-3 w-24 animate-pulse rounded bg-hover" />
          <span className="h-3 w-48 animate-pulse rounded bg-hover" />
          <span className="h-3 w-40 animate-pulse rounded bg-hover" />
        </div>
      )}
      {profile && profile.about && (
        <section className={sec}>
          {lab(t("chat.profile.about"))}
          <p className="text-[13px] leading-[19px] whitespace-pre-line text-text">{profile.about}</p>
        </section>
      )}
      {profile && hasContact && (
        <section className={sec}>
          {lab(t("chat.profile.contact"))}
          <div className="flex flex-col gap-0.5">
            {email && contact("mail", t("chat.profile.email"), email, `mailto:${email}`)}
            {profile.workPhone && contact("phone", t("chat.profile.workPhone"), profile.workPhone, tel(profile.workPhone))}
            {profile.mobilePhone && contact("phone", t("chat.profile.mobile"), profile.mobilePhone, tel(profile.mobilePhone))}
            {profile.birthday && (
              <div className="-mx-2 flex items-center gap-3 px-2 py-1.5">
                <span aria-hidden className="inline-flex h-8 w-8 flex-none items-center justify-center rounded-[9px] bg-warn-tint text-warning"><Icon name="calendar" size={16} /></span>
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-semibold text-muted">{t("chat.profile.birthday")}</div>
                  <div className="text-[13px] font-semibold text-text">{birthdayLabel(profile.birthday, locale)}</div>
                </div>
              </div>
            )}
          </div>
        </section>
      )}
      {profile && (profile.teams.length > 0 || profile.department) && (
        <section className={sec}>
          {lab(t("chat.profile.organisation"))}
          {profile.department && kv("building", t("chat.profile.department"), profile.department)}
          {profile.teams.length > 0 && kv("users", profile.teams.length > 1 ? t("chat.profile.teams") : t("chat.profile.team"), profile.teams.join(", "))}
        </section>
      )}
      {tasks && tasks.length > 0 && (
        <section className={sec}>
          {lab(t("chat.profile.openTasks", { count: tasks.length }))}
          {sorted.slice(0, 5).map((task) => {
            const d = dueChip(task.dueAt, false);
            return (
              <div key={task.id} className="flex items-center gap-2.5 py-[7px]">
                <button type="button" aria-label={t("chat.profile.markDoneAria", { key: task.key })} title={t("chat.profile.markDone")} onClick={() => start(async () => { const r = await setStatusAction(task.id, "done"); if (!r.ok) toast.error(r.error, t("chat.profile.completeFailed", { key: task.key })); setTick((x) => x + 1); })}
                  className="h-[18px] w-[18px] flex-none rounded-full shadow-[inset_0_0_0_1.5px_var(--c-border2)] hover:shadow-[inset_0_0_0_1.5px_var(--c-success)]" />
                <Link href={`/tasks?t=${task.key}`} className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[13px] font-semibold text-text hover:text-brand-text">{task.title}</span>
                  <span className="tnum font-mono text-[11px] text-muted">{task.key}</span>
                </Link>
                {d && <span className={`tnum inline-flex h-5 items-center rounded-full px-[7px] text-[12px] font-bold whitespace-nowrap ${d.cls}`}>{d.label}</span>}
              </div>
            );
          })}
        </section>
      )}
      {profile && profile.sharedChannels.length > 0 && (
        <section className={sec}>
          {lab(t("chat.profile.sharedChannels"))}
          <div className="flex flex-wrap gap-1.5">
            {profile.sharedChannels.map((c) => (
              <Link key={c.id} href={`/chat/${c.id}`} className="inline-flex h-7 items-center rounded-full px-2.5 text-[12px] font-semibold text-text2 shadow-[inset_0_0_0_1px_var(--c-border)] hover:bg-hover hover:text-text">
                {c.kind === "private" ? <Icon name="lock" size={11} strokeWidth={2.2} className="mr-1" /> : "#"}{c.name}
              </Link>
            ))}
          </div>
        </section>
      )}
      {profile === false && <p className="px-5 pb-4 text-[13px] text-muted">{t("chat.profile.gone")}</p>}
      {chat && !isMe && (
        <div className={sec}>
          {chat.blockedIds.has(userId) && <p className="mb-2 text-[13px] text-text2">{t("chat.profile.blockedNote")}</p>}
          <button type="button" onClick={() => void chat.toggleBlocked(userId)} className="h-9 rounded-[10px] px-3 -mx-3 text-[13px] font-semibold text-danger hover:bg-hover">
            {t(chat.blockedIds.has(userId) ? "chat.profile.unblockName" : "chat.profile.blockName", { name: p?.name ?? t("chat.someone") })}
          </button>
        </div>
      )}
      {assign && <CreateTaskModal onClose={() => setAssign(false)} assigneeId={userId} />}
    </aside>
  );
}
