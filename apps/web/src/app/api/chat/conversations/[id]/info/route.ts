import { desc, eq, inArray } from "drizzle-orm";
import { schema, withOrg } from "@connect/db";
import { readableConversation, toPayloads } from "@connect/db/chat";
import { apiAuth } from "@/lib/access";

export const dynamic = "force-dynamic";

/**
 * Channel / group info for the phone (same data as the website's Details panel): name, topic, members with their
 * channel role, pinned messages, and what I'm allowed to change. Amit 2026-12-09: website/phone parity.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const { s, orgId, role } = a;
  const { id } = await ctx.params;
  const data = await withOrg(orgId, async (tx) => {
    const r = await readableConversation(tx, id, s.user.id);
    if (!r) return null;
    const members = await tx.select({ userId: schema.conversationMembers.userId, role: schema.conversationMembers.role }).from(schema.conversationMembers).where(eq(schema.conversationMembers.conversationId, id));
    const pinRows = await tx.select({ messageId: schema.pins.messageId }).from(schema.pins).where(eq(schema.pins.conversationId, id)).orderBy(desc(schema.pins.createdAt)).limit(50);
    const pinned = pinRows.length ? await toPayloads(tx, await tx.select().from(schema.messages).where(inArray(schema.messages.id, pinRows.map((p) => p.messageId)))) : [];
    const mine = members.find((m) => m.userId === s.user.id);
    const orgAdmin = role === "owner" || role === "admin";
    const canAdmin = r.conv.kind !== "dm" && (orgAdmin || mine?.role === "admin");
    return {
      id: r.conv.id,
      kind: r.conv.kind,
      name: r.conv.name,
      topic: r.conv.topic,
      isDefault: r.conv.isDefault,
      archived: Boolean(r.conv.archivedAt),
      createdAt: r.conv.createdAt.toISOString(),
      createdBy: r.conv.createdBy,
      members: members.map((m) => ({ userId: m.userId, role: m.role })),
      isMember: Boolean(mine),
      muted: false,
      canAdmin,
      // Delete: org admins, channel admins, or whoever started the group (the server checks again)
      canDelete: canAdmin || (r.conv.kind === "group" && r.conv.createdBy === s.user.id),
      pinned,
    };
  });
  if (!data) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json(data);
}
