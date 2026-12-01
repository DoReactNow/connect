/** Pure helpers for mobile message actions & quoting (Node-testable). */

const GIPHY_URL_RE = /^https:\/\/media\d*\.giphy\.com\/media\/[^\s]+$/i;

export function canQuoteMobileMessage(m: {
  kind: string;
  body: string;
  deletedAt?: string | null;
  attachments?: { name: string }[];
}): boolean {
  if (m.deletedAt) return false;
  if (m.kind === "text") return m.body.trim().length > 0 || (m.attachments?.length ?? 0) > 0;
  return m.kind === "card";
}

export function mobileQuotePreview(
  m: {
    kind: string;
    body: string;
    attachments?: { name: string }[];
    data?: Record<string, unknown> | null;
  },
  nameOf: (id: string) => string,
): string {
  const trimmed = m.body.trim();
  if (trimmed && GIPHY_URL_RE.test(trimmed)) return "GIF";
  const text = trimmed
    .replace(/```[\s\S]*?```/g, "[code]")
    .replace(/<@([^>]+)>/g, (_, id: string) => `@${nameOf(id)}`)
    .replace(/\s+/g, " ")
    .trim();
  if (text) return text;
  if (m.attachments?.length) return `📎 ${m.attachments.map((a) => a.name).join(", ")}`;
  if (m.kind === "card" && m.data) {
    if (m.data.type === "task") {
      return [m.data.key, m.data.title].filter((v): v is string => typeof v === "string" && v.length > 0).join(" · ");
    }
    if (m.data.type === "poll" && typeof m.data.question === "string") {
      return m.data.question;
    }
  }
  return "";
}

export function messageLinkUrl(baseUrl: string, conversationId: string, messageId: string): string {
  return `${baseUrl.replace(/\/$/, "")}/chat/${conversationId}?m=${messageId}`;
}

