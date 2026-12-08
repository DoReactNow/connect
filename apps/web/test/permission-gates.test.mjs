import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { canChangeProject, navAccess, NO_PERMISSION, settingsAccess, taskAccess } from "../src/lib/permission-gates.ts";

// The code's defaults per built-in role — the same list Settings → Roles starts from
import { BUILTIN_PERMISSIONS, PERMISSION_KEYS } from "../../../packages/db/src/people/permission-list.ts";
const ALL = PERMISSION_KEYS;
const DEFAULTS = BUILTIN_PERMISSIONS;
const perms = (list) => new Set(list);

describe("permission gates", () => {
  it("main menu matches today's role rules with nobody's permissions changed", () => {
    // Tasks: everyone but guests · Team: owners, admins, managers · Apps: owners and admins
    assert.deepEqual(navAccess(perms(DEFAULTS.admin)), { tasks: true, taskDashboard: true, team: true, apps: true });
    assert.deepEqual(navAccess(perms(DEFAULTS.manager)), { tasks: true, taskDashboard: true, team: true, apps: false });
    assert.deepEqual(navAccess(perms(DEFAULTS.member)), { tasks: true, taskDashboard: false, team: false, apps: false });
    assert.deepEqual(navAccess(perms(DEFAULTS.guest)), { tasks: false, taskDashboard: false, team: false, apps: false });
  });

  it("follows the permissions when an organisation changes them", () => {
    // Member without "Use tasks": no Tasks; member given the dashboards: Team, and the task dashboard only with tasks
    assert.equal(navAccess(perms(DEFAULTS.member.filter((p) => p !== "use_tasks"))).tasks, false);
    assert.deepEqual(navAccess(perms(["view_dashboard"])), { tasks: false, taskDashboard: false, team: true, apps: false });
    assert.equal(navAccess(perms([...DEFAULTS.member, "manage_integrations"])).apps, true);
  });

  it("Tasks menu: New project, Automations and Manager dashboard by permission", () => {
    assert.deepEqual(taskAccess(perms(DEFAULTS.manager)), { newProject: true, automations: true, dashboard: true });
    assert.deepEqual(taskAccess(perms(DEFAULTS.member)), { newProject: true, automations: false, dashboard: false });
    assert.deepEqual(taskAccess(perms(["use_tasks"])), { newProject: false, automations: false, dashboard: false });
  });

  it("project settings stay with org admins, the project's admins and its creator", () => {
    assert.equal(canChangeProject({ isOrgAdmin: true, isProjectAdmin: false, isCreator: false }), true);
    assert.equal(canChangeProject({ isOrgAdmin: false, isProjectAdmin: true, isCreator: false }), true);
    assert.equal(canChangeProject({ isOrgAdmin: false, isProjectAdmin: false, isCreator: true }), true);
    assert.equal(canChangeProject({ isOrgAdmin: false, isProjectAdmin: false, isCreator: false }), false);
  });

  it("Settings menu: Invite (non-admins), Export and Integrations by permission", () => {
    assert.deepEqual(settingsAccess(perms(DEFAULTS.admin), true), { invite: false, export: true, integrations: true });
    assert.deepEqual(settingsAccess(perms(DEFAULTS.member), false), { invite: false, export: false, integrations: false });
    assert.deepEqual(settingsAccess(perms(["invite_people", "export_data", "manage_integrations"]), false), { invite: true, export: true, integrations: true });
  });

  it("has a plain message for every permission", () => {
    for (const p of ALL) assert.ok(NO_PERMISSION[p] && NO_PERMISSION[p].length > 10, p);
    assert.equal(NO_PERMISSION.use_tasks, "You don't have access to tasks — ask an admin");
  });
});
