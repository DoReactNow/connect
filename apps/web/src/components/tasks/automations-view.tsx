"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { AutomationRule } from "@connect/db/schema";
import { deleteAutomationAction, saveAutomationAction } from "@/app/(app)/tasks/actions";
import { btn, fieldBase } from "../ui";
import { PRIORITY, STATUS, STATUS_ORDER, useTasks } from "./task-ui";
import { confirmDialog } from "@/components/dialog";
import { toast } from "@/components/toast";

type Rule = { id: string; name: string; projectId: string | null; rule: AutomationRule; enabled: boolean; runs: number };

function describe(r: AutomationRule, name: (id: string) => string) {
  const w = r.when.type === "status_changed" ? `a task moves to ${STATUS[r.when.to]?.label}` : r.when.type === "created" ? "a task is created" : r.when.type === "assigned" ? "someone is assigned" : "a task becomes overdue";
  const t = r.then;
  const th =
    t.type === "notify" ? `notify ${t.to === "team_managers" ? "the assignees’ team managers" : t.to === "project_admins" ? "project admins" : t.to ?? (t.userIds ?? []).map(name).join(", ")}`
    : t.type === "assign" ? `assign ${name(t.userId)}`
    : t.type === "set_priority" ? `set priority to ${PRIORITY[t.priority]?.label}`
    : t.type === "add_watcher" ? `add ${name(t.userId)} as a watcher`
    : "post to a channel";
  return `When ${w}, ${th}.`;
}

export function AutomationsView({ rules }: { rules: Rule[] }) {
  const router = useRouter();
  const { projects, people } = useTasks();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [projectId, setProjectId] = useState("");
  const [when, setWhen] = useState("status_changed");
  const [to, setTo] = useState("in_review");
  const [then, setThen] = useState("notify");
  const [target, setTarget] = useState("reviewer");
  const [person, setPerson] = useState([...people.keys()][0] ?? "");
  const [prio, setPrio] = useState("high");
  const nameOf = (id: string) => people.get(id)?.name ?? "someone";
  const sel = `${fieldBase} h-9 text-[13px]`;

  function build(): AutomationRule {
    const w: AutomationRule["when"] = when === "status_changed" ? { type: "status_changed", to: to as never } : ({ type: when } as AutomationRule["when"]);
    const t: AutomationRule["then"] =
      then === "notify" ? (target === "person" ? { type: "notify", userIds: [person] } : { type: "notify", to: target as never })
      : then === "assign" ? { type: "assign", userId: person }
      : then === "add_watcher" ? { type: "add_watcher", userId: person }
      : { type: "set_priority", priority: prio as never };
    return { when: w, then: t };
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <div>
        <h1 className="text-[22px] font-bold">Automations</h1>
        <p className="text-[13px] text-text2">Simple “when this happens, do that” rules. No limits on how often they run.</p>
      </div>
      <section className="rounded-xl border border-border bg-surface">
        <ul>
          {rules.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 text-[14px] last:border-0">
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{r.name} {!r.enabled && <span className="text-[12px] text-muted">(paused)</span>}</div>
                <div className="text-[13px] text-text2">{describe(r.rule, nameOf)} {r.projectId ? `Only in ${projects.find((p) => p.id === r.projectId)?.name ?? "a project"}.` : "All projects."} · ran {r.runs}×</div>
              </div>
              <button type="button" disabled={pending} onClick={() => start(async () => { const res = await saveAutomationAction({ id: r.id, name: r.name, projectId: r.projectId, rule: r.rule, enabled: !r.enabled }); if (!res.ok) toast.error(res.error); router.refresh(); })} className="text-[13px] font-semibold text-brand-text">{r.enabled ? "Pause" : "Resume"}</button>
              <button type="button" disabled={pending} onClick={async () => { if (await confirmDialog({ title: `Delete “${r.name}”?`, body: "This automation stops running straight away.", danger: true })) start(async () => { const res = await deleteAutomationAction(r.id); if (!res.ok) toast.error(res.error); router.refresh(); }); }} className="text-[13px] font-semibold text-danger">Delete</button>
            </li>
          ))}
          {!rules.length && <li className="px-4 py-6 text-center text-[13px] text-muted">No automations yet. A good first one: when a task becomes overdue, notify the team managers.</li>}
        </ul>
      </section>
      <section className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-[16px] font-bold">New automation</h2>
        <div className="mt-3 grid gap-2 text-[14px] sm:grid-cols-[90px_1fr]">
          <label className="pt-2 font-semibold" htmlFor="an">Name</label>
          <input id="an" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Overdue → manager" className={sel} />
          <span className="pt-2 font-semibold">When</span>
          <div className="flex flex-wrap gap-2">
            <select aria-label="When" value={when} onChange={(e) => setWhen(e.target.value)} className={sel}>
              <option value="status_changed">a task moves to…</option>
              <option value="created">a task is created</option>
              <option value="assigned">someone is assigned</option>
              <option value="overdue">a task becomes overdue</option>
            </select>
            {when === "status_changed" && <select aria-label="Status" value={to} onChange={(e) => setTo(e.target.value)} className={sel}>{STATUS_ORDER.map((s) => <option key={s} value={s}>{STATUS[s]!.label}</option>)}</select>}
          </div>
          <span className="pt-2 font-semibold">Then</span>
          <div className="flex flex-wrap gap-2">
            <select aria-label="Then" value={then} onChange={(e) => setThen(e.target.value)} className={sel}>
              <option value="notify">notify</option>
              <option value="assign">assign</option>
              <option value="add_watcher">add a watcher</option>
              <option value="set_priority">set priority</option>
            </select>
            {then === "notify" && (
              <select aria-label="Who to notify" value={target} onChange={(e) => setTarget(e.target.value)} className={sel}>
                <option value="reviewer">the reviewer</option>
                <option value="creator">the creator</option>
                <option value="assignees">the assignees</option>
                <option value="team_managers">the assignees’ team managers</option>
                <option value="project_admins">project admins</option>
                <option value="person">a specific person…</option>
              </select>
            )}
            {(then === "assign" || then === "add_watcher" || (then === "notify" && target === "person")) && (
              <select aria-label="Person" value={person} onChange={(e) => setPerson(e.target.value)} className={sel}>{[...people.values()].map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            )}
            {then === "set_priority" && <select aria-label="Priority" value={prio} onChange={(e) => setPrio(e.target.value)} className={sel}>{["urgent", "high", "medium", "low"].map((p) => <option key={p} value={p}>{PRIORITY[p]!.label}</option>)}</select>}
          </div>
          <span className="pt-2 font-semibold">Where</span>
          <select aria-label="Project" value={projectId} onChange={(e) => setProjectId(e.target.value)} className={sel}>
            <option value="">All projects</option>
            {projects.filter((p) => !p.archived).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <p className="mt-3 rounded-md bg-well p-2 text-[13px] text-text2">{describe(build(), nameOf)}</p>
        {error && <p role="alert" className="mt-2 text-[13px] text-danger">{error}</p>}
        <button type="button" disabled={pending} onClick={() => start(async () => { const r = await saveAutomationAction({ name: name || describe(build(), nameOf).slice(5, 60), projectId: projectId || null, rule: build() }); if (!r.ok) setError(r.error); else { setName(""); router.refresh(); } })} className={`${btn.primary} mt-3 h-10 px-4 text-sm`}>Create automation</button>
      </section>
    </div>
  );
}
