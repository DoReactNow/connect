"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { ROLE_LABELS, ROLES, type Role } from "@connect/db/roles";
import { csvRow } from "@connect/shared/csv";
import { Icon } from "@/components/icons";
import { Modal } from "@/components/modal";
import { Avatar, Eyebrow, PageHead, Pill, type Tone } from "@/components/settings-ui";
import { btn, card, fieldBase } from "@/components/ui";
import { assignRoleAction } from "../admin-actions";
import {
  bulkMembersAction, changeRoleAction, deleteUserAction, erasePersonalDataAction, resendInviteAction, resetTwoFactorAction, revokeInviteAction, setActiveAction, signOutMemberAction,
  type InviteLinkState,
} from "../people-actions";
import { CsvImport } from "./csv-import";
import { InviteLinkPanel } from "./invite-link";
import { InviteForm } from "./invite-form";
import { useTimePrefs } from "@/components/time-prefs";
import { fmtDateTime, type Clock } from "@/lib/time-format";
import { confirmDialog } from "@/components/dialog";
import { tNow, useT } from "@/lib/i18n/client";

type Member = {
  userId: string; name: string; image: string | null; email: string; role: string; joinedAt: string; lastActiveAt: string | null; deactivated: boolean; platformOwner?: boolean; twoFactor: boolean; teams: string[];
  title: string | null; billed: boolean; channels: number; openTasks: number; devices: string[];
  customRoleId: string | null; external: boolean; // R2-5 custom role, R2-6 client
  /** "Delete my account": requested by them, or already done */
  deletion: "requested" | "erased" | null;
};
type Invite = { id: string; email: string; role: string; external?: boolean; status: string; expiresAt: string; inviter: string; team: string | null; url: string };
type CustomRole = { id: string; name: string; baseRole: string };
type Result = { ok: boolean; message?: string; error?: string };

export function ago(iso: string | null) {
  if (!iso) return "—";
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 5) return tNow("admin.members.activeNow");
  if (m < 60) return tNow("admin.members.minAgo", { count: m });
  const h = Math.round(m / 60);
  if (h < 24) return tNow("admin.members.hAgo", { count: h });
  const d = Math.round(h / 24);
  return d === 1 ? tNow("common.yesterday") : tNow("admin.members.daysAgo", { count: d });
}
const daysSince = (iso: string | null) => (iso ? Math.floor((Date.now() - new Date(iso).getTime()) / 864e5) : null);
const dateIN = (iso: string, tz: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: tz });
const dateTimeIN = (iso: string, clock: Clock, tz: string) => fmtDateTime(iso, clock, { day: "numeric", month: "short" }, tz);
const roleLabel = (r: string) => ROLE_LABELS[r as Role] ?? r;
const ROLE_TONE: Record<string, Tone> = { owner: "brand", admin: "brand", manager: "info", member: "neutral", guest: "warning" };
const INACTIVE_DAYS = 7;
const status = (m: Member): { key: "active" | "inactive" | "deactivated"; label: string; tone: Tone } => {
  if (m.deactivated) return { key: "deactivated", label: tNow("admin.members.deactivated"), tone: "danger" };
  const d = daysSince(m.lastActiveAt);
  if (d === null || d >= INACTIVE_DAYS) return { key: "inactive", label: tNow("admin.members.inactive"), tone: "neutral" };
  return { key: "active", label: tNow("admin.members.active"), tone: "success" };
};

