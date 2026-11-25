/**
 * Clients — people outside the company (Round 2, decision R2-6).
 *
 * A client is invited with Members → Invite → "Client": they join with the built-in role "guest" and
 * members.external = true. Like every guest they only see channels and DMs they're added to, never the people
 * directory, tasks or leads. Everyone sees an "External" badge next to their name, and a channel with a client in
 * it says "Includes people outside <org>".
 */
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import * as schema from "../schema/index";
import type { Db, Tx } from "../index";

/** Which of these people are external (clients) in this organisation. */
export async function isExternal(db: Db | Tx, organizationId: string, userIds: string[]): Promise<Set<string>> {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (!ids.length) return new Set();
  const rows = await db
    .select({ userId: schema.members.userId })
    .from(schema.members)
    .where(and(eq(schema.members.organizationId, organizationId), inArray(schema.members.userId, ids), eq(schema.members.external, true)));
  return new Set(rows.map((r) => r.userId));
}

/** Every external person in the organisation (for badges in lists). */
export async function externalUserIds(db: Db | Tx, organizationId: string): Promise<Set<string>> {
  const rows = await db
    .select({ userId: schema.members.userId })
    .from(schema.members)
    .where(and(eq(schema.members.organizationId, organizationId), eq(schema.members.external, true)));
  return new Set(rows.map((r) => r.userId));
}

/**
 * Guests and clients only get what they're explicitly added to: no default channels, no browsing or joining
 * public channels, no directory. True for role "guest" (clients are guests) or a deactivated/unknown member.
 */
export async function isRestrictedMember(db: Db | Tx, organizationId: string, userId: string): Promise<boolean> {
  const [m] = await db
    .select({ role: schema.members.role, external: schema.members.external })
    .from(schema.members)
    .where(and(eq(schema.members.organizationId, organizationId), eq(schema.members.userId, userId), isNull(schema.members.deactivatedAt)))
    .limit(1);
  return !m || m.role === "guest" || m.external;
}

/** Conversations (of these ids) that have at least one external member — "Includes people outside …". */
export async function conversationsWithExternal(db: Db | Tx, organizationId: string, conversationIds: string[]): Promise<Set<string>> {
  const ids = [...new Set(conversationIds.filter((c) => /^[0-9a-f-]{36}$/i.test(c)))];
  if (!ids.length) return new Set();
  const rows = await db
    .selectDistinct({ id: schema.conversationMembers.conversationId })
    .from(schema.conversationMembers)
    .innerJoin(
      schema.members,
      and(eq(schema.members.organizationId, schema.conversationMembers.organizationId), eq(schema.members.userId, schema.conversationMembers.userId), eq(schema.members.external, true)),
    )
    .where(and(eq(schema.conversationMembers.organizationId, organizationId), inArray(schema.conversationMembers.conversationId, ids)));
  return new Set(rows.map((r) => r.id));
}

/**
 * People a restricted member (guest / client) may see: themselves + people they share a conversation with.
 * Used to trim the people directory for them.
 */
export async function visiblePeopleFor(db: Db | Tx, organizationId: string, userId: string): Promise<Set<string>> {
  const rows = await db.execute<{ user_id: string }>(sql`
    select distinct b.user_id from conversation_members a
    join conversation_members b on b.conversation_id = a.conversation_id
    where a.user_id = ${userId} and a.organization_id = ${organizationId}`);
  return new Set([userId, ...[...rows].map((r) => r.user_id)]);
}
