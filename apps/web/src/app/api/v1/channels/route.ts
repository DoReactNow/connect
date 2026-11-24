import { and, asc, eq, isNull } from "drizzle-orm";
import { schema } from "@connect/db";
import { v1 } from "@/lib/api-v1";

export const dynamic = "force-dynamic";

/** GET /api/v1/channels — public channels (scope channels:read). */
export async function GET(req: Request) {
  return v1(req, "channels:read", async ({ tx, orgId }) => {
    const rows = await tx
      .select({ id: schema.conversations.id, name: schema.conversations.name, topic: schema.conversations.topic, isDefault: schema.conversations.isDefault, createdAt: schema.conversations.createdAt })
      .from(schema.conversations)
      .where(and(eq(schema.conversations.organizationId, orgId), eq(schema.conversations.kind, "channel"), isNull(schema.conversations.archivedAt)))
      .orderBy(asc(schema.conversations.name));
    return { channels: rows };
  });
}
