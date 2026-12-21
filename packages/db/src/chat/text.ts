import { hasOffensiveWords } from "@connect/shared/moderation";
/** Message text helpers. Mentions are stored as <@userId>; @channel and @here notify everyone. */

export const MENTION_RE = /<@([A-Za-z0-9_-]{1,64})>/g;
/** @group mention of a team: <!team:uuid|Team name> (name kept so every app can show it without a lookup). */
export const TEAM_MENTION_RE = /<!team:([0-9a-f-]{36})\|([^>\n]{1,80})>/gi;
export const teamIdsIn = (body: string) => [...new Set([...body.matchAll(TEAM_MENTION_RE)].map((m) => m[1]!.toLowerCase()))];

export function parseMentions(body: string, memberIds: Set<string>) {
  const mentions = new Set<string>();
  for (const m of body.matchAll(MENTION_RE)) if (memberIds.has(m[1]!)) mentions.add(m[1]!);
  const mentionAll = /(^|\s)@(channel|here|everyone)\b/i.test(body);
  return { mentions: [...mentions], mentionAll };
}

/** Replace <@id> with @Name for notifications and email. */
export function plainText(body: string, names: Map<string, string>): string {
  return body.replace(TEAM_MENTION_RE, (_, _id: string, name: string) => `@${name}`).replace(MENTION_RE, (_, id: string) => `@${names.get(id) ?? "someone"}`).replace(/```[\s\S]*?```/g, "[code]").trim();
}

export function firstUrl(body: string): string | null {
  const m = body.match(/https?:\/\/[^\s<>()"']+/i);
  return m ? m[0].replace(/[.,;:!?]+$/, "") : null;
}

export function clipText(s: string, n: number) {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

/** Channel names: lower-case letters, digits, dashes; 2–40 chars. */
export function normalizeChannelName(raw: string): string | null {
  const n = raw
    .trim()
    .toLowerCase()
    .replace(/^#/, "")
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  if (hasOffensiveWords(n.replace(/-/g, " "))) return null; // App Store 1.2: no offensive channel names
  return n.length >= 2 && n.length <= 40 ? n : null;
}

export const QUICK_REACTIONS = ["👍", "❤️", "😂", "🎉", "👀", "✅", "🙏", "🔥"];
