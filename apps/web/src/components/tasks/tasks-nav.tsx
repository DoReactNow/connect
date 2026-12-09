"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { importLocalPinsAction, setPinAction } from "@/app/(app)/pin-actions";
import { NewProjectDialog } from "./project-dialog";
import { NewTaskButton } from "./new-task-button";
import { Icon, type IconName } from "../icons";
import { useTaskList, useTasks } from "./task-ui";
import { toast } from "@/components/toast";
import { tNow, useT } from "@/lib/i18n/client";
import type { TaskAccess } from "@/lib/permission-gates";

// ★ Favourite projects: saved to the person's account (user_pins) and listed first in the Tasks menu.
// Older versions kept them in this browser — moved up once on first load (if the account has none), then cleared.
const FAV_KEY = "connect:fav-projects";
const FavCtx = createContext<{ favs: string[]; toggle: (id: string) => void }>({ favs: [], toggle: () => {} });
export const useFavouriteProjects = () => useContext(FavCtx);

function FavouritesProvider({ initial, children }: { initial: string[]; children: React.ReactNode }) {
  const [favs, setFavs] = useState(initial);
  const ref = useRef(favs);
  ref.current = favs;
  useEffect(() => {
    let local: string[] = [];
    try {
      local = JSON.parse(localStorage.getItem(FAV_KEY) ?? "[]") as string[];
    } catch {}
    if (!Array.isArray(local) || !local.length) return;
    const forget = () => {
      try {
        localStorage.removeItem(FAV_KEY);
      } catch {}
    };
    if (initial.length) return forget();
    void importLocalPinsAction("project", local).then((r) => {
      if (r.ok) {
        setFavs(r.data);
        forget();
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const toggle = useCallback((id: string) => {
    const on = !ref.current.includes(id);
    setFavs((list) => (on ? [...list.filter((x) => x !== id), id] : list.filter((x) => x !== id)));
    void setPinAction("project", id, on).then((r) => {
      if (r.ok) setFavs(r.data);
      else {
        setFavs((cur) => (on ? cur.filter((x) => x !== id) : [...cur, id])); // undo
        toast(on ? tNow("tasks.favAddFailed") : tNow("tasks.favRemoveFailed"), { tone: "error" });
      }
    });
  }, []);
  const value = useMemo(() => ({ favs, toggle }), [favs, toggle]);
  return <FavCtx.Provider value={value}>{children}</FavCtx.Provider>;
}

/** Tasks pages: the 240px menu + the page; the manager dashboard uses the full width (design board). */
/** `access`: what Settings → Roles lets this person see in Tasks (lib/permission-gates.ts taskAccess). */
export function TasksShell({ access, favourites = [], children }: { access: TaskAccess; favourites?: string[]; children: React.ReactNode }) {
  const path = usePathname();
  const wide = path.startsWith("/tasks/dashboard");
  return (
    <div className={`fixed inset-x-0 top-14 bottom-[var(--tabbar-h)] z-0 grid grid-cols-1 bg-bg md:top-0 md:left-16 md:gap-3 md:p-3 ${wide ? "" : "md:grid-cols-[220px_1fr] lg:grid-cols-[248px_1fr] xl:grid-cols-[280px_1fr]"}`}>
      <FavouritesProvider initial={favourites}>
        {!wide && <TasksNav access={access} />}
        <div className="min-h-0 overflow-y-auto bg-surface p-4 sm:p-6 md:rounded-2xl md:border md:border-border">{children}</div>
      </FavouritesProvider>
    </div>
  );
}

export function TasksNav({ access }: { access: TaskAccess }) {
  const path = usePathname();
  const { projects, role } = useTasks();
  const [newProject, setNewProject] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const { favs } = useFavouriteProjects();
  const t = useT();
  // Open-task counts beside the views (design board: My Tasks 12 · Assigned by me 8 · …)
  const mine = useTaskList("scope=my").tasks?.length;
  const assigned = useTaskList("scope=assigned_by_me").tasks?.length;
  const review = useTaskList("scope=review").tasks?.length;
  const item = (href: string, icon: IconName, label: string, n?: number) => (
    <Link href={href} aria-current={path === href ? "page" : undefined}
      className={`flex h-[34px] items-center gap-2.5 rounded-[10px] px-2.5 text-[14px] ${path === href ? "bg-tint font-semibold text-brand-text" : "font-medium text-text2 hover:bg-hover hover:text-text"}`}>
      <Icon name={icon} size={16} />
      <span className="flex-1 truncate">{label}</span>
      {n ? <span className={`tnum text-[12px] font-semibold ${path === href ? "text-brand-text" : "text-muted"}`}>{n}</span> : null}
    </Link>
  );
  const list = projects.filter((p) => showArchived || !p.archived).sort((a, b) => Number(favs.includes(b.id)) - Number(favs.includes(a.id)));
  return (
    // Design board "Project board" → Tasks navigation (240px card)
    <nav className="hidden min-h-0 flex-col overflow-hidden rounded-2xl border border-border bg-surface md:flex" aria-label={t("tasks.title")}>
      <div className="flex items-center gap-2 px-4 pt-4 pb-2.5">
        <h2 className="flex-1 text-[18px] leading-6 font-bold">{t("tasks.title")}</h2>
        {role !== "guest" && <NewTaskButton variant="icon" listen={false} />}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2.5 pb-2">
        {item("/tasks", "inbox", t("tasks.myTasks"), mine)}
        {item("/tasks/assigned", "send", t("tasks.assignedByMe"), assigned)}
        {item("/tasks/review", "checks", t("tasks.toReview"), review)}
        {access.automations && item("/tasks/automations", "zap", t("tasks.automations"))}
        <div className="px-2.5 pt-4 pb-1.5 text-[12px] font-bold tracking-[.04em] text-text2 uppercase">{t("tasks.projects")}</div>
        {list.map((p) => {
          const on = path.startsWith(`/tasks/p/${p.id}`);
          return (
            <Link key={p.id} href={`/tasks/p/${p.id}`} aria-current={on ? "page" : undefined}
              className={`flex h-[34px] items-center gap-2.5 rounded-[10px] px-2.5 text-[14px] ${on ? "bg-tint font-semibold text-brand-text" : "font-medium text-text hover:bg-hover"} ${p.archived ? "opacity-60" : ""}`}>
              <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: p.color }} />
              <span className="flex-1 truncate">{p.name}</span>
              {favs.includes(p.id) && <Icon name="star" size={12} strokeWidth={2} className="text-warning" aria-label={t("tasks.favourite")} />}
              {p.visibility === "private" && <span title={t("tasks.private")} role="img" aria-label={t("tasks.private")} className="text-muted"><Icon name="lock" size={12} strokeWidth={2} /></span>}
              {p.visibility === "team" && <Icon name="users" size={13} className="text-muted" />}
            </Link>
          );
        })}
        {!projects.length && <p className="px-2.5 text-[12px] text-muted">{t("tasks.noProjects")}</p>}
        {access.newProject && (
          <button type="button" onClick={() => setNewProject(true)} className="flex h-[34px] w-full items-center gap-2.5 rounded-[10px] px-2.5 text-[14px] font-semibold text-brand-text hover:bg-hover">
            <Icon name="plus" size={16} /><span className="truncate">{t("tasks.newProject")}</span>
          </button>
        )}
        {projects.some((p) => p.archived) && <button type="button" onClick={() => setShowArchived((s) => !s)} className="mt-1 px-2.5 text-[12px] text-muted">{showArchived ? t("tasks.hideArchived") : t("tasks.showArchived")}</button>}
      </div>
      {access.dashboard && <div className="border-t border-border p-2.5">{item("/tasks/dashboard", "monitor", t("tasks.managerDashboard"))}</div>}
      {newProject && <NewProjectDialog onClose={() => setNewProject(false)} />}
    </nav>
  );
}

/** Small tab bar for phones (the side menu is hidden there). */
export function TasksMobileTabs() {
  const path = usePathname();
  const tr = useT();
  const t = (href: string, label: string) => <Link href={href} className={`rounded-full px-3 py-1 text-[13px] font-semibold whitespace-nowrap ${path === href ? "bg-tint text-brand-text" : "text-text2"}`}>{label}</Link>;
  return <div className="mb-3 flex gap-1 overflow-x-auto md:hidden">{t("/tasks", tr("tasks.mine"))}{t("/tasks/assigned", tr("tasks.assignedByMe"))}{t("/tasks/review", tr("tasks.toReview"))}</div>;
}
