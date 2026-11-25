"use client";

import type { MyStatus } from "./status-menu";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { RealtimeEvent } from "@connect/shared";
import { useRealtime } from "./realtime-provider";
import { Icon, type IconName } from "./icons";
import { NotificationBell, RailBadge } from "./notification-bell";
import { OrgSwitcher } from "./org-switcher";
import { UserMenu } from "./user-menu";
import { useT } from "@/lib/i18n/client";

type Status = MyStatus;

/**
 * The left icon rail from the Claude Design boards (design/generator/main.py → rail): organisation, then Home,
 * Chats, Tasks, Leads, Activity, People, Apps; Help, Settings and your avatar at the bottom. Hidden below md
 * (the boards hide it under 820px); phones use the top bar in the app layout.
 */
export function AppRail(props: {
  org: { id: string; name: string };
  user: { name: string; email: string; image?: string | null };
  role: string;
  isAdmin: boolean;
  isManager: boolean;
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
  const on = (prefix: string) => (prefix === "/" ? path === "/" : path === prefix || path.startsWith(prefix + "/"));
  const item = (href: string, icon: IconName, label: string, active: boolean, badge = 0) => (
    <Link key={href + label} href={href} title={label} aria-label={badge ? `${label}, ${badge}` : label} aria-current={active ? "page" : undefined} className={`rail ${active ? "rail-on" : ""}`}>
      <Icon name={icon} size={21} />
      {badge > 0 && !active && <RailBadge n={badge} />}
    </Link>
  );
  const guest = props.role === "guest";
  return (
    <nav data-rail aria-label={t("nav.primary")} className="hidden w-16 flex-none flex-col items-center gap-1.5 border-r border-border bg-surface pt-3.5 pb-4 md:flex">
      <OrgSwitcher current={props.org} variant="rail" />
      <span aria-hidden className="my-2 h-px w-7 bg-border" />
      {item("/", "home", t("nav.home"), on("/"))}
      {item("/chat", "chat", t("nav.chats"), on("/chat"))}
      {!guest && item("/tasks", "tasks", t("nav.tasks"), on("/tasks"), props.badges.tasks)}
      {props.leadsOn && item("/leads", "target", t("nav.leads"), on("/leads"), props.badges.leads)}
      <NotificationBell variant="rail" />
      {props.isManager && item("/team", "users", t("nav.people"), on("/team"))}
      {props.isAdmin && item("/settings/integrations", "apps", t("nav.apps"), on("/settings/integrations") || on("/settings/api"))}
      <span className="flex-1" />
      {item("/support", "help", t("nav.help"), on("/support"))}
      {item(props.isAdmin ? "/settings" : "/settings/profile", "settings", t("nav.settings"), on("/settings") && !on("/settings/integrations") && !on("/settings/api"))}
      <div className="mt-1.5">
        <UserMenu name={props.user.name} email={props.user.email} image={props.user.image} role={props.role} isAdmin={props.isAdmin} leadsOn={props.leadsOn} status={props.status} variant="rail" />
      </div>
    </nav>
  );
}
