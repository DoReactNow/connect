"use client";

import { createContext, useContext } from "react";
import { DEFAULT_TIME_PREFS, type TimePrefs } from "@/lib/time-format";

const Ctx = createContext<TimePrefs>(DEFAULT_TIME_PREFS);

/** Fed from the app layout with the person's Settings → Appearance → Clock and Week starts on. */
export function TimePrefsProvider({ value, children }: { value: TimePrefs; children: React.ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
/** { clock: "12h" | "24h", weekStart: "mon" | "sun" } — use with fmtTime / fmtDateTime / weekdayLabels from lib/time-format. */
export const useTimePrefs = () => useContext(Ctx);
