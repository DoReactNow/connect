/** Organisation API keys + incoming-webhook tokens. Server-only (node:crypto). */
import { createHash, randomBytes } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "../index";
import * as schema from "../schema/index";
import { API_SCOPES, type ApiScope } from "../schema/integrations";

export type ApiKey = typeof schema.apiKeys.$inferSelect;

const B62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
/** Random base62 string (unbiased: rejects bytes ≥ 248). */
export function randomToken(length: number): string {
  let out = "";
  while (out.length < length) for (const b of randomBytes(length * 2)) if (b < 248 && out.length < length) out += B62[b % 62];
  return out;
}

export const API_KEY_PREFIX = "cnk_";
const KEY_RE = /^cnk_[0-9A-Za-z]{40}$/;
export const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");

/** Scopes as typed in a form → known scopes only, "admin"-style wildcards are not accepted. */
export function cleanScopes(raw: string[]): ApiScope[] {
  return [...new Set(raw)].filter((s): s is ApiScope => (API_SCOPES as readonly string[]).includes(s));
}

/** Make a key. The full key is returned once and never stored — only its SHA-256 hash and a short prefix. */
export async function createApiKey(db: Db | Parameters<Parameters<Db["transaction"]>[0]>[0], input: { organizationId: string; name: string; scopes: string[]; createdBy: string | null }) {
  const name = input.name.trim().slice(0, 60);
  if (!name) throw new Error("Give the key a name");
  const scopes = cleanScopes(input.scopes);
  if (!scopes.length) throw new Error("Pick at least one scope");
  const key = API_KEY_PREFIX + randomToken(40);
  const [row] = await db
    .insert(schema.apiKeys)
    .values({ organizationId: input.organizationId, name, scopes, prefix: key.slice(0, 12), keyHash: hashKey(key), createdBy: input.createdBy })
    .returning();
  return { key, row: row! };
}

/**
 * The key behind an `Authorization: Bearer cnk_…` header, or null (unknown, malformed or revoked).
 * Looks up by hash, so the database never sees the key itself. Records last use (at most once a minute).
 */
export async function authenticateApiKey(db: Db, authorization: string | null, ip?: string | null): Promise<ApiKey | null> {
  const m = authorization?.match(/^Bearer\s+(\S+)$/i);
  const key = m?.[1];
  if (!key || !KEY_RE.test(key)) return null;
  const row = await db.query.apiKeys.findFirst({ where: and(eq(schema.apiKeys.keyHash, hashKey(key)), isNull(schema.apiKeys.revokedAt)) });
  if (!row) return null;
  if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 60_000)
    await db.update(schema.apiKeys).set({ lastUsedAt: new Date(), lastUsedIp: ip?.slice(0, 64) ?? null }).where(eq(schema.apiKeys.id, row.id));
  return row;
}

export const hasScope = (key: Pick<ApiKey, "scopes">, scope: ApiScope) => key.scopes.includes(scope);

export async function revokeApiKey(db: Db, organizationId: string, id: string) {
  const r = await db
    .update(schema.apiKeys)
    .set({ revokedAt: new Date() })
    .where(and(eq(schema.apiKeys.id, id), eq(schema.apiKeys.organizationId, organizationId), isNull(schema.apiKeys.revokedAt)))
    .returning({ id: schema.apiKeys.id });
  return r.length > 0;
}

/** Incoming webhook URL token: 32 base62 chars ≈ 190 bits. */
export const newWebhookToken = () => randomToken(32);
export const WEBHOOK_TOKEN_RE = /^[0-9A-Za-z]{32}$/;

/** Outgoing webhook signing secret. */
export const newSigningSecret = () => "whsec_" + randomToken(32);
