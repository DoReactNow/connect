/** Roles inside an organisation, highest first. Enforced in the web app via Better Auth access control. */
export const ROLES = ["owner", "admin", "manager", "member", "guest"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  owner: "Owner",
  admin: "Admin",
  manager: "Manager",
  member: "Member",
  guest: "Guest",
};

export function isAdminRole(role: string | null | undefined): boolean {
  return role === "owner" || role === "admin";
}

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  owner: "Full control, including other owners",
  admin: "Manages people, settings and security",
  manager: "Assigns work and sees their teams’ dashboard",
  member: "Chats, creates tasks and projects",
  guest: "Only the channels they’re added to",
};

export function isRole(r: unknown): r is Role {
  return typeof r === "string" && (ROLES as readonly string[]).includes(r);
}

/** owner = 0 … guest = 4; unknown roles rank lowest. */
export function roleRank(role: string | null | undefined): number {
  const i = ROLES.indexOf(role as Role);
  return i < 0 ? ROLES.length : i;
}

/**
 * What each role can do (Phase 6 roles matrix). It describes the rules the app enforces today — the checks live
 * in the server code (isAdminRole, "not a guest", chat settings…). Settings → Roles is generated from this list,
 * and Phase 6 code checks permissions with `can()`. `note` explains rules that depend on an org setting.
 */
export const PERMISSIONS = [
  { key: "chat.send", group: "Chat", label: "Send messages, react, start direct messages", roles: ["owner", "admin", "manager", "member", "guest"] },
  { key: "chat.join_public", group: "Chat", label: "See and join public channels", roles: ["owner", "admin", "manager", "member"], note: "Guests only see channels they’re added to." },
  { key: "chat.create_channels", group: "Chat", label: "Create channels", roles: ["owner", "admin", "manager", "member"], note: "Settings → Chat can limit this to admins." },
  { key: "chat.delete_any", group: "Chat", label: "Delete anyone’s message", roles: ["owner", "admin"] },
  { key: "tasks.use", group: "Tasks", label: "Create tasks and projects", roles: ["owner", "admin", "manager", "member"] },
  { key: "tasks.automate", group: "Tasks", label: "Set up task automations", roles: ["owner", "admin", "manager"] },
  { key: "tasks.see_all", group: "Tasks", label: "See all work and the manager dashboard", roles: ["owner", "admin", "manager"], note: "A manager of a team sees that team’s work." },
  { key: "leads.own", group: "Leads", label: "Work on leads assigned to them", roles: ["owner", "admin", "manager", "member"], note: "Only when Leads is switched on." },
  { key: "leads.manage", group: "Leads", label: "See and reassign all leads", roles: ["owner", "admin", "manager"] },
  { key: "members.invite", group: "People", label: "Invite people and import a CSV", roles: ["owner", "admin"] },
  { key: "members.manage", group: "People", label: "Change roles, deactivate and remove people", roles: ["owner", "admin"], note: "Only an owner can make, change or remove an owner." },
  { key: "org.settings", group: "Organisation", label: "Change settings, teams, features and IP access", roles: ["owner", "admin"] },
  { key: "security.manage", group: "Organisation", label: "Require two-step sign-in and read the audit log", roles: ["owner", "admin"] },
] as const satisfies readonly { key: string; group: string; label: string; roles: readonly Role[]; note?: string }[];

export type Permission = (typeof PERMISSIONS)[number]["key"];

export function can(role: string | null | undefined, permission: Permission): boolean {
  const p = PERMISSIONS.find((x) => x.key === permission);
  return Boolean(p && (p.roles as readonly string[]).includes(role ?? ""));
}
