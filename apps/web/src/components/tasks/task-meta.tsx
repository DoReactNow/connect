"use client";

import { useEffect, useState } from "react";
import type { TemplateData } from "@connect/db/schema";
import { TaskProvider, type TPerson, type TProject } from "./task-ui";

export interface TaskMeta {
  me: TPerson;
  role: string;
  tz: string;
  prefix: string;
  people: TPerson[];
  teams: { id: string; name: string }[];
  projects: TProject[];
  templates: { id: string; name: string; data: TemplateData }[];
}

let cached: Promise<TaskMeta | null> | null = null;
export function loadTaskMeta(force = false) {
  if (!cached || force) cached = fetch("/api/tasks/meta", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null));
  return cached;
}

/** Provides task context outside /tasks (e.g. inside chat). */
export function TaskMetaProvider({ children }: { children: (meta: TaskMeta) => React.ReactNode }) {
  const [meta, setMeta] = useState<TaskMeta | null>(null);
  useEffect(() => {
    void loadTaskMeta().then(setMeta);
  }, []);
  if (!meta) return <p className="p-4 text-[13px] text-muted">Loading…</p>;
  return (
    <TaskProvider me={meta.me} tz={meta.tz} prefix={meta.prefix} role={meta.role} people={meta.people} projects={meta.projects} teams={meta.teams}>
      {children(meta)}
    </TaskProvider>
  );
}
