import "server-only";
import { redirect } from "next/navigation";
import { getDb } from "@connect/db";
import { permissionsOf, type PermissionKey } from "@connect/db/people";
import { apiAuth } from "./access";
import { NO_PERMISSION } from "./permission-gates";
import { requireOrg } from "./session";

/**
 * Named permissions (Settings → Roles) for pages, server actions and API routes. Always goes through
 * permissionsOf(), which applies the organisation's own changes to Manager / Member / Guest and custom roles.
 */

/** Pages: signed in + every listed permission, else off to `fallback`. Returns the context with `perms`. */
export async function requirePermission(perm: PermissionKey | PermissionKey[], fallback = "/") {
  const ctx = await requireOrg();
  const perms = await permissionsOf(getDb(), ctx.org.id, ctx.user.id);
  if (![perm].flat().every((p) => perms.has(p))) redirect(fallback);
  return { ...ctx, perms };
}

/** API routes (website + phone): apiAuth + every listed permission, else 403 with a plain message. */
export async function apiPermission(perm: PermissionKey | PermissionKey[]) {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const perms = await permissionsOf(getDb(), a.orgId, a.s.user.id);
  const missing = [perm].flat().find((p) => !perms.has(p));
  if (missing) return Response.json({ error: NO_PERMISSION[missing], code: "no_permission", permission: missing }, { status: 403 });
  return { ...a, perms };
}
