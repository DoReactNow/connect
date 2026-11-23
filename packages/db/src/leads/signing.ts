/** HMAC signing for the site ⇄ Connect webhooks (docs/LEAD_SYNC_API.md). Server-only (node:crypto). */
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";

export const MAX_SKEW_SECONDS = 300;

export function sign(secret: string, timestamp: string, rawBody: string): string {
  return "sha256=" + createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
}

export function verify(secret: string, timestamp: string | null, signature: string | null, rawBody: string, now = Date.now()): boolean {
  if (!timestamp || !signature || !/^\d+$/.test(timestamp)) return false;
  if (Math.abs(now / 1000 - Number(timestamp)) > MAX_SKEW_SECONDS) return false;
  const expected = Buffer.from(sign(secret, timestamp, rawBody));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export function signedHeaders(secret: string, rawBody: string, eventId: string = randomUUID()) {
  const timestamp = String(Math.floor(Date.now() / 1000));
  return {
    "content-type": "application/json",
    "x-connect-timestamp": timestamp,
    "x-connect-event-id": eventId,
    "x-connect-signature": sign(secret, timestamp, rawBody),
  };
}

export const newSecret = () => randomBytes(32).toString("hex");
