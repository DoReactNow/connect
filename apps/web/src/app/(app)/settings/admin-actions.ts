"use server";

import { revalidatePath } from "next/cache";
import { getDb, isAdminRole } from "@connect/db";
import { assignCustomRole, deleteCustomRole, listCustomRoles, markExport, PeopleError, PERMISSION_INFO, isPermissionKey, requestExport, resetRolePermissions, saveCustomRole, setRolePermission, type Actor } from "@connect/db/people";
import { ROLE_LABELS, type Role } from "@connect/db";
import { logError } from "@connect/shared";
import { clientIp } from "@/lib/access";
import { exportQueue } from "@/lib/export-queue";
import { requireOrg } from "@/lib/session";

type R = { ok: true; message?: string } | { ok: false; error: string };

async function actor() {
  const ctx = await requireOrg();
  return { ctx, actor: { userId: ctx.user.id, role: ctx.role, ip: await clientIp() } satisfies Actor };
}

async function attempt(fn: () => Promise<string | void>, paths: string[]): Promise<R> {
  try {
    const message = await fn();
    for (const p of paths) revalidatePath(p);
    return { ok: true, message: message || undefined };
  } catch (e) {
    if (e instanceof PeopleError) return { ok: false, error: e.message };
    throw e;
  }
}

// ---------- Settings → Roles: click a box (2026-12-09) ----------

const PERM_PATHS = ["/settings/roles", "/settings/members", "/settings/lead-access", "/", "/tasks", "/leads"];

/** Switch one permission on or off for Manager, Member or Guest (owners and admins only; audit-logged). */
export async function setRolePermissionAction(role: string, permission: string, on: boolean): Promise<R> {
  const { ctx, actor: a } = await actor();
  return attempt(async () => {
    await setRolePermission(getDb(), ctx.org.id, a, String(role), String(permission), Boolean(on));
    const label = isPermissionKey(permission) ? PERMISSION_INFO[permission].label : String(permission);
    return `${ROLE_LABELS[role as Role] ?? role}: “${label}” ${on ? "on" : "off"}.`;
  }, PERM_PATHS);
}

/** Put Manager, Member or Guest back to the default permissions. */
export async function resetRolePermissionsAction(role: string): Promise<R> {
  const { ctx, actor: a } = await actor();
  return attempt(async () => {
    await resetRolePermissions(getDb(), ctx.org.id, a, String(role));
    return `${ROLE_LABELS[role as Role] ?? role} is back to the default permissions.`;
  }, PERM_PATHS);
}

/** Switch one permission on or off for a custom role (keeps its name, description and starting role). */
export async function setCustomRolePermissionAction(roleId: string, permission: string, on: boolean): Promise<R> {
  const { ctx, actor: a } = await actor();
  return attempt(async () => {
    if (!isPermissionKey(permission)) throw new PeopleError("Unknown permission");
    const r = (await listCustomRoles(ctx.org.id)).find((x) => x.id === String(roleId));
    if (!r) throw new PeopleError("Role not found", 404);
    if (on && r.baseRole === "guest" && !PERMISSION_INFO[permission].guests) throw new PeopleError(`Roles that start from Guest can’t have “${PERMISSION_INFO[permission].label}”`);
    const next = new Set<string>(r.permissions);
    if (on) next.add(permission);
    else next.delete(permission);
    await saveCustomRole(getDb(), ctx.org.id, a, { id: r.id, name: r.name, description: r.description, baseRole: r.baseRole, permissions: [...next] });
    return `${r.name}: “${PERMISSION_INFO[permission].label}” ${on ? "on" : "off"}.`;
  }, PERM_PATHS);
}

/**
 * Settings → Roles → "Save changes": every box clicked since the last save, in one go. `role` is "manager" /
 * "member" / "guest" for a built-in role, or a custom role's id.
 */
