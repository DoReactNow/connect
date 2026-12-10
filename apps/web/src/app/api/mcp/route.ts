import { getDb, withOrg } from "@connect/db";
import { ChatError } from "@connect/db/chat";
import { authenticateApiKey, hasScope } from "@connect/db/integrations";
import { TaskError } from "@connect/db/tasks";
import { logError } from "@connect/shared";
import { API_LIMIT_PER_MIN } from "@/lib/api-v1";
import { runChatEffects, runTaskEffects } from "@/lib/effects";
import { mcpOwner, ToolError, TOOLS, type McpEffects } from "@/lib/mcp";
import { rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * MCP server (R2-9): lets AI assistants (Claude, ChatGPT…) use Connect with an organisation API key.
 * Streamable HTTP transport, stateless: each POST carries one JSON-RPC request (or a batch) and gets a JSON reply.
 * Methods: initialize, ping, tools/list, tools/call (+ notifications, which get 202). Auth: Authorization: Bearer cnk_…
 * Rate limit shared with the REST API (120 requests a minute per key). Tools: src/lib/mcp.ts.
 */
const PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
type Rpc = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };

const rpcError = (id: Rpc["id"], code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
const headers = { "content-type": "application/json", "cache-control": "no-store" };

function ipOf(req: Request) {
  return req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
}

export async function POST(req: Request) {
  const db = getDb();
  const key = await authenticateApiKey(db, req.headers.get("authorization"), ipOf(req));
  if (!key)
    return Response.json(rpcError(null, -32001, "Unauthorized: send a JD Connect API key as Authorization: Bearer cnk_…"), {
      status: 401,
      headers: { ...headers, "www-authenticate": 'Bearer realm="JD Connect", error="invalid_token"' },
    });
  // One unit now (so floods of bad requests are limited too); the rest of a batch is charged once it's parsed.
  let rl = await rateLimit(`api:${key.id}`, API_LIMIT_PER_MIN, 60);
  if (!rl.ok) return Response.json(rpcError(null, -32002, "Too many requests — slow down and retry."), { status: 429, headers: { ...headers, "retry-after": String(rl.retryAfter) } });

  let body: unknown;
  try {
    const raw = await req.text();
    if (raw.length > 256 * 1024) return Response.json(rpcError(null, -32600, "Request too large"), { status: 413, headers });
    body = JSON.parse(raw);
  } catch {
    return Response.json(rpcError(null, -32700, "Parse error"), { status: 400, headers });
  }
  const batch = Array.isArray(body);
  const msgs = (batch ? body : [body]) as Rpc[];
  if (!msgs.length || msgs.length > 20) return Response.json(rpcError(null, -32600, "Send 1–20 requests"), { status: 400, headers });
  // A batch counts one request per message, same as sending them one by one
  if (msgs.length > 1) {
    rl = await rateLimit(`api:${key.id}`, API_LIMIT_PER_MIN, 60, msgs.length - 1);
    if (!rl.ok) return Response.json(rpcError(null, -32002, "Too many requests — slow down and retry."), { status: 429, headers: { ...headers, "retry-after": String(rl.retryAfter) } });
  }

  const out: unknown[] = [];
  for (const m of msgs) {
    const r = await handle(m, key);
    if (r) out.push(r);
  }
  if (!out.length) return new Response(null, { status: 202 }); // only notifications
  return Response.json(batch ? out : out[0], { headers: { ...headers, "x-ratelimit-remaining": String(rl.remaining) } });
}

async function handle(m: Rpc, key: NonNullable<Awaited<ReturnType<typeof authenticateApiKey>>>) {
  if (!m || typeof m !== "object" || typeof m.method !== "string") return rpcError(m?.id, -32600, "Invalid request");
  const isNotification = m.id === undefined;
  switch (m.method) {
    case "initialize": {
      const asked = String(m.params?.protocolVersion ?? "");
      return {
        jsonrpc: "2.0",
        id: m.id,
        result: {
          protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "connect", title: "JD Connect", version: "1.0.0" },
          instructions:
            "JD Connect is a team chat, tasks and leads app. Use list_channels then read_channel or search_messages to answer questions about conversations; list_my_tasks / create_task / update_task_status for work; list_leads / get_lead for sales enquiries. You only see what the person who made this key can see, and never direct messages. Ask before sending messages.",
        },
      };
    }
    case "ping":
      return isNotification ? null : { jsonrpc: "2.0", id: m.id, result: {} };
    case "tools/list":
      return {
        jsonrpc: "2.0",
        id: m.id,
        result: {
          tools: TOOLS.filter((t) => hasScope(key, t.scope)).map((t) => ({
            name: t.name,
            title: t.title,
            description: t.description,
            inputSchema: t.inputSchema,
            annotations: { title: t.title, readOnlyHint: t.readOnly, destructiveHint: false, openWorldHint: false },
          })),
        },
      };
    case "tools/call": {
      const name = String(m.params?.name ?? "");
      const tool = TOOLS.find((t) => t.name === name);
      if (!tool) return rpcError(m.id, -32602, `Unknown tool: ${name}`);
      if (!hasScope(key, tool.scope)) return toolResult(m.id, `This API key needs the ${tool.scope} scope for ${name}. Add it in JD Connect → Settings → API & webhooks.`, true);
      const args = (m.params?.arguments ?? {}) as Record<string, unknown>;
      const fx: McpEffects = { chat: [], tasks: [] };
      try {
        const data = await withOrg(key.organizationId, async (tx) => {
          const owner = await mcpOwner(tx, key);
          if (!owner) throw new ToolError("The person who made this API key is no longer an active member — ask an admin for a new key.");
          return tool.run(args, { key, orgId: key.organizationId, tx, owner, after: async () => {} }, fx);
        });
        for (const c of fx.chat) await runChatEffects(c);
        for (const t of fx.tasks) await runTaskEffects(t);
        return { jsonrpc: "2.0", id: m.id, result: { content: [{ type: "text", text: JSON.stringify(data, null, 1) }], structuredContent: data } };
      } catch (err) {
        if (err instanceof ToolError || err instanceof ChatError || err instanceof TaskError) return toolResult(m.id, err.message, true);
        logError("web", "mcp tool failed", err, { keyId: key.id, tool: name });
        return toolResult(m.id, "Something went wrong in JD Connect — try again.", true);
      }
    }
    default:
      if (m.method.startsWith("notifications/")) return null;
      return isNotification ? null : rpcError(m.id, -32601, `Method not found: ${m.method}`);
  }
}

function toolResult(id: Rpc["id"], text: string, isError = false) {
  return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text }], isError } };
}

/** No server-to-client stream (stateless server). */
export async function GET() {
  return new Response("This MCP server is stateless: send JSON-RPC with POST.", { status: 405, headers: { allow: "POST" } });
}
export async function DELETE() {
  return new Response(null, { status: 405, headers: { allow: "POST" } });
}
