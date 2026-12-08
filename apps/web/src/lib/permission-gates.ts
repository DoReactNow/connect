/**
 * Plain rules for the named permissions (Settings → Roles): what each one opens in the website's menus, and the
 * message shown when someone tries without it. No server imports, so the browser and the tests can use it too.
 * The permission sets themselves come from permissionsOf() / memberAccess() in @connect/db/people.
 */
import type { PermissionKey } from "@connect/db/permissions";

/** Anything with `.has(key)` — a Set from permissionsOf(), or a test double. */
export type Perms = { has(p: PermissionKey): boolean };

/** What to say when someone is missing a permission (plain words, the same on the website and the phone). */
export const NO_PERMISSION: Record<PermissionKey, string> = {
  create_channels: "You don't have permission to create channels — ask an admin",
  pin_messages: "You don't have permission to pin messages — ask an admin",
  delete_any_message: "You can only delete your own messages",
  use_tasks: "You don't have access to tasks — ask an admin",
  manage_projects: "You don't have permission to create projects — ask an admin",
  manage_automations: "You don't have permission to set up task automations — ask an admin",
  view_dashboard: "You don't have permission to see the manager dashboards — ask an admin",
  use_leads: "Leads aren't available for you",
  see_all_leads: "You can only see your own leads",
  assign_leads: "You don't have permission to assign leads — ask an admin",
  invite_people: "You don't have permission to invite people — ask an admin",
  export_data: "You don't have permission to export the workspace — ask an admin",
  manage_integrations: "You don't have permission to manage integrations — ask an admin",
};

/** Main menu (rail, phone-width account menu): which areas to show. */
export function navAccess(perms: Perms) {
  const tasks = perms.has("use_tasks");
  return {
    tasks,
    /** Tasks → Manager dashboard (inside Tasks, so it needs both). */
    taskDashboard: tasks && perms.has("view_dashboard"),
    /** Team page (/team). */
    team: perms.has("view_dashboard"),
    /** Apps = Settings → Integrations / API keys and webhooks. */
    apps: perms.has("manage_integrations"),
  };
}
export type NavAccess = ReturnType<typeof navAccess>;

/** Inside Tasks: which menu items and buttons to show. */
export function taskAccess(perms: Perms) {
  return {
    newProject: perms.has("manage_projects"),
    automations: perms.has("manage_automations"),
    dashboard: perms.has("view_dashboard"),
  };
}
export type TaskAccess = ReturnType<typeof taskAccess>;

/**
 * May this person change a project's settings or archive it? Unchanged from before the named permissions: org
 * owners/admins, the project's own admins and whoever made it. "Create and manage projects" decides who may make new
 * projects; it doesn't let someone change other people's projects (every Member has it by default).
 */
export function canChangeProject(p: { isOrgAdmin: boolean; isProjectAdmin: boolean; isCreator: boolean }) {
  return p.isOrgAdmin || p.isProjectAdmin || p.isCreator;
}

/** Settings menu entries that depend on a named permission (admin-only pages stay admin-only). */
export function settingsAccess(perms: Perms, admin: boolean) {
  return {
    /** Non-admins with "Invite people" get their own Invite page (admins use Members). */
    invite: !admin && perms.has("invite_people"),
    export: perms.has("export_data"),
    integrations: perms.has("manage_integrations"),
  };
}
