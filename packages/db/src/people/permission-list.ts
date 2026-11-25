/**
 * Named permissions (R2-5) — plain lists, safe to import in the browser (`@connect/db/permissions`).
 * The database side (can(), custom roles) is in ./permissions.ts.
 */
import type { Role } from "../roles";

export const PERMISSION_KEYS = [
  "create_channels",
  "invite_people",
  "manage_projects",
  "pin_messages",
  "delete_any_message",
  "see_all_leads",
  "assign_leads",
  "view_dashboard",
  "export_data",
  "manage_integrations",
] as const;
export type PermissionKey = (typeof PERMISSION_KEYS)[number];

/** Plain labels for Settings → Roles. */
export const PERMISSION_INFO: Record<PermissionKey, { group: "Chat" | "Work" | "Leads" | "Organisation"; label: string; desc: string }> = {
  create_channels: { group: "Chat", label: "Create channels", desc: "Start new public or private channels. Settings → Chat can still limit this to admins." },
  pin_messages: { group: "Chat", label: "Pin messages", desc: "Pin messages to the top of a channel." },
  delete_any_message: { group: "Chat", label: "Delete anyone’s message", desc: "Remove other people’s messages, not just their own." },
  manage_projects: { group: "Work", label: "Create and manage projects", desc: "Create task projects and change their settings." },
  view_dashboard: { group: "Work", label: "See the manager dashboard", desc: "Open Tasks → Manager dashboard for their teams." },
  see_all_leads: { group: "Leads", label: "See others’ leads", desc: "See more than their own leads. Managers see their team’s; Settings → Lead access sets exactly who sees what." },
  assign_leads: { group: "Leads", label: "Assign leads", desc: "Give leads to people and take them back." },
  invite_people: { group: "Organisation", label: "Invite people", desc: "Send invites from Members (as Member or Guest)." },
  export_data: { group: "Organisation", label: "Export all data", desc: "Download a full copy of the workspace (Settings → Export)." },
  manage_integrations: { group: "Organisation", label: "Manage integrations", desc: "Add apps, API keys and webhooks." },
};

/** What each built-in role can do by default. Owners and admins: everything. */
export const BUILTIN_PERMISSIONS: Record<Role, readonly PermissionKey[]> = {
  owner: PERMISSION_KEYS,
  admin: PERMISSION_KEYS,
  manager: ["create_channels", "manage_projects", "pin_messages", "see_all_leads", "assign_leads", "view_dashboard"],
  member: ["create_channels", "manage_projects", "pin_messages"],
  guest: [],
};

/** Custom roles start from one of these (never owner or admin). */
export const CUSTOM_BASE_ROLES = ["member", "manager", "guest"] as const;
export type CustomBaseRole = (typeof CUSTOM_BASE_ROLES)[number];
export const isCustomBaseRole = (r: unknown): r is CustomBaseRole => typeof r === "string" && (CUSTOM_BASE_ROLES as readonly string[]).includes(r);

export const isPermissionKey = (p: unknown): p is PermissionKey => typeof p === "string" && (PERMISSION_KEYS as readonly string[]).includes(p);

