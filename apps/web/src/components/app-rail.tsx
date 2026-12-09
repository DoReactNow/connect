"use client";

import type { MyStatus } from "./status-menu";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { RealtimeEvent } from "@connect/shared";
import { useRealtime } from "./realtime-provider";
import { Icon, type IconName } from "./icons";
import { BELL_COUNT, NotificationBell, RailBadge } from "./notification-bell";
import { desktop } from "./desktop/bridge";
import { OrgSwitcher } from "./org-switcher";
import { UserMenu } from "./user-menu";
import { useT } from "@/lib/i18n/client";
import type { NavAccess } from "@/lib/permission-gates";

type Status = MyStatus;

/**
 * The left icon rail from the Claude Design boards (design/generator/main.py → rail): organisation, then Home,
 * Chats, Tasks, Leads, Activity, People, Apps; Help, Settings and your avatar at the bottom. Hidden below md
 * (the boards hide it under 820px); phones use the top bar in the app layout plus the bottom tab bar below.
 */
export function AppRail(props: {
  org: { id: string; name: string };
  user: { name: string; email: string; image?: string | null };
  role: string;
  isAdmin: boolean;
  /** Which areas Settings → Roles opens for this person (lib/permission-gates.ts navAccess). */
  nav: NavAccess;
  leadsOn: boolean;
  status: Status;
  badges: { tasks: number; leads: number };
}) {
  const path = usePathname();
  const t = useT();
  // The Tasks / Leads numbers come from the server with the page: when a task or lead changes (here or on another
  // device), re-render the page data shortly after so the badges stay right (a short wait groups bursts of changes)
  const router = useRouter();
  const { socket } = useRealtime();
  useEffect(() => {
    if (!socket) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const soon = () => {
      clearTimeout(t);
      t = setTimeout(() => router.refresh(), 2500);
    };
    socket.on(RealtimeEvent.TaskChanged, soon);
    socket.on(RealtimeEvent.LeadChanged, soon);
    return () => {
      clearTimeout(t);
      socket.off(RealtimeEvent.TaskChanged, soon);
      socket.off(RealtimeEvent.LeadChanged, soon);
    };
  }, [socket, router]);
  // Chats badge: unread direct messages + @mentions in this organisation (Amit: messages count here, not on the bell)
  const [chatUnread, setChatUnread] = useState(0);
  const loadChat = useCallback(async () => {
    const r = await fetch("/api/chat/orgs", { cache: "no-store" }).catch(() => null);
    if (!r?.ok) return;
    const d = (await r.json()) as { orgs: { current: boolean; unread: number }[] };
    setChatUnread(d.orgs.find((o) => o.current)?.unread ?? 0);
  }, []);
  useEffect(() => void loadChat(), [loadChat, path]);
  useEffect(() => {
    if (!socket) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const soon = () => {
      clearTimeout(t);
      t = setTimeout(() => void loadChat(), 600);
    };
    socket.on(RealtimeEvent.ChatMessage, soon);
    socket.on(RealtimeEvent.ChatRead, soon);
    socket.on(RealtimeEvent.NotificationRead, soon);
    socket.on("connect", soon);
    return () => {
      clearTimeout(t);
      socket.off(RealtimeEvent.ChatMessage, soon);
      socket.off(RealtimeEvent.ChatRead, soon);
      socket.off(RealtimeEvent.NotificationRead, soon);
      socket.off("connect", soon);
    };
  }, [socket, loadChat]);
  // Desktop app dock / taskbar number = Chats + bell
  const [bell, setBell] = useState(0);
  useEffect(() => {
    const on = (e: Event) => setBell(Number((e as CustomEvent<number>).detail) || 0);
    window.addEventListener(BELL_COUNT, on);
    return () => window.removeEventListener(BELL_COUNT, on);
  }, []);
  useEffect(() => {
    desktop()?.setBadge(chatUnread + bell);
  }, [chatUnread, bell]);
  const on = (prefix: string) => (prefix === "/" ? path === "/" : path === prefix || path.startsWith(prefix + "/"));
  const item = (href: string, icon: IconName, label: string, active: boolean, badge = 0) => (
    <Link key={href + label} href={href} title={label} aria-label={badge ? `${label}, ${badge}` : label} aria-current={active ? "page" : undefined} className={`rail ${active ? "rail-on" : ""}`}>
      <Icon name={icon} size={20} />
      <span className="rail-label">{label}</span>
      {badge > 0 && !active && <RailBadge n={badge} />}
    </Link>
  );
  const settingsHref = props.isAdmin ? "/settings" : "/settings/profile";
  const settingsOn = on("/settings") && !on("/settings/integrations") && !on("/settings/api");
  // Phones (<768 px): a bottom tab bar instead of the rail (QA P1-11). Hidden inside an open conversation, where the
  // message box sits at the bottom (the conversation has its own "Back to chats" button).
  const inConversation = /^\/chat\/(?!search(?:\/|$)|browse(?:\/|$))[^/]+/.test(path);
  const tab = (href: string, icon: IconName, label: string, active: boolean, badge = 0) => (
    <Link key={href + label} href={href} aria-label={badge ? `${label}, ${badge}` : label} aria-current={active ? "page" : undefined}
      className={`relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl py-1 ${active ? "text-brand-text" : "text-text2"}`}>
      <span className={`inline-flex h-7 w-12 items-center justify-center rounded-full ${active ? "bg-tint" : ""}`}><Icon name={icon} size={20} /></span>
      <span className="max-w-full truncate text-[11px] leading-[13px] font-semibold">{label}</span>
      {badge > 0 && !active && <RailBadge n={badge} />}
    </Link>
  );
  return (
    <>
    {!inConversation && (
      <nav data-tabbar aria-label={t("nav.primary")} className="fixed inset-x-0 bottom-0 z-20 flex h-[calc(56px+env(safe-area-inset-bottom))] items-stretch gap-0.5 border-t border-border bg-surface px-1 pt-1 pb-[env(safe-area-inset-bottom)] md:hidden">
        {tab("/", "home", t("nav.home"), on("/"))}
        {tab("/chat", "chat", t("nav.chats"), on("/chat"), chatUnread)}
        {props.nav.tasks && tab("/tasks", "tasks", t("nav.tasks"), on("/tasks"), props.badges.tasks)}
        {props.leadsOn && tab("/leads", "target", t("nav.leads"), on("/leads"), props.badges.leads)}
        {tab("/activity", "bell", t("nav.activity"), on("/activity"), bell)}
        {tab(settingsHref, "settings", t("nav.settings"), settingsOn)}
      </nav>
    )}
    <nav data-rail aria-label={t("nav.primary")} className="hidden w-16 flex-none flex-col items-center gap-1 border-r border-border bg-surface pt-3.5 pb-4 md:flex">
      <OrgSwitcher current={props.org} variant="rail" />
      <span aria-hidden className="my-2 h-px w-7 bg-border" />
      {item("/", "home", t("nav.home"), on("/"))}
      {item("/chat", "chat", t("nav.chats"), on("/chat"), chatUnread)}
      {props.nav.tasks && item("/tasks", "tasks", t("nav.tasks"), on("/tasks"), props.badges.tasks)}
      {props.leadsOn && item("/leads", "target", t("nav.leads"), on("/leads"), props.badges.leads)}
      <NotificationBell variant="rail" />
      {props.nav.team && item("/team", "users", t("nav.people"), on("/team"))}
      {props.nav.apps && item("/settings/integrations", "apps", t("nav.apps"), on("/settings/integrations") || on("/settings/api"))}
      <span className="flex-1" />
      {item("/support", "help", t("nav.help"), on("/support"))}
      {item(settingsHref, "settings", t("nav.settings"), settingsOn)}
      <div className="mt-1.5">
        <UserMenu name={props.user.name} email={props.user.email} image={props.user.image} role={props.role} isAdmin={props.isAdmin} nav={props.nav} leadsOn={props.leadsOn} status={props.status} variant="rail" />
      </div>
    </nav>
    </>
  );
}
