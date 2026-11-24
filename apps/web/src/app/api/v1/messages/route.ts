import { and, eq } from "drizzle-orm";
import { schema } from "@connect/db";
import { ChatError, newChatEffects, normalizeChannelName, postBotMessage } from "@connect/db/chat";
import { runChatEffects } from "@/lib/effects";
import { jsonBody, str, v1 } from "@/lib/api-v1";

export const dynamic = "force-dynamic";

/**
 * POST /api/v1/messages — post into a public channel as the key's bot (scope messages:write).
 * Body: { "channel": "releases" | "#releases" | "<channel id>", "text": "Deploy done" }
 */
export async function POST(req: Request) {
  return v1(req, "messages:write", async ({ tx, orgId, key, after }) => {
    const b = await jsonBody(req);
    const ch = str(b.channel ?? b.channelId, 80);
    if (!ch) throw new ChatError('"channel" is required');
    const isId = /^[0-9a-f-]{36}$/i.test(ch);
    const name = isId ? null : normalizeChannelName(ch);
    const conv = await tx.query.conversations.findFirst({
      where: and(eq(schema.conversations.organizationId, orgId), eq(schema.conversations.kind, "channel"), isId ? eq(schema.conversations.id, ch) : eq(schema.conversations.name, name ?? "")),
    });
    if (!conv) throw new ChatError("Channel not found (API keys post to public channels)", 404);
    const fx = newChatEffects();
    const text = typeof b.text === "string" ? b.text : "";
    const message = await postBotMessage(tx, fx, { conversationId: conv.id, text, bot: { name: key.name, via: "api", id: key.id } });
    after(() => runChatEffects(fx));
    return { message: { id: message.id, channelId: conv.id, seq: message.seq, createdAt: message.createdAt } };
  });
}
