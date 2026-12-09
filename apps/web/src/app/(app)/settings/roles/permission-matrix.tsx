"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { FIXED_RULES, PERMISSION_INFO, PERMISSION_KEYS, type PermissionKey } from "@connect/db/permissions";
import { confirmDialog } from "@/components/dialog";
import { Icon } from "@/components/icons";
import { toast } from "@/components/toast";
import { btn } from "@/components/ui";
import { resetRolePermissionsAction, saveRolePermissionChangesAction } from "../admin-actions";
import { useT } from "@/lib/i18n/client";

/**
 * Settings → Roles → permission matrix (design board SetRoles, 2026-12-09). One column per role: Owner and Admin
 * are locked (always everything); Manager, Member, Guest and the organisation's custom roles can be clicked. Clicks
 * are kept as pending changes until "Save changes" (or "Discard"), so a mis-click never changes anything on its own.
 * Guests (and custom roles that start from Guest) can't get the permissions their model can't take — those boxes are
 * locked. Below the permissions: the rules nobody can change (what everyone can do, what stays with admins).
 */
export type MatrixColumn = {
  key: string; // "owner" | "admin" | "manager" | "member" | "guest" | custom role id
  label: string;
  kind: "locked" | "builtin" | "custom";
  guestBased: boolean;
  members: number;
  perms: PermissionKey[];
  changed: PermissionKey[]; // built-in roles: boxes that differ from the defaults
};

const GROUPS = [...new Set(PERMISSION_KEYS.map((k) => PERMISSION_INFO[k].group))];

