"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { confirmDialog } from "@/components/dialog";
import { Icon } from "@/components/icons";
import { Modal } from "@/components/modal";
import { Avatar, Pill, Section } from "@/components/settings-ui";
import { Switch } from "@/components/switch";
import { toast } from "@/components/toast";
import { btn, field, fieldBase } from "@/components/ui";
import { previewLeadAccessAction, resetLeadAccessAction, saveLeadAccessAction, type PreviewResult } from "./actions";

type Level = "none" | "own" | "team" | "location" | "custom" | "all";
type Opt = { id: string; name: string };
export type AccessRuleRow = {
  subjectKind: "role" | "custom_role" | "user";
  subjectId: string;
  label: string;
  desc: string;
  defaultLevel: Level;
  people: number;
  saved: boolean;
  level: Level;
  teamIds: string[];
  locationIds: string[];
  userIds: string[];
  sourceIds: string[];
  seeUnassigned: boolean | null;
  maskContact: boolean;
  canExport: boolean | null;
};
export type MemberRow = {
  userId: string; name: string; email: string; image: string | null; role: string; roleLabel: string; customRoleId: string | null;
  teams: string[]; location: string | null; level: Level; levelLabel: string; from: string; people: number | null; websites: number | null;
  masked: boolean; canExport: boolean; unassigned: boolean;
};

const LEVELS: { v: Level; label: string; desc: string }[] = [
  { v: "none", label: "No access", desc: "The Leads tab is hidden" },
  { v: "own", label: "Own leads", desc: "Only leads assigned to them" },
  { v: "team", label: "Team leads", desc: "Leads of everyone in their team(s), or the teams you pick" },
  { v: "location", label: "Location leads", desc: "Leads of everyone at their office, or the offices you pick" },
  { v: "custom", label: "Custom", desc: "Any mix of teams, offices and people you tick" },
  { v: "all", label: "All leads", desc: "Every lead in the company" },
];
const LABEL = Object.fromEntries(LEVELS.map((l) => [l.v, l.label])) as Record<Level, string>;
const FROM: Record<string, string> = { owner: "Owner", default: "Default", role: "Role rule", custom_role: "Custom role rule", user: "Own rule" };

