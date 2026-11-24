import { getDb, isFeatureOn } from "@connect/db";
import { apiAuth } from "./access";

/** apiAuth + leads access (feature on, not a guest). Members see only their own leads. */
export async function apiLeads() {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  if (a.role === "guest" || !(await isFeatureOn(getDb(), a.orgId, "leads"))) return Response.json({ error: "Leads aren't available for you" }, { status: 403 });
  const canManage = ["owner", "admin", "manager"].includes(a.role);
  return { ...a, canManage, onlyUserId: canManage ? undefined : a.s.user.id };
}
