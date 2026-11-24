import "server-only";
import { SignJWT } from "jose";
import { asc, eq } from "drizzle-orm";
import { schema, withOrg, type Tx } from "@connect/db";
import { ChatError, newChatEffects, type ChatEffects } from "@connect/db/chat";
import { runChatEffects } from "./effects";
import { requireOrg } from "./session";

export type ChatCtx = Awaited<ReturnType<typeof requireOrg>>;

/** Run a chat action under the tenant guard, then its side effects. Errors become { ok:false, error }. */
export async function chatAction<T>(fn: (a: { tx: Tx; fx: ChatEffects; ctx: ChatCtx }) => Promise<T>): Promise<{ ok: true; data: T } | { ok: false; error: string; status: number }> {
  const ctx = await requireOrg();
  const fx = newChatEffects();
  try {
    const data = await withOrg(ctx.org.id, (tx) => fn({ tx, fx, ctx }));
    await runChatEffects(fx);
    return { ok: true, data };
  } catch (err) {
    if (err instanceof ChatError) return { ok: false, error: err.message, status: err.status };
    console.error(JSON.stringify({ level: "error", service: "web", message: "chat action failed", error: err instanceof Error ? { message: err.message, stack: err.stack } : err }));
    return { ok: false, error: "Something went wrong — try again", status: 500 };
  }
}

/** People in the org, for names, avatars and @mentions. */
export async function orgDirectory(tx: Tx, orgId: string) {
  const rows = await tx
    .select({ id: schema.users.id, name: schema.users.name, email: schema.users.email, image: schema.users.image, role: schema.members.role })
    .from(schema.members)
    .innerJoin(schema.users, eq(schema.users.id, schema.members.userId))
    .where(eq(schema.members.organizationId, orgId))
    .orderBy(asc(schema.users.name));
  return rows.map((r) => ({ ...r, name: r.name || r.email }));
}
export type DirectoryPerson = Awaited<ReturnType<typeof orgDirectory>>[number];

export async function statusesOf(tx: Tx, orgId: string) {
  const rows = await tx.select().from(schema.memberStatus).where(eq(schema.memberStatus.organizationId, orgId));
  const now = Date.now();
  return Object.fromEntries(
    rows.map((r) => {
      const expired = r.statusExpiresAt && r.statusExpiresAt.getTime() < now;
      return [r.userId, { status: r.status, text: expired ? null : r.statusText, emoji: expired ? null : r.statusEmoji, expiresAt: expired ? null : (r.statusExpiresAt?.toISOString() ?? null) }];
    }),
  ) as Record<string, { status: string; text: string | null; emoji: string | null; expiresAt: string | null }>;
}

/** Short-lived token that lets this browser join a conversation's typing room on the realtime server. */
export async function roomToken(userId: string, conversationId: string) {
  return new SignJWT({ conv: conversationId })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setAudience("chat-room")
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(new TextEncoder().encode(process.env.REALTIME_SECRET!));
}

export const MAX_FILE_BYTES = 2 * 1024 * 1024; // decision D07

/** Allowed uploads. SVG and HTML are refused (they can run scripts). */
export const ALLOWED_MIME: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "application/pdf": "pdf",
  "text/plain": "txt",
  "text/csv": "csv",
  "application/zip": "zip",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.ms-powerpoint": "ppt",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
};
export { runChatEffects };
