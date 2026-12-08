/**
 * Named permissions (R2-5) — plain lists, safe to import in the browser (`@connect/db/permissions`).
 * The database side (can(), custom roles) is in ./permissions.ts.
 */
import type { Role } from "../roles";

export const PERMISSION_KEYS = [
  "create_channels",
  "pin_messages",
  "delete_any_message",
  "use_tasks",
  "manage_projects",
  "manage_automations",
  "view_dashboard",
  "use_leads",
  "see_all_leads",
  "assign_leads",
  "invite_people",
  "export_data",
  "manage_integrations",
] as const;
export type PermissionKey = (typeof PERMISSION_KEYS)[number];

/**
 * Plain labels for Settings → Roles. `guests: false` = can't be given to guests (the guest model — only the channels
 * they're added to, no tasks or leads — depends on it); the Roles page shows those boxes locked for Guest.
 */
export const PERMISSION_INFO: Record<PermissionKey, { group: "Chat" | "Work" | "Leads" | "Organisation"; label: string; desc: string; guests: boolean }> = {
  create_channels: { group: "Chat", label: "Create channels", desc: "Start new public or private channels. Settings → Chat can still limit this to admins.", guests: false },
  pin_messages: { group: "Chat", label: "Pin messages", desc: "Pin messages to the top of a channel.", guests: true },
  delete_any_message: { group: "Chat", label: "Delete anyone’s message", desc: "Remove other people’s messages, not just their own.", guests: false },
  use_tasks: { group: "Work", label: "Use tasks", desc: "Create, see and work on tasks (the Tasks area).", guests: false },
  manage_projects: { group: "Work", label: "Create and manage projects", desc: "Create task projects and change their settings.", guests: false },
  manage_automations: { group: "Work", label: "Set up task automations", desc: "Create, switch off and delete Tasks → Automations.", guests: false },
  view_dashboard: { group: "Work", label: "See the manager dashboards", desc: "Open Tasks → Manager dashboard and Team for the people they can see.", guests: false },
  use_leads: { group: "Leads", label: "Work on leads", desc: "Use the Leads area and work on leads assigned to them (when Leads is switched on).", guests: false },
  see_all_leads: { group: "Leads", label: "See others’ leads", desc: "See more than their own leads. Managers see their team’s; Settings → Lead access sets exactly who sees what.", guests: false },
  assign_leads: { group: "Leads", label: "Assign leads", desc: "Give leads to people and take them back.", guests: false },
  invite_people: { group: "Organisation", label: "Invite people", desc: "Send invites from Members (as Member or Guest).", guests: false },
  export_data: { group: "Organisation", label: "Export all data", desc: "Download a full copy of the workspace (Settings → Export).", guests: false },
  manage_integrations: { group: "Organisation", label: "Manage integrations", desc: "Add apps, API keys and webhooks.", guests: false },
};

/** Can a guest be given this permission? */
export const guestAllowed = (p: PermissionKey) => PERMISSION_INFO[p].guests;

/**
 * Shown on Settings → Roles as locked rows (not permissions anyone can change): what everyone can always do, and what
 * stays with owners and admins so an organisation can never lock itself out.
 */
export const FIXED_RULES: readonly { label: string; desc?: string; who: "everyone" | "not_guests" | "admins" }[] = [
  { label: "Send messages, react, start direct messages", who: "everyone" },
  { label: "See and join public channels", desc: "Guests only see the channels they’re added to.", who: "not_guests" },
  { label: "Change roles, deactivate and remove people", desc: "Only an owner can make, change or remove an owner.", who: "admins" },
  { label: "Change settings, teams, features and IP access", who: "admins" },
  { label: "Require two-step sign-in and read the audit log", who: "admins" },
];

/**
 * What each built-in role can do by default (the code's defaults — an organisation can change Manager / Member / Guest
 * on Settings → Roles, stored in org_role_defaults). Owners and admins: everything, always.
 */
export const BUILTIN_PERMISSIONS: Record<Role, readonly PermissionKey[]> = {
  owner: PERMISSION_KEYS,
  admin: PERMISSION_KEYS,
  manager: ["create_channels", "pin_messages", "use_tasks", "manage_projects", "manage_automations", "view_dashboard", "use_leads", "see_all_leads", "assign_leads"],
  member: ["create_channels", "pin_messages", "use_tasks", "manage_projects", "use_leads"],
  guest: [],
};

/** Built-in roles an organisation can change on Settings → Roles (owners and admins always have everything). */
export const EDITABLE_ROLES = ["manager", "member", "guest"] as const;
export type EditableRole = (typeof EDITABLE_ROLES)[number];
export const isEditableRole = (r: unknown): r is EditableRole => typeof r === "string" && (EDITABLE_ROLES as readonly string[]).includes(r);

/** Custom roles start from one of these (never owner or admin). */
export const CUSTOM_BASE_ROLES = ["member", "manager", "guest"] as const;
export type CustomBaseRole = (typeof CUSTOM_BASE_ROLES)[number];
export const isCustomBaseRole = (r: unknown): r is CustomBaseRole => typeof r === "string" && (CUSTOM_BASE_ROLES as readonly string[]).includes(r);

export const isPermissionKey = (p: unknown): p is PermissionKey => typeof p === "string" && (PERMISSION_KEYS as readonly string[]).includes(p);

