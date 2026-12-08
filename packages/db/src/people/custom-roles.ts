/**
 * Custom roles (R2-5): create / edit / delete an organisation's own roles and give one to a person.
 * Owners and admins only. Every change is in the audit log.
 */
import { and, asc, eq, inArray, ne, sql } from "drizzle-orm";
import { audit, schema, withOrg, type Db } from "../index";
import { isAdminRole } from "../roles";
import { changeRole, PeopleError, type Actor } from "./core";
import { builtinFor, BUILTIN_PERMISSIONS, diffFromBase, isCustomBaseRole, resolvePermissions, roleOverrides, type CustomBaseRole, type PermissionKey } from "./permissions";

export type CustomRoleRow = {
  id: string;
  name: string;
  description: string | null;
  baseRole: CustomBaseRole;
  grants: PermissionKey[];
  revokes: PermissionKey[];
  permissions: PermissionKey[];
  members: number;
};

function assertAdmin(actor: Actor) {
  if (!isAdminRole(actor.role)) throw new PeopleError("Only owners and admins can manage roles", 403);
}

export async function listCustomRoles(orgId: string): Promise<CustomRoleRow[]> {
  return withOrg(orgId, async (tx) => {
    const rows = await tx
      .select({ r: schema.orgRoles, members: sql<number>`(select count(*)::int from member_custom_roles m where m.role_id = ${schema.orgRoles.id})` })
      .from(schema.orgRoles)
      .where(eq(schema.orgRoles.organizationId, orgId))
      .orderBy(asc(schema.orgRoles.name));
    const overrides = await roleOverrides(tx, orgId); // the starting role as this organisation set it up
    return rows.map(({ r, members }) => {
      const baseRole = isCustomBaseRole(r.baseRole) ? r.baseRole : "member";
      return {
        id: r.id,
        name: r.name,
        description: r.description,
        baseRole,
        grants: r.grants as PermissionKey[],
        revokes: r.revokes as PermissionKey[],
        permissions: [...resolvePermissions(baseRole, r, overrides.get(baseRole))],
        members: Number(members),
      };
    });
  });
}

/** userId → custom role id, for the Members list. */
export async function customRoleAssignments(orgId: string): Promise<Map<string, string>> {
  const rows = await withOrg(orgId, (tx) =>
    tx.select({ userId: schema.memberCustomRoles.userId, roleId: schema.memberCustomRoles.roleId }).from(schema.memberCustomRoles).where(eq(schema.memberCustomRoles.organizationId, orgId)),
  );
  return new Map(rows.map((r) => [r.userId, r.roleId]));
}

/**
 * Create (no id) or update a custom role. `permissions` is the full list the role should have; it is stored as
 * grants/revokes against the starting role, so a later change to the built-in defaults still flows through.
 */