export async function saveRolePermissionChangesAction(changes: { role: string; permission: string; on: boolean }[]): Promise<R> {
  const { ctx, actor: a } = await actor();
  return attempt(async () => {
    const list = (Array.isArray(changes) ? changes : []).slice(0, 500).map((c) => ({ role: String(c.role), permission: String(c.permission), on: Boolean(c.on) }));
    if (!list.length) return "Nothing to save.";
    for (const c of list) if (!isPermissionKey(c.permission)) throw new PeopleError("Unknown permission");
    const builtin = list.filter((c) => ["manager", "member", "guest"].includes(c.role));
    for (const c of builtin) await setRolePermission(getDb(), ctx.org.id, a, c.role, c.permission, c.on);
    const customIds = [...new Set(list.filter((c) => !builtin.includes(c)).map((c) => c.role))];
    if (customIds.length) {
      const roles = await listCustomRoles(ctx.org.id);
      for (const id of customIds) {
        const r = roles.find((x) => x.id === id);
        if (!r) throw new PeopleError("A role was deleted meanwhile — reload the page", 404);
        const next = new Set<string>(r.permissions);
        for (const c of list.filter((x) => x.role === id)) {
          if (c.on && r.baseRole === "guest" && !PERMISSION_INFO[c.permission as keyof typeof PERMISSION_INFO].guests) throw new PeopleError(`“${r.name}” starts from Guest, so it can’t have “${PERMISSION_INFO[c.permission as keyof typeof PERMISSION_INFO].label}”`);
          if (c.on) next.add(c.permission);
          else next.delete(c.permission);
        }
        await saveCustomRole(getDb(), ctx.org.id, a, { id: r.id, name: r.name, description: r.description, baseRole: r.baseRole, permissions: [...next] });
      }
    }
    return `Saved ${list.length} ${list.length === 1 ? "change" : "changes"}. They apply straight away.`;
  }, PERM_PATHS);
}

// ---------- Custom roles (R2-5) ----------

export async function saveRoleAction(input: { id?: string | null; name: string; description?: string; baseRole: string; permissions: string[] }): Promise<R> {
  const { ctx, actor: a } = await actor();
  if (!isAdminRole(ctx.role)) return { ok: false, error: "Only owners and admins can manage roles" };
  return attempt(async () => {
    const row = await saveCustomRole(getDb(), ctx.org.id, a, {
      id: input.id ? String(input.id) : null,
      name: String(input.name ?? ""),
      description: input.description ? String(input.description) : null,
      baseRole: String(input.baseRole ?? ""),
      permissions: Array.isArray(input.permissions) ? input.permissions.map(String) : [],
    });
    return input.id ? `Saved “${row.name}”.` : `Role “${row.name}” created. Give it to people in Members.`;
  }, ["/settings/roles", "/settings/members"]);
}

export async function deleteRoleAction(id: string): Promise<R> {
  const { ctx, actor: a } = await actor();
  return attempt(async () => {
    await deleteCustomRole(getDb(), ctx.org.id, a, String(id));
    return "Role deleted. People who had it keep their starting role.";
  }, ["/settings/roles", "/settings/members"]);
}

/** Members → drawer → Role: a custom role (or null to remove it). */
export async function assignRoleAction(userId: string, roleId: string | null): Promise<R> {
  const { ctx, actor: a } = await actor();
  return attempt(async () => {
    await assignCustomRole(getDb(), ctx.org.id, a, String(userId), roleId ? String(roleId) : null);
    return roleId ? "Role changed." : "Custom role removed.";
  }, ["/settings/members", "/settings/roles"]);
}

// ---------- Workspace export (R2-7) ----------

export async function requestExportAction(): Promise<R> {
  const { ctx, actor: a } = await actor();
  return attempt(async () => {
    const job = await requestExport(getDb(), ctx.org.id, a);
    try {
      await exportQueue().add("build", { exportId: job.id }, { jobId: `export-${job.id}` });
    } catch (err) {
      logError("web", "export queue failed", err, { exportId: job.id });
      await markExport(getDb(), job, { status: "failed", error: "background service unreachable", finishedAt: new Date() });
      throw new PeopleError("Couldn’t start the export — the background service isn’t reachable. Try again in a minute.");
    }
    return "Export started. We’ll notify you and email you when it’s ready — big workspaces can take a few minutes.";
  }, ["/settings/export"]);
}
