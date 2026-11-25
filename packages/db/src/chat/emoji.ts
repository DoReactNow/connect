/**
 * The organisation's own emoji (Slack/Cliq "custom emoji"): owners and admins add a small image with a name; anyone
 * in the org uses it as :name: in messages and as a reaction (stored as ":name:"). Files live in the same storage
 * as chat attachments (the web app writes them; this module keeps the rows). Call inside withOrg(orgId, …).
 */
import { and, asc, eq } from "drizzle-orm";
import * as schema from "../schema/index";
import type { Tx } from "../leads/core";
import { ChatError } from "./core";

export const CUSTOM_EMOJI_MAX_BYTES = 256 * 1024;
export const CUSTOM_EMOJI_MAX = 500;
export const CUSTOM_EMOJI_TYPES: Record<string, string> = { "image/png": "png", "image/gif": "gif", "image/jpeg": "jpg" };

/** "Party Parrot" → null; "party_parrot" → "party_parrot". 2–32 of a-z 0-9 _ - (colons around it are dropped). */
export function normalizeEmojiName(raw: string): string | null {
  const n = String(raw ?? "").trim().replace(/^:+|:+$/g, "").toLowerCase();
  return /^[a-z0-9_-]{2,32}$/.test(n) ? n : null;
}

export async function listCustomEmoji(tx: Tx, organizationId: string) {
  return tx
    .select({ id: schema.customEmoji.id, name: schema.customEmoji.name, contentType: schema.customEmoji.contentType, createdBy: schema.customEmoji.createdBy, createdAt: schema.customEmoji.createdAt })
    .from(schema.customEmoji)
    .where(eq(schema.customEmoji.organizationId, organizationId))
    .orderBy(asc(schema.customEmoji.name))
    .limit(CUSTOM_EMOJI_MAX);
}

export async function getCustomEmoji(tx: Tx, organizationId: string, name: string) {
  const n = normalizeEmojiName(name);
  if (!n) return null;
  return (await tx.query.customEmoji.findFirst({ where: and(eq(schema.customEmoji.organizationId, organizationId), eq(schema.customEmoji.name, n)) })) ?? null;
}

/** Check a new emoji before its file is stored (name free, type allowed, size OK). Returns the clean name. */
export async function checkNewCustomEmoji(tx: Tx, organizationId: string, input: { name: string; contentType: string; size: number }) {
  const name = normalizeEmojiName(input.name);
  if (!name) throw new ChatError("Names use 2–32 lowercase letters, numbers, _ or -");
  if (!CUSTOM_EMOJI_TYPES[input.contentType]) throw new ChatError("Use a PNG, GIF or JPEG image", 415);
  if (input.size > CUSTOM_EMOJI_MAX_BYTES) throw new ChatError("Emoji images can be up to 256 KB", 413);
  if (await getCustomEmoji(tx, organizationId, name)) throw new ChatError(`:${name}: already exists`, 409);
  const all = await listCustomEmoji(tx, organizationId);
  if (all.length >= CUSTOM_EMOJI_MAX) throw new ChatError(`Up to ${CUSTOM_EMOJI_MAX} custom emoji per organisation`, 409);
  return name;
}

export async function addCustomEmoji(tx: Tx, input: { organizationId: string; name: string; fileKey: string; contentType: string; createdBy: string }) {
  const [row] = await tx
    .insert(schema.customEmoji)
    .values({ organizationId: input.organizationId, name: input.name, fileKey: input.fileKey, contentType: input.contentType, createdBy: input.createdBy })
    .onConflictDoNothing()
    .returning();
  if (!row) throw new ChatError(`:${input.name}: already exists`, 409);
  return row;
}

/** Remove one (admins). Returns the stored file key so the caller can delete the file. Old messages show :name: as text. */
export async function deleteCustomEmoji(tx: Tx, organizationId: string, name: string) {
  const row = await getCustomEmoji(tx, organizationId, name);
  if (!row) throw new ChatError("Emoji not found", 404);
  await tx.delete(schema.customEmoji).where(eq(schema.customEmoji.id, row.id));
  return row.fileKey;
}
