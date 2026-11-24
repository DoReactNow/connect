"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { NewProjectDialog } from "./project-dialog";
import { useTasks } from "./task-ui";

export function TasksNav({ canManage }: { canManage: boolean }) {
  const path = usePathname();
  const { projects, role } = useTasks();
  const [newProject, setNewProject] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const item = (href: string, label: string) => (
    <Link href={href} className={`block rounded-md px-2.5 py-1.5 text-[14px] font-semibold ${path === href ? "bg-tint text-brand-text" : "text-text2 hover:bg-hover hover:text-text"}`}>{label}</Link>
  );
  const list = projects.filter((p) => showArchived || !p.archived);
  return (
    <nav className="hidden min-h-0 overflow-y-auto rounded-2xl border border-border bg-surface p-3 md:block" aria-label="Tasks">
      <h2 className="px-2 pb-2 text-[16px] font-bold">Tasks</h2>
      {item("/tasks", "My tasks")}
      {item("/tasks/assigned", "Assigned by me")}
      {item("/tasks/review", "To review")}
      {canManage && item("/tasks/dashboard", "Manager dashboard")}
      {canManage && item("/tasks/automations", "Automations")}
      <div className="mt-4 flex items-center justify-between px-2 pb-1 text-[12px] font-semibold text-muted">
        Projects
        {role !== "guest" && <button type="button" onClick={() => setNewProject(true)} className="text-brand-text">+ New</button>}
      </div>
      {list.map((p) => (
        <Link key={p.id} href={`/tasks/p/${p.id}`} className={`flex items-center gap-2 rounded-md px-2.5 py-1.5 text-[14px] ${path.startsWith(`/tasks/p/${p.id}`) ? "bg-tint font-semibold text-brand-text" : "text-text2 hover:bg-hover"} ${p.archived ? "opacity-60" : ""}`}>
          <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: p.color }} />
          <span className="truncate">{p.name}</span>
          {p.visibility === "private" && <span className="text-[11px]">🔒</span>}
          {p.visibility === "team" && <span className="text-[11px]">👥</span>}
        </Link>
      ))}
      {!projects.length && <p className="px-2 text-[12px] text-muted">No projects yet.</p>}
      {projects.some((p) => p.archived) && <button type="button" onClick={() => setShowArchived((s) => !s)} className="mt-1 px-2 text-[12px] text-muted">{showArchived ? "Hide archived" : "Show archived"}</button>}
      {newProject && <NewProjectDialog onClose={() => setNewProject(false)} />}
    </nav>
  );
}

/** Small tab bar for phones (the side menu is hidden there). */
export function TasksMobileTabs() {
  const path = usePathname();
  const t = (href: string, label: string) => <Link href={href} className={`rounded-full px-3 py-1 text-[13px] font-semibold ${path === href ? "bg-tint text-brand-text" : "text-text2"}`}>{label}</Link>;
  return <div className="mb-3 flex gap-1 overflow-x-auto md:hidden">{t("/tasks", "Mine")}{t("/tasks/assigned", "Assigned by me")}{t("/tasks/review", "To review")}</div>;
}
