import { saveCrmSales } from "@connect/db/leads";
import { ChatError } from "@connect/db/chat";
import { jsonBody, v1 } from "@/lib/api-v1";

export const dynamic = "force-dynamic";

/**
 * POST /api/v1/sales (scope sales:write) — the CRM's whole list of orders dated `since` or later, sent every few
 * minutes. Orders that match a lead are kept, the rest are ignored. Never send card details. docs/API.md
 */
export async function POST(req: Request) {
  return v1(
    req,
    "sales:write",
    async ({ tx, orgId }) => {
      const b = await jsonBody(req, 4 * 1024 * 1024);
      if (typeof b.since !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(b.since) || Number.isNaN(Date.parse(b.since))) throw new ChatError('"since" must be a date like 2026-12-01');
      if (!Array.isArray(b.sales) || b.sales.length > 10_000) throw new ChatError('"sales" must be a list of at most 10,000 orders');
      return saveCrmSales(tx, orgId, b.since, b.sales);
    },
    { feature: "leads" },
  );
}
