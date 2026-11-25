"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { RealtimeEvent } from "@connect/shared";
import type { TaskRow } from "@connect/db/tasks";
import { openDirectAction } from "@/app/(app)/chat/actions";
import { setStatusAction } from "@/app/(app)/tasks/actions";
import { Icon } from "../icons";
import { btn } from "../ui";
import { useRealtime } from "../realtime-provider";
import { CreateTaskModal } from "../tasks/create-task-modal";
import { dueChip } from "../tasks/task-card";
import { Avatar, dotLabel, StatusDot, useChat, usePresenceOf } from "./chat-shell";
import { useTimePrefs } from "@/components/time-prefs";
import { fmtTime, type Clock } from "@/lib/time-format";
import { toast } from "@/components/toast";
import { tNow, useT } from "@/lib/i18n/client";

type Profile = { role: string; deactivated: boolean; title: string | null; teams: string[]; location: string | null; timezone: string | null; sharedChannels: { id: string; name: string | null; kind: string }[] };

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

/**
 * Person profile in the conversation's right panel (design Main board → details): banner, 72px avatar, status,
 * local time, Message / Assign / Email, contact, organisation, open tasks and shared channels. Fields with no
 * data are left out (Connect has no phone number or "About" text yet).
 */
export function ProfilePanel({ userId, onClose }: { userId: string; onClose: () => void }) {
  const router = useRouter();
  const { me, people, statuses } = useChat();
  const { clock, locale } = useTimePrefs();
  const t = useT();
  const presenceOf = usePresenceOf();
  const { socket } = useRealtime();
  const [profile, setProfile] = useState<Profile | null | false>(null);
  const [tasks, setTasks] = useState<TaskRow[] | null>(null);
  const [tick, setTick] = useState(0);
  const [assign, setAssign] = useState(false);
  const [pending, start] = useTransition();
  const [, setNow] = useState(0);
  const p = people.get(userId);
  const pres = presenceOf(userId);
  const st = statuses[userId];

  useEffect(() => {
    let live = true;
    setProfile(null);
    void fetch(`/api/chat/people/${userId}`, { cache: "no-store" }).then(async (r) => live && setProfile(r.ok ? await r.json() : false));
    return () => { live = false; };
  }, [userId]);
  useEffect(() => {
    let live = true;
    void fetch(`/api/tasks?scope=all&assignee=${encodeURIComponent(userId)}`, { cache: "no-store" }).then(async (r) => live && setTasks(r.ok ? ((await r.json()) as { tasks: TaskRow[] }).tasks.filter((t) => !t.completedAt) : []));
    return () => { live = false; };
  }, [userId, tick]);
  useEffect(() => {
    if (!socket) return;
    const on = () => setTick((t) => t + 1);
    socket.on(RealtimeEvent.TaskChanged, on);
    return () => { socket.off(RealtimeEvent.TaskChanged, on); };
  }, [socket]);
  useEffect(() => {
    const i = setInterval(() => setNow((n) => n + 1), 60_000); // local time ticks
    return () => clearInterval(i);
  }, []);

  const label = dotLabel(pres);
  const sub = profile ? [profile.title, profile.teams[0]].filter(Boolean).join(" · ") || (profile.role ? profile.role[0]!.toUpperCase() + profile.role.slice(1) : "") : "";
  const time = profile && profile.timezone ? localTime(profile.timezone, clock, locale) : null;
  const lab = (s: string) => <h3 className="mb-2 text-[12px] font-bold tracking-[.04em] text-text2 uppercase">{s}</h3>;
  const sec = "border-t border-border px-5 py-4";
  const kv = (icon: "mail" | "building" | "target" | "users", k: string, v: React.ReactNode) => (
    <div className="flex items-center gap-2.5 py-[5px] text-[13px]">
      <Icon name={icon} size={16} className="text-muted" />
      <span className="w-[84px] shrink-0 text-text2">{k}</span>
      <span className="min-w-0 flex-1 truncate font-medium text-text">{v}</span>
    </div>
  );
  const sorted = (tasks ?? []).slice().sort((a, b) => (a.dueAt ?? "9999").localeCompare(b.dueAt ?? "9999"));

  return (
    <aside className="flex w-full max-w-[340px] min-w-[280px] flex-col overflow-y-auto bg-surface max-md:fixed max-md:inset-x-0 max-md:top-14 max-md:bottom-0 max-md:z-30 max-md:max-w-none md:rounded-2xl md:border md:border-border md:max-xl:absolute md:max-xl:inset-y-0 md:max-xl:right-0 md:max-xl:z-20 md:max-xl:shadow-overlay" aria-label={t("chat.profile.aria")}>
      <div className="flex items-center py-3 pr-3 pl-5">
        <h2 className="flex-1 text-[15px] font-bold">{t("chat.profile.title")}</h2>
        <button type="button" onClick={onClose} aria-label={t("chat.profile.close")} className="inline-flex h-8 w-8 items-center justify-center rounded-[10px] text-text2 hover:bg-hover"><Icon name="x" size={17} /></button>
      </div>
      <div className="mx-3 h-[88px] flex-none rounded-[14px] bg-[linear-gradient(120deg,var(--brand-100),var(--brand-200))] dark:bg-[linear-gradient(120deg,var(--brand-900),var(--brand-800))]" />
      <div className="-mt-9 px-5 pb-4">
        <span className="inline-flex rounded-full ring-4 ring-surface"><Avatar person={p} size={72} presence={pres} /></span>
        <div className="mt-2.5 text-[20px] leading-[26px] font-bold">{p?.name ?? t("chat.formerMember")}{userId === me.id ? <span className="ml-1.5 text-[13px] font-semibold text-muted">{t("chat.you")}</span> : null}</div>
        {sub && <div className="mt-0.5 text-[13px] text-text2">{sub}</div>}
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          <span className={`inline-flex h-[26px] items-center gap-1.5 rounded-full px-2.5 text-[12px] font-bold ${pres === "online" ? "bg-success-tint text-success" : pres === "busy" || pres === "dnd" ? "bg-danger-tint text-danger" : "bg-hover text-text2"}`}>
            <StatusDot dot={pres} size={9} ring="border-transparent" />{label}
          </span>
          {st?.text && <span className="inline-flex h-[26px] items-center gap-1.5 rounded-full bg-hover px-2.5 text-[12px] font-semibold text-text">{st.emoji} {st.text}</span>}
          {st?.oooLabel && <span className="inline-flex h-[26px] items-center gap-1.5 rounded-full bg-warn-tint px-2.5 text-[12px] font-bold text-warning"><Icon name="clock" size={13} strokeWidth={2.2} />{t("chat.status.outOfOfficeUntil", { date: st.oooLabel })}</span>}
          {profile && profile.deactivated && <span className="inline-flex h-[26px] items-center rounded-full bg-danger-tint px-2.5 text-[12px] font-bold text-danger">{t("chat.profile.deactivated")}</span>}
        </div>
        {time && <div className="tnum mt-2.5 flex items-center gap-1.5 text-[13px] text-text2"><Icon name="clock" size={15} className="text-muted" />{time}</div>}
        <div className={`mt-3.5 grid gap-2 ${userId === me.id ? "grid-cols-2" : "grid-cols-3"}`}>
          {userId !== me.id && (
            <button type="button" disabled={pending} onClick={() => start(async () => { const r = await openDirectAction([userId]); if (r.ok) router.push(`/chat/${r.data.id}`); })} className={`${btn.primary} h-9 gap-1.5 text-[13px]`}>
              <Icon name="chat" size={15} strokeWidth={2} />{t("chat.profile.message")}
            </button>
          )}
          <button type="button" onClick={() => setAssign(true)} className={`${btn.secondary} h-9 gap-1.5 text-[13px]`}><Icon name="newtask" size={15} />{t("chat.profile.assign")}</button>
          {p?.email && <a href={`mailto:${p.email}`} className={`${btn.secondary} h-9 gap-1.5 text-[13px]`}><Icon name="mail" size={15} />{t("chat.profile.email")}</a>}
        </div>
      </div>
      {p?.email && <section className={sec}>{lab(t("chat.profile.contact"))}{kv("mail", t("chat.profile.email"), <a href={`mailto:${p.email}`} className="text-brand-text hover:underline">{p.email}</a>)}</section>}
      {profile && (profile.teams.length > 0 || profile.location) && (
        <section className={sec}>
          {lab(t("chat.profile.organisation"))}
          {profile.teams.length > 0 && kv("users", profile.teams.length > 1 ? t("chat.profile.teams") : t("chat.profile.team"), profile.teams.join(", "))}
          {profile.location && kv("building", t("chat.profile.location"), profile.location)}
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
      {assign && <CreateTaskModal onClose={() => setAssign(false)} assigneeId={userId} />}
    </aside>
  );
}
