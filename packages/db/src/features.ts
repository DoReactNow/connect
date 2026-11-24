/** Per-organisation feature switches. Default = off unless listed in DEFAULT_ON. */
export const FEATURES = {
  leads: { label: "Leads", description: "Lead intake from your websites, round-robin and the 15-minute reply limit." },
  tasks: { label: "Tasks", description: "Assign and track tasks inside the organisation." },
  ai_summaries: {
    label: "AI catch-up summaries",
    description: "Short summaries of unread channel messages and threads on Home, written by Claude (Anthropic). Message text is sent to Anthropic when someone asks for a summary. Never for direct messages.",
  },
  calls: { label: "Calls", description: "Audio/video calls — not built yet; reserved so it can be added later." },
} as const;

export type FeatureKey = keyof typeof FEATURES;
export const FEATURE_KEYS = Object.keys(FEATURES) as FeatureKey[];
export const DEFAULT_ON: FeatureKey[] = ["tasks"];
