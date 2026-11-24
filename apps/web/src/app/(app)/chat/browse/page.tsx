import Link from "next/link";
import { and, asc, count, eq, isNull } from "drizzle-orm";
import { schema, withOrg } from "@connect/db";
import { card } from "@/components/ui";
import { requireOrg } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function BrowseChannels() {
  const { org, user } = await requireOrg();
  const rows = await withOrg(org.id, async (tx) => {
    const chans = await tx
      .select({ id: schema.conversations.id, name: schema.conversations.name, topic: schema.conversations.topic, members: count(schema.conversationMembers.userId) })
      .from(schema.conversations)
      .leftJoin(schema.conversationMembers, eq(schema.conversationMembers.conversationId, schema.conversations.id))
      .where(and(eq(schema.conversations.organizationId, org.id), eq(schema.conversations.kind, "channel"), isNull(schema.conversations.archivedAt)))
      .groupBy(schema.conversations.id)
      .orderBy(asc(schema.conversations.name));
    const mine = new Set((await tx.select({ c: schema.conversationMembers.conversationId }).from(schema.conversationMembers).where(eq(schema.conversationMembers.userId, user.id))).map((r) => r.c));
    return chans.map((c) => ({ ...c, joined: mine.has(c.id) }));
  });
  return (
    <div className="h-full overflow-y-auto p-4 sm:p-6">
      <h1 className="mb-1 text-[20px] font-bold">Browse channels</h1>
      <p className="mb-4 text-[13px] text-text2">Public channels in {org.name}. Open one to read it, then join to post.</p>
      <ul className={`${card} divide-y divide-border`}>
        {rows.map((c) => (
          <li key={c.id}>
            <Link href={`/chat/${c.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-hover">
              <span className="text-muted">#</span>
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{c.name}</div>
                {c.topic && <div className="truncate text-[13px] text-text2">{c.topic}</div>}
              </div>
              <span className="text-[12px] text-muted">{c.members} members</span>
              {c.joined && <span className="rounded-full bg-success-tint px-2 py-0.5 text-[12px] font-semibold text-success">Joined</span>}
            </Link>
          </li>
        ))}
        {!rows.length && <li className="p-6 text-center text-[13px] text-muted">No public channels yet.</li>}
      </ul>
    </div>
  );
}
