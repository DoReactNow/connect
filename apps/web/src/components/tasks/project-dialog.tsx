"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveProjectAction } from "@/app/(app)/tasks/actions";
import { Modal } from "../modal";
import { btn, field } from "../ui";
import { useTasks, type TProject } from "./task-ui";

const COLORS = ["#5B4FE9", "#0E64AD", "#15803D", "#A14A06", "#C42B2B", "#7C3AED", "#0891B2", "#64748B"];

export function NewProjectDialog({ onClose, project, members, fields }: { onClose: () => void; project?: TProject & { description?: string | null }; members?: string[]; fields?: { id: string; name: string; type: "text" | "number" | "select" | "date"; options?: string[] }[] }) {
  const router = useRouter();
  const { teams, people, me } = useTasks();
  const [name, setName] = useState(project?.name ?? "");
  const [description, setDescription] = useState(project?.description ?? "");
  const [color, setColor] = useState(project?.color ?? COLORS[0]!);
  const [visibility, setVisibility] = useState<"org" | "team" | "private">((project?.visibility as never) ?? "org");
  const [teamId, setTeamId] = useState(project?.teamId ?? teams[0]?.id ?? "");
  const [memberIds, setMemberIds] = useState<string[]>(members ?? [me.id]);
  const [flds, setFlds] = useState(fields ?? []);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Modal title={project ? "Project settings" : "New project"} onClose={onClose} wide>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await saveProjectAction({ id: project?.id, name, description, color, visibility, teamId: visibility === "team" ? teamId : null, memberIds, fields: flds.filter((f) => f.name.trim()) });
            if (!r.ok) return setError(r.error);
            onClose();
            router.push(`/tasks/p/${r.data.id}`);
            router.refresh();
          });
        }}
      >
        <label className="text-[13px] font-semibold" htmlFor="pn">Name</label>
        <input id="pn" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Sales ops, Website, Billing" className={`${field} h-10 text-[14px]`} />
        <label className="text-[13px] font-semibold" htmlFor="pd">Description (optional)</label>
        <input id="pd" value={description} onChange={(e) => setDescription(e.target.value)} className={`${field} h-10 text-[14px]`} />
        <div className="flex items-center gap-2"><span className="text-[13px] font-semibold">Colour</span>{COLORS.map((c) => <button key={c} type="button" aria-label={c} onClick={() => setColor(c)} className={`h-6 w-6 rounded ${color === c ? "ring-2 ring-offset-2 ring-[var(--c-brand)]" : ""}`} style={{ background: c }} />)}</div>
        <fieldset className="flex flex-col gap-1.5">
          <legend className="text-[13px] font-semibold">Who can see it</legend>
          <label className="flex items-center gap-2 text-[14px]"><input type="radio" checked={visibility === "org"} onChange={() => setVisibility("org")} />Everyone in the organisation</label>
          <label className="flex items-center gap-2 text-[14px]"><input type="radio" checked={visibility === "team"} onChange={() => setVisibility("team")} disabled={!teams.length} />A team (its members and managers){!teams.length ? " — create teams in Settings → Teams" : ""}</label>
          {visibility === "team" && (
            <select aria-label="Team" value={teamId} onChange={(e) => setTeamId(e.target.value)} className={`${field} h-9 text-[14px]`}>
              {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          )}
          <label className="flex items-center gap-2 text-[14px]"><input type="radio" checked={visibility === "private"} onChange={() => setVisibility("private")} />Private — only the members below</label>
        </fieldset>
        <div>
          <div className="text-[13px] font-semibold">Members</div>
          <div className="mt-1 flex max-h-[140px] flex-wrap gap-2 overflow-y-auto">
            {[...people.values()].map((p) => (
              <label key={p.id} className="flex items-center gap-1.5 text-[13px]">
                <input type="checkbox" checked={memberIds.includes(p.id)} onChange={(e) => setMemberIds(e.target.checked ? [...memberIds, p.id] : memberIds.filter((x) => x !== p.id))} />
                {p.name}
              </label>
            ))}
          </div>
        </div>
        <div>
          <div className="flex items-center justify-between text-[13px] font-semibold">Custom fields <button type="button" onClick={() => setFlds([...flds, { id: crypto.randomUUID(), name: "", type: "text" }])} className="text-brand-text">+ Add field</button></div>
          {flds.map((f, i) => (
            <div key={f.id} className="mt-1 flex flex-wrap items-center gap-2">
              <input aria-label="Field name" value={f.name} onChange={(e) => setFlds(flds.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder="Field name (e.g. Order value)" className={`${field} h-8 w-[200px] text-[13px]`} />
              <select aria-label="Field type" value={f.type} onChange={(e) => setFlds(flds.map((x, j) => (j === i ? { ...x, type: e.target.value as never } : x)))} className={`${field} h-8 w-[110px] text-[13px]`}>
                <option value="text">Text</option><option value="number">Number</option><option value="select">Choice</option><option value="date">Date</option>
              </select>
              {f.type === "select" && <input aria-label="Choices" value={(f.options ?? []).join(", ")} onChange={(e) => setFlds(flds.map((x, j) => (j === i ? { ...x, options: e.target.value.split(",").map((o) => o.trim()).filter(Boolean) } : x)))} placeholder="Choices, comma separated" className={`${field} h-8 flex-1 text-[13px]`} />}
              <button type="button" onClick={() => setFlds(flds.filter((_, j) => j !== i))} className="text-[12px] text-danger">Remove</button>
            </div>
          ))}
        </div>
        {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
        <button type="submit" disabled={pending || !name.trim()} className={`${btn.primary} h-10 text-sm`}>{pending ? "Saving…" : project ? "Save" : "Create project"}</button>
      </form>
    </Modal>
  );
}
