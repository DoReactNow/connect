import "server-only";
import { getDb, isFeatureOn, withOrg, type Tx } from "@connect/db";
import { ChatError } from "@connect/db/chat";
import { authenticateApiKey, hasScope, type ApiKey } from "@connect/db/integrations";
import type { ApiScope } from "@connect/db/schema";
import { TaskError } from "@connect/db/tasks";
import { logError } from "@connect/shared";
import { rateLimit, tooMany } from "./rate-limit";

export const API_LIMIT_PER_MIN = 120;

export const apiError = (status: number, error: string, message?: string) => Response.json({ ok: false, error, ...(message ? { message } : {}) }, { status });

function ipOf(req: Request) {
  return req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
}

/**
 * REST API v1 handler wrapper: Bearer key → scope check → rate limit → run inside the key's organisation
 * (tenant guard on). Errors come back as { ok:false, error, message }. docs/API.md
 */
export async function v1<T>(
  req: Request,
  scope: ApiScope,
  fn: (a: { key: ApiKey; orgId: string; tx: Tx; after: (f: () => Promise<void>) => void }) => Promise<T | Response>,
  opts: { feature?: "leads" | "tasks" } = {},
): Promise<Response> {
  const db = getDb();
  const key = await authenticateApiKey(db, req.headers.get("authorization"), ipOf(req));
  if (!key) return apiError(401, "unauthorized", "Send a valid key: Authorization: Bearer cnk_…");
  if (!hasScope(key, scope)) return apiError(403, "missing_scope", `This key needs the ${scope} scope.`);
  const rl = await rateLimit(`api:${key.id}`, API_LIMIT_PER_MIN, 60);
  if (!rl.ok) return tooMany(rl.retryAfter);
  if (opts.feature && !(await isFeatureOn(db, key.organizationId, opts.feature))) return apiError(403, "feature_off", `${opts.feature} is switched off for this organisation.`);
  try {
    const later: (() => Promise<void>)[] = [];
    const out = await withOrg(key.organizationId, (tx) => fn({ key, orgId: key.organizationId, tx, after: (f) => later.push(f) }));
    for (const f of later) await f(); // side effects (live events, pushes) once the change is committed
    if (out instanceof Response) return out;
    return Response.json({ ok: true, ...(out as object) }, { headers: { "x-ratelimit-remaining": String(rl.remaining) } });
  } catch (err) {
    if (err instanceof ChatError || err instanceof TaskError) return apiError(err.status, "invalid_request", err.message);
    if (err instanceof SyntaxError) return apiError(400, "invalid_json");
    logError("web", "api v1 failed", err, { keyId: key.id });
    return apiError(500, "server_error");
  }
}

export async function jsonBody(req: Request, maxBytes = 64 * 1024): Promise<Record<string, unknown>> {
  const raw = await req.text();
  if (raw.length > maxBytes) throw new ChatError("Body too large", 413);
  const v = JSON.parse(raw || "{}");
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new ChatError("Send a JSON object");
  return v as Record<string, unknown>;
}

export const str = (v: unknown, max = 500) => (typeof v === "string" ? v.trim().slice(0, max) : undefined);
