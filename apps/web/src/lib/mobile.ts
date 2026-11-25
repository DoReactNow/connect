import { getDb, isFeatureOn } from "@connect/db";
import { leadScopeOf } from "@connect/db/leads";
import { apiAuth } from "./access";

/** apiAuth + leads access (feature on, not a guest, Lead access not "No access"). `scope` = which leads they see. */
export async function apiLeads() {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  if (a.role === "guest" || !(await isFeatureOn(getDb(), a.orgId, "leads"))) return Response.json({ error: "Leads aren't available for you" }, { status: 403 });
  const scope = await leadScopeOf(getDb(), a.orgId, a.s.user.id);
  if (scope.level === "none") return Response.json({ error: "Leads aren't available for you" }, { status: 403 });
  return { ...a, scope, canManage: scope.canAssign };
}
