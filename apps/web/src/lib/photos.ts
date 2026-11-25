import "server-only";
import { inArray } from "drizzle-orm";
import { getDb, schema } from "@connect/db";

/** Profile photos (users.image) for a set of people, for server-rendered avatars. Missing / no photo = not in the map. */
export async function photosFor(userIds: (string | null | undefined)[]) {
  const ids = [...new Set(userIds.filter((x): x is string => Boolean(x)))];
  if (!ids.length) return new Map<string, string>();
  const rows = await getDb().select({ id: schema.users.id, image: schema.users.image }).from(schema.users).where(inArray(schema.users.id, ids));
  return new Map(rows.filter((r) => r.image).map((r) => [r.id, r.image!]));
}
