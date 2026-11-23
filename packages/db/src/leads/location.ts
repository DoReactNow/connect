/** US ZIP → state → time zone (good enough to show the customer's local time). */

// First three ZIP digits, inclusive ranges.
const ZIP3: [number, number, string][] = [
  [5, 5, "NY"], [6, 9, "PR"], [10, 27, "MA"], [28, 29, "RI"], [30, 38, "NH"], [39, 49, "ME"], [50, 54, "VT"], [55, 55, "MA"],
  [56, 59, "VT"], [60, 69, "CT"], [70, 89, "NJ"], [100, 149, "NY"], [150, 196, "PA"], [197, 199, "DE"], [200, 200, "DC"],
  [201, 201, "VA"], [202, 205, "DC"], [206, 219, "MD"], [220, 246, "VA"], [247, 268, "WV"], [270, 289, "NC"], [290, 299, "SC"],
  [300, 319, "GA"], [320, 349, "FL"], [350, 369, "AL"], [370, 385, "TN"], [386, 397, "MS"], [398, 399, "GA"], [400, 427, "KY"],
  [430, 458, "OH"], [460, 479, "IN"], [480, 499, "MI"], [500, 528, "IA"], [530, 549, "WI"], [550, 567, "MN"], [570, 577, "SD"],
  [580, 588, "ND"], [590, 599, "MT"], [600, 629, "IL"], [630, 658, "MO"], [660, 679, "KS"], [680, 693, "NE"], [700, 714, "LA"],
  [716, 729, "AR"], [730, 749, "OK"], [750, 799, "TX"], [800, 816, "CO"], [820, 831, "WY"], [832, 838, "ID"], [840, 847, "UT"],
  [850, 865, "AZ"], [870, 884, "NM"], [885, 885, "TX"], [889, 898, "NV"], [900, 961, "CA"], [967, 968, "HI"], [970, 979, "OR"],
  [980, 994, "WA"], [995, 999, "AK"],
];

const TZ: Record<string, string> = {};
const zones: [string, string[]][] = [
  ["America/New_York", ["CT", "DE", "DC", "FL", "GA", "IN", "KY", "ME", "MD", "MA", "MI", "NH", "NJ", "NY", "NC", "OH", "PA", "RI", "SC", "VT", "VA", "WV"]],
  ["America/Chicago", ["AL", "AR", "IL", "IA", "KS", "LA", "MN", "MS", "MO", "NE", "ND", "OK", "SD", "TN", "TX", "WI"]],
  ["America/Denver", ["CO", "ID", "MT", "NM", "UT", "WY"]],
  ["America/Phoenix", ["AZ"]],
  ["America/Los_Angeles", ["CA", "NV", "OR", "WA"]],
  ["America/Anchorage", ["AK"]],
  ["Pacific/Honolulu", ["HI"]],
  ["America/Puerto_Rico", ["PR"]],
];
for (const [tz, states] of zones) for (const st of states) TZ[st] = tz;

export function stateFromZip(zip: string | null | undefined): string | null {
  const m = zip?.match(/^\s*(\d{5})/);
  if (!m) return null;
  const z3 = Number(m[1]!.slice(0, 3));
  for (const [a, b, st] of ZIP3) if (z3 >= a && z3 <= b) return st;
  return null;
}

export function timezoneForState(state: string | null | undefined): string | null {
  return state ? (TZ[state.trim().toUpperCase()] ?? null) : null;
}

export const TZ_LABEL: Record<string, string> = {
  "America/New_York": "Eastern",
  "America/Chicago": "Central",
  "America/Denver": "Mountain",
  "America/Phoenix": "Arizona",
  "America/Los_Angeles": "Pacific",
  "America/Anchorage": "Alaska",
  "Pacific/Honolulu": "Hawaii",
  "America/Puerto_Rico": "Atlantic",
};
