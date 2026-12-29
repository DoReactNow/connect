import { and, asc, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { audit, getDb, schema, withOrg } from "@connect/db";
import { getLeadSettings, leadRevenueSql, leadScopeWhere, leadWonSql, maskLead } from "@connect/db/leads";
import { periodFrom, rangeWindow, RANGES } from "@/lib/lead-stats";
import { filterWhere, filtersFrom, requireLeads } from "@/lib/leads";
import { csvCell } from "@connect/shared/csv";

export const dynamic = "force-dynamic";

const esc = csvCell; // leads come from public website forms: formulas are neutralised

export async function GET(req: Request) {
  // Lead access: only people allowed to export (default admins + owners), only leads they can see; every export is in the audit log
  const { org, user, scope } = await requireLeads();
  if (!scope.canExport) return new Response("Forbidden", { status: 403 });
  const url = new URL(req.url);
  const sp: Record<string, string | undefined> = Object.fromEntries(url.searchParams);
  const period = periodFrom(sp);
  const { range } = period;
  if (sp.range && range !== "custom" && !(sp.range in RANGES)) return new Response("Bad range", { status: 400 });
  const filters = { ...filtersFrom(sp), q: undefined, from: undefined, to: undefined };
  const rows = await withOrg(org.id, async (tx) => {
    const settings = await getLeadSettings(tx, org.id);
    const w = rangeWindow(period, settings);
    return tx
      .select({
        number: schema.leads.number, ref: schema.leads.ref, site: schema.leadSources.name, kind: schema.leads.kind, status: schema.leads.status,
        name: schema.leads.name, phone: schema.leads.phone, email: schema.leads.email, part: schema.leads.partType, vehicle: schema.leads.vehicle,
        state: schema.leads.state, assignedTo: schema.users.name, assigneeId: schema.leads.assignedTo, receivedAt: schema.leads.receivedAt, firstReplyAt: schema.leads.firstReplyAt,
        callBy: schema.leads.callBy, firstReplyBy: schema.leads.firstReplyBy, missedLimit: schema.leads.missCount, sold: sql<boolean>`${leadWonSql()}`, revenue: sql<number>`${leadRevenueSql()}`.mapWith(Number),
      })
      .from(schema.leads)
      .innerJoin(schema.leadSources, eq(schema.leadSources.id, schema.leads.sourceId))
      .leftJoin(schema.users, eq(schema.users.id, schema.leads.assignedTo))
      .where(and(gte(schema.leads.receivedAt, w.start), lte(schema.leads.receivedAt, w.end), eq(schema.leads.test, false), isNull(schema.leads.deletedAt), leadScopeWhere(scope), ...filterWhere(filters, settings.timezone || "Asia/Kolkata")))
      .orderBy(asc(schema.leads.receivedAt));
  });
  await audit(getDb(), { organizationId: org.id, actorUserId: user.id, action: "leads.export", data: { ...period, rows: rows.length, filters: Object.fromEntries(Object.entries(filters).filter(([, v]) => v)) } });
  const out = rows.map((r) => maskLead(scope, { ...r, assignedTo: r.assigneeId, assigneeName: r.assignedTo }));
  const header = ["Lead", "Site ref", "Website", "Type", "Status", "Name", "Phone", "Email", "Part", "Vehicle", "State", "Assigned to", "Received (UTC)", "First reply (UTC)", "First reply by", "Missed limit", "Sold", "Revenue (USD)"];
  const csv = [header.join(","), ...out.map((r) => [`LD-${r.number}`, r.ref, r.site, r.kind, r.status, r.name, r.phone, r.email, r.part, r.vehicle, r.state, r.assigneeName, r.receivedAt, r.firstReplyAt, r.firstReplyBy, r.missedLimit > 0 ? "yes" : "no", r.sold ? "yes" : "no", r.revenue || ""].map(esc).join(","))].join("\n");
  return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="leads-${range}-${new Date().toISOString().slice(0, 10)}.csv"` } });
}
