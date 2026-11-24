import { asc, eq } from "drizzle-orm";
import { schema } from "@connect/db";
import { v1 } from "@/lib/api-v1";

export const dynamic = "force-dynamic";

/** GET /api/v1/users — people in the organisation (scope users:read). */
export async function GET(req: Request) {
  return v1(req, "users:read", async ({ tx, orgId }) => {
    const rows = await tx
      .select({ id: schema.users.id, name: schema.users.name, email: schema.users.email, role: schema.members.role, joinedAt: schema.members.createdAt })
      .from(schema.members)
      .innerJoin(schema.users, eq(schema.users.id, schema.members.userId))
      .where(eq(schema.members.organizationId, orgId))
      .orderBy(asc(schema.users.name));
    return { users: rows };
  });
}
