/**
 * Chat list order (Amit 2026-12-07), the same on the website, desktop and phone:
 *   1. Unread chats
 *   2. Unread chats I muted
 *   3. Read chats
 * Inside each group the newest message is on top. Channels, groups and direct messages are mixed (like WhatsApp).
 * An @mention of me counts as unread even in a muted chat, because it is meant for me.
 * Chats with no messages yet go last, A–Z.
 */
export type ChatOrderRow = { unread: number; mentions?: number | null; muted: boolean; last_message_at: string | null };

/** 0 = unread, 1 = unread but muted, 2 = read. */
export function chatTier(c: ChatOrderRow): 0 | 1 | 2 {
  if ((c.mentions ?? 0) > 0) return 0;
  if (c.unread > 0) return c.muted ? 1 : 0;
  return 2;
}

/**
 * The server sends Postgres times like "2026-11-25 17:51:18.715+00". Browsers read that, but the phone's JS engine
 * (Hermes) doesn't, so turn it into strict ISO first: "2026-11-25T17:51:18.715+00:00".
 */
export function toIsoTime(raw: string): string {
  const s = raw.trim().replace(/(\.\d{3})\d+/, "$1"); // keep milliseconds only: ".709843" → ".709"
  return s.includes("T") ? s : s.replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00");
}

function time(iso: string | null | undefined): number {
  if (!iso) return 0;
  const ms = Date.parse(toIsoTime(iso));
  return Number.isFinite(ms) ? ms : 0;
}

export function compareChats<T extends ChatOrderRow>(a: T, b: T, titleOf: (c: T) => string): number {
  const ta = chatTier(a);
  const tb = chatTier(b);
  if (ta !== tb) return ta - tb;
  const la = time(a.last_message_at);
  const lb = time(b.last_message_at);
  if (la !== lb) return lb - la;
  return titleOf(a).localeCompare(titleOf(b));
}

export function sortChats<T extends ChatOrderRow>(list: readonly T[], titleOf: (c: T) => string): T[] {
  return [...list].sort((a, b) => compareChats(a, b, titleOf));
}
