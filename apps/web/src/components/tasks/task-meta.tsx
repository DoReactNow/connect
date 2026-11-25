"use client";

import { useEffect, useState } from "react";
import type { TemplateData } from "@connect/db/schema";
import { TaskProvider, type TPerson, type TProject } from "./task-ui";
import { useT } from "@/lib/i18n/client";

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
  if (!cached || force) {
    const p: Promise<TaskMeta | null> = fetch("/api/tasks/meta", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<TaskMeta>) : null))
      .catch(() => null)
      .then((m) => {
        if (!m && cached === p) cached = null; // don't remember a failure — the next call tries again
        return m;
      });
    cached = p;
  }
  return cached;
}

/** Provides task context outside /tasks (e.g. inside chat). */
export function TaskMetaProvider({ children }: { children: (meta: TaskMeta) => React.ReactNode }) {
  const [meta, setMeta] = useState<TaskMeta | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const t = useT();
  useEffect(() => {
    let live = true;
    setFailed(false);
    void loadTaskMeta(attempt > 0).then((m) => {
      if (!live) return;
      if (m) setMeta(m);
      else setFailed(true);
    });
    return () => { live = false; };
  }, [attempt]);
  if (!meta)
    return failed ? (
      <p className="p-4 text-[13px] text-muted">
        {t("tasks.couldntLoad")} ·{" "}
        <button type="button" onClick={() => setAttempt((n) => n + 1)} className="font-semibold text-brand-text hover:underline">{t("common.retry")}</button>
      </p>
    ) : (
      <p className="p-4 text-[13px] text-muted">{t("common.loading")}</p>
    );
  return (
    <TaskProvider me={meta.me} tz={meta.tz} prefix={meta.prefix} role={meta.role} people={meta.people} projects={meta.projects} teams={meta.teams}>
      {children(meta)}
    </TaskProvider>
  );
}
