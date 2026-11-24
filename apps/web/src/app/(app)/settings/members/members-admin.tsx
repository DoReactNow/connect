"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { ROLE_LABELS, ROLES, type Role } from "@connect/db/roles";
import { Modal } from "@/components/modal";
import { btn, card, fieldBase } from "@/components/ui";
import {
  bulkMembersAction, changeRoleAction, removeMemberAction, resendInviteAction, resetTwoFactorAction, revokeInviteAction, setActiveAction, signOutMemberAction,
} from "../people-actions";
import { CsvImport } from "./csv-import";
import { InviteForm } from "./invite-form";

type Member = { userId: string; name: string; email: string; role: string; joinedAt: string; lastActiveAt: string | null; deactivated: boolean; twoFactor: boolean; teams: string[] };
type Invite = { id: string; email: string; role: string; status: string; expiresAt: string; inviter: string; team: string | null; url: string };
type Result = { ok: boolean; message?: string; error?: string };

export function ago(iso: string | null) {
  if (!iso) return "—";
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 5) return "Active now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "Yesterday" : `${d} days ago`;
}
const dateIN = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const initials = (n: string) => n.split(/[\s@.]+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
const roleLabel = (r: string) => ROLE_LABELS[r as Role] ?? r;

export function MembersAdmin({ orgName, meId, myRole, teams, members, invites, activeThisMonth }: { orgName: string; meId: string; myRole: string; teams: { id: string; name: string }[]; members: Member[]; invites: Invite[]; activeThisMonth: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [q, setQ] = useState("");
  const [roleF, setRoleF] = useState("");
  const [statusF, setStatusF] = useState("");
  const [teamF, setTeamF] = useState("");
  const [open, setOpen] = useState<Member | null>(null);
  const [modal, setModal] = useState<"invite" | "csv" | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());

  const run = (fn: () => Promise<Result>, confirmText?: string, after?: () => void) => {
    if (confirmText && !window.confirm(confirmText)) return;
    start(async () => {
      const r = await fn();
      setMsg({ ok: r.ok, text: r.ok ? (r.message ?? "Done.") : (r.error ?? "Failed") });
      if (r.ok) {
        after?.();
        router.refresh();
      }
    });
  };

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return members.filter(
      (m) =>
        (!s || m.name.toLowerCase().includes(s) || m.email.toLowerCase().includes(s)) &&
        (!roleF || m.role === roleF) &&
        (!teamF || m.teams.includes(teamF)) &&
        (!statusF || (statusF === "deactivated" ? m.deactivated : statusF === "inactive" ? !m.deactivated && (!m.lastActiveAt || Date.now() - new Date(m.lastActiveAt).getTime() > 7 * 864e5) : !m.deactivated)),
    );
  }, [members, q, roleF, statusF, teamF]);

  const activeMonth = activeThisMonth; // calendar month, same count as Plan & billing
  const canTouch = (m: Member) => m.userId !== meId && (m.role !== "owner" || myRole === "owner");
  const assignable = ROLES.filter((r) => r !== "owner" || myRole === "owner");
  const pickable = list.filter((m) => canTouch(m));
  const chosen = members.filter((m) => picked.has(m.userId));
  const allPicked = pickable.length > 0 && pickable.every((m) => picked.has(m.userId));
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const bulk = (op: Parameters<typeof bulkMembersAction>[1], confirmText?: string) =>
    run(() => bulkMembersAction([...picked], op), confirmText, () => setPicked(new Set()));
  const th = "px-4 py-2 text-left text-[12px] font-semibold text-muted whitespace-nowrap";
  const td = "px-4 py-2.5 border-t border-border align-middle";
  const select = `${fieldBase} h-9 text-[13px]`;

  const exportCsv = () => {
    const rows = [["Name", "Email", "Role", "Teams", "Status", "Last active", "Joined", "Two-step sign-in"], ...members.map((m) => [m.name, m.email, roleLabel(m.role), m.teams.join("; "), m.deactivated ? "Deactivated" : "Active", m.lastActiveAt ?? "", m.joinedAt, m.twoFactor ? "On" : "Off"])];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "members.csv";
    a.click();
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] leading-7 font-bold">Members</h1>
          <p className="text-[13px] text-text2">Manage who’s in {orgName}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={exportCsv} className={`${btn.secondary} h-9 px-3 text-[13px]`}>Export CSV</button>
          <button type="button" onClick={() => setModal("csv")} className={`${btn.secondary} h-9 px-3 text-[13px]`}>Import CSV</button>
          <button type="button" onClick={() => setModal("invite")} className={`${btn.primary} h-9 px-3 text-[13px]`}>Invite people</button>
        </div>
      </div>

      {msg && <p role="status" className={`text-[13px] ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</p>}

      <section className={`${card} overflow-hidden`}>
        <div className="flex flex-wrap items-center gap-2 p-3">
          <input aria-label="Search members" placeholder="Search members" value={q} onChange={(e) => setQ(e.target.value)} className={`${fieldBase} h-9 w-[220px] max-w-full text-[13px]`} />
          <select aria-label="Role" value={roleF} onChange={(e) => setRoleF(e.target.value)} className={select}>
            <option value="">Any role</option>
            {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
          </select>
          {teams.length > 0 && (
            <select aria-label="Team" value={teamF} onChange={(e) => setTeamF(e.target.value)} className={select}>
              <option value="">Any team</option>
              {teams.map((t) => <option key={t.id} value={t.name}>{t.name}</option>)}
            </select>
          )}
          <select aria-label="Status" value={statusF} onChange={(e) => setStatusF(e.target.value)} className={select}>
            <option value="">Any status</option>
            <option value="active">Active</option>
            <option value="inactive">Not seen for 7+ days</option>
            <option value="deactivated">Deactivated</option>
          </select>
          <span className="ml-auto text-[13px] text-text2" title="Signed in or posted a message this calendar month — the same count Plan & billing uses">{members.length} members · {activeMonth} active this month</span>
        </div>
        {chosen.length > 0 && (
          // Design: Members board → bulk bar ("1 selected · Change role · … · Deactivate")
          <div role="toolbar" aria-label="Bulk actions" className="mx-3 mb-3 flex flex-wrap items-center gap-2 rounded-[10px] bg-tint px-3 py-2 text-[13px] font-semibold text-brand-text">
            {chosen.length} selected
            <span className="flex-1" />
            <select aria-label="Change role for selected" value="" disabled={pending} onChange={(e) => e.target.value && bulk({ kind: "role", role: e.target.value }, `Change ${chosen.length} ${chosen.length === 1 ? "person" : "people"} to ${roleLabel(e.target.value)}?`)} className={`${select} h-8 font-normal text-text`}>
              <option value="">Change role…</option>
              {assignable.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
            </select>
            {teams.length > 0 && (
              <select aria-label="Add selected to team" value="" disabled={pending} onChange={(e) => e.target.value && bulk({ kind: "team", teamId: e.target.value })} className={`${select} h-8 font-normal text-text`}>
                <option value="">Add to team…</option>
                {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            )}
            {chosen.some((m) => m.deactivated) && (
              <button type="button" disabled={pending} onClick={() => bulk({ kind: "reactivate" })} className={`${btn.secondary} h-8 px-3 text-[12px]`}>Reactivate</button>
            )}
            {chosen.some((m) => !m.deactivated) && (
              <button type="button" disabled={pending} onClick={() => bulk({ kind: "deactivate" }, `Deactivate ${chosen.filter((m) => !m.deactivated).length} ${chosen.length === 1 ? "person" : "people"}? They won’t be able to open ${orgName}. Their messages and tasks stay, and you can reactivate them later.`)} className={`${btn.secondary} h-8 px-3 text-[12px] text-danger`}>Deactivate</button>
            )}
            <button type="button" onClick={() => setPicked(new Set())} className={`${btn.ghost} h-8 px-2 text-[12px]`}>Clear</button>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-[14px]">
            <thead>
              <tr><th className={`${th} w-8 pr-0`}><input type="checkbox" aria-label="Select everyone shown" checked={allPicked} disabled={!pickable.length} onChange={() => setPicked(allPicked ? new Set() : new Set(pickable.map((m) => m.userId)))} className="h-4 w-4 accent-brand" /></th><th className={th}>Name</th><th className={th}>Role</th><th className={`${th} hidden md:table-cell`}>Team</th><th className={th}>Last active</th><th className={th}>Status</th><th className={th}><span className="sr-only">Actions</span></th></tr>
            </thead>
            <tbody>
              {list.map((m) => (
                <tr key={m.userId} className={`${m.deactivated ? "opacity-70" : ""} ${picked.has(m.userId) ? "bg-tint/50" : ""}`}>
                  <td className={`${td} w-8 pr-0`}>
                    {canTouch(m) && <input type="checkbox" aria-label={`Select ${m.name}`} checked={picked.has(m.userId)} onChange={() => toggle(m.userId)} className="h-4 w-4 accent-brand" />}
                  </td>
                  <td className={td}>
                    <button type="button" onClick={() => setOpen(m)} className="flex items-center gap-2.5 text-left">
                      <span aria-hidden className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-tint text-[12px] font-bold text-brand-text">{initials(m.name)}</span>
                      <span className="min-w-0">
                        <span className="block font-semibold hover:underline">{m.name}{m.userId === meId ? " (you)" : ""}</span>
                        <span className="block truncate text-[12px] text-text2">{m.email}</span>
                      </span>
                    </button>
                  </td>
                  <td className={td}>
                    {canTouch(m) && !m.deactivated ? (
                      <select aria-label={`Role for ${m.name}`} value={m.role} disabled={pending} onChange={(e) => run(() => changeRoleAction(m.userId, e.target.value))} className={select}>
                        {assignable.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                      </select>
                    ) : (
                      roleLabel(m.role)
                    )}
                  </td>
                  <td className={`${td} hidden text-text2 md:table-cell`}>{m.teams.join(", ") || "—"}</td>
                  <td className={`${td} whitespace-nowrap text-text2`}>{ago(m.lastActiveAt)}</td>
                  <td className={td}>
                    <span className={`inline-flex rounded-full px-2 py-0.5 text-[12px] font-semibold ${m.deactivated ? "bg-danger-tint text-danger" : "bg-success-tint text-success"}`}>{m.deactivated ? "Deactivated" : "Active"}</span>
                  </td>
                  <td className={`${td} text-right`}>
                    <button type="button" onClick={() => setOpen(m)} className={`${btn.ghost} h-8 px-2 text-[13px]`}>Details</button>
                  </td>
                </tr>
              ))}
              {list.length === 0 && <tr><td className={`${td} text-muted`} colSpan={7}>No one matches these filters.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className={`${card} overflow-hidden`}>
        <h2 className="px-4 pt-4 pb-2 text-[18px] font-bold">Pending invites ({invites.length})</h2>
        {invites.length === 0 ? (
          <p className="px-4 pb-4 text-[13px] text-text2">No pending invites. Invite people by email or import a CSV.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[14px]">
              <thead><tr><th className={th}>Email</th><th className={th}>Role</th><th className={th}>Expires</th><th className={th}><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {invites.map((i) => (
                  <tr key={i.id}>
                    <td className={td}>
                      <div className="font-semibold">{i.email}</div>
                      <div className="text-[12px] text-text2">Invited by {i.inviter || "—"}{i.team ? ` · team ${i.team}` : ""}</div>
                    </td>
                    <td className={td}>{roleLabel(i.role)}</td>
                    <td className={`${td} whitespace-nowrap`}>
                      {i.status === "expired" ? <span className="text-danger">Expired</span> : <span className="text-text2">{dateIN(i.expiresAt)}</span>}
                    </td>
                    <td className={`${td} whitespace-nowrap text-right`}>
                      <button type="button" className={`${btn.ghost} h-8 px-2 text-[13px]`} onClick={() => { void navigator.clipboard?.writeText(i.url); setMsg({ ok: true, text: `Invite link for ${i.email} copied.` }); }}>Copy link</button>
                      <button type="button" disabled={pending} className={`${btn.ghost} h-8 px-2 text-[13px]`} onClick={() => run(() => resendInviteAction(i.id))}>Resend</button>
                      <button type="button" disabled={pending} className={`${btn.ghost} h-8 px-2 text-[13px] text-danger`} onClick={() => run(() => revokeInviteAction(i.id), `Cancel the invite for ${i.email}? The link will stop working.`)}>Revoke</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {open && (
        <Modal title="Member details" onClose={() => setOpen(null)}>
          <div className="flex items-center gap-3">
            <span aria-hidden className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-tint text-[14px] font-bold text-brand-text">{initials(open.name)}</span>
            <div className="min-w-0">
              <div className="font-bold">{open.name}</div>
              <div className="truncate text-[13px] text-text2">{open.email}</div>
            </div>
          </div>
          <dl className="mt-4 grid grid-cols-[130px_1fr] gap-y-2 text-[13px]">
            <dt className="text-text2">Role</dt><dd>{roleLabel(open.role)}</dd>
            <dt className="text-text2">Teams</dt><dd>{open.teams.join(", ") || "—"}</dd>
            <dt className="text-text2">Joined</dt><dd>{dateIN(open.joinedAt)}</dd>
            <dt className="text-text2">Last active</dt><dd>{ago(open.lastActiveAt)}</dd>
            <dt className="text-text2">Two-step sign-in</dt><dd>{open.twoFactor ? "On" : "Off"}</dd>
            <dt className="text-text2">Status</dt><dd>{open.deactivated ? "Deactivated" : "Active"}</dd>
          </dl>
          {canTouch(open) ? (
            <div className="mt-5 flex flex-col gap-2 border-t border-border pt-4">
              <div className="text-[12px] font-semibold text-muted">Security</div>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={pending || !open.twoFactor} className={`${btn.secondary} h-9 px-3 text-[13px]`} onClick={() => run(() => resetTwoFactorAction(open.userId), `Remove ${open.name}’s two-step sign-in? Use this when they’ve lost their phone.`, () => setOpen(null))}>Reset 2FA</button>
                <button type="button" disabled={pending} className={`${btn.secondary} h-9 px-3 text-[13px]`} onClick={() => run(() => signOutMemberAction(open.userId), `Sign ${open.name} out of all devices?`, () => setOpen(null))}>Sign out of all devices</button>
              </div>
              <div className="mt-2 text-[12px] font-semibold text-muted">Access</div>
              <div className="flex flex-wrap gap-2">
                {open.deactivated ? (
                  <button type="button" disabled={pending} className={`${btn.primary} h-9 px-3 text-[13px]`} onClick={() => run(() => setActiveAction(open.userId, true), undefined, () => setOpen(null))}>Reactivate</button>
                ) : (
                  <button type="button" disabled={pending} className={`${btn.secondary} h-9 px-3 text-[13px] text-danger`} onClick={() => run(() => setActiveAction(open.userId, false), `Deactivate ${open.name}? They won’t be able to open ${orgName}. Their messages and tasks stay, and you can reactivate them later.`, () => setOpen(null))}>Deactivate</button>
                )}
                <button type="button" disabled={pending} className={`${btn.ghost} h-9 px-3 text-[13px] text-danger`} onClick={() => run(() => removeMemberAction(open.userId), `Remove ${open.name} from ${orgName}? They leave every channel and team. Their past messages and tasks stay. To come back they need a new invite.`, () => setOpen(null))}>Remove from organisation</button>
              </div>
            </div>
          ) : (
            <p className="mt-4 text-[13px] text-text2">{open.userId === meId ? "This is you — another admin can change your role or access." : "Only an owner can change another owner."}</p>
          )}
        </Modal>
      )}

      {modal === "invite" && (
        <Modal title="Invite people" onClose={() => setModal(null)}>
          <InviteForm roles={assignable} teams={teams} onDone={(text) => { setMsg({ ok: true, text }); setModal(null); router.refresh(); }} />
        </Modal>
      )}
      {modal === "csv" && (
        <Modal title="Import people from a CSV" onClose={() => setModal(null)} wide>
          <CsvImport onDone={(text) => { setMsg({ ok: true, text }); setModal(null); router.refresh(); }} />
        </Modal>
      )}
    </div>
  );
}
