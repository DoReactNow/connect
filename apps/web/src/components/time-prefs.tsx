"use client";

import { createContext, useContext } from "react";
import { DEFAULT_TIME_PREFS, type TimePrefs } from "@/lib/time-format";

/** TimePrefs plus the person's own time zone (Settings → Appearance), so server and browser draw the same times. */
export type ClientTimePrefs = TimePrefs & { tz?: string };

const Ctx = createContext<ClientTimePrefs>(DEFAULT_TIME_PREFS);

/** Fed from the app layout with the person's Settings → Appearance → Clock, Week starts on and Time zone. */
export function TimePrefsProvider({ value, children }: { value: ClientTimePrefs; children: React.ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
/** { clock: "12h" | "24h", weekStart: "mon" | "sun", locale, tz } — use with fmtTime / fmtDateTime / weekdayLabels from lib/time-format. */
export const useTimePrefs = () => useContext(Ctx);
