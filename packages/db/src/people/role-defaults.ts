/**
 * An organisation's permissions for the built-in roles Manager, Member and Guest (Settings → Roles, 2026-12-09).
 * Stored in org_role_defaults as changes against the code's defaults (BUILTIN_PERMISSIONS), so a permission added
 * later starts with its sensible default. Owners and admins only; every change is in the audit log. Owners and
 * admins themselves always keep every permission, so an organisation can't lock itself out.
 */
import { and, eq } from "drizzle-orm";
import { audit, schema, withOrg, type Db } from "../index";
import { isAdminRole } from "../roles";
import { PeopleError, type Actor } from "./core";
import { builtinFor, roleOverrides } from "./permissions";
import { BUILTIN_PERMISSIONS, EDITABLE_ROLES, guestAllowed, isEditableRole, isPermissionKey, PERMISSION_INFO, type EditableRole, type PermissionKey } from "./permission-list";

export type RoleDefaultsRow = { role: EditableRole; permissions: PermissionKey[]; changed: PermissionKey[] };

/** Manager / Member / Guest as this organisation has them, and which boxes differ from the defaults. */
export async function listRoleDefaults(orgId: string): Promise<RoleDefaultsRow[]> {
  const overrides = await withOrg(orgId, (tx) => roleOverrides(tx, orgId));
  return EDITABLE_ROLES.map((role) => {
    const now = builtinFor(role, overrides.get(role));
    const def = new Set(BUILTIN_PERMISSIONS[role]);
    const changed = [...new Set([...now, ...def])].filter((p) => now.has(p) !== def.has(p));
    return { role, permissions: [...now], changed };
  });
}

function assertAdmin(actor: Actor) {
  if (!isAdminRole(actor.role)) throw new PeopleError("Only owners and admins can change role permissions", 403);
}

/** Switch one permission on or off for a built-in role. */
export async function setRolePermission(db: Db, orgId: string, actor: Actor, role: string, permission: string, on: boolean) {
  assertAdmin(actor);
  if (!isEditableRole(role)) throw new PeopleError("Owners and admins always have every permission");
  if (!isPermissionKey(permission)) throw new PeopleError("Unknown permission");
  if (on && role === "guest" && !guestAllowed(permission)) throw new PeopleError(`Guests can’t be given “${PERMISSION_INFO[permission].label}”`);
  await withOrg(orgId, async (tx) => {
    const [prev] = await tx.select().from(schema.orgRoleDefaults).where(and(eq(schema.orgRoleDefaults.organizationId, orgId), eq(schema.orgRoleDefaults.role, role)));
    const grants = new Set(prev?.grants ?? []);
    const revokes = new Set(prev?.revokes ?? []);
    const byDefault = (BUILTIN_PERMISSIONS[role] as readonly string[]).includes(permission);
    grants.delete(permission);
    revokes.delete(permission);
    if (on && !byDefault) grants.add(permission);
    if (!on && byDefault) revokes.add(permission);
    const values = { grants: [...grants], revokes: [...revokes], updatedBy: actor.userId, updatedAt: new Date() };
    await tx
      .insert(schema.orgRoleDefaults)
      .values({ organizationId: orgId, role, ...values })
      .onConflictDoUpdate({ target: [schema.orgRoleDefaults.organizationId, schema.orgRoleDefaults.role], set: values });
  });
  await audit(db, { organizationId: orgId, actorUserId: actor.userId, action: "role.permission_changed", targetType: "role", targetId: role, ipAddress: actor.ip ?? null, data: { role, permission, on } });
}

/** Put a built-in role back to the defaults. */
export async function resetRolePermissions(db: Db, orgId: string, actor: Actor, role: string) {
  assertAdmin(actor);
  if (!isEditableRole(role)) throw new PeopleError("Owners and admins always have every permission");
  await withOrg(orgId, (tx) => tx.delete(schema.orgRoleDefaults).where(and(eq(schema.orgRoleDefaults.organizationId, orgId), eq(schema.orgRoleDefaults.role, role))));
  await audit(db, { organizationId: orgId, actorUserId: actor.userId, action: "role.permissions_reset", targetType: "role", targetId: role, ipAddress: actor.ip ?? null, data: { role } });
}
