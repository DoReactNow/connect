/**
 * Incoming webhook bodies → message text. Accepts Connect's own shape and the common Slack shape so existing
 * tools (CI, monitoring, Zapier "Slack webhook" steps) work by changing only the URL.
 *
 *   { "text": "Deploy #482 finished" }
 *   { "text": "...", "username": "CI", "attachments": [{ "title": "...", "title_link": "...", "text": "...", "fields": [...] }] }
 *   { "blocks": [{ "type": "section", "text": { "type": "mrkdwn", "text": "..." } }] }
 */
import { MAX_MESSAGE_LENGTH } from "../chat/core";

export interface IncomingMessage {
  text: string;
  username: string | null; // overrides the bot name shown for this one message
}

const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");

/** Slack link markup <https://x|label> → "label (https://x)", <https://x> → "https://x", <!here> → "@here". */
export function fromSlackMarkup(s: string): string {
  return s
    .replace(/<!(here|channel|everyone)(\|[^>]*)?>/g, "@$1")
    .replace(/<(https?:\/\/[^|>\s]+)\|([^>]+)>/g, "$2 ($1)")
    .replace(/<(https?:\/\/[^>\s]+)>/g, "$1")
    .replace(/<mailto:([^|>]+)\|([^>]+)>/g, "$2 ($1)")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function blockText(b: unknown): string {
  if (!b || typeof b !== "object") return "";
  const o = b as Record<string, unknown>;
  const t = o.text as Record<string, unknown> | string | undefined;
  const parts: string[] = [];
  if (typeof t === "string") parts.push(t);
  else if (t && typeof t === "object") parts.push(str(t.text));
  if (Array.isArray(o.fields)) for (const f of o.fields) if (f && typeof f === "object") parts.push(str((f as Record<string, unknown>).text));
  if (Array.isArray(o.elements)) for (const e of o.elements) if (e && typeof e === "object") parts.push(str((e as Record<string, unknown>).text) || blockText(e));
  return parts.filter(Boolean).join("\n");
}

function attachmentText(a: unknown): string {
  if (!a || typeof a !== "object") return "";
  const o = a as Record<string, unknown>;
  const lines: string[] = [];
  if (str(o.pretext)) lines.push(str(o.pretext));
  if (str(o.title)) lines.push(str(o.title_link) ? `**${str(o.title)}** (${str(o.title_link)})` : `**${str(o.title)}**`);
  if (str(o.text)) lines.push(str(o.text));
  if (Array.isArray(o.fields))
    for (const f of o.fields) if (f && typeof f === "object") lines.push(`${str((f as Record<string, unknown>).title)}: ${str((f as Record<string, unknown>).value)}`.replace(/^: /, ""));
  if (!lines.length && str(o.fallback)) lines.push(str(o.fallback));
  return lines.join("\n");
}

/** Parse a JSON body. Returns an error string for anything that wouldn't make a message. */
export function parseIncoming(payload: unknown): IncomingMessage | { error: string } {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return { error: "Send a JSON object like {\"text\": \"Hello\"}" };
  const p = payload as Record<string, unknown>;
  const parts: string[] = [];
  if (str(p.text)) parts.push(str(p.text));
  if (!parts.length && Array.isArray(p.blocks)) parts.push(p.blocks.map(blockText).filter(Boolean).join("\n"));
  if (Array.isArray(p.attachments)) parts.push(...p.attachments.slice(0, 20).map(attachmentText).filter(Boolean));
  const text = fromSlackMarkup(parts.filter(Boolean).join("\n\n")).replace(/\r\n/g, "\n").trim();
  if (!text) return { error: "\"text\" is required" };
  if (text.length > MAX_MESSAGE_LENGTH) return { error: `Text can be up to ${MAX_MESSAGE_LENGTH} characters` };
  const username = str(p.username).trim().slice(0, 60) || null;
  return { text, username };
}
