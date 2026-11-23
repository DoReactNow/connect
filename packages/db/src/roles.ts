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
