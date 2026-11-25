import "server-only";
import { cache } from "react";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@connect/db";

/** The person's own time zone (Settings → Appearance), for showing dates on settings pages. Once per request. */
export const getUserTz = cache(async (userId: string): Promise<string> => {
  const p = await getDb().query.userPrefs.findFirst({ where: eq(schema.userPrefs.userId, userId), columns: { timezone: true } });
  return p?.timezone || "Asia/Kolkata";
});
