"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveProjectAction } from "@/app/(app)/tasks/actions";
import { Modal } from "../modal";
import { btn, field } from "../ui";
import { useTasks, type TProject } from "./task-ui";
import { useT } from "@/lib/i18n/client";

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
  const tr = useT();
  return (
    <Modal title={project ? tr("tasks.projectSettings") : tr("tasks.newProject")} onClose={onClose} wide>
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
        <label className="text-[13px] font-semibold" htmlFor="pn">{tr("tasks.name")}</label>
        <input id="pn" value={name} onChange={(e) => setName(e.target.value)} placeholder={tr("tasks.namePh")} className={`${field} h-10 text-[14px]`} />
        <label className="text-[13px] font-semibold" htmlFor="pd">{tr("tasks.descriptionOptional")}</label>
        <input id="pd" value={description} onChange={(e) => setDescription(e.target.value)} className={`${field} h-10 text-[14px]`} />
        <div className="flex items-center gap-2"><span className="text-[13px] font-semibold">{tr("tasks.colour")}</span>{COLORS.map((c) => <button key={c} type="button" aria-label={c} onClick={() => setColor(c)} className={`h-6 w-6 rounded ${color === c ? "ring-2 ring-offset-2 ring-[var(--c-brand)]" : ""}`} style={{ background: c }} />)}</div>
        <fieldset className="flex flex-col gap-1.5">
          <legend className="text-[13px] font-semibold">{tr("tasks.whoCanSee")}</legend>
          <label className="flex items-center gap-2 text-[14px]"><input type="radio" checked={visibility === "org"} onChange={() => setVisibility("org")} />{tr("tasks.visOrg")}</label>
          <label className="flex items-center gap-2 text-[14px]"><input type="radio" checked={visibility === "team"} onChange={() => setVisibility("team")} disabled={!teams.length} />{tr("tasks.visTeam")}{!teams.length ? tr("tasks.visTeamNone") : ""}</label>
          {visibility === "team" && (
            <select aria-label={tr("tasks.team")} value={teamId} onChange={(e) => setTeamId(e.target.value)} className={`${field} h-9 text-[14px]`}>
              {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          )}
          <label className="flex items-center gap-2 text-[14px]"><input type="radio" checked={visibility === "private"} onChange={() => setVisibility("private")} />{tr("tasks.visPrivate")}</label>
        </fieldset>
        <div>
          <div className="text-[13px] font-semibold">{tr("tasks.members")}</div>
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
          <div className="flex items-center justify-between text-[13px] font-semibold">{tr("tasks.customFields")} <button type="button" onClick={() => setFlds([...flds, { id: crypto.randomUUID(), name: "", type: "text" }])} className="text-brand-text">{tr("tasks.addField")}</button></div>
          {flds.map((f, i) => (
            <div key={f.id} className="mt-1 flex flex-wrap items-center gap-2">
              <input aria-label={tr("tasks.fieldName")} value={f.name} onChange={(e) => setFlds(flds.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder={tr("tasks.fieldNamePh")} className={`${field} h-8 w-[200px] text-[13px]`} />
              <select aria-label={tr("tasks.fieldType")} value={f.type} onChange={(e) => setFlds(flds.map((x, j) => (j === i ? { ...x, type: e.target.value as never } : x)))} className={`${field} h-8 w-[110px] text-[13px]`}>
                <option value="text">{tr("tasks.ftText")}</option><option value="number">{tr("tasks.ftNumber")}</option><option value="select">{tr("tasks.ftChoice")}</option><option value="date">{tr("tasks.ftDate")}</option>
              </select>
              {f.type === "select" && <input aria-label={tr("tasks.choices")} value={(f.options ?? []).join(", ")} onChange={(e) => setFlds(flds.map((x, j) => (j === i ? { ...x, options: e.target.value.split(",").map((o) => o.trim()).filter(Boolean) } : x)))} placeholder={tr("tasks.choicesPh")} className={`${field} h-8 flex-1 text-[13px]`} />}
              <button type="button" onClick={() => setFlds(flds.filter((_, j) => j !== i))} className="text-[12px] text-danger">{tr("common.remove")}</button>
            </div>
          ))}
        </div>
        {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
        <button type="submit" disabled={pending || !name.trim()} className={`${btn.primary} h-10 text-sm`}>{pending ? tr("tasks.saving") : project ? tr("tasks.save") : tr("tasks.createProject")}</button>
      </form>
    </Modal>
  );
}
