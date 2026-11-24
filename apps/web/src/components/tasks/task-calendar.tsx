"use client";

import { useState } from "react";
import type { TaskRow } from "@connect/db/tasks";
import { STATUS, dayKey, useTasks } from "./task-ui";

/** Month view in the viewer's time zone. */
export function TaskCalendar({ tasks }: { tasks: TaskRow[] }) {
  const { tz, openTask } = useTasks();
  const todayKey = dayKey(new Date(), tz);
  const [y0, m0] = todayKey.split("-").map(Number) as [number, number];
  const [ym, setYm] = useState({ y: y0, m: m0 });
  const first = new Date(Date.UTC(ym.y, ym.m - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7; // Monday first
  const days = new Date(Date.UTC(ym.y, ym.m, 0)).getUTCDate();
  const cells = Array.from({ length: Math.ceil((lead + days) / 7) * 7 }, (_, i) => {
    const d = new Date(Date.UTC(ym.y, ym.m - 1, i - lead + 1));
    return d.toISOString().slice(0, 10);
  });
  const byDay = new Map<string, TaskRow[]>();
  for (const t of tasks) if (t.dueAt) {
    const k = dayKey(new Date(t.dueAt), tz);
    byDay.set(k, [...(byDay.get(k) ?? []), t]);
  }
  const move = (n: number) => setYm(({ y, m }) => ({ y: m + n > 12 ? y + 1 : m + n < 1 ? y - 1 : y, m: ((m + n + 11) % 12) + 1 }));
  return (
    <div className="rounded-xl border border-border bg-surface">
      <div className="flex items-center gap-2 border-b border-border px-3 py-2">
        <button type="button" onClick={() => move(-1)} className="rounded-md px-2 py-1 hover:bg-hover" aria-label="Previous month">‹</button>
        <h3 className="min-w-[150px] text-center font-bold">{first.toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" })}</h3>
        <button type="button" onClick={() => move(1)} className="rounded-md px-2 py-1 hover:bg-hover" aria-label="Next month">›</button>
        <button type="button" onClick={() => setYm({ y: y0, m: m0 })} className="ml-2 rounded-md px-2 py-1 text-[13px] font-semibold text-brand-text hover:bg-tint">Today</button>
        <span className="ml-auto text-[12px] text-muted">Dates in your time zone</span>
      </div>
      <div className="grid grid-cols-7 border-b border-border text-center text-[12px] font-semibold text-muted">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="py-1.5">{d}</div>)}
      </div>
      <div className="grid grid-cols-7">
        {cells.map((k) => {
          const inMonth = Number(k.slice(5, 7)) === ym.m;
          const items = byDay.get(k) ?? [];
          return (
            <div key={k} className={`min-h-[96px] border-r border-b border-border p-1 ${inMonth ? "" : "bg-well/60"}`}>
              <div className={`mb-1 text-right text-[12px] ${k === todayKey ? "font-bold text-brand-text" : "text-muted"}`}>{Number(k.slice(8))}</div>
              <ul className="flex flex-col gap-0.5">
                {items.slice(0, 3).map((t) => (
                  <li key={t.id}>
                    <button type="button" onClick={() => openTask(t.key)} className={`block w-full truncate rounded px-1 py-0.5 text-left text-[11px] font-semibold ${STATUS[t.status]?.cls}`} title={t.title}>{t.title}</button>
                  </li>
                ))}
                {items.length > 3 && <li className="px-1 text-[11px] text-muted">+{items.length - 3} more</li>}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}
