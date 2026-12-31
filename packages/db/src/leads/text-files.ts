/**
 * Pictures and PDFs in the texts staff send from a lead (docs/AI_TEXTS.md → Attachments). The website texts them from its
 * own number and writes "[Attached: photo-1.jpg]" under the text in its chat, which is how its AI knows about them.
 */
import { and, asc, eq, inArray, isNull, lt, or } from "drizzle-orm";
import * as schema from "../schema/index";
import type { SiteMessage } from "./ai-texts";
import type { DbLike, Lead } from "./core";

export type LeadTextFile = typeof schema.leadTextFiles.$inferSelect;
/** What goes to the website: base64 data. */
export type OutgoingFile = { name: string; mime: string; data: string };

/** The phone company takes 1.5 MB for one text, everything together. */
export const TEXT_FILES = { max: 3, bytes: 1_450_000, types: { "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "application/pdf": "pdf" } as Record<string, string> };

const F = schema.leadTextFiles;

/** Ties the files to this text. The same files can go with a second try, or a new one after a failure; never after they were sent with another text. */
export async function claimTextFiles(db: DbLike, lead: Pick<Lead, "id">, ids: string[], sendId: string): Promise<LeadTextFile[] | null> {
  if (!ids.length) return [];
  const rows = await db.update(F).set({ sendId }).where(and(eq(F.leadId, lead.id), inArray(F.id, ids), or(isNull(F.sentAt), eq(F.sendId, sendId)))).returning();
  const inOrder = ids.map((id) => rows.find((r) => r.id === id));
  return inOrder.every((r) => r) ? (inOrder as LeadTextFile[]) : null;
}

/** The customer sees the file name, so a photo's own name (which may come from another website) is replaced. */
export function customerFileNames(files: Pick<LeadTextFile, "name" | "mime">[]): string[] {
  let photo = 0;
  return files.map((f, i) => {
    if (f.mime.startsWith("image/")) return `photo-${++photo}.${TEXT_FILES.types[f.mime]}`;
    const base = f.name.replace(/\.pdf$/i, "").replace(/[^A-Za-z0-9 .()-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
    return `${base || `document-${i + 1}`}.pdf`;
  });
}

export const markFilesSent = (db: DbLike, sendId: string, leadId: string, now = new Date()) => db.update(F).set({ sentAt: now }).where(and(eq(F.leadId, leadId), eq(F.sendId, sendId)));

export type ShownFile = { id: string; name: string; mime: string };
const NOTE = /\n?\[Attached: [^\]]*\]$/;

/** The chat with the files themselves in place of the "[Attached: …]" line. */
export async function withTextFiles<M extends SiteMessage>(db: DbLike, leadId: string, messages: M[]): Promise<(M & { files?: ShownFile[] })[]> {
  const ids = messages.flatMap((m) => (m.sendId ? [m.sendId] : []));
  if (!ids.length) return messages;
  const rows = await db.select().from(F).where(and(eq(F.leadId, leadId), inArray(F.sendId, ids))).orderBy(asc(F.createdAt));
  return messages.map((m) => {
    const files = m.sendId && NOTE.test(m.text) ? rows.filter((r) => r.sendId === m.sendId).map(({ id, name, mime }) => ({ id, name, mime })) : [];
    return files.length ? { ...m, text: m.text.replace(NOTE, ""), files } : m;
  });
}

const PICTURE_LINE = /\n?\[(?:\d+ )?(picture|file)s? from the customer\]$/i;
/** The id of the nth picture in a customer's text: the website keeps it, not us. */
export const pictureId = (messageId: string, n: number) => `in-${messageId}-${n}`;
export function readPictureId(id: string): { message: string; n: number } | null {
  const m = /^in-([\w-]{1,64})-(\d)$/.exec(id);
  return m ? { message: m[1]!, n: Number(m[2]) } : null;
}
/** The customer's own pictures in place of the "[Picture from the customer]" line. What kind of image it is shows only once it is opened. */
export function withCustomerPictures<M extends SiteMessage & { files?: ShownFile[] }>(messages: M[]): (M & { files?: ShownFile[] })[] {
  return messages.map((m) => {
    const line = m.from === "customer" && m.pictures ? PICTURE_LINE.exec(m.text) : null;
    if (!line) return m;
    const image = line[1]!.toLowerCase() === "picture";
    const files = Array.from({ length: Math.min(m.pictures!, 10) }, (_, n) => ({ id: pictureId(m.id, n), name: image ? "Picture" : "File", mime: image ? "image/jpeg" : "application/octet-stream" }));
    return { ...m, text: m.text.replace(PICTURE_LINE, ""), files };
  });
}

/** Files somebody added a day ago and never sent. Returns their storage keys, to delete the files too. */
export async function dropUnsentTextFiles(db: DbLike, leadId: string, now = new Date()): Promise<string[]> {
  const rows = await db.delete(F).where(and(eq(F.leadId, leadId), isNull(F.sentAt), isNull(F.sendId), lt(F.createdAt, new Date(now.getTime() - 86_400_000)))).returning({ key: F.storageKey });
  return rows.map((r) => r.key);
}
