/**
 * Block a person (App Store 1.2: apps with user content need reporting and blocking; Amit 2026-12-13).
 * Per organisation. When I block someone:
 *  - neither of us can send the other a direct message, and that chat leaves my list until I unblock them;
 *  - their messages in channels and groups are hidden for me (the apps draw "Message from someone you blocked"), don't
 *    count as unread, don't show in previews or search, and never notify me.
 * They aren't told. Tasks and leads still work: those are company records, not conversation.
 */
import { and, eq, isNull, or, sql, type SQL } from "drizzle-orm";
import { RealtimeEvent, rooms } from "@connect/shared";
import * as schema from "../schema/index";
import type { Tx } from "../leads/core";
import { ChatError, type ChatEffects } from "./core";

/** Who this person has blocked in this organisation. */
export async function blockedIdsOf(tx: Tx, organizationId: string, userId: string): Promise<string[]> {
  const rows = await tx
    .select({ id: schema.userBlocks.blockedId })
    .from(schema.userBlocks)
    .where(and(eq(schema.userBlocks.organizationId, organizationId), eq(schema.userBlocks.userId, userId)));
  return rows.map((r) => r.id);
}

/** Of these people, the ones who blocked `authorId` (they get no notification from them). */
export async function blockersOf(tx: Tx, organizationId: string, authorId: string | null): Promise<Set<string>> {
  if (!authorId) return new Set();
  const rows = await tx
    .select({ id: schema.userBlocks.userId })
    .from(schema.userBlocks)
    .where(and(eq(schema.userBlocks.organizationId, organizationId), eq(schema.userBlocks.blockedId, authorId)));
  return new Set(rows.map((r) => r.id));
}

/** SQL condition: `author` (a column) is not someone `userId` blocked. Runs inside withOrg (row-level security). */
export const notBlockedBy = (userId: string, author: SQL | unknown) =>
  sql`not exists (select 1 from user_blocks ub where ub.user_id = ${userId} and ub.blocked_id = ${author} and ub.organization_id = current_setting('app.org_id', true))`;

/** Refuse a direct message when either person blocked the other. Groups and channels are not affected. */
export async function assertNotBlocked(tx: Tx, organizationId: string, me: string, other: string | undefined) {
  if (!other || other === me) return;
  const b = schema.userBlocks;
  const rows = await tx
    .select({ userId: b.userId })
    .from(b)
    .where(and(eq(b.organizationId, organizationId), or(and(eq(b.userId, me), eq(b.blockedId, other)), and(eq(b.userId, other), eq(b.blockedId, me)))));
  if (rows.some((r) => r.userId === me)) throw new ChatError("You blocked this person. Unblock them on their profile to send a message.", 403);
  if (rows.length) throw new ChatError("You can't message this person.", 403);
}

export async function setBlocked(tx: Tx, fx: ChatEffects, organizationId: string, me: string, other: string, on: boolean): Promise<{ blocked: boolean }> {
  if (other === me) throw new ChatError("You can't block yourself", 400);
  const b = schema.userBlocks;
  if (on) {
    const member = await tx.query.members.findFirst({ where: and(eq(schema.members.organizationId, organizationId), eq(schema.members.userId, other)) });
    if (!member) throw new ChatError("Person not found", 404);
    // What they already sent me stops counting as new
    const n = schema.notifications;
    await tx.update(n).set({ readAt: new Date() }).where(and(eq(n.organizationId, organizationId), eq(n.userId, me), eq(n.actorId, other), isNull(n.readAt), sql`${n.kind} like 'chat.%'`));
    await tx.insert(b).values({ organizationId, userId: me, blockedId: other }).onConflictDoNothing();
  } else await tx.delete(b).where(and(eq(b.organizationId, organizationId), eq(b.userId, me), eq(b.blockedId, other)));
  // My other devices reload their chat list
  fx.emits.push({ rooms: [rooms.user(me)], event: RealtimeEvent.ChatConversation, payload: { blocks: true } });
  return { blocked: on };
}
