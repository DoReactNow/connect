/** Customer's local time from their US state (design MLead: "Columbus, OH · 11:01 AM EST"). Main zone per state. */
const E = "America/New_York", C = "America/Chicago", M = "America/Denver", P = "America/Los_Angeles";
const ZONE: Record<string, string> = {
  AL: C, AK: "America/Anchorage", AZ: "America/Phoenix", AR: C, CA: P, CO: M, CT: E, DE: E, DC: E, FL: E, GA: E, HI: "Pacific/Honolulu", ID: M, IL: C, IN: E, IA: C, KS: C, KY: E, LA: C,
  ME: E, MD: E, MA: E, MI: E, MN: C, MS: C, MO: C, MT: M, NE: C, NV: P, NH: E, NJ: E, NM: M, NY: E, NC: E, ND: C, OH: E, OK: C, OR: P, PA: E, PR: "America/Puerto_Rico",
  RI: E, SC: E, SD: C, TN: C, TX: C, UT: M, VT: E, VA: E, WA: P, WV: E, WI: C, WY: M,
};

export function customerTime(state: string | null | undefined, now = new Date()) {
  const tz = state ? ZONE[state.trim().toUpperCase()] : undefined;
  if (!tz) return null;
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(now);
  } catch {
    return null;
  }
}
