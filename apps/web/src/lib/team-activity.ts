import "server-only";
import { getDb, isFeatureOn, withOrg } from "@connect/db";
import { listOrgEvents, type TeamAccess } from "@connect/db/home";
import { memberAccess } from "@connect/db/people";
import { viewerFor } from "@connect/db/tasks";

/** What Activity shows someone: their tasks ("Use tasks"), and the Team list ("See the manager dashboards", Settings → Roles). */
export async function activityAccess(orgId: string, userId: string, before?: Date): Promise<{ tasksOn: boolean; team?: TeamAccess }> {
  const db = getDb();
  const [leadsFeature, tasksFeature, m] = await Promise.all([isFeatureOn(db, orgId, "leads"), isFeatureOn(db, orgId, "tasks"), memberAccess(db, orgId, userId)]);
  const tasksOn = tasksFeature && Boolean(m?.permissions.has("use_tasks"));
  if (!m || m.role === "guest" || !m.permissions.has("view_dashboard")) return { tasksOn };
  const viewer = await withOrg(orgId, (tx) => viewerFor(tx, orgId, userId, m.role));
  const leadsOn = leadsFeature && m.permissions.has("use_leads");
  return { tasksOn, team: { viewer, tasksOn, leadsOn, orgEvents: await listOrgEvents(db, orgId, { viewer, leadsOn }, { before }) } };
}
