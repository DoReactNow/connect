import { cache } from "react";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@connect/db";
import { asClock, asWeekStart, type TimePrefs } from "./time-format";
import { asLanguage, dateLocale } from "./i18n/core";

/** The person's Clock and Week starts on (Settings → Appearance), for server pages. Once per request. */
export const getTimePrefs = cache(async (userId: string): Promise<TimePrefs> => {
  const p = await getDb().query.userPrefs.findFirst({ where: eq(schema.userPrefs.userId, userId), columns: { clock: true, weekStart: true, language: true } });
  return { clock: asClock(p?.clock), weekStart: asWeekStart(p?.weekStart), locale: dateLocale(asLanguage(p?.language)) };
});
