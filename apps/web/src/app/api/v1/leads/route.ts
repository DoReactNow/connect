import { randomUUID } from "node:crypto";
import { and, desc, eq, gte, inArray, isNull, or } from "drizzle-orm";
import { getDb, schema } from "@connect/db";
import { handleSiteEvent, leadLabel, leadScopeOf, leadScopeWhere, maskLead } from "@connect/db/leads";
import { LEAD_KINDS, LEAD_STATUSES, type LeadStatus } from "@connect/db/schema";
import { ChatError } from "@connect/db/chat";
import { runEffects } from "@/lib/effects";
import { apiError, jsonBody, str, v1 } from "@/lib/api-v1";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/leads?status=new,contacted&since=ISO&limit=50 (scope leads:read; only when Leads is on).
 * Lead access (QA round 3, bug 3): a key returns only the leads the person who made it may see, with contact
 * details hidden the same way. A key whose maker left returns nothing.
 */
export async function GET(req: Request) {
  return v1(
    req,
    "leads:read",
    async ({ tx, orgId, key }) => {
      const scope = key.createdBy ? await leadScopeOf(tx, orgId, key.createdBy) : null;
      if (!scope || scope.level === "none") return { leads: [] };
      const u = new URL(req.url);
      const statuses = (u.searchParams.get("status") ?? "").split(",").filter((s): s is LeadStatus => (LEAD_STATUSES as readonly string[]).includes(s));
      const since = u.searchParams.get("since") ? new Date(u.searchParams.get("since")!) : null;
      const limit = Math.min(Math.max(Number(u.searchParams.get("limit") ?? 50) || 50, 1), 200);
      const rows = await tx
        .select()
        .from(schema.leads)
        .where(
          and(
            eq(schema.leads.organizationId, orgId),
            isNull(schema.leads.deletedAt),
            eq(schema.leads.test, false),
            leadScopeWhere(scope),
            statuses.length ? inArray(schema.leads.status, statuses) : undefined,
            since && !Number.isNaN(since.getTime()) ? gte(schema.leads.receivedAt, since) : undefined,
          ),
        )
        .orderBy(desc(schema.leads.receivedAt))
        .limit(limit);
      return {
        leads: rows.map((r) => maskLead(scope, r)).map((l) => ({
          id: l.id, label: leadLabel(l), sourceId: l.sourceId, kind: l.kind, status: l.status, name: l.name, phone: l.phone, email: l.email,
          partType: l.partType, vehicle: l.vehicle, state: l.state, assignedTo: l.assignedTo, receivedAt: l.receivedAt, firstReplyAt: l.firstReplyAt,
        })),
      };
    },
    { feature: "leads" },
  );
}

/**
 * POST /api/v1/leads (scope leads:write) — goes through the same intake as the websites: duplicate matching,
 * round-robin, the 15-minute timer, admin alerts.
 * Body: { "source": "<lead source id or domain>", "name", "phone", "email", "kind"?: "quote", "partType", "vehicle", "zip", "message", "externalId"? }
 */
export async function POST(req: Request) {
  return v1(
    req,
    "leads:write",
    async ({ tx, orgId, key, after }) => {
      const b = await jsonBody(req);
      const ref = str(b.source, 120);
      if (!ref) throw new ChatError('"source" is required (a lead source id or the website domain)');
      const isId = /^[0-9a-f-]{36}$/i.test(ref);
      const source = await tx.query.leadSources.findFirst({
        where: and(eq(schema.leadSources.organizationId, orgId), isId ? or(eq(schema.leadSources.id, ref), eq(schema.leadSources.domain, ref)) : eq(schema.leadSources.domain, ref.toLowerCase())),
      });
      if (!source) return apiError(404, "not_found", "Lead source not found");
      if (!str(b.phone) && !str(b.email) && !str(b.name)) throw new ChatError("Send at least a name, phone or email");
      const externalId = str(b.externalId, 100) ?? `api-${randomUUID()}`;
      const r = await handleSiteEvent(getDb(), source, {
        event: "lead.created",
        occurredAt: new Date().toISOString(),
        lead: {
          id: externalId,
          ref: `API:${key.name}`.slice(0, 40),
          kind: typeof b.kind === "string" && (LEAD_KINDS as readonly string[]).includes(b.kind) ? b.kind : "quote",
          status: "new",
          name: b.name, phone: b.phone, email: b.email, partType: b.partType, vehicle: b.vehicle, vin: b.vin, zip: b.zip, city: b.city, state: b.state, message: b.message,
          createdAt: new Date().toISOString(),
        },
      });
      after(() => runEffects(r.fx));
      if (r.status !== 200) return Response.json(r.body, { status: r.status });
      return { lead: { id: (r.body as { leadId?: string }).leadId ?? null, externalId } };
    },
    { feature: "leads" },
  );
}
