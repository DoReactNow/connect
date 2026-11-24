/**
 * Which buttons a native notification gets (board DToasts). Pure — tested in test/badge.test.cjs.
 * Chat: inline reply + Open / Mark read. New task for you: Accept / Open. Everything else: click to open only.
 */
export type NoteAction = "open" | "mark-read" | "accept";

const LABEL: Record<NoteAction, string> = { open: "Open", "mark-read": "Mark read", accept: "Accept" };

export function notificationButtons(kind: string, platform: string): { actions: { id: NoteAction; text: string }[]; reply: boolean } {
  const pick = (ids: NoteAction[]) => ids.map((id) => ({ id, text: LABEL[id] }));
  if (kind.startsWith("chat.")) {
    // macOS: clicking the banner already opens it, so only "Mark read" next to Reply (more buttons hide under "Options")
    const ids: NoteAction[] = platform === "darwin" || kind === "chat.dm" || kind === "chat.thread" ? ["mark-read"] : ["open", "mark-read"];
    return { actions: pick(ids), reply: true };
  }
  if (kind === "task.assigned") return { actions: pick(["accept", "open"]), reply: false };
  return { actions: [], reply: false };
}

/** /chat/<conversation>?m=<message> → the conversation id and the message id (null when the url isn't a chat link). */
export function chatTarget(url: string | null | undefined): { conversationId: string; messageId: string | null } | null {
  const m = /^\/chat\/([0-9a-f-]{36})(?:\?m=([0-9a-f-]{36}))?$/i.exec(url ?? "");
  return m ? { conversationId: m[1]!, messageId: m[2] ?? null } : null;
}

/** /tasks?t=JD-12 → JD-12 */
export function taskKey(url: string | null | undefined): string | null {
  const m = /^\/tasks\?t=([A-Za-z0-9]+-\d+)$/.exec(url ?? "");
  return m ? m[1]! : null;
}