export function PermissionMatrix({ columns, canEdit, pick }: { columns: MatrixColumn[]; canEdit: boolean; pick: string }) {
  const t = useT();
  const router = useRouter();
  const [pending, setPending] = useState<Map<string, boolean>>(new Map()); // "col|perm" → wanted
  const [saving, start] = useTransition();
  const [sel, setSel] = useState(pick);
  const saved = useMemo(() => new Map(columns.map((c) => [c.key, new Set(c.perms)])), [columns]);
  const id = (col: string, p: PermissionKey) => `${col}|${p}`;
  const value = (c: MatrixColumn, p: PermissionKey) => pending.get(id(c.key, p)) ?? saved.get(c.key)!.has(p);
  const lockedFor = (c: MatrixColumn, p: PermissionKey) => c.kind === "locked" || (c.guestBased && !PERMISSION_INFO[p].guests);
  const toggle = (c: MatrixColumn, p: PermissionKey) => {
    if (!canEdit || lockedFor(c, p)) return;
    setPending((m) => {
      const n = new Map(m);
      const next = !value(c, p);
      if (next === saved.get(c.key)!.has(p)) n.delete(id(c.key, p));
      else n.set(id(c.key, p), next);
      return n;
    });
  };
  const save = () =>
    start(async () => {
      const changes = [...pending].map(([k, on]) => {
        const [role, permission] = k.split("|") as [string, string];
        return { role, permission, on };
      });
      const r = await saveRolePermissionChangesAction(changes);
      if (r.ok) {
        toast(r.message ?? t("admin.roles.saved"), { tone: "success" });
        setPending(new Map());
        router.refresh();
      } else toast.error(r.error);
    });
  const reset = async (c: MatrixColumn) => {
    const ok = await confirmDialog({ title: t("admin.roles.resetTitle", { role: c.label }), body: t("admin.roles.resetBody", { role: c.label }), confirmLabel: t("admin.roles.reset") });
    if (!ok) return;
    start(async () => {
      const r = await resetRolePermissionsAction(c.key);
      if (r.ok) {
        toast(r.message ?? t("admin.roles.resetDone"), { tone: "success" });
        setPending((m) => new Map([...m].filter(([k]) => !k.startsWith(`${c.key}|`))));
        router.refresh();
      } else toast.error(r.error);
    });
  };

  const selCol = columns.find((c) => c.key === sel) ?? columns[0]!;
  const th = "px-2 py-2.5 text-center text-[12px] font-bold border-b border-border whitespace-nowrap";
  const td = "border-b border-border px-2 py-2 text-center";
  const hl = (c: MatrixColumn) => (c.key === selCol.key ? "bg-tint" : "");

  const Box = ({ c, p }: { c: MatrixColumn; p: PermissionKey }) => {
    const on = value(c, p);
    const locked = lockedFor(c, p);
    const dirty = pending.has(id(c.key, p));
    const fromDefault = c.kind === "builtin" && c.changed.includes(p) && !dirty;
    const label = `${c.label} · ${PERMISSION_INFO[p].label}`;
    const cls = `relative inline-flex h-[22px] w-[22px] items-center justify-center rounded-md ${on ? (locked ? "bg-border2 text-on-brand" : "bg-brand text-on-brand") : "shadow-[inset_0_0_0_1.5px_var(--c-border2)]"} ${dirty ? "ring-2 ring-offset-2 ring-[var(--c-warning)]" : ""}`;
    const inner = (
      <>
        {on && <Icon name="check" size={14} strokeWidth={3} />}
        {fromDefault && <span aria-hidden="true" className="absolute -top-1 -right-1 h-2 w-2 rounded-full bg-warning" />}
      </>
    );
    if (!canEdit || locked)
      return (
        <span role="img" aria-label={`${label}: ${on ? t("admin.roles.allowed") : t("admin.roles.notAllowed")}${locked ? (c.kind === "locked" ? t("admin.roles.lockedAdmins") : t("admin.roles.lockedGuests")) : ""}`}
          title={locked ? (c.kind === "locked" ? t("admin.roles.titleAdmins") : t("admin.roles.titleGuests")) : undefined} className={`${cls} ${locked && !on ? "opacity-50" : ""}`}>
          {inner}
        </span>
      );
    return (
      <button type="button" role="checkbox" aria-checked={on} aria-label={label} title={fromDefault ? t("admin.roles.changedFromDefault") : undefined} disabled={saving}
        onClick={() => toggle(c, p)} className={`${cls} cursor-pointer hover:shadow-[inset_0_0_0_1.5px_var(--c-brand)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--c-brand)]`}>
        {inner}
      </button>
    );
  };

  const who = { everyone: () => true, not_guests: (c: MatrixColumn) => !c.guestBased, admins: (c: MatrixColumn) => c.kind === "locked" } as const;

  return (
    <div className="flex flex-col items-start gap-4 lg:flex-row">
      {/* Design board: roles list on the left (with people counts), matrix on the right; the picked role is highlighted */}
      <section className="w-full rounded-2xl border border-border bg-surface p-3.5 lg:w-[280px] lg:flex-none" aria-label={t("admin.roles.roles")}>
        <h2 className="mb-2.5 px-1 text-[16px] font-bold">{t("admin.roles.roles")}</h2>
        <ul className="flex flex-col gap-0.5">
          {columns.map((c) => (
            <li key={c.key}>
              <button type="button" aria-pressed={c.key === selCol.key} onClick={() => setSel(c.key)} className={`flex w-full flex-col gap-0.5 rounded-[10px] p-2.5 text-left ${c.key === selCol.key ? "bg-tint" : "hover:bg-hover"}`}>
                <span className="flex items-center gap-2">
                  <strong className={`flex-1 text-[14px] ${c.key === selCol.key ? "text-brand-text" : ""}`}>{c.label}</strong>
                  {c.kind === "custom" && <span className="rounded-full bg-hover px-1.5 py-px text-[11px] font-semibold text-text2">{t("admin.roles.custom")}</span>}
                  {c.kind === "builtin" && c.changed.length > 0 && <span className="rounded-full bg-warn-tint px-1.5 py-px text-[11px] font-semibold text-warning">{t("admin.roles.changed")}</span>}
                  <span className="tnum text-[12px] text-muted">{c.members}</span>
                </span>
                <span className="text-[12px] text-text2">{c.kind === "locked" ? t("admin.roles.alwaysEverything") : t("admin.roles.permCount", { count: c.perms.length, total: PERMISSION_KEYS.length })}</span>
              </button>
            </li>
          ))}
        </ul>
        {canEdit && (
          <a href="#custom" className="mt-1 flex h-9 items-center gap-2 rounded-[10px] px-2.5 text-[13px] font-bold text-brand-text hover:bg-hover"><Icon name="plus" size={15} strokeWidth={2} />{t("admin.roles.customRole")}</a>
        )}
      </section>

      <section className="w-full min-w-0 flex-1 rounded-2xl border border-border bg-surface p-5" aria-labelledby="pm-h">
        <div className="mb-2.5 flex flex-wrap items-center gap-2">
          <h2 id="pm-h" className="flex-1 text-[16px] font-bold">{t("admin.roles.matrix")}</h2>
          {canEdit && selCol.kind === "builtin" && selCol.changed.length > 0 && (
            <button type="button" disabled={saving} onClick={() => void reset(selCol)} className="text-[13px] font-semibold text-brand-text">{t("admin.roles.resetTo", { role: selCol.label })}</button>
          )}
          <span className="text-[12px] text-muted">{canEdit ? t("admin.roles.clickHint") : t("admin.roles.onlyAdmins")}</span>
        </div>
        <div className="-mx-5 overflow-x-auto">
          <table className="w-full border-collapse text-[13px]">
            <thead>
              <tr>
                <th scope="col" className="border-b border-border px-5 py-2.5 text-left text-[12px] font-bold text-text2">{t("admin.roles.permission")}</th>
                {columns.map((c) => (
                  <th key={c.key} scope="col" className={`${th} ${hl(c)} ${c.key === selCol.key ? "text-text" : c.kind === "custom" ? "text-brand-text" : "text-text2"}`}>
                    <button type="button" onClick={() => setSel(c.key)} className="hover:underline">{c.label}</button>
                  </th>
                ))}
              </tr>
            </thead>
            {GROUPS.map((g) => (
              <tbody key={g}>
                <tr><td colSpan={columns.length + 1} className="border-b border-border bg-well px-5 py-1.5 text-[12px] font-semibold text-text2">{g}</td></tr>
                {PERMISSION_KEYS.filter((k) => PERMISSION_INFO[k].group === g).map((k) => (
                  <tr key={k}>
                    <th scope="row" className="border-b border-border px-5 py-2.5 text-left font-medium">
                      {PERMISSION_INFO[k].label}
                      <div className="text-[12px] font-normal text-text2">{PERMISSION_INFO[k].desc}</div>
                    </th>
                    {columns.map((c) => <td key={c.key} className={`${td} ${hl(c)}`}><Box c={c} p={k} /></td>)}
                  </tr>
                ))}
              </tbody>
            ))}
            <tbody>
              <tr><td colSpan={columns.length + 1} className="border-b border-border bg-well px-5 py-1.5 text-[12px] font-semibold text-text2">{t("admin.roles.alwaysSame")} <span className="font-normal">{t("admin.roles.cantChange")}</span></td></tr>
              {FIXED_RULES.map((r) => (
                <tr key={r.label}>
                  <th scope="row" className="border-b border-border px-5 py-2.5 text-left font-medium">
                    {r.label}
                    {r.desc && <div className="text-[12px] font-normal text-text2">{r.desc}</div>}
                  </th>
                  {columns.map((c) => {
                    const yes = who[r.who](c);
                    return (
                      <td key={c.key} className={`${td} ${hl(c)}`}>
                        <span role="img" aria-label={`${c.label} · ${r.label}: ${yes ? t("admin.roles.allowed") : t("admin.roles.notAllowed")} ${t("admin.roles.fixed")}`} className={`inline-flex h-[22px] w-[22px] items-center justify-center rounded-md ${yes ? "bg-border2 text-on-brand" : "opacity-50 shadow-[inset_0_0_0_1.5px_var(--c-border2)]"}`}>
                          {yes && <Icon name="check" size={14} strokeWidth={3} />}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-[12px] text-text2">
          <span className="mr-1 inline-block h-2 w-2 rounded-full bg-warning align-middle" />{t("admin.roles.legend")}
        </p>
      </section>

      {/* Pending changes: Save / Discard, always in view */}
      {pending.size > 0 && (
        <div role="region" aria-label={t("admin.roles.unsavedRegion")} className="fixed inset-x-0 bottom-4 z-30 mx-auto flex w-fit max-w-[calc(100%-2rem)] items-center gap-3 rounded-2xl border border-border bg-surface px-4 py-2.5 shadow-lg">
          <span className="text-[13px] font-semibold">{t("admin.roles.unsaved", { count: pending.size })}</span>
          <button type="button" disabled={saving} onClick={() => setPending(new Map())} className={`${btn.ghost} h-9 px-3 text-[13px]`}>{t("admin.roles.discard")}</button>
          <button type="button" disabled={saving} onClick={save} className={`${btn.primary} h-9 px-4 text-[13px]`}>{saving ? t("common.saving") : t("admin.roles.saveChanges")}</button>
        </div>
      )}
    </div>
  );
}
