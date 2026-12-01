export type ChatFilter = "all" | "unread" | "mentions" | "channels" | "groups" | "dms";

export type ChatListConversation = {
  id: string;
  kind: "channel" | "private" | "dm" | "group";
  name: string | null;
  section_id?: string | null;
  unread: number;
  mentions?: number;
  muted: boolean;
  last_body: string | null;
  last_kind?: string | null;
  last_author: string | null;
  last_message_at: string | null;
  member_ids: string[] | null;
};

export type ChatListSection = { id: string; name: string; position: number };

export function matchesChatFilter(cv: Pick<ChatListConversation, "kind" | "unread" | "mentions">, filter: ChatFilter): boolean {
  switch (filter) {
    case "unread":
      return cv.unread > 0;
    case "mentions":
      return (cv.mentions ?? 0) > 0;
    case "channels":
      return cv.kind === "channel" || cv.kind === "private";
    case "groups":
      return cv.kind === "group";
    case "dms":
      return cv.kind === "dm";
    default:
      return true;
  }
}

function timestampOf(iso: string | null | undefined): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

/**
 * Pure recency comparator (newest `last_message_at` first; conversations with no messages sit after active ones
 * sorted alphabetically by title). Never pins unread chats above newer read chats.
 */
export function compareConversationsByRecency<T extends Pick<ChatListConversation, "last_message_at">>(
  a: T,
  b: T,
  titleOf: (cv: T) => string,
): number {
  const ta = timestampOf(a.last_message_at);
  const tb = timestampOf(b.last_message_at);
  if (ta !== tb) return tb - ta;
  return titleOf(a).localeCompare(titleOf(b));
}

export type BuiltChatSection<T extends ChatListConversation> = {
  key: string;
  title?: string;
  items: T[];
};

/**
 * Build mobile Chats sections in WhatsApp-style fluid order:
 * 1) Manually pinned chats (in pin order)
 * 2) User's custom sections if any non-pinned matching chats live in them (sorted by recency)
 * 3) All remaining channels, groups, and DMs in one unified list sorted purely by recency.
 */
export function buildMobileChatSections<T extends ChatListConversation>(opts: {
  conversations: readonly T[];
  pinnedIds: readonly string[];
  sections: readonly ChatListSection[];
  filter: ChatFilter;
  query: string;
  titleOf: (cv: T) => string;
  pinnedTitle?: string;
  chatsTitle?: string;
}): BuiltChatSection<T>[] {
  const q = opts.query.trim().toLowerCase();
  const shown = opts.conversations.filter(
    (cv) => matchesChatFilter(cv, opts.filter) && (!q || opts.titleOf(cv).toLowerCase().includes(q)),
  );
  const byId = new Map(shown.map((cv) => [cv.id, cv]));
  const pinnedSet = new Set(opts.pinnedIds);

  const pinned: T[] = [];
  for (const id of opts.pinnedIds) {
    const cv = byId.get(id);
    if (cv) pinned.push(cv);
  }

  const knownSections = new Set(opts.sections.map((s) => s.id));
  const customSections: BuiltChatSection<T>[] = [];
  for (const sec of opts.sections) {
    const items = shown
      .filter((cv) => !pinnedSet.has(cv.id) && cv.section_id === sec.id)
      .sort((a, b) => compareConversationsByRecency(a, b, opts.titleOf));
    if (items.length) customSections.push({ key: `sec:${sec.id}`, title: sec.name, items });
  }

  const fluid = shown
    .filter((cv) => !pinnedSet.has(cv.id) && !(cv.section_id && knownSections.has(cv.section_id)))
    .sort((a, b) => compareConversationsByRecency(a, b, opts.titleOf));

  const out: BuiltChatSection<T>[] = [];
  if (pinned.length) out.push({ key: "pinned", title: opts.pinnedTitle, items: pinned });
  out.push(...customSections);
  if (fluid.length) {
    out.push({
      key: "chats",
      title: pinned.length || customSections.length ? opts.chatsTitle : undefined,
      items: fluid,
    });
  }
  return out;
}

