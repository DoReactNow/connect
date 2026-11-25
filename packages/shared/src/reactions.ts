/**
 * Quick reactions — the one-tap emoji row on a message (website + phone) and the picker's starting "Recent" list.
 * Web shows the first 4 on hover and all 8 as the picker's default recents. Keep the order: most-used first.
 */
export const QUICK_REACTIONS = ["👍", "❤️", "😂", "🎉", "👀", "🙏", "✅", "🔥"] as const;
export type QuickReaction = (typeof QUICK_REACTIONS)[number];
