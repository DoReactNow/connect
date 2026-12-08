/**
 * Settings → Roles end to end (2026-12-09): an admin switches permissions for a built-in role, people with that role
 * (and custom roles starting from it) follow straight away, non-admins can't change anything, Reset goes back to the
 * defaults, every change is audit-logged, and "Work on leads" off means no Leads at all.
 *   node --import tsx --test test/role-defaults.test.ts   (DATABASE_URL = a migrated, disposable database)
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import { closeDb, getDb, schema } from "../src/index";
import { can, permissionsOf } from "../src/people/permissions";
import { listRoleDefaults, resetRolePermissions, setRolePermission } from "../src/people/role-defaults";
import { assignCustomRole, listCustomRoles, saveCustomRole } from "../src/people/custom-roles";
import { leadScopeOf } from "../src/leads/access";

const db = getDb();
const run = Date.now().toString(36);
const A = `rd_${run}`, B = `rdb_${run}`;
const admin = `rd_admin_${run}`, member = `rd_mem_${run}`, member2 = `rd_mem2_${run}`, guest = `rd_guest_${run}`, other = `rd_other_${run}`;
const asAdmin = { userId: admin, role: "admin" };

before(async () => {
  await db.insert(schema.organizations).values([{ id: A, name: "A", slug: `rda-${run}` }, { id: B, name: "B", slug: `rdb-${run}` }]);
  await db.insert(schema.users).values([admin, member, member2, guest, other].map((id) => ({ id, name: id, email: `${id}@t.test` })));
  await db.insert(schema.members).values([
    { id: `${admin}m`, organizationId: A, userId: admin, role: "admin" },
    { id: `${member}m`, organizationId: A, userId: member, role: "member" },
    { id: `${member2}m`, organizationId: A, userId: member2, role: "member" },
    { id: `${guest}m`, organizationId: A, userId: guest, role: "guest" },
    { id: `${other}m`, organizationId: B, userId: other, role: "member" },
  ]);
});
after(() => closeDb());

test("switching a permission on for Member applies to every member at once — and only in that organisation", async () => {
  assert.equal(await can(db, A, member, "view_dashboard"), false);
  await setRolePermission(db, A, asAdmin, "member", "view_dashboard", true);
  assert.equal(await can(db, A, member, "view_dashboard"), true);
  assert.equal(await can(db, A, member2, "view_dashboard"), true);
  assert.equal(await can(db, B, other, "view_dashboard"), false);
  const row = (await listRoleDefaults(A)).find((r) => r.role === "member")!;
  assert.deepEqual(row.changed, ["view_dashboard"]);
});

test("switching a default off, then back on, leaves no change behind", async () => {
  await setRolePermission(db, A, asAdmin, "member", "create_channels", false);
  assert.equal(await can(db, A, member, "create_channels"), false);
  await setRolePermission(db, A, asAdmin, "member", "create_channels", true);
  assert.equal(await can(db, A, member, "create_channels"), true);
  const [r] = await db.select().from(schema.orgRoleDefaults).where(and(eq(schema.orgRoleDefaults.organizationId, A), eq(schema.orgRoleDefaults.role, "member")));
  assert.deepEqual({ grants: r!.grants, revokes: r!.revokes }, { grants: ["view_dashboard"], revokes: [] });
});

test("only owners and admins can change permissions; owner/admin columns and guest-locked boxes can't be changed", async () => {
  await assert.rejects(setRolePermission(db, A, { userId: member, role: "member" }, "member", "export_data", true), /Only owners and admins/);
  await assert.rejects(setRolePermission(db, A, asAdmin, "admin", "export_data", false), /always have every permission/);
  await assert.rejects(setRolePermission(db, A, asAdmin, "guest", "use_tasks", true), /Guests can’t be given/);
  await setRolePermission(db, A, asAdmin, "guest", "pin_messages", true);
  assert.equal(await can(db, A, guest, "pin_messages"), true);
});

test("a custom role starting from Member follows the organisation's Member, plus its own changes", async () => {
  const role = await saveCustomRole(db, A, asAdmin, { name: `Lead ${run}`, baseRole: "member", permissions: [...(await permissionsOf(db, A, member)), "assign_leads"] });
  await assignCustomRole(db, A, asAdmin, member2, role.id);
  const p = await permissionsOf(db, A, member2);
  assert.ok(p.has("assign_leads") && p.has("view_dashboard"));
  // Stored as a change against the organisation's Member — just the extra permission
  const [r] = await db.select().from(schema.orgRoles).where(eq(schema.orgRoles.id, role.id));
  assert.deepEqual({ grants: r!.grants, revokes: r!.revokes }, { grants: ["assign_leads"], revokes: [] });
  // Member changes flow through to the custom role
  await setRolePermission(db, A, asAdmin, "member", "export_data", true);
  assert.equal(await can(db, A, member2, "export_data"), true);
  assert.ok((await listCustomRoles(A)).find((x) => x.id === role.id)!.permissions.includes("export_data"));
});

test("“Work on leads” off = no Leads at all; on again = back to their own leads", async () => {
  assert.equal((await leadScopeOf(db, A, member)).level, "own");
  await setRolePermission(db, A, asAdmin, "member", "use_leads", false);
  assert.equal((await leadScopeOf(db, A, member)).level, "none");
  await setRolePermission(db, A, asAdmin, "member", "use_leads", true);
  assert.equal((await leadScopeOf(db, A, member)).level, "own");
});

test("Reset puts the role back to the defaults; every change is in the audit log", async () => {
  await resetRolePermissions(db, A, asAdmin, "member");
  assert.equal(await can(db, A, member, "view_dashboard"), false);
  assert.equal(await can(db, A, member, "export_data"), false);
  const log = await db.select().from(schema.auditLog).where(eq(schema.auditLog.organizationId, A));
  assert.ok(log.some((l) => l.action === "role.permission_changed"));
  assert.ok(log.some((l) => l.action === "role.permissions_reset"));
});