/** Settings → Lead access: defaults by role, people with their own rule, and "Preview as…". */
export function LeadAccessAdmin({ roleRows, personRows, members, teams, locations, sources, isOwner, meId, previewId }: {
  roleRows: AccessRuleRow[]; personRows: AccessRuleRow[]; members: MemberRow[]; teams: Opt[]; locations: Opt[]; sources: (Opt & { short: string })[];
  isOwner: boolean; meId: string; previewId: string | null;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<AccessRuleRow | null>(null);
  const [adding, setAdding] = useState(false);
  const [preview, setPreview] = useState<string>(previewId ?? "");
  const [, start] = useTransition();
  const summary = (r: AccessRuleRow) => {
    const bits: string[] = [];
    if (r.level === "team" && r.teamIds.length) bits.push(r.teamIds.map((id) => teams.find((t) => t.id === id)?.name).filter(Boolean).join(", "));
    if (r.level === "location" && r.locationIds.length) bits.push(r.locationIds.map((id) => locations.find((t) => t.id === id)?.name).filter(Boolean).join(", "));
    if (r.level === "custom") bits.push([`${r.teamIds.length} teams`, `${r.locationIds.length} offices`, `${r.userIds.length} people`].filter((x) => !x.startsWith("0")).join(" · ") || "anyone's leads");
    if (r.sourceIds.length && r.level !== "own" && r.level !== "none") bits.push(r.sourceIds.map((id) => sources.find((s) => s.id === id)?.short).filter(Boolean).join(" · "));
    if (r.maskContact) bits.push("contact hidden");
    if (r.canExport) bits.push("can export");
    return bits.join(" · ");
  };
  const reset = async (r: AccessRuleRow) => {
    const ok = await confirmDialog({ title: `Reset “${r.label}”?`, body: r.subjectKind === "user" ? "They go back to the rule of their role." : `Back to the default: ${LABEL[r.defaultLevel]}.`, confirmLabel: "Reset" });
    if (!ok) return;
    start(async () => {
      const res = await resetLeadAccessAction(r.subjectKind, r.subjectId);
      if (res.ok) { toast(res.message ?? "Reset.", { tone: "success" }); router.refresh(); }
      else toast.error(res.error);
    });
  };
  const canEdit = (r: AccessRuleRow) => isOwner || !(r.subjectKind === "role" && r.subjectId === "admin") && !(r.subjectKind === "user" && members.find((m) => m.userId === r.subjectId)?.role === "admin");
  const Row = ({ r }: { r: AccessRuleRow }) => (
    <li className="flex flex-wrap items-center gap-3 border-t border-border py-3 first:border-t-0">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2 text-[14px] font-semibold">
          {r.label}
          <Pill tone={r.level === "all" ? "brand" : r.level === "none" ? "danger" : "neutral"} small>{LABEL[r.level]}</Pill>
          {!r.saved && r.subjectKind !== "user" && <span className="text-[12px] font-normal text-muted">default</span>}
        </div>
        <div className="text-[12px] text-text2">{r.desc}{r.subjectKind !== "user" ? ` · ${r.people} ${r.people === 1 ? "person" : "people"}` : ""}</div>
        {summary(r) && <div className="mt-0.5 text-[12px] text-text2">{summary(r)}</div>}
      </div>
      {canEdit(r) ? (
        <div className="flex gap-1.5">
          {r.saved && <button type="button" onClick={() => void reset(r)} className={`${btn.ghost} h-8 px-2.5 text-[13px]`}>Reset</button>}
          <button type="button" onClick={() => setEditing(r)} className={`${btn.secondary} h-8 px-3 text-[13px]`}>Edit</button>
        </div>
      ) : (
        <span className="text-[12px] text-muted" title="Only an owner can change what admins see">Owner only</span>
      )}
    </li>
  );
  const noRule = members.filter((m) => m.role !== "owner" && m.userId !== meId && !personRows.some((p) => p.subjectId === m.userId) && (isOwner || m.role !== "admin"));

  return (
    <>
      <Section title="Defaults by role" desc="What each role sees unless a person has their own rule. Custom roles are listed too (Settings → Roles).">
        <ul>{roleRows.map((r) => <Row key={r.subjectKind + r.subjectId} r={r} />)}</ul>
      </Section>

      <Section
        title="People with their own rule"
        desc="A person's own rule beats the rule of their role — e.g. one team leader who should also see the Remote team."
        right={noRule.length > 0 && <button type="button" onClick={() => setAdding(true)} className={`${btn.secondary} h-8 gap-1.5 px-3 text-[13px]`}><Icon name="plus" size={14} />Add person</button>}
      >
        {personRows.length === 0 ? <p className="py-2 text-[13px] text-text2">Nobody yet — everyone follows their role.</p> : <ul>{personRows.map((r) => <Row key={r.subjectId} r={r} />)}</ul>}
      </Section>

      <Section title="Preview as…" desc="Check exactly what someone sees before you change anything.">
        <label className="flex flex-col gap-1 text-[13px] font-semibold">
          <span className="sr-only">Person</span>
          <select value={preview} onChange={(e) => setPreview(e.target.value)} className={`${fieldBase} h-10 max-w-[420px] text-sm font-normal`}>
            <option value="">Choose a person…</option>
            {members.map((m) => <option key={m.userId} value={m.userId}>{m.name} — {m.roleLabel}{m.teams.length ? ` · ${m.teams[0]}` : ""}</option>)}
          </select>
        </label>
        {preview && <PreviewBox key={preview} userId={preview} />}
      </Section>

      <Section title="Everyone at a glance" desc="The access each person has right now and where it comes from.">
        <div className="-mx-[22px] overflow-x-auto">
          <table className="w-full border-collapse text-[13px]">
            <thead>
              <tr className="text-left text-[12px] text-text2">
                <th className="border-b border-border px-[22px] py-2 font-semibold">Person</th>
                <th className="border-b border-border px-2 py-2 font-semibold">Team · office</th>
                <th className="border-b border-border px-2 py-2 font-semibold">Sees</th>
                <th className="border-b border-border px-2 py-2 font-semibold">From</th>
                <th className="border-b border-border px-2 py-2 font-semibold">Extras</th>
              </tr>
            </thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.userId}>
                  <td className="border-b border-border px-[22px] py-2">
                    <span className="flex items-center gap-2"><Avatar name={m.name} image={m.image} size={26} /><span className="min-w-0"><span className="block font-semibold">{m.name}</span><span className="block text-[12px] text-text2">{m.roleLabel}</span></span></span>
                  </td>
                  <td className="border-b border-border px-2 py-2 text-text2">{[m.teams.join(", "), m.location].filter(Boolean).join(" · ") || "—"}</td>
                  <td className="border-b border-border px-2 py-2"><span className="font-semibold">{m.levelLabel}</span>{m.people != null && m.level !== "own" && m.level !== "none" ? <span className="text-text2"> · {m.people} people</span> : null}</td>
                  <td className="border-b border-border px-2 py-2 text-text2">{FROM[m.from] ?? m.from}</td>
                  <td className="border-b border-border px-2 py-2 text-[12px] text-text2">{[m.unassigned && m.level !== "own" ? "unassigned" : "", m.masked && m.level !== "none" ? "contact hidden" : "", m.canExport ? "export" : "", m.websites ? `${m.websites} website${m.websites === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ") || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      {adding && (
        <Modal title="Give someone their own rule" onClose={() => setAdding(false)}>
          <AddPerson
            people={noRule}
            onPick={(m) => {
              setAdding(false);
              setEditing({ subjectKind: "user", subjectId: m.userId, label: m.name, desc: m.roleLabel, defaultLevel: m.level, people: 1, saved: false, level: m.level, teamIds: [], locationIds: [], userIds: [], sourceIds: [], seeUnassigned: null, maskContact: m.masked, canExport: null });
            }}
          />
        </Modal>
      )}
      {editing && <RuleEditor rule={editing} members={members} teams={teams} locations={locations} sources={sources} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); router.refresh(); }} />}
    </>
  );
}

function AddPerson({ people, onPick }: { people: MemberRow[]; onPick: (m: MemberRow) => void }) {
  const [q, setQ] = useState("");
  const list = people.filter((p) => `${p.name} ${p.email} ${p.teams.join(" ")}`.toLowerCase().includes(q.toLowerCase())).slice(0, 50);
  return (
    <div className="flex flex-col gap-2">
      <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search people" className={`${field} h-10 text-sm`} />
      <ul className="max-h-[50vh] overflow-y-auto">
        {list.map((p) => (
          <li key={p.userId}>
            <button type="button" onClick={() => onPick(p)} className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left hover:bg-hover">
              <Avatar name={p.name} image={p.image} size={28} />
              <span className="min-w-0 flex-1"><span className="block text-[14px] font-semibold">{p.name}</span><span className="block truncate text-[12px] text-text2">{p.roleLabel}{p.teams.length ? ` · ${p.teams.join(", ")}` : ""}{p.location ? ` · ${p.location}` : ""}</span></span>
              <span className="text-[12px] text-text2">{p.levelLabel}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Checks({ title, hint, opts, value, onChange }: { title: string; hint: string; opts: Opt[]; value: string[]; onChange: (v: string[]) => void }) {
  if (!opts.length) return null;
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="text-[13px] font-semibold">{title}</legend>
      <span className="text-[12px] text-text2">{hint}</span>
      <div className="mt-1 flex max-h-[160px] flex-wrap gap-1.5 overflow-y-auto">
        {opts.map((o) => {
          const on = value.includes(o.id);
          return (
            <button key={o.id} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== o.id) : [...value, o.id])}
              className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold ${on ? "bg-tint text-brand-text shadow-[inset_0_0_0_1px_var(--c-brand)]" : "text-text2 shadow-[inset_0_0_0_1px_var(--c-border2)] hover:bg-hover"}`}>
              {on && <Icon name="check" size={13} strokeWidth={3} />}{o.name}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function RuleEditor({ rule, members, teams, locations, sources, onClose, onSaved }: { rule: AccessRuleRow; members: MemberRow[]; teams: Opt[]; locations: Opt[]; sources: Opt[]; onClose: () => void; onSaved: () => void }) {
  const [level, setLevel] = useState<Level>(rule.level);
  const [teamIds, setTeamIds] = useState(rule.teamIds);
  const [locationIds, setLocationIds] = useState(rule.locationIds);
  const [userIds, setUserIds] = useState(rule.userIds);
  const [sourceIds, setSourceIds] = useState(rule.sourceIds);
  const [unassigned, setUnassigned] = useState<boolean | null>(rule.seeUnassigned);
  const [mask, setMask] = useState(rule.maskContact);
  const [exp, setExp] = useState<boolean | null>(rule.canExport);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [previewFor, setPreviewFor] = useState(rule.subjectKind === "user" ? rule.subjectId : "");
  const draft = { level, teamIds, locationIds, userIds, sourceIds, seeUnassigned: unassigned, maskContact: mask, canExport: exp };
  const wide = level !== "own" && level !== "none";
  const exportDefault = rule.subjectKind === "role" && rule.subjectId === "admin";
  const candidates = rule.subjectKind === "user" ? [] : members.filter((m) => (rule.subjectKind === "role" ? m.role === rule.subjectId && !m.customRoleId : m.customRoleId === rule.subjectId));
  return (
    <Modal title={`Lead access · ${rule.label}`} onClose={onClose} wide>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          start(async () => {
            const r = await saveLeadAccessAction({ subjectKind: rule.subjectKind, subjectId: rule.subjectId, ...draft });
            if (r.ok) { toast(r.message ?? "Saved.", { tone: "success" }); onSaved(); }
            else setError(r.error);
          });
        }}
      >
        <fieldset className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          <legend className="mb-1 text-[13px] font-semibold">Sees</legend>
          {LEVELS.map((l) => (
            <label key={l.v} className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 ${level === l.v ? "border-brand bg-tint" : "border-border hover:bg-hover"}`}>
              <input type="radio" name="level" value={l.v} checked={level === l.v} onChange={() => setLevel(l.v)} className="mt-1 accent-[var(--c-brand)]" />
              <span><span className="block text-[14px] font-semibold">{l.label}{l.v === rule.defaultLevel && rule.subjectKind !== "user" ? <span className="ml-1.5 text-[12px] font-normal text-muted">default</span> : null}</span><span className="block text-[12px] text-text2">{l.desc}</span></span>
            </label>
          ))}
        </fieldset>

        {level === "team" && <Checks title="Which teams" hint="Leave empty to use each person's own team(s)." opts={teams} value={teamIds} onChange={setTeamIds} />}
        {level === "location" && <Checks title="Which offices" hint="Leave empty to use each person's own office." opts={locations} value={locationIds} onChange={setLocationIds} />}
        {level === "custom" && (
          <>
            <Checks title="Teams" hint="Leads of everyone in these teams." opts={teams} value={teamIds} onChange={setTeamIds} />
            <Checks title="Offices" hint="Leads of everyone working at these offices." opts={locations} value={locationIds} onChange={setLocationIds} />
            <Checks title="People" hint="Leads of these people. Nothing ticked anywhere = everyone's leads (use websites below to narrow)." opts={members.map((m) => ({ id: m.userId, name: m.name }))} value={userIds} onChange={setUserIds} />
          </>
        )}
        {wide && <Checks title="Websites" hint="Only leads from these websites (their own leads always show). Leave empty for every website." opts={sources} value={sourceIds} onChange={setSourceIds} />}

        {level !== "none" && (
          <div className="rounded-xl border border-border">
            {wide && (
              <div className="flex items-center gap-3 px-3.5 py-2.5">
                <div className="flex-1"><div className="text-[14px] font-medium">See unassigned leads</div><div className="text-[12px] text-text2">Leads nobody has yet. Default: only people who can assign leads.</div></div>
                <select aria-label="See unassigned leads" value={unassigned === null ? "" : unassigned ? "yes" : "no"} onChange={(e) => setUnassigned(e.target.value === "" ? null : e.target.value === "yes")} className={`${fieldBase} h-9 text-[13px]`}>
                  <option value="">Default</option><option value="yes">Yes</option><option value="no">No</option>
                </select>
              </div>
            )}
            <div className="flex items-center gap-3 border-t border-border px-3.5 py-2.5 first:border-t-0">
              <div className="flex-1"><div className="text-[14px] font-medium">Hide phone and email</div><div className="text-[12px] text-text2">Shown as “+1 614 ••• ••87” until the lead is assigned to them. Also in the phone app, exports and API keys.</div></div>
              <Switch checked={mask} onChange={setMask} label="Hide phone and email" />
            </div>
            <div className="flex items-center gap-3 border-t border-border px-3.5 py-2.5">
              <div className="flex-1"><div className="text-[14px] font-medium">Download leads (CSV)</div><div className="text-[12px] text-text2">Only the leads they can see. Every download is in the audit log. Default: {exportDefault ? "yes for admins" : "admins only"}.</div></div>
              <select aria-label="Download leads" value={exp === null ? "" : exp ? "yes" : "no"} onChange={(e) => setExp(e.target.value === "" ? null : e.target.value === "yes")} className={`${fieldBase} h-9 text-[13px]`}>
                <option value="">Default</option><option value="yes">Allowed</option><option value="no">Not allowed</option>
              </select>
            </div>
          </div>
        )}

        <div className="rounded-xl bg-well p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[13px] font-semibold">Preview with these changes</span>
            {rule.subjectKind !== "user" && (
              <select aria-label="Preview person" value={previewFor} onChange={(e) => setPreviewFor(e.target.value)} className={`${fieldBase} h-8 text-[13px]`}>
                <option value="">Choose someone with this role…</option>
                {candidates.map((m) => <option key={m.userId} value={m.userId}>{m.name}</option>)}
              </select>
            )}
          </div>
          {previewFor ? <PreviewBox userId={previewFor} draft={draft} /> : rule.subjectKind !== "user" && <p className="mt-1 text-[12px] text-text2">{candidates.length ? "Pick someone to see what they'd get." : "Nobody has this role yet."}</p>}
        </div>

        {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={`${btn.ghost} h-10 px-4 text-sm`}>Cancel</button>
          <button type="submit" disabled={pending} className={`${btn.primary} h-10 px-4 text-sm`}>{pending ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </Modal>
  );
}

/** Live "what would they see" box (saved rule, or the draft being edited). */
function PreviewBox({ userId, draft }: { userId: string; draft?: Record<string, unknown> }) {
  const [res, setRes] = useState<PreviewResult | null>(null);
  const key = useMemo(() => JSON.stringify(draft ?? null), [draft]);
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      void previewLeadAccessAction(userId, draft ? (JSON.parse(key) as never) : null).then((r) => live && setRes(r)).catch(() => live && setRes({ ok: false, error: "Couldn't load the preview" }));
    }, 250);
    return () => { live = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, key]);
  if (!res) return <p className="mt-2 text-[13px] text-text2">Loading…</p>;
  if (!res.ok) return <p className="mt-2 text-[13px] text-danger">{res.error}</p>;
  return (
    <div className="mt-2">
      <p className="text-[13px]">
        <strong>{res.level}</strong> — sees <strong className="tnum">{res.total}</strong> lead{res.total === 1 ? "" : "s"} (<span className="tnum">{res.open}</span> open)
        {res.people != null && res.level !== "Own leads" && res.level !== "No access" ? <> from {res.people} {res.people === 1 ? "person" : "people"}</> : null}
        {res.websites ? <> · {res.websites} website{res.websites === 1 ? "" : "s"}</> : null}
        {res.unassigned && res.level !== "Own leads" ? " · unassigned too" : ""}{res.masked && res.level !== "No access" ? " · contact hidden" : ""}{res.canExport ? " · can export" : ""}
      </p>
      {res.sample.length > 0 && (
        <ul className="mt-2 divide-y divide-border rounded-lg border border-border bg-surface text-[13px]">
          {res.sample.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-2 px-3 py-1.5">
              <span className="tnum font-semibold">{l.label}</span>
              <span className="min-w-0 flex-1 truncate">{l.name || "Customer"} · {l.site}</span>
              <span className="text-text2">{l.phone ?? ""}</span>
              <span className="text-text2">{l.assignee ?? "Unassigned"}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
