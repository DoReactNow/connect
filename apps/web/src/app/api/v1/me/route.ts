import { getDb, schema } from "@connect/db";
import { authenticateApiKey } from "@connect/db/integrations";
import { eq } from "drizzle-orm";
import { apiError } from "@/lib/api-v1";

export const dynamic = "force-dynamic";

/** GET /api/v1/me — which organisation and scopes this key has (no scope needed). */
export async function GET(req: Request) {
  const db = getDb();
  const key = await authenticateApiKey(db, req.headers.get("authorization"));
  if (!key) return apiError(401, "unauthorized", "Send a valid key: Authorization: Bearer cnk_…");
  const org = await db.query.organizations.findFirst({ where: eq(schema.organizations.id, key.organizationId) });
  return Response.json({ ok: true, key: { id: key.id, name: key.name, prefix: key.prefix, scopes: key.scopes, createdAt: key.createdAt }, organization: { id: org?.id, name: org?.name, slug: org?.slug } });
}
