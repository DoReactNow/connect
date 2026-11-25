/**
 * Personal pins (migration 0021): conversations pinned to the top of the chat list, ★ favourite projects, and
 * messages saved for later (kind "message", no migration needed: kind is plain text).
 * Saved to the person's account (per organisation), so they show on every browser and on the phone.
 * Call inside withOrg(orgId, …).
 */
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import * as schema from "./schema/index";
import type { Tx } from "./index";

/** conversation = pinned chat · project = ★ favourite · message = Save for later (Slack "Later", Cliq ★) */
export type PinKind = "conversation" | "project" | "message";
export const PIN_KINDS: readonly PinKind[] = ["conversation", "project", "message"];
export const MAX_PINS = 50;
const maxOf = (kind: PinKind) => (kind === "message" ? 500 : MAX_PINS);
export const isPinKind = (k: unknown): k is PinKind => k === "conversation" || k === "project" || k === "message";

/** Pinned ids of one kind, in the order they were pinned. */
export async function listPins(tx: Tx, orgId: string, userId: string, kind: PinKind): Promise<string[]> {
  const rows = await tx
    .select({ id: schema.userPins.targetId })
    .from(schema.userPins)
    .where(and(eq(schema.userPins.organizationId, orgId), eq(schema.userPins.userId, userId), eq(schema.userPins.kind, kind)))
    .orderBy(asc(schema.userPins.position), asc(schema.userPins.createdAt));
  return rows.map((r) => r.id);
}

/** Of `ids`, the ones this person may pin: conversations they're in, projects of this organisation. */
async function allowedTargets(tx: Tx, orgId: string, userId: string, kind: PinKind, ids: string[]) {
  const uuids = ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id));
  if (!uuids.length) return new Set<string>();
  if (kind === "message") {
    // Messages in conversations I'm in (not deleted)
    const rows = await tx
      .select({ id: schema.messages.id })
      .from(schema.messages)
      .innerJoin(schema.conversationMembers, and(eq(schema.conversationMembers.conversationId, schema.messages.conversationId), eq(schema.conversationMembers.userId, userId)))
      .where(and(eq(schema.messages.organizationId, orgId), inArray(schema.messages.id, uuids), isNull(schema.messages.deletedAt)));
    return new Set(rows.map((r) => r.id as string));
  }
  const rows =
    kind === "conversation"
      ? await tx
          .select({ id: schema.conversationMembers.conversationId })
          .from(schema.conversationMembers)
          .where(and(eq(schema.conversationMembers.organizationId, orgId), eq(schema.conversationMembers.userId, userId), inArray(schema.conversationMembers.conversationId, uuids)))
      : await tx.select({ id: schema.projects.id }).from(schema.projects).where(and(eq(schema.projects.organizationId, orgId), inArray(schema.projects.id, uuids)));
  return new Set(rows.map((r) => r.id));
}

export class PinError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

/** Pin or unpin one thing. Returns the new list. */
export async function setPin(tx: Tx, orgId: string, userId: string, kind: PinKind, targetId: string, on: boolean): Promise<string[]> {
  if (!isPinKind(kind)) throw new PinError("Unknown pin type");
  if (!on) {
    await tx
      .delete(schema.userPins)
      .where(and(eq(schema.userPins.organizationId, orgId), eq(schema.userPins.userId, userId), eq(schema.userPins.kind, kind), eq(schema.userPins.targetId, targetId)));
    return listPins(tx, orgId, userId, kind);
  }
  if (!(await allowedTargets(tx, orgId, userId, kind, [targetId])).has(targetId)) throw new PinError(kind === "conversation" ? "You aren’t in that conversation" : kind === "message" ? "Message not found" : "Project not found", 404);
  const current = await listPins(tx, orgId, userId, kind);
  if (current.includes(targetId)) return current;
  if (current.length >= maxOf(kind)) throw new PinError(kind === "message" ? `You can save up to ${maxOf(kind)} messages — remove some first` : `You can pin up to ${MAX_PINS} — unpin one first`, 409);
  const [{ next } = { next: 0 }] = await tx
    .select({ next: sql<number>`coalesce(max(${schema.userPins.position}) + 1, 0)::int` })
    .from(schema.userPins)
    .where(and(eq(schema.userPins.organizationId, orgId), eq(schema.userPins.userId, userId), eq(schema.userPins.kind, kind)));
  await tx.insert(schema.userPins).values({ organizationId: orgId, userId, kind, targetId, position: next }).onConflictDoNothing();
  return [...current, targetId];
}

/**
 * One-time move of pins this browser kept in localStorage. Only runs when the account has no pins of this kind yet
 * (so a second browser can't overwrite what's already saved). Unknown or not-allowed ids are skipped.
 */
export async function importPins(tx: Tx, orgId: string, userId: string, kind: PinKind, ids: unknown): Promise<string[]> {
  if (!isPinKind(kind)) throw new PinError("Unknown pin type");
  const current = await listPins(tx, orgId, userId, kind);
  if (current.length || !Array.isArray(ids)) return current;
  const wanted = [...new Set(ids.filter((x): x is string => typeof x === "string"))].slice(0, MAX_PINS);
  const ok = await allowedTargets(tx, orgId, userId, kind, wanted);
  const keep = wanted.filter((id) => ok.has(id));
  if (keep.length) await tx.insert(schema.userPins).values(keep.map((targetId, position) => ({ organizationId: orgId, userId, kind, targetId, position }))).onConflictDoNothing();
  return listPins(tx, orgId, userId, kind);
}
