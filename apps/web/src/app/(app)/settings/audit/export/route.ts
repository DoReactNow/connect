import { audit, can, getDb } from "@connect/db";
import { clientIp } from "@/lib/access";
import { auditEntries, parseAuditFilter } from "@/lib/audit";
import { requireOrg } from "@/lib/session";

export const dynamic = "force-dynamic";

const cell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  // Quote everything; neutralise spreadsheet formulas (=, +, -, @ at the start).
  return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};

/** Settings → Audit log → Export CSV (same filters as the page). */
export async function GET(req: Request) {
  const { org, role, user } = await requireOrg();
  if (!can(role, "security.manage")) return new Response("Only owners and admins can export the audit log", { status: 403 });
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const f = parseAuditFilter(sp);
  const rows = await auditEntries(org.id, f, 10_000);
  const lines = [
    ["Time (UTC)", "Who", "Email", "Action", "Code", "Target", "IP address", "Details"],
    ...rows.map((r) => [r.at.toISOString(), r.actorName ?? "", r.actorEmail ?? "", r.label, r.action, r.target, r.ip ?? "", r.data ? JSON.stringify(r.data) : ""]),
  ];
  await audit(getDb(), { organizationId: org.id, actorUserId: user.id, action: "security.audit_exported", ipAddress: await clientIp(), data: { rows: rows.length, ...f } });
  return new Response(lines.map((l) => l.map(cell).join(",")).join("\r\n"), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="audit-log-${org.slug}-${new Date().toISOString().slice(0, 10)}.csv"` },
  });
}
