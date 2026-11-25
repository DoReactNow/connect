"use client";

import { useState } from "react";
import type { TaskRow } from "@connect/db/tasks";
import { Icon } from "../icons";
import { STATUS, dayKey, fmtDue, useTasks } from "./task-ui";
import { useTimePrefs } from "@/components/time-prefs";
import { daysIntoWeek, weekdayLabels } from "@/lib/time-format";
import { useT } from "@/lib/i18n/client";

/** Month view in the viewer's time zone; weeks start on their chosen day. */
export function TaskCalendar({ tasks }: { tasks: TaskRow[] }) {
  const { tz, openTask } = useTasks();
  const { weekStart, locale } = useTimePrefs();
  const tr = useT();
  const todayKey = dayKey(new Date(), tz);
  const [y0, m0] = todayKey.split("-").map(Number) as [number, number];
  const [ym, setYm] = useState({ y: y0, m: m0 });
  const [openDay, setOpenDay] = useState<string | null>(null);
  const first = new Date(Date.UTC(ym.y, ym.m - 1, 1));
  const lead = daysIntoWeek(first.getUTCDay(), weekStart); // Monday or Sunday first (Settings → Appearance)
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
  const dot = (t: TaskRow) => (t.status === "done" ? "bg-online" : fmtDue(t.dueAt, t.dueAllDay, tz, Boolean(t.completedAt)).late ? "bg-danger" : t.status === "in_review" ? "bg-away" : t.status === "in_progress" ? "bg-info" : "bg-offline");
  return (
    // Design board "Project calendar"
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => move(-1)} aria-label={tr("tasks.prevMonth")} className="inline-flex h-8 w-8 items-center justify-center rounded-[10px] text-text2 hover:bg-hover"><Icon name="right" size={16} className="rotate-180" /></button>
        <h3 className="min-w-[130px] text-center text-[16px] font-bold">{first.toLocaleDateString(locale, { month: "long", year: "numeric", timeZone: "UTC" })}</h3>
        <button type="button" onClick={() => move(1)} aria-label={tr("tasks.nextMonth")} className="inline-flex h-8 w-8 items-center justify-center rounded-[10px] text-text2 hover:bg-hover"><Icon name="right" size={16} /></button>
        <button type="button" onClick={() => setYm({ y: y0, m: m0 })} className="ml-1 inline-flex h-8 items-center rounded-[10px] px-3 text-[13px] font-semibold shadow-[inset_0_0_0_1px_var(--c-border2)] hover:bg-hover">{tr("tasks.today")}</button>
        <span className="flex-1" />
        {([["bg-offline", tr("tasks.status.todo")], ["bg-info", tr("tasks.status.in_progress")], ["bg-away", tr("tasks.status.in_review")], ["bg-online", tr("tasks.status.done")], ["bg-danger", tr("tasks.overdue")]] as const).map(([c, l]) => (
          <span key={l} className="inline-flex items-center gap-1.5 text-[12px] text-text2"><span className={`h-2 w-2 rounded-full ${c}`} />{l}</span>
        ))}
      </div>
      <div className="overflow-hidden rounded-[14px] border border-border">
        <div className="grid grid-cols-7 border-b border-border bg-well text-[12px] font-semibold text-text2">
          {weekdayLabels(weekStart, locale).map((d) => <div key={d} className="px-2.5 py-2">{d}</div>)}
        </div>
        <div className="grid grid-cols-7">
          {cells.map((k, i) => {
            const inMonth = Number(k.slice(5, 7)) === ym.m;
            const items = byDay.get(k) ?? [];
            const today = k === todayKey;
            return (
              <div key={k} className={`min-h-[104px] border-border p-1.5 ${i % 7 ? "border-l" : ""} ${i >= 7 ? "border-t" : ""} ${inMonth ? "bg-surface" : "bg-well"}`}>
                <div className="mb-1 px-1">
                  <span className={`tnum inline-flex h-6 min-w-6 items-center justify-center rounded-full text-[12px] font-semibold ${today ? "bg-brand px-1.5 text-on-brand" : inMonth ? "text-text" : "text-muted"}`}>{Number(k.slice(8))}</span>
                </div>
                {/* Design: two chips a day, then "+N more" (click to show them all) */}
                <ul className="flex flex-col gap-[3px]">
                  {(openDay === k ? items : items.slice(0, 2)).map((t) => (
                    <li key={t.id}>
                      <button type="button" onClick={() => openTask(t.key)} title={`${t.title} · ${STATUS[t.status]?.label}`} className="flex h-[22px] w-full items-center gap-[5px] rounded-md bg-hover px-1.5 text-left text-[11px] font-semibold text-text hover:bg-tint">
                        <span className={`h-1.5 w-1.5 flex-none rounded-full ${dot(t)}`} /><span className="truncate">{t.title}</span>
                      </button>
                    </li>
                  ))}
                  {items.length > 2 && (
                    <li>
                      <button type="button" onClick={() => setOpenDay(openDay === k ? null : k)} aria-expanded={openDay === k} className="pl-1.5 text-[11px] font-semibold text-brand-text hover:underline">
                        {openDay === k ? tr("tasks.showLess") : tr("tasks.moreCount", { count: items.length - 2 })}
                      </button>
                    </li>
                  )}
                </ul>
              </div>
            );
          })}
        </div>
      </div>
      <p className="mt-2 text-[12px] text-muted">{tr("tasks.calendarTz")}</p>
    </div>
  );
}
