import { getDb, isFeatureOn } from "@connect/db";
import { permissionsOf } from "@connect/db/people";
import { apiAuth } from "./access";

/** apiAuth + leads access (feature on, not a guest). Members see only their own leads. */
export async function apiLeads() {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  if (a.role === "guest" || !(await isFeatureOn(getDb(), a.orgId, "leads"))) return Response.json({ error: "Leads aren't available for you" }, { status: 403 });
  // Custom roles (R2-5): "Assign leads" / "See all leads" (built-in: owners, admins, managers)
  const perms = await permissionsOf(getDb(), a.orgId, a.s.user.id);
  return { ...a, canManage: perms.has("assign_leads"), onlyUserId: perms.has("see_all_leads") ? undefined : a.s.user.id };
}
