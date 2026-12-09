"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { BUILTIN_PERMISSIONS, CUSTOM_BASE_ROLES, PERMISSION_INFO, PERMISSION_KEYS, type CustomBaseRole, type PermissionKey } from "@connect/db/permissions";
import { ROLE_LABELS } from "@connect/db/roles";
import { confirmDialog } from "@/components/dialog";
import { Icon } from "@/components/icons";
import { Modal } from "@/components/modal";
import { Switch } from "@/components/switch";
import { toast } from "@/components/toast";
import { btn, field, fieldBase } from "@/components/ui";
import { deleteRoleAction, saveRoleAction } from "../admin-actions";
import { useT } from "@/lib/i18n/client";

export type RoleRow = { id: string; name: string; description: string | null; baseRole: CustomBaseRole; permissions: PermissionKey[]; members: number };

const GROUPS = [...new Set(PERMISSION_KEYS.map((k) => PERMISSION_INFO[k].group))];

/** Settings → Roles → custom roles list + "Create role" (owners and admins). */
export function CustomRoles({ roles, canEdit, defaults }: { roles: RoleRow[]; canEdit: boolean; defaults?: Record<CustomBaseRole, PermissionKey[]> }) {
  const t = useT();
  const router = useRouter();
  const [editing, setEditing] = useState<RoleRow | "new" | null>(null);
  const [pending, start] = useTransition();
  const remove = async (r: RoleRow) => {
    const ok = await confirmDialog({
      title: t("admin.roles.deleteTitle", { name: r.name }),
      body: r.members ? t("admin.roles.deleteBodyHas", { count: r.members, role: ROLE_LABELS[r.baseRole] }) : t("admin.roles.deleteBodyNone"),
      confirmLabel: t("admin.roles.deleteRole"),
      danger: true,
    });
    if (!ok) return;
    start(async () => {
      const res = await deleteRoleAction(r.id);
      if (res.ok) { toast(res.message ?? t("admin.roles.deleted"), { tone: "success" }); router.refresh(); }
      else toast.error(res.error);
    });
  };
  return (
    <>
      {roles.length === 0 ? (
        <p className="mt-2 text-[13px] text-text2">{t("admin.roles.noCustom")}</p>
      ) : (
        <ul className="mt-2 flex flex-col">
          {roles.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 border-t border-border py-3 first:border-t-0">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="text-[14px]">{r.name}</strong>
                  <span className="text-[12px] text-muted">{t("admin.roles.startsFromShort", { role: ROLE_LABELS[r.baseRole] })} · {t("common.people", { count: r.members })}</span>
                </div>
                {r.description && <p className="text-[13px] text-text2">{r.description}</p>}
              </div>
              {canEdit && (
                <span className="flex gap-1.5">
                  <button type="button" onClick={() => setEditing(r)} className={`${btn.secondary} h-8 px-3 text-[13px]`}>{t("common.edit")}</button>
                  <button type="button" disabled={pending} onClick={() => void remove(r)} className={`${btn.ghost} h-8 px-2.5 text-[13px] text-danger`}>{t("common.delete")}</button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <button type="button" onClick={() => setEditing("new")} className={`${btn.primary} mt-3 h-9 px-3 text-[13px]`}><Icon name="plus" size={15} />{t("admin.roles.createRole")}</button>
      )}
      {editing && <RoleForm role={editing === "new" ? null : editing} defaults={defaults} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); router.refresh(); }} />}
    </>
  );
}

function RoleForm({ role, onClose, onSaved, defaults: orgDefaults }: { role: RoleRow | null; onClose: () => void; onSaved: () => void; defaults?: Record<CustomBaseRole, PermissionKey[]> }) {
  // The starting role as this organisation has it (Settings → Roles), falling back to the built-in defaults
  const t = useT();
  const startOf = (b: CustomBaseRole) => orgDefaults?.[b] ?? BUILTIN_PERMISSIONS[b];
  const [name, setName] = useState(role?.name ?? "");
  const [description, setDescription] = useState(role?.description ?? "");
  const [base, setBase] = useState<CustomBaseRole>(role?.baseRole ?? "member");
  const [perms, setPerms] = useState<Set<PermissionKey>>(new Set(role?.permissions ?? startOf("member")));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const defaults = new Set(startOf(base));
  const pickBase = (b: CustomBaseRole) => {
    setBase(b);
    if (!role) setPerms(new Set(startOf(b))); // new role: start from that role as this organisation has it
  };
  const toggle = (k: PermissionKey, on: boolean) => setPerms((s) => { const n = new Set(s); if (on) n.add(k); else n.delete(k); return n; });
  return (
    <Modal title={role ? t("admin.roles.editTitle", { name: role.name }) : t("admin.roles.createRole")} onClose={onClose} wide>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          start(async () => {
            const r = await saveRoleAction({ id: role?.id ?? null, name, description, baseRole: base, permissions: [...perms] });
            if (r.ok) { toast(r.message ?? t("admin.roles.saved"), { tone: "success" }); onSaved(); }
            else setError(r.error);
          });
        }}
        className="flex flex-col gap-3"
      >
        <label className="flex flex-col gap-1 text-[13px] font-semibold">
          {t("admin.roles.name")}
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required placeholder={t("admin.roles.namePlaceholder")} className={`${field} h-10 text-sm font-normal`} />
        </label>
        <label className="flex flex-col gap-1 text-[13px] font-semibold">
          {t("admin.roles.description")}
          <input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={200} placeholder={t("admin.roles.descPlaceholder")} className={`${field} h-10 text-sm font-normal`} />
        </label>
        <label className="flex flex-col gap-1 text-[13px] font-semibold">
          {t("admin.roles.startsFrom")}
          <select value={base} onChange={(e) => pickBase(e.target.value as CustomBaseRole)} className={`${fieldBase} h-10 text-sm font-normal`}>
            {CUSTOM_BASE_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
          </select>
          <span className="text-[12px] font-normal text-text2">{t("admin.roles.startsFromHint", { role: ROLE_LABELS[base] })}</span>
        </label>
        <div className="mt-1 max-h-[46vh] overflow-y-auto rounded-xl border border-border">
          {GROUPS.map((g) => (
            <div key={g}>
              <div className="bg-well px-3.5 py-1.5 text-[12px] font-semibold text-text2">{g}</div>
              {PERMISSION_KEYS.filter((k) => PERMISSION_INFO[k].group === g).map((k) => {
                const on = perms.has(k);
                const changed = on !== defaults.has(k);
                return (
                  <div key={k} className="flex items-center gap-3 border-t border-border px-3.5 py-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="text-[14px] font-medium">{PERMISSION_INFO[k].label}{changed && <span className="ml-2 text-[12px] font-semibold text-brand-text">{on ? t("admin.roles.added") : t("admin.roles.removed")}</span>}</div>
                      <div className="text-[12px] text-text2">{PERMISSION_INFO[k].desc}</div>
                    </div>
                    {base === "guest" && !PERMISSION_INFO[k].guests ? (
                      <span className="text-[12px] text-muted">{t("admin.roles.notForGuests")}</span>
                    ) : (
                      <Switch checked={on} onChange={(v) => toggle(k, v)} label={PERMISSION_INFO[k].label} />
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
        {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={`${btn.ghost} h-10 px-4 text-sm`}>{t("common.cancel")}</button>
          <button type="submit" disabled={pending || name.trim().length < 2} className={`${btn.primary} h-10 px-4 text-sm`}>{pending ? t("common.saving") : role ? t("admin.roles.saveRole") : t("admin.roles.createRole")}</button>
        </div>
      </form>
    </Modal>
  );
}
