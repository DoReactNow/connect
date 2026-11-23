/**
 * Roles and what they may do inside an organisation. Shared by server (auth.ts) and browser (auth-client.ts).
 * Owner > Admin > Manager > Member > Guest.
 */
import { createAccessControl } from "better-auth/plugins/access";
import { adminAc, defaultStatements, memberAc, ownerAc } from "better-auth/plugins/organization/access";

export const statements = {
  ...defaultStatements,
  feature: ["toggle"],
  audit: ["read"],
  task: ["assign"],
} as const;

export const ac = createAccessControl(statements);

export const roles = {
  owner: ac.newRole({ ...ownerAc.statements, feature: ["toggle"], audit: ["read"], task: ["assign"] }),
  admin: ac.newRole({ ...adminAc.statements, feature: ["toggle"], audit: ["read"], task: ["assign"] }),
  manager: ac.newRole({ ...memberAc.statements, task: ["assign"] }),
  member: ac.newRole({ ...memberAc.statements }),
  guest: ac.newRole({ ac: [] }),
};
