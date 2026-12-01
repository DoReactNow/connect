/** Shared conversation list last-message preview formatting (used by Web, Mobile, and Node tests). */

/** A GIF message: its whole text is one Giphy media URL (no query string). */
export const GIPHY_MEDIA_RE = /^https:\/\/(?:media\d?|i)\.giphy\.com\/media\/[A-Za-z0-9/_.-]+\.gif$/;

/** Voice notes are audio attachments named "Voice message.…". */
export const isVoiceAttachment = (a: { name: string; mime: string }) =>
  a.mime.startsWith("audio/") && /^Voice message\b/i.test(a.name);

export interface LastMessagePreviewLabels {
  photo?: string;
  photos?: string;
  voice?: string;
  files?: string;
  gif?: string;
  taskCard?: string;
  poll?: string;
  forwarded?: string;
  empty?: string;
}

export interface LastMessagePreviewInput {
  body: string | null | undefined;
  kind?: string | null;
  attachments?: readonly { name: string; mime: string }[] | null;
  data?: Record<string, unknown> | null;
  resolveMention?: (id: string) => string;
  labels?: LastMessagePreviewLabels;
}

function cleanBodyText(raw: string, resolveMention: (id: string) => string): string {
  return raw
    .replace(/```[\s\S]*?```/g, "[code]")
    .replace(/<!team:[0-9a-f-]{36}\|([^>\n]{1,80})>/g, "@$1")
    .replace(/<@([A-Za-z0-9_-]+)>/g, (_, id: string) => `@${resolveMention(id)}`)
    .replace(/[*_~`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function formatLastMessagePreview(input: LastMessagePreviewInput): string {
  const L = input.labels ?? {};
  const resolveMention = input.resolveMention ?? ((id: string) => id);
  const raw = (input.body ?? "").trim();

  if (raw && GIPHY_MEDIA_RE.test(raw)) {
    return L.gif ?? "GIF";
  }

  const text = raw ? cleanBodyText(raw, resolveMention) : "";
  if (text) return text;

  const atts = input.attachments ?? [];
  if (atts.length === 1) {
    const first = atts[0]!;
    if (isVoiceAttachment(first)) return L.voice ?? "🎤 Voice message";
    if (first.mime.startsWith("image/")) return L.photo ?? "📷 Photo";
    return `📎 ${first.name}`;
  }
  if (atts.length > 1) {
    if (atts.every((a) => a.mime.startsWith("image/"))) {
      return (L.photos ?? "📷 {count} photos").replace("{count}", String(atts.length));
    }
    return (L.files ?? "📎 {count} files").replace("{count}", String(atts.length));
  }

  const d = input.data ?? null;
  if (input.kind === "card") {
    if (d?.type === "poll") {
      const poll = d.poll as { question?: unknown } | undefined;
      const q = typeof poll?.question === "string" ? poll.question : typeof d.question === "string" ? d.question : "";
      return q ? `📊 ${q}` : (L.poll ?? "📊 Poll");
    }
    const key = typeof d?.key === "string" ? d.key : "";
    const title = typeof d?.title === "string" ? d.title : "";
    if (key && title) return `${key} · ${title}`;
    return L.taskCard ?? "Task card";
  }

  const fwd = d?.forwarded as { text?: unknown; files?: { name?: unknown }[] } | undefined;
  if (fwd) {
    const fText = typeof fwd.text === "string" ? cleanBodyText(fwd.text, resolveMention) : "";
    if (fText) return `↪ ${fText}`;
    const firstFile = fwd.files?.find((f) => typeof f.name === "string" && f.name)?.name;
    if (typeof firstFile === "string") return `↪ 📎 ${firstFile}`;
    return L.forwarded ?? "↪ Forwarded message";
  }

  return L.empty ?? "";
}

