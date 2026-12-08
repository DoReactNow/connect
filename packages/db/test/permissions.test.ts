/**
 * Settings → Roles (2026-12-09): built-in role defaults, an organisation's changes to Manager / Member / Guest, custom
 * roles on top, and guests never getting the permissions their model can't take.
 *   node --import tsx --test test/permissions.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { builtinFor, diffFromBase, resolvePermissions } from "../src/people/permissions";
import { BUILTIN_PERMISSIONS, PERMISSION_KEYS } from "../src/people/permission-list";

const has = (s: Set<string>, ...k: string[]) => k.every((x) => s.has(x));

test("owners and admins always have everything, whatever an override says", () => {
  for (const r of ["owner", "admin"]) {
    assert.equal(builtinFor(r, { grants: [], revokes: [...PERMISSION_KEYS] }).size, PERMISSION_KEYS.length);
    assert.equal(resolvePermissions(r, { grants: [], revokes: ["use_tasks"] }).size, PERMISSION_KEYS.length);
  }
});

test("no override = the code's defaults (today's behaviour)", () => {
  for (const r of ["manager", "member", "guest"] as const) assert.deepEqual([...builtinFor(r)].sort(), [...BUILTIN_PERMISSIONS[r]].sort());
  assert.ok(has(builtinFor("member"), "use_tasks", "use_leads", "create_channels"));
  assert.ok(!builtinFor("member").has("view_dashboard"));
  assert.ok(has(builtinFor("manager"), "view_dashboard", "manage_automations", "assign_leads"));
});

test("an organisation can switch a permission on or off for Manager / Member", () => {
  const m = builtinFor("member", { grants: ["view_dashboard"], revokes: ["create_channels"] });
  assert.ok(m.has("view_dashboard"));
  assert.ok(!m.has("create_channels"));
  const g = builtinFor("manager", { grants: [], revokes: ["assign_leads"] });
  assert.ok(!g.has("assign_leads") && g.has("see_all_leads"));
});

test("unknown permission names in a row are ignored", () => {
  const m = builtinFor("member", { grants: ["delete_everything"], revokes: ["nope"] });
  assert.deepEqual([...m].sort(), [...BUILTIN_PERMISSIONS.member].sort());
});

test("guests never get guest-locked permissions — not from an override, not from a custom role", () => {
  const g = builtinFor("guest", { grants: ["use_tasks", "use_leads", "pin_messages"], revokes: [] });
  assert.ok(g.has("pin_messages"));
  assert.ok(!g.has("use_tasks") && !g.has("use_leads"));
  const c = resolvePermissions("guest", { grants: ["see_all_leads", "create_channels", "pin_messages"], revokes: [] });
  assert.ok(c.has("pin_messages") && !c.has("see_all_leads") && !c.has("create_channels"));
});

test("custom roles start from the role as the organisation has it, then their own changes", () => {
  const override = { grants: ["view_dashboard"], revokes: ["manage_projects"] };
  const p = resolvePermissions("member", { grants: ["assign_leads"], revokes: ["pin_messages"] }, override);
  assert.ok(has(p, "view_dashboard", "assign_leads"));
  assert.ok(!p.has("manage_projects") && !p.has("pin_messages"));
});

test("diffFromBase measures against the organisation's starting role", () => {
  const base = builtinFor("member", { grants: ["view_dashboard"], revokes: [] });
  const d = diffFromBase("member", [...base, "export_data"], base);
  assert.deepEqual(d, { grants: ["export_data"], revokes: [] });
  // Same wanted list against the code defaults would also record view_dashboard as a grant
  assert.ok(diffFromBase("member", [...base, "export_data"]).grants.includes("view_dashboard"));
});
