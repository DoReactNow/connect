import { notFound } from "next/navigation";
import { and, desc, eq, inArray } from "drizzle-orm";
import { schema, withOrg } from "@connect/db";
import { loadMessages, markConversationNotificationsRead, readableConversation, toPayloads } from "@connect/db/chat";
import { notificationsRead } from "@/lib/effects";
import { ConversationView } from "@/components/chat/conversation-view";
import { requireOrg } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function ConversationPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ m?: string }> }) {
  const { id } = await params;
  const { m } = await searchParams;
  const { org, user } = await requireOrg();
  const data = await withOrg(org.id, async (tx) => {
    const r = await readableConversation(tx, id, user.id);
    if (!r) return null;
    const members = await tx.select().from(schema.conversationMembers).where(eq(schema.conversationMembers.conversationId, r.conv.id));
    // Jump to a message (search result, notification): load the page around it; replies open their thread
    let focusId: string | null = null;
    let openThreadId: string | null = null;
    let beforeSeq: number | undefined;
    if (m && /^[0-9a-f-]{36}$/i.test(m)) {
      const target = await tx.query.messages.findFirst({ where: and(eq(schema.messages.id, m), eq(schema.messages.conversationId, r.conv.id)) });
      if (target) {
        const root = target.threadRootId ? await tx.query.messages.findFirst({ where: eq(schema.messages.id, target.threadRootId) }) : target;
        focusId = root?.id ?? null;
        if (target.threadRootId) openThreadId = target.threadRootId;
        if (root && root.seq < r.conv.lastSeq - 40) beforeSeq = root.seq + 25;
      }
    }
    // Many unread: load enough to reach my first unread message, so the chat opens at the "New messages" line
    // (up to 200; beyond that it opens at the oldest of those 200 and "Load earlier" fetches the rest)
    const myRead = Number(members.find((x) => x.userId === user.id)?.lastReadSeq ?? 0);
    const unread = myRead ? Number(r.conv.lastSeq) - myRead : 0;
    const limit = beforeSeq ? 50 : Math.min(200, Math.max(50, unread + 10));
    const initial = await loadMessages(tx, r.conv.id, { beforeSeq, limit });
    const pinRows = await tx.select({ messageId: schema.pins.messageId }).from(schema.pins).where(eq(schema.pins.conversationId, r.conv.id)).orderBy(desc(schema.pins.createdAt)).limit(50);
    const pinned = pinRows.length ? await toPayloads(tx, await tx.select().from(schema.messages).where(inArray(schema.messages.id, pinRows.map((p) => p.messageId)))) : [];
    const seen = await markConversationNotificationsRead(tx, user.id, r.conv.id);
    return { r, members, initial, pinned, focusId, openThreadId, seen };
  });
  if (!data) notFound();
  if (data.seen) notificationsRead(user.id); // bell + desktop badge drop straight away
  const { r, members } = data;
  const mine = members.find((x) => x.userId === user.id);
  return (
    <ConversationView
      key={r.conv.id}
      info={{
        id: r.conv.id,
        kind: r.conv.kind,
        name: r.conv.name,
        topic: r.conv.topic,
        isDefault: r.conv.isDefault,
        archived: Boolean(r.conv.archivedAt),
        createdAt: r.conv.createdAt.toISOString(),
        createdBy: r.conv.createdBy,
        memberIds: members.map((x) => x.userId),
        memberRoles: Object.fromEntries(members.map((x) => [x.userId, x.role])),
        readSeqs: Object.fromEntries(members.map((x) => [x.userId, x.lastReadSeq])),
        isMember: Boolean(mine),
        myRole: mine?.role ?? null,
        muted: mine?.muted ?? false,
      }}
      initial={data.initial}
      pinned={data.pinned}
      focusId={data.focusId}
      openThreadId={data.openThreadId}
    />
  );
}
