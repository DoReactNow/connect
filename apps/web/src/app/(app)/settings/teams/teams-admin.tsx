"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { TIMEZONES, tzLabel } from "@connect/shared";
import { btn, card, field, fieldBase } from "@/components/ui";
import { deleteLocation, deleteTeam, saveLocation, saveMemberProfile, saveTeam } from "../org-actions";
import { confirmDialog } from "@/components/dialog";

type Person = { id: string; name: string; role: string };
type Loc = { id: string; name: string; timezone: string };
type Team = { id: string; name: string; description: string | null; locationId: string | null; members: { userId: string; role: "member" | "manager" }[] };

export function TeamsAdmin({ people, locations, teams, profiles }: { people: Person[]; locations: Loc[]; teams: Team[]; profiles: Record<string, { locationId: string | null; title: string | null }> }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [editing, setEditing] = useState<Team | "new" | null>(null);
  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>, after?: () => void) =>
    start(async () => {
      const r = await fn();
      setMsg({ ok: r.ok, text: r.ok ? (r.message ?? "Saved.") : (r.error ?? "Failed") });
      if (r.ok) { after?.(); router.refresh(); }
    });
  const name = (id: string) => people.find((p) => p.id === id)?.name ?? "Someone";
  const locName = (id: string | null) => locations.find((l) => l.id === id)?.name;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      {msg && <p role="status" className={`text-[13px] ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</p>}

      <section className={`${card} p-5`}>
        <div className="flex items-center gap-3">
          <h1 className="text-[20px] font-bold">Teams</h1>
          <button type="button" onClick={() => setEditing("new")} className={`${btn.primary} ml-auto h-9 px-3 text-[13px]`}>New team</button>
        </div>
        <p className="mt-1 text-[13px] text-text2">Team members see their team’s tasks. A team’s managers see the team on the manager dashboard. Owners and admins see everything.</p>
        {editing && <TeamForm key={editing === "new" ? "new" : editing.id} team={editing === "new" ? undefined : editing} people={people} locations={locations} pending={pending} onCancel={() => setEditing(null)} onSave={(t) => run(() => saveTeam(t), () => setEditing(null))} />}
        <ul className="mt-4 flex flex-col">
          {teams.length === 0 && <li className="text-[14px] text-muted">No teams yet. Without teams, managers see every task.</li>}
          {teams.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-2 border-t border-border py-2.5 text-[14px]">
              <span className="font-semibold">{t.name}</span>
              {t.locationId && <span className="rounded bg-hover px-1.5 text-[12px] text-text2">{locName(t.locationId)}</span>}
              <span className="text-[12px] text-muted">
                {t.members.length} people
                {t.members.some((m) => m.role === "manager") && ` · managed by ${t.members.filter((m) => m.role === "manager").map((m) => name(m.userId)).join(", ")}`}
              </span>
              <button type="button" onClick={() => setEditing(t)} className="ml-auto text-[13px] font-semibold text-brand-text">Edit</button>
              <button type="button" disabled={pending} onClick={async () => { if (await confirmDialog({ title: `Delete the team “${t.name}”?`, body: "Its projects become visible to the whole organisation.", confirmLabel: "Delete team", danger: true })) run(() => deleteTeam(t.id)); }} className="text-[13px] font-semibold text-danger">Delete</button>
            </li>
          ))}
        </ul>
      </section>

      <section className={`${card} p-5`}>
        <h2 className="text-[16px] font-bold">Locations</h2>
        <p className="mt-1 text-[13px] text-text2">Offices or sites. Office-network (IP) rules can be limited to one location in Settings → Access.</p>
        <ul className="mt-3 flex flex-col">
          {locations.map((l) => <LocationRow key={l.id} loc={l} pending={pending} onSave={(fd) => run(() => saveLocation(fd))} onDelete={async () => { if (await confirmDialog({ title: `Delete the location “${l.name}”?`, confirmLabel: "Delete", danger: true })) run(() => deleteLocation(l.id)); }} />)}
        </ul>
        <form className="mt-3 flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); const f = e.currentTarget; run(() => saveLocation(new FormData(f)), () => f.reset()); }}>
          <input name="name" required placeholder="New location, e.g. Noida office" aria-label="Location name" className={`${fieldBase} h-9 w-[220px] text-[14px]`} />
          <select name="timezone" defaultValue="Asia/Kolkata" aria-label="Time zone" className={`${fieldBase} h-9 text-[14px]`}>{TIMEZONES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select>
          <button type="submit" disabled={pending} className={`${btn.secondary} h-9 px-3 text-[13px]`}>Add location</button>
        </form>
      </section>

      <section className={`${card} p-5`}>
        <h2 className="text-[16px] font-bold">People</h2>
        <p className="mt-1 text-[13px] text-text2">Set where each person works and their job title.</p>
        <ul className="mt-3 flex flex-col">
          {people.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2 border-t border-border py-2 text-[14px]">
              <span className="min-w-[160px] font-semibold">{p.name}</span>
              <input aria-label={`${p.name} job title`} defaultValue={profiles[p.id]?.title ?? ""} placeholder="Job title" onBlur={(e) => { if (e.target.value !== (profiles[p.id]?.title ?? "")) run(() => saveMemberProfile(p.id, profiles[p.id]?.locationId ?? null, e.target.value)); }} className={`${fieldBase} h-8 w-[180px] text-[13px]`} />
              <select aria-label={`${p.name} location`} defaultValue={profiles[p.id]?.locationId ?? ""} onChange={(e) => run(() => saveMemberProfile(p.id, e.target.value || null, profiles[p.id]?.title ?? null))} className={`${fieldBase} h-8 text-[13px]`}>
                <option value="">No location</option>
                {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function LocationRow({ loc, pending, onSave, onDelete }: { loc: Loc; pending: boolean; onSave: (f: FormData) => void; onDelete: () => void }) {
  const [edit, setEdit] = useState(false);
  if (!edit)
    return (
      <li className="flex items-center gap-2 border-t border-border py-2 text-[14px]">
        <span className="font-semibold">{loc.name}</span>
        <span className="text-[12px] text-muted">{tzLabel(loc.timezone)}</span>
        <button type="button" onClick={() => setEdit(true)} className="ml-auto text-[13px] font-semibold text-brand-text">Edit</button>
        <button type="button" disabled={pending} onClick={onDelete} className="text-[13px] font-semibold text-danger">Delete</button>
      </li>
    );
  return (
    <li className="border-t border-border py-2">
      <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); onSave(new FormData(e.currentTarget)); setEdit(false); }}>
        <input type="hidden" name="id" value={loc.id} />
        <input name="name" defaultValue={loc.name} aria-label="Location name" className={`${fieldBase} h-9 w-[200px] text-[14px]`} />
        <select name="timezone" defaultValue={loc.timezone} aria-label="Time zone" className={`${fieldBase} h-9 text-[14px]`}>{TIMEZONES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select>
        <button type="submit" className={`${btn.primary} h-9 px-3 text-[13px]`}>Save</button>
        <button type="button" onClick={() => setEdit(false)} className={`${btn.ghost} h-9 px-3 text-[13px]`}>Cancel</button>
      </form>
    </li>
  );
}

function TeamForm({ team, people, locations, pending, onSave, onCancel }: { team?: Team; people: Person[]; locations: Loc[]; pending: boolean; onSave: (t: { id?: string; name: string; description?: string; locationId?: string | null; members: Team["members"] }) => void; onCancel: () => void }) {
  const [nm, setNm] = useState(team?.name ?? "");
  const [desc, setDesc] = useState(team?.description ?? "");
  const [loc, setLoc] = useState(team?.locationId ?? "");
  const [members, setMembers] = useState<Team["members"]>(team?.members ?? []);
  const roleOf = (id: string) => members.find((m) => m.userId === id)?.role;
  const set = (id: string, r: "" | "member" | "manager") => setMembers((ms) => [...ms.filter((m) => m.userId !== id), ...(r ? [{ userId: id, role: r }] : [])]);
  return (
    <form className="mt-4 flex flex-col gap-3 rounded-lg border border-border2 p-4" onSubmit={(e) => { e.preventDefault(); onSave({ id: team?.id, name: nm, description: desc, locationId: loc || null, members }); }}>
      <h2 className="text-[15px] font-bold">{team ? `Edit ${team.name}` : "New team"}</h2>
      <input value={nm} onChange={(e) => setNm(e.target.value)} placeholder="Team name, e.g. Night sales" aria-label="Team name" className={`${field} h-10 text-[14px]`} />
      <input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="What the team does (optional)" aria-label="Description" className={`${field} h-10 text-[14px]`} />
      <select value={loc} onChange={(e) => setLoc(e.target.value)} aria-label="Location" className={`${field} h-10 text-[14px]`}>
        <option value="">No particular location</option>
        {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
      </select>
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-[13px] font-semibold">People</legend>
        {people.filter((p) => p.role !== "guest").map((p) => (
          <label key={p.id} className="flex items-center gap-2 text-[14px]">
            <span className="min-w-[180px]">{p.name}</span>
            <select value={roleOf(p.id) ?? ""} onChange={(e) => set(p.id, e.target.value as never)} aria-label={`${p.name} in team`} className={`${fieldBase} h-8 text-[13px]`}>
              <option value="">Not in team</option>
              <option value="member">Member</option>
              <option value="manager">Manager</option>
            </select>
          </label>
        ))}
      </fieldset>
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={`${btn.primary} h-9 px-4 text-[13px]`}>{pending ? "Saving…" : "Save team"}</button>
        <button type="button" onClick={onCancel} className={`${btn.ghost} h-9 px-3 text-[13px]`}>Cancel</button>
      </div>
    </form>
  );
}
