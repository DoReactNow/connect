/**
 * Named permissions + custom roles (Round 2, decision R2-5).
 *
 * Every person has a built-in role (members.role: owner/admin/manager/member/guest). An organisation can also make
 * its own roles (org_roles), e.g. "Sales lead": it starts from a built-in role (member, manager or guest) and turns
 * named permissions on (grants) or off (revokes). Assigning one stores it in member_custom_roles and also sets the
 * person's built-in role to the custom role's starting role, so every older check (isAdminRole, "not a guest", …)
 * keeps working.
 *
 * `can(db, orgId, userId, perm)` = built-in defaults for their role, changed by the organisation's own settings for
 * that role (org_role_defaults, Settings → Roles), + the custom role's grants − its revokes. Guests never get the
 * permissions marked `guests: false`. Owners and admins always have every permission (custom roles can't start from them).
 * Works with getDb() or inside withOrg() (members is readable there; org_roles / member_custom_roles are tenant tables).
 */
import { and, eq, isNull } from "drizzle-orm";
import * as schema from "../schema/index";
import type { Db, Tx } from "../index";
import type { Role } from "../roles";

export * from "./permission-list";
import { BUILTIN_PERMISSIONS, guestAllowed, isEditableRole, isPermissionKey, PERMISSION_KEYS, type CustomBaseRole, type EditableRole, type PermissionKey } from "./permission-list";

export type CustomRole = typeof schema.orgRoles.$inferSelect;

/** An organisation's changes to one built-in role (org_role_defaults row). */
export type RoleOverride = { grants: readonly string[]; revokes: readonly string[] };

/** What a built-in role can do in an organisation: the code's defaults, changed by the organisation's override. */
export function builtinFor(role: string | null | undefined, override?: RoleOverride | null): Set<PermissionKey> {
  if (role === "owner" || role === "admin") return new Set(PERMISSION_KEYS);
  const base = new Set<PermissionKey>(BUILTIN_PERMISSIONS[(role ?? "guest") as Role] ?? []);
  if (override && isEditableRole(role)) {
    for (const g of override.grants) if (isPermissionKey(g)) base.add(g);
    for (const r of override.revokes) if (isPermissionKey(r)) base.delete(r);
  }
  return guestSafe(role, base);
}

/** Guests never get the permissions their model can't take (no tasks, no leads, …) — whatever a row says. */
function guestSafe(role: string | null | undefined, set: Set<PermissionKey>) {
  if (role === "guest") for (const p of [...set]) if (!guestAllowed(p)) set.delete(p);
  return set;
}

/** The set of permissions for a built-in role (with the organisation's override) plus an optional custom role. */
export function resolvePermissions(role: string | null | undefined, custom?: Pick<CustomRole, "grants" | "revokes"> | null, override?: RoleOverride | null): Set<PermissionKey> {
  if (role === "owner" || role === "admin") return new Set(PERMISSION_KEYS);
  const base = builtinFor(role, override);
  if (custom) {
    for (const g of custom.grants) if (isPermissionKey(g)) base.add(g);
    for (const r of custom.revokes) if (isPermissionKey(r)) base.delete(r);
  }
  return guestSafe(role, base);
}

/** Grants/revokes that turn the base role's permissions (in this organisation: `base`) into exactly `wanted`. */
export function diffFromBase(baseRole: CustomBaseRole, wanted: Iterable<string>, base: Iterable<PermissionKey> = BUILTIN_PERMISSIONS[baseRole]) {
  const want = new Set([...wanted].filter(isPermissionKey));
  const b = new Set(base);
  return { grants: [...want].filter((p) => !b.has(p)), revokes: [...b].filter((p) => !want.has(p)) };
}

/** The organisation's overrides for Manager / Member / Guest (missing = the code's defaults). */
export async function roleOverrides(db: Db | Tx, organizationId: string): Promise<Map<EditableRole, RoleOverride>> {
  const rows = await db
    .select({ role: schema.orgRoleDefaults.role, grants: schema.orgRoleDefaults.grants, revokes: schema.orgRoleDefaults.revokes })
    .from(schema.orgRoleDefaults)
    .where(eq(schema.orgRoleDefaults.organizationId, organizationId));
  const out = new Map<EditableRole, RoleOverride>();
  for (const r of rows) if (isEditableRole(r.role)) out.set(r.role, { grants: r.grants, revokes: r.revokes });
  return out;
}

/** Someone's active membership + custom role (null if not an active member). */
export async function memberAccess(db: Db | Tx, organizationId: string, userId: string) {
  const [m] = await db
    .select({ role: schema.members.role, external: schema.members.external })
    .from(schema.members)
    .where(and(eq(schema.members.organizationId, organizationId), eq(schema.members.userId, userId), isNull(schema.members.deactivatedAt)))
    .limit(1);
  if (!m) return null;
  const [c] = await db
    .select({ role: schema.orgRoles })
    .from(schema.memberCustomRoles)
    .innerJoin(schema.orgRoles, eq(schema.orgRoles.id, schema.memberCustomRoles.roleId))
    .where(and(eq(schema.memberCustomRoles.organizationId, organizationId), eq(schema.memberCustomRoles.userId, userId)))
    .limit(1);
  const custom = m.role === "owner" || m.role === "admin" ? null : (c?.role ?? null);
  const override = isEditableRole(m.role) ? ((await roleOverrides(db, organizationId)).get(m.role) ?? null) : null;
  return { role: m.role, external: m.external, custom, permissions: resolvePermissions(m.role, custom, override) };
}

/** All permissions of one person (empty set if they aren't an active member). */
export async function permissionsOf(db: Db | Tx, organizationId: string, userId: string): Promise<Set<PermissionKey>> {
  return (await memberAccess(db, organizationId, userId))?.permissions ?? new Set();
}

/** May this person do `perm` in this organisation? */
export async function can(db: Db | Tx, organizationId: string, userId: string, perm: PermissionKey): Promise<boolean> {
  if (!userId) return false;
  return (await permissionsOf(db, organizationId, userId)).has(perm);
}
/** Same as can() — use this name where roles.ts's can(role, permission) is imported too. */
export const hasPermission = can;