/** A chip that opens a small menu of choices (board: filter chips "Role ▾", "Status ▾"; bulk bar buttons). */
function MenuChip({ label, value, options, onPick, variant = "chip", disabled }: { label: string; value?: string; options: [string, string][]; onPick: (v: string) => void; variant?: "chip" | "button"; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);
  const active = variant === "chip" && Boolean(value);
  const shown = value ? options.find((o) => o[0] === value)?.[1] : undefined;
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={variant === "button"
          ? `${btn.secondary} h-7 gap-1 px-2.5 text-[12px]`
          : `inline-flex h-[34px] items-center gap-1 rounded-full pr-2.5 pl-3 text-[13px] font-semibold ${active ? "bg-tint text-brand-text" : "text-text shadow-[inset_0_0_0_1px_var(--c-border)] hover:bg-hover"}`}
      >
        {shown ? `${label}: ${shown}` : label}
        <Icon name="down" size={14} strokeWidth={2} />
      </button>
      {open && (
        <div role="menu" className="absolute top-full left-0 z-20 mt-1 min-w-[180px] rounded-xl border border-border bg-raised p-1 shadow-overlay">
          {options.map(([v, l]) => (
            <button key={v || "any"} type="button" role="menuitemradio" aria-checked={value === v} onClick={() => { setOpen(false); onPick(v); }} className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] hover:bg-hover ${value === v ? "font-semibold text-brand-text" : ""}`}>
              <span className="flex-1">{l}</span>{value === v && <Icon name="check" size={14} strokeWidth={2} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function MembersAdmin({ orgName, tz, meId, myRole, teams, members, invites, activeThisMonth, inviteLink, customRoles = [] }: { orgName: string; tz: string; meId: string; myRole: string; teams: { id: string; name: string }[]; members: Member[]; invites: Invite[]; activeThisMonth: number; inviteLink: InviteLinkState; customRoles?: CustomRole[] }) {
  const tr = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [q, setQ] = useState("");
  const [roleF, setRoleF] = useState("");
  const [statusF, setStatusF] = useState("");
  const [teamF, setTeamF] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [modal, setModal] = useState<"invite" | "csv" | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const open = members.find((m) => m.userId === openId) ?? null;

  const run = async (fn: () => Promise<Result>, confirmText?: string, after?: () => void) => {
    if (confirmText && !(await confirmDialog({ title: confirmText, confirmLabel: tr("admin.members.continue"), danger: true }))) return;
    start(async () => {
      const r = await fn();
      setMsg({ ok: r.ok, text: r.ok ? (r.message ?? tr("admin.members.done")) : (r.error ?? tr("admin.members.failed")) });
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
        (!statusF || (statusF === "deactivated" ? m.deactivated : statusF === "inactive" ? !m.deactivated && status(m).key === "inactive" : !m.deactivated && status(m).key === "active")),
    );
  }, [members, q, roleF, statusF, teamF]);

  // Connect's platform owner can't be changed or removed by anyone (R3-6)
  const canTouch = (m: Member) => m.userId !== meId && !m.platformOwner && (m.role !== "owner" || myRole === "owner");
  const assignable = ROLES.filter((r) => r !== "owner" || myRole === "owner");
  const pickable = list.filter((m) => canTouch(m));
  const chosen = members.filter((m) => picked.has(m.userId));
  const allPicked = pickable.length > 0 && pickable.every((m) => picked.has(m.userId));
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const bulk = (op: Parameters<typeof bulkMembersAction>[1], confirmText?: string) =>
    run(() => bulkMembersAction([...picked], op), confirmText, () => setPicked(new Set()));
  const th = "px-3 py-2 text-left text-[12px] font-semibold text-muted whitespace-nowrap";
  const td = "px-3 py-2.5 border-t border-border align-middle";

  const exportCsv = () => {
    const h = (k: "name" | "email" | "role" | "teams" | "status" | "lastActive" | "joined" | "twoStep" | "billed") => tr(`admin.members.csvHead.${k}`);
    const rows = [[h("name"), h("email"), h("role"), h("teams"), h("status"), h("lastActive"), h("joined"), h("twoStep"), h("billed")], ...members.map((m) => [m.name, m.email, roleLabel(m.role), m.teams.join("; "), status(m).label, m.lastActiveAt ?? "", m.joinedAt, m.twoFactor ? tr("common.on") : tr("common.off"), m.billed ? tr("common.yes") : tr("common.no")])];
    const csv = rows.map(csvRow).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "members.csv";
    a.click();
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHead
        title={tr("admin.members.title")}
        subtitle={tr("admin.members.subtitle", { org: orgName })}
        actions={<>
          <button type="button" onClick={exportCsv} className={`${btn.secondary} h-9 px-3 text-[13px]`}><Icon name="download" size={15} />{tr("admin.members.exportCsv")}</button>
          <button type="button" onClick={() => setModal("csv")} className={`${btn.secondary} h-9 px-3 text-[13px]`}><Icon name="upload" size={15} />{tr("admin.members.importCsv")}</button>
          <button type="button" onClick={() => setModal("invite")} className={`${btn.primary} h-9 px-3 text-[13px]`}><Icon name="userplus" size={15} />{tr("admin.members.invitePeople")}</button>
        </>}
      />

      {msg && <p role="status" className={`text-[13px] ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</p>}

      <section className={`${card} rounded-2xl p-[18px]`}>
        <div className="mb-3.5 flex flex-wrap items-center gap-2">
          <div className="relative flex w-[280px] max-w-full items-center">
            <Icon name="search" size={15} className="absolute left-2.5 text-muted" />
            <label htmlFor="member-search" className="sr-only">{tr("admin.members.searchLabel")}</label>
            <input id="member-search" placeholder={tr("admin.members.searchPlaceholder")} value={q} onChange={(e) => setQ(e.target.value)} className={`${fieldBase} h-9 w-full pl-8 text-[13px]`} />
          </div>
          <MenuChip label={tr("admin.members.role")} value={roleF} options={[["", tr("admin.members.anyRole")], ...ROLES.map((r) => [r, ROLE_LABELS[r]] as [string, string])]} onPick={setRoleF} />
          {teams.length > 0 && <MenuChip label={tr("admin.members.team")} value={teamF} options={[["", tr("admin.members.anyTeam")], ...teams.map((t) => [t.name, t.name] as [string, string])]} onPick={setTeamF} />}
          <MenuChip label={tr("admin.members.status")} value={statusF} options={[["", tr("admin.members.anyStatus")], ["active", tr("admin.members.active")], ["inactive", tr("admin.members.inactiveDays", { count: INACTIVE_DAYS })], ["deactivated", tr("admin.members.deactivated")]]} onPick={setStatusF} />
          <span className="flex-1" />
          <span className="tnum text-[13px] text-text2" title={tr("admin.members.countTitle")}>{tr("admin.members.count", { members: members.length, active: activeThisMonth })}</span>
        </div>
        {chosen.length > 0 && (
          // Design: Members board → bulk bar ("1 selected · Change role · … · Deactivate")
          <div role="toolbar" aria-label={tr("admin.members.bulk")} className="mb-2.5 flex flex-wrap items-center gap-2 rounded-[10px] bg-tint px-3 py-2 text-[13px] font-semibold text-brand-text">
            {tr("admin.members.selected", { count: chosen.length })}
            <span className="flex-1" />
            <MenuChip variant="button" label={tr("admin.members.changeRole")} disabled={pending} options={assignable.map((r) => [r, ROLE_LABELS[r]] as [string, string])} onPick={(r) => bulk({ kind: "role", role: r }, tr("admin.members.changeRoleConfirm", { count: chosen.length, role: roleLabel(r) }))} />
            {teams.length > 0 && <MenuChip variant="button" label={tr("admin.members.addToTeam")} disabled={pending} options={teams.map((t) => [t.id, t.name] as [string, string])} onPick={(id) => bulk({ kind: "team", teamId: id })} />}
            {chosen.some((m) => m.deactivated) && <button type="button" disabled={pending} onClick={() => bulk({ kind: "reactivate" })} className={`${btn.secondary} h-7 px-2.5 text-[12px]`}>{tr("admin.members.reactivate")}</button>}
            {chosen.some((m) => !m.deactivated) && (
              <button type="button" disabled={pending} onClick={() => bulk({ kind: "deactivate" }, tr("admin.members.deactivateBulk", { count: chosen.length, n: chosen.filter((m) => !m.deactivated).length, org: orgName }))} className={`${btn.secondary} h-7 px-2.5 text-[12px] text-danger`}>{tr("admin.members.deactivate")}</button>
            )}
            <button type="button" onClick={() => setPicked(new Set())} className={`${btn.ghost} h-7 px-2 text-[12px]`}>{tr("admin.members.clear")}</button>
          </div>
        )}
        <div className="-mx-[18px] overflow-x-auto">
          <table className="w-full text-[14px]">
            <thead>
              <tr>
                <th className={`${th} w-8 pr-0 pl-[18px]`}><input type="checkbox" aria-label={tr("admin.members.selectAll")} checked={allPicked} disabled={!pickable.length} onChange={() => setPicked(allPicked ? new Set() : new Set(pickable.map((m) => m.userId)))} className="h-4 w-4 accent-[var(--c-brand)]" /></th>
                <th className={th}>{tr("admin.members.name")}</th><th className={`${th} hidden lg:table-cell`}>{tr("admin.members.email")}</th><th className={th}>{tr("admin.members.role")}</th><th className={`${th} hidden md:table-cell`}>{tr("admin.members.team")}</th><th className={th}>{tr("admin.members.lastActive")}</th><th className={th}>{tr("admin.members.status")}</th><th className={th}><span className="sr-only">{tr("admin.members.actions")}</span></th>
              </tr>
            </thead>
            <tbody>
              {list.map((m) => {
                const st = status(m);
                return (
                  <tr key={m.userId} className={`${m.deactivated ? "opacity-70" : ""} ${picked.has(m.userId) ? "bg-tint/50" : ""}`}>
                    <td className={`${td} w-8 pr-0 pl-[18px]`}>
                      {canTouch(m) && <input type="checkbox" aria-label={tr("admin.members.select", { name: m.name })} checked={picked.has(m.userId)} onChange={() => toggle(m.userId)} className="h-4 w-4 accent-[var(--c-brand)]" />}
                    </td>
                    <td className={td}>
                      <button type="button" onClick={() => setOpenId(m.userId)} className="flex items-center gap-2.5 text-left">
                        <Avatar name={m.name} image={m.image} size={28} />
                        <span className="min-w-0">
                          <span className="block font-semibold hover:underline">{m.name}{m.userId === meId ? tr("admin.members.you") : ""}{m.platformOwner ? <span className="ml-1.5 rounded-full bg-tint px-1.5 py-0.5 text-[11px] font-bold text-brand-text">{tr("admin.members.platformOwner")}</span> : null}</span>
                          <span className="block truncate text-[12px] text-text2 lg:hidden">{m.email}</span>
                        </span>
                      </button>
                    </td>
                    <td className={`${td} hidden text-text2 lg:table-cell`}>{m.email}</td>
                    <td className={td}>
                      <span className="inline-flex flex-wrap gap-1">
                        <Pill tone={ROLE_TONE[m.role] ?? "neutral"}>{customRoles.find((c) => c.id === m.customRoleId)?.name ?? roleLabel(m.role)}</Pill>
                        {m.external && <Pill tone="warning">{tr("admin.members.external")}</Pill>}
                      </span>
                    </td>
                    <td className={`${td} hidden text-text2 md:table-cell`}>{m.teams.join(", ") || "—"}</td>
                    <td className={`${td} tnum whitespace-nowrap text-text2`}>{ago(m.lastActiveAt)}</td>
                    <td className={td}><Pill tone={st.tone}>{st.label}</Pill></td>
                    <td className={`${td} pr-[18px] text-right`}>
                      <button type="button" onClick={() => setOpenId(m.userId)} aria-label={tr("admin.members.details", { name: m.name })} className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-text2 hover:bg-hover"><Icon name="more" size={16} /></button>
                    </td>
                  </tr>
                );
              })}
              {list.length === 0 && <tr><td className={`${td} pl-[18px] text-muted`} colSpan={8}>{tr("admin.members.noMatch")}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className={`${card} overflow-hidden rounded-2xl`}>
        <h2 className="px-[18px] pt-4 pb-2 text-[16px] font-bold">{tr("admin.members.pending", { count: invites.length })}</h2>
        {invites.length === 0 ? (
          <p className="px-[18px] pb-4 text-[13px] text-text2">{tr("admin.members.noPending")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[14px]">
              <thead><tr><th className={`${th} pl-[18px]`}>{tr("admin.members.email")}</th><th className={th}>{tr("admin.members.role")}</th><th className={th}>{tr("admin.members.expires")}</th><th className={th}><span className="sr-only">{tr("admin.members.actions")}</span></th></tr></thead>
              <tbody>
                {invites.map((i) => (
                  <tr key={i.id}>
                    <td className={`${td} pl-[18px]`}>
                      <div className="font-semibold">{i.email}</div>
                      <div className="text-[12px] text-text2">{tr("admin.members.invitedBy", { name: i.inviter || "—" })}{i.team ? tr("admin.members.inTeam", { team: i.team }) : ""}</div>
                    </td>
                    <td className={td}>{i.external ? <Pill tone="warning">{tr("admin.members.client")}</Pill> : <Pill tone={ROLE_TONE[i.role] ?? "neutral"}>{roleLabel(i.role)}</Pill>}</td>
                    <td className={`${td} whitespace-nowrap`}>
                      {i.status === "expired" ? <span className="text-danger">{tr("admin.members.expired")}</span> : <span className="text-text2">{dateIN(i.expiresAt, tz)}</span>}
                    </td>
                    <td className={`${td} whitespace-nowrap text-right`}>
                      <button type="button" className={`${btn.ghost} h-8 px-2 text-[13px]`} onClick={() => { void navigator.clipboard?.writeText(i.url); setMsg({ ok: true, text: tr("admin.members.linkCopied", { email: i.email }) }); }}>{tr("admin.members.copyLink")}</button>
                      <button type="button" disabled={pending} className={`${btn.ghost} h-8 px-2 text-[13px]`} onClick={() => run(() => resendInviteAction(i.id))}>{tr("admin.members.resend")}</button>
                      <button type="button" disabled={pending} className={`${btn.ghost} h-8 px-2 text-[13px] text-danger`} onClick={() => run(() => revokeInviteAction(i.id), tr("admin.members.revokeConfirm", { email: i.email }))}>{tr("admin.members.revoke")}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {open && <MemberDrawer key={open.userId} m={open} tz={tz} meId={meId} orgName={orgName} canTouch={canTouch(open)} assignable={assignable} customRoles={customRoles} pending={pending} run={run} onClose={() => setOpenId(null)} />}

      {modal === "invite" && (
        <Modal title={tr("admin.members.invitePeople")} onClose={() => setModal(null)}>
          <InviteForm roles={assignable} allowClient orgName={orgName} teams={teams} onDone={(text) => { setMsg({ ok: true, text }); setModal(null); router.refresh(); }} />
          <div className="mt-5 border-t border-border pt-4">
            <InviteLinkPanel initial={inviteLink} />
          </div>
        </Modal>
      )}
      {modal === "csv" && (
        <Modal title={tr("admin.members.csvTitle")} onClose={() => setModal(null)} wide>
          <CsvImport onDone={(text) => { setMsg({ ok: true, text }); setModal(null); router.refresh(); }} />
        </Modal>
      )}
    </div>
  );
}

/** Board SetMembers → right-side "Member details" drawer with status pills, role, activity and security. */
function MemberDrawer({ m, tz, meId, orgName, canTouch, assignable, customRoles, pending, run, onClose }: {
  m: Member; tz: string; meId: string; orgName: string; canTouch: boolean; assignable: readonly Role[]; customRoles: CustomRole[]; pending: boolean;
  run: (fn: () => Promise<Result>, confirmText?: string, after?: () => void) => void; onClose: () => void;
}) {
  // Built-in role ("member") or a custom role ("custom:<id>")
  const tr = useT();
  const current = m.customRoleId ? `custom:${m.customRoleId}` : m.role;
  const [role, setRole] = useState(current);
  const save = () => (role.startsWith("custom:") ? assignRoleAction(m.userId, role.slice(7)) : changeRoleAction(m.userId, role));
  const { clock } = useTimePrefs();
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    ref.current?.querySelector<HTMLElement>("button")?.focus();
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);
  const idle = daysSince(m.lastActiveAt);
  const st = status(m);
  const row = (k: string, v: React.ReactNode) => (
    <div className="flex justify-between gap-3 border-b border-border py-1.5 text-[13px]"><span className="text-text2">{k}</span><span className="tnum text-right font-semibold">{v}</span></div>
  );
  const editable = canTouch && !m.deactivated;
  return (
    <div className="fixed inset-0 z-40 bg-black/20" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside ref={ref} role="dialog" aria-modal="true" aria-label={m.name} className="absolute inset-y-0 right-0 flex w-[440px] max-w-full flex-col border-l border-border bg-surface shadow-overlay">
        <div className="flex items-center border-b border-border py-3.5 pr-4 pl-6">
          <strong className="flex-1 text-[15px]">{tr("admin.members.memberDetails")}</strong>
          <button type="button" onClick={onClose} aria-label={tr("common.close")} className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-text2 hover:bg-hover"><Icon name="x" size={18} /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          <div className="flex items-center gap-3.5">
            <Avatar name={m.name} image={m.image} size={56} />
            <div className="min-w-0">
              <div className="truncate text-[18px] font-bold">{m.name}{m.userId === meId ? tr("admin.members.you") : ""}</div>
              <div className="truncate text-[13px] text-text2">{[m.title, m.email].filter(Boolean).join(" · ")}</div>
            </div>
          </div>
          <div className="mt-3.5 flex flex-wrap gap-2">
            {m.deletion === "requested" ? <Pill tone="danger">{tr("admin.members.deletionRequested")}</Pill> : m.deletion === "erased" ? <Pill>{tr("admin.members.deletedUser")}</Pill> : m.deactivated ? <Pill tone="danger">{tr("admin.members.deactivated")}</Pill> : st.key === "inactive" ? <Pill>{idle === null ? tr("admin.members.neverSignedIn") : tr("admin.members.inactiveFor", { count: idle })}</Pill> : <Pill tone="success">{ago(m.lastActiveAt) === tr("admin.members.activeNow") ? tr("admin.members.activeNow") : tr("admin.members.active")}</Pill>}
            <Pill tone={m.billed ? "brand" : "success"}>{m.billed ? tr("admin.members.billed") : tr("admin.members.notBilled")}</Pill>
            {m.external && <Pill tone="warning">{tr("admin.members.external")}</Pill>}
          </div>

          <Eyebrow className="mt-[18px] mb-2">{tr("admin.members.access")}</Eyebrow>
          <label htmlFor="drawer-role" className="mb-1.5 block text-[13px] font-semibold">{tr("admin.members.role")}</label>
          {editable ? (
            <select id="drawer-role" value={role} onChange={(e) => setRole(e.target.value)} className={`${fieldBase} h-10 w-full text-sm`}>
              {(m.external ? (["guest"] as const) : assignable).map((r) => <option key={r} value={r}>{m.external ? tr("admin.members.clientGuest") : ROLE_LABELS[r]}</option>)}
              {!m.external && customRoles.length > 0 && (
                <optgroup label={tr("admin.members.customRoles")}>
                  {customRoles.map((c) => <option key={c.id} value={`custom:${c.id}`}>{tr("admin.members.fromRole", { name: c.name, role: roleLabel(c.baseRole) })}</option>)}
                </optgroup>
              )}
            </select>
          ) : (
            <div id="drawer-role" className="flex h-10 items-center rounded-md border border-border bg-well px-3 text-sm text-text2">{customRoles.find((c) => c.id === m.customRoleId)?.name ?? roleLabel(m.role)}</div>
          )}
          {m.external && <p className="mt-1.5 text-[12px] text-text2">{tr("admin.members.externalNote", { org: orgName })}</p>}
          <div className="mt-3 text-[13px] font-semibold">{tr("admin.members.teams")}</div>
          <div className="mt-1 text-[13px] text-text2">{m.teams.join(", ") || tr("admin.members.notInTeam")} <span className="text-muted">{tr("admin.members.changeInTeams")}</span></div>

          <Eyebrow className="mt-[18px] mb-2">{tr("admin.members.activity")}</Eyebrow>
          {row(tr("admin.members.joined"), dateIN(m.joinedAt, tz))}
          {row(tr("admin.members.lastActive"), m.lastActiveAt ? dateTimeIN(m.lastActiveAt, clock, tz) : "—")}
          {row(tr("admin.members.devices"), m.devices.join(", ") || "—")}
          {row(tr("admin.members.channels"), m.channels)}
          {row(tr("admin.members.openTasks"), m.openTasks)}
          {row(tr("admin.members.twoStep"), m.twoFactor ? tr("common.on") : tr("common.off"))}

          {canTouch ? (
            <>
              <Eyebrow className="mt-[18px] mb-2">{tr("admin.members.security")}</Eyebrow>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={pending || !m.twoFactor} className={`${btn.secondary} h-9 px-3 text-[13px]`} onClick={() => run(() => resetTwoFactorAction(m.userId), tr("admin.members.reset2faConfirm", { name: m.name }))}>{tr("admin.members.reset2fa")}</button>
                <button type="button" disabled={pending} className={`${btn.secondary} h-9 px-3 text-[13px]`} onClick={() => run(() => signOutMemberAction(m.userId), tr("admin.members.signOutConfirm", { name: m.name }))}>{tr("admin.members.signOutAll")}</button>
              </div>
              <Eyebrow className="mt-[18px] mb-2">{tr("admin.members.remove")}</Eyebrow>
              <div className="flex flex-col gap-2 rounded-xl border border-danger/30 p-3">
                <p className="text-[12px] text-text2"><strong className="text-text">{tr("admin.members.deactivate")}</strong>{tr("admin.members.removeNoteA")} <strong className="text-text">{tr("admin.members.deleteUser")}</strong>{tr("admin.members.removeNoteB")}</p>
                <button type="button" disabled={pending} className={`${btn.secondary} h-9 self-start px-3 text-[13px] font-semibold text-danger`}
                  onClick={() => run(() => deleteUserAction(m.userId), tr("admin.members.deleteConfirm", { name: m.name, org: orgName }), onClose)}>
                  {tr("admin.members.deleteUser")}
                </button>
              </div>
            </>
          ) : (
            <p className="mt-4 text-[13px] text-text2">{m.platformOwner ? (m.userId === meId ? tr("admin.members.ownerSelf") : tr("admin.members.ownerOther")) : m.userId === meId ? tr("admin.members.thisIsYou") : tr("admin.members.onlyOwner")}</p>
          )}
        </div>
        <div className="flex items-center gap-2 border-t border-border px-6 py-3.5">
          {canTouch && m.deactivated && m.deletion === "requested" && (
            <button type="button" disabled={pending} className={`${btn.secondary} h-9 px-3 text-[13px] text-danger`}
              onClick={() => run(() => erasePersonalDataAction(m.userId), tr("admin.members.eraseConfirm", { name: m.name }), onClose)}>
              {tr("admin.members.deletePersonal")}
            </button>
          )}
          {canTouch && m.deletion !== "erased" && (m.deactivated ? (
            <button type="button" disabled={pending} className={`${btn.secondary} h-9 px-3 text-[13px]`} onClick={() => run(() => setActiveAction(m.userId, true))}>{tr("admin.members.reactivate")}</button>
          ) : (
            <button type="button" disabled={pending} className={`${btn.secondary} h-9 px-3 text-[13px] text-danger`} onClick={() => run(() => setActiveAction(m.userId, false), tr("admin.members.deactivateConfirm", { name: m.name, org: orgName }))}>{tr("admin.members.deactivate")}</button>
          ))}
          <span className="flex-1" />
          <button type="button" onClick={onClose} className={`${btn.ghost} h-9 px-3 text-[13px]`}>{tr("common.cancel")}</button>
          {editable && <button type="button" disabled={pending || role === current} className={`${btn.primary} h-9 px-4 text-[13px]`} onClick={() => run(save, undefined, onClose)}>{tr("common.save")}</button>}
        </div>
      </aside>
    </div>
  );
}