export async function saveCustomRole(
  db: Db,
  orgId: string,
  actor: Actor,
  input: { id?: string | null; name: string; description?: string | null; baseRole: string; permissions: string[] },
) {
  assertAdmin(actor);
  const name = input.name.trim().replace(/\s+/g, " ").slice(0, 40);
  if (name.length < 2) throw new PeopleError("Give the role a name (2–40 characters)");
  if (["owner", "admin", "manager", "member", "guest", "client"].includes(name.toLowerCase())) throw new PeopleError(`“${name}” is a built-in role — pick another name`);
  if (!isCustomBaseRole(input.baseRole)) throw new PeopleError("Start from Member, Manager or Guest");
  const baseRole = input.baseRole;
  // Stored against the starting role as this organisation has it, so the role ends up with exactly these permissions
  const base = builtinFor(baseRole, (await withOrg(orgId, (tx) => roleOverrides(tx, orgId))).get(baseRole));
  const { grants, revokes } = diffFromBase(baseRole, input.permissions, base);
  const description = input.description?.trim().slice(0, 200) || null;
  const saved = await withOrg(orgId, async (tx) => {
    const clash = await tx
      .select({ id: schema.orgRoles.id })
      .from(schema.orgRoles)
      .where(and(eq(schema.orgRoles.organizationId, orgId), sql`lower(${schema.orgRoles.name}) = ${name.toLowerCase()}`, input.id ? ne(schema.orgRoles.id, input.id) : undefined))
      .limit(1);
    if (clash.length) throw new PeopleError(`There’s already a role called “${name}”`, 409);
    if (input.id) {
      const [prev] = await tx.select().from(schema.orgRoles).where(and(eq(schema.orgRoles.id, input.id), eq(schema.orgRoles.organizationId, orgId)));
      if (!prev) throw new PeopleError("Role not found", 404);
      const [row] = await tx.update(schema.orgRoles).set({ name, description, baseRole, grants, revokes }).where(eq(schema.orgRoles.id, input.id)).returning();
      const holders = prev.baseRole !== baseRole ? (await tx.select({ userId: schema.memberCustomRoles.userId }).from(schema.memberCustomRoles).where(eq(schema.memberCustomRoles.roleId, input.id))).map((h) => h.userId) : [];
      return { row: row!, created: false, holders };
    }
    const [row] = await tx.insert(schema.orgRoles).values({ organizationId: orgId, name, description, baseRole, grants, revokes }).returning();
    return { row: row!, created: true, holders: [] as string[] };
  });
  // Starting role changed: move the people who have it to the new built-in role (never owners/admins).
  if (saved.holders.length)
    await db
      .update(schema.members)
      .set({ role: baseRole })
      .where(and(eq(schema.members.organizationId, orgId), inArray(schema.members.userId, saved.holders), sql`${schema.members.role} not in ('owner', 'admin')`));
  await audit(db, {
    organizationId: orgId,
    actorUserId: actor.userId,
    action: saved.created ? "role.created" : "role.updated",
    targetType: "role",
    targetId: saved.row.id,
    ipAddress: actor.ip ?? null,
    data: { name, baseRole, grants, revokes },
  });
  return saved.row;
}

/** Delete a custom role. People who had it keep their built-in (starting) role. */
export async function deleteCustomRole(db: Db, orgId: string, actor: Actor, id: string) {
  assertAdmin(actor);
  const gone = await withOrg(orgId, (tx) => tx.delete(schema.orgRoles).where(and(eq(schema.orgRoles.id, id), eq(schema.orgRoles.organizationId, orgId))).returning());
  if (!gone.length) throw new PeopleError("Role not found", 404);
  await audit(db, { organizationId: orgId, actorUserId: actor.userId, action: "role.deleted", targetType: "role", targetId: id, ipAddress: actor.ip ?? null, data: { name: gone[0]!.name } });
}

/**
 * Give someone a custom role (or none). Their built-in role becomes the custom role's starting role, through
 * changeRole() — so the usual rules apply (not yourself, only owners change owners, keep one owner).
 */
export async function assignCustomRole(db: Db, orgId: string, actor: Actor, userId: string, roleId: string | null) {
  assertAdmin(actor);
  if (!roleId) {
    await withOrg(orgId, (tx) => tx.delete(schema.memberCustomRoles).where(and(eq(schema.memberCustomRoles.organizationId, orgId), eq(schema.memberCustomRoles.userId, userId))));
    await audit(db, { organizationId: orgId, actorUserId: actor.userId, action: "role.unassigned", targetType: "user", targetId: userId, ipAddress: actor.ip ?? null });
    return;
  }
  const role = await withOrg(orgId, async (tx) => (await tx.select().from(schema.orgRoles).where(and(eq(schema.orgRoles.id, roleId), eq(schema.orgRoles.organizationId, orgId))))[0]);
  if (!role) throw new PeopleError("Role not found", 404);
  await changeRole(db, orgId, actor, userId, role.baseRole, { keepCustomRole: true });
  await withOrg(orgId, (tx) =>
    tx
      .insert(schema.memberCustomRoles)
      .values({ organizationId: orgId, userId, roleId })
      .onConflictDoUpdate({ target: [schema.memberCustomRoles.organizationId, schema.memberCustomRoles.userId], set: { roleId } }),
  );
  await audit(db, { organizationId: orgId, actorUserId: actor.userId, action: "role.assigned", targetType: "user", targetId: userId, ipAddress: actor.ip ?? null, data: { roleId, name: role.name } });
}

/** Default permission list of a starting role (for the "Create role" form). */
export const defaultsFor = (base: CustomBaseRole) => [...BUILTIN_PERMISSIONS[base]];
