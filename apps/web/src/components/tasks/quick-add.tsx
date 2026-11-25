"use client";

import { Icon } from "../icons";

import { useMemo, useState, useTransition } from "react";
import { parseQuickAdd } from "@connect/db/quickadd";
import { quickAddAction } from "@/app/(app)/tasks/actions";
import { useTasks } from "./task-ui";
import { useT } from "@/lib/i18n/client";

/** "Send GST invoice to Acme @Neha #Billing !high Fri 5pm" → chips preview → Enter to add. */
export function QuickAdd({ projectId, conversationId, parentId, placeholder, onAdded, variant, status, autoFocus }: { projectId?: string | null; conversationId?: string | null; parentId?: string | null; placeholder?: string; onAdded?: (key: string) => void; variant?: "dashed"; status?: "todo" | "in_progress" | "in_review" | "done" | "blocked"; autoFocus?: boolean }) {
  const { people, projects, tz, refresh } = useTasks();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const tr = useT();
  const parsed = useMemo(
    () => (text.trim() ? parseQuickAdd(text, { people: [...people.values()].map((p) => ({ id: p.id, name: p.name })), projects: projects.filter((p) => !p.archived), timezone: tz }) : null),
    [text, people, projects, tz],
  );
  const submit = () =>
    start(async () => {
      setError(null);
      const r = await quickAddAction(text, { projectId, conversationId, parentId, status });
      if (!r.ok) return setError(r.error);
      setText("");
      refresh();
      onAdded?.(r.data.key);
    });
  const chipCls: Record<string, string> = { person: "bg-tint text-brand-text", project: "bg-info-tint text-info", priority: "bg-warn-tint text-warning", date: "bg-success-tint text-success", label: "bg-well text-text2" };
  return (
    <div>
      <div className={`flex items-center gap-2.5 rounded-xl border bg-well focus-within:border-brand focus-within:bg-surface focus-within:ring-[3px] focus-within:ring-tint ${variant === "dashed" ? "h-[46px] border-dashed border-border2 pr-2 pl-3.5" : "border-border px-3.5"}`}>
        <Icon name="plus" size={variant === "dashed" ? 18 : 16} strokeWidth={variant === "dashed" ? 2 : 1.6} className={variant === "dashed" ? "text-brand-text" : "text-muted"} />
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && text.trim()) {
              e.preventDefault();
              submit();
            }
          }}
          placeholder={placeholder ?? tr("tasks.quickAddDefault")}
          aria-label={tr("tasks.quickAddLabel")}
          autoFocus={autoFocus}
          className="h-10 min-w-0 flex-1 truncate bg-transparent text-[14px] outline-none placeholder:text-muted focus-visible:outline-none"
        />
        {text.trim() ? (
          <button type="button" disabled={pending} onClick={submit} className="flex-none whitespace-nowrap rounded-[8px] bg-brand px-3 py-1 text-[13px] font-semibold text-on-brand">{pending ? tr("tasks.adding") : tr("tasks.add")}</button>
        ) : (
          <span className="hidden flex-none items-center gap-1.5 whitespace-nowrap text-[12px] text-muted sm:inline-flex"><kbd className="rounded-md border border-border2 bg-surface px-1.5 font-sans text-[11px] font-semibold">↵</kbd>{tr("tasks.toAdd")}</span>
        )}
      </div>
      {parsed && (parsed.chips.length > 0 || parsed.title) && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[12px]">
          <span className="text-muted">{tr("tasks.willCreate")}</span>
          <span className="font-semibold">“{parsed.title || "…"}”</span>
          {parsed.chips.map((c, i) => <span key={i} className={`rounded-full px-2 py-0.5 font-semibold ${chipCls[c.kind]}`}>{c.kind === "person" ? "@" : c.kind === "project" ? "#" : c.kind === "label" ? "+" : c.kind === "priority" ? "!" : "📅 "}{c.text}</span>)}
          {!parsed.assigneeIds.length && <span className="text-muted">{tr("tasks.assignedToYou")}</span>}
        </div>
      )}
      {error && <p role="alert" className="mt-1 text-[13px] text-danger">{error}</p>}
    </div>
  );
}
