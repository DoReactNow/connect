/**
 * Report a message or a person (App Store 1.2 / Google Play user-generated-content rules, 2026-12-12).
 * Anyone in the organisation can report what they can see; the organisation's owners/admins get a high-priority
 * notification that links to the message (or the person). The web action also emails support (SUPPORT_EMAIL).
 */
import { and, count, eq, gt, inArray, isNull } from "drizzle-orm";
import * as schema from "../schema/index";
import { REPORT_REASONS, type ReportReason } from "../schema/chat";
import type { Tx } from "../leads/core";
import { adminIds, createNotification } from "../leads/core";
import { ChatError, conversationUrl, getMembership, type ChatEffects } from "./core";
import { clipText, plainText } from "./text";

export const REPORT_LABELS: Record<ReportReason, string> = {
  spam: "Spam",
  harassment: "Harassment or bullying",
  inappropriate: "Inappropriate content",
  other: "Something else",
};
const MAX_PER_HOUR = 20;

export type ReportInput = { messageId?: string | null; userId?: string | null; reason: string; note?: string | null };
export type ReportResult = {
  id: string;
  reporterName: string;
  targetName: string | null;
  reasonLabel: string;
  note: string | null;
  excerpt: string | null;
  where: string | null;
  url: string;
};

const whereOf = (kind: string, name: string | null) => (kind === "channel" || kind === "private" ? `#${name}` : kind === "group" ? "a group chat" : "a direct message");

async function nameOf(tx: Tx, userId: string | null | undefined) {
  if (!userId) return null;
  const u = await tx.query.users.findFirst({ where: eq(schema.users.id, userId), columns: { name: true, email: true } });
  return u ? u.name || u.email : null;
}

export async function reportContent(tx: Tx, fx: ChatEffects, organizationId: string, reporterId: string, input: ReportInput): Promise<ReportResult> {
  const reason = String(input.reason ?? "") as ReportReason;
  if (!REPORT_REASONS.includes(reason)) throw new ChatError("Choose a reason", 400);
  const note = input.note ? clipText(String(input.note).trim(), 500) || null : null;

  const [recent] = await tx
    .select({ n: count() })
    .from(schema.contentReports)
    .where(and(eq(schema.contentReports.reporterId, reporterId), gt(schema.contentReports.createdAt, new Date(Date.now() - 3600_000))));
  if ((recent?.n ?? 0) >= MAX_PER_HOUR) throw new ChatError("Too many reports — try again later", 429);

  let targetUserId: string | null = null;
  let messageId: string | null = null;
  let conversationId: string | null = null;
  let excerpt: string | null = null;
  let where: string | null = null;
  let url: string;

  if (input.messageId) {
    const id = String(input.messageId);
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ChatError("Message not found", 404);
    const m = await tx.query.messages.findFirst({ where: and(eq(schema.messages.id, id), eq(schema.messages.organizationId, organizationId)) });
    if (!m || m.deletedAt) throw new ChatError("Message not found", 404);
    // Only what you can see: you must be in the conversation
    if (!(await getMembership(tx, m.conversationId, reporterId))) throw new ChatError("Message not found", 404);
    if (m.authorId === reporterId) throw new ChatError("You can't report your own message", 400);
    const conv = await tx.query.conversations.findFirst({ where: eq(schema.conversations.id, m.conversationId) });
    targetUserId = m.authorId;
    messageId = m.id;
    conversationId = m.conversationId;
    const ids = [...new Set([m.authorId ?? "", ...[...m.body.matchAll(/<@([A-Za-z0-9_-]+)>/g)].map((x) => x[1]!)].filter(Boolean))];
    const people = ids.length ? await tx.select({ id: schema.users.id, name: schema.users.name, email: schema.users.email }).from(schema.users).where(inArray(schema.users.id, ids)) : [];
    excerpt = clipText(plainText(m.body, new Map(people.map((p) => [p.id, p.name || p.email]))) || "(a file or attachment)", 1000);
    where = conv ? whereOf(conv.kind, conv.name) : null;
    url = conversationUrl(m.conversationId, m.threadRootId ?? m.id);
  } else if (input.userId) {
    const uid = String(input.userId);
    if (uid === reporterId) throw new ChatError("You can't report yourself", 400);
    const member = await tx.query.members.findFirst({ where: and(eq(schema.members.organizationId, organizationId), eq(schema.members.userId, uid), isNull(schema.members.deactivatedAt)) });
    if (!member) throw new ChatError("Person not found", 404);
    targetUserId = uid;
    url = "/settings/members"; // admins act on a person there (deactivate, change role)
  } else {
    throw new ChatError("Nothing to report", 400);
  }

  const [row] = await tx
    .insert(schema.contentReports)
    .values({ organizationId, reporterId, targetUserId, messageId, conversationId, reason, note, excerpt })
    .returning({ id: schema.contentReports.id });

  const reporterName = (await nameOf(tx, reporterId)) ?? "Someone";
  const targetName = await nameOf(tx, targetUserId);
  const reasonLabel = REPORT_LABELS[reason];
  const title = messageId ? `${reporterName} reported a message from ${targetName ?? "someone"}` : `${reporterName} reported ${targetName ?? "someone"}`;
  const body = [reasonLabel, where ? `in ${where}` : null, excerpt ? `“${clipText(excerpt, 140)}”` : null, note ? `Note: ${clipText(note, 140)}` : null].filter(Boolean).join(" · ");
  for (const uid of await adminIds(tx, organizationId)) {
    if (uid === targetUserId || uid === reporterId) continue; // not the reported admin, and not the admin who made the report
    fx.notifications.push(await createNotification(tx, { organizationId, userId: uid, actorId: reporterId, kind: "chat.report", priority: "high", title, body, url }));
  }
  return { id: row!.id, reporterName, targetName, reasonLabel, note, excerpt, where, url };
}
