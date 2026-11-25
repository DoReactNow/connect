import { router } from "expo-router";

/** "Show this message": the chat screen scrolls to it and highlights it (opening its thread if it has replies). */
export type Jump = { conversationId: string; messageId: string; seq?: number };
type JumpHandler = (j: Jump, opts: { anyScreen: boolean }) => boolean;
const jumpHandlers = new Set<JumpHandler>();
/** Chat screens listen; a handler returns true when it took the jump. */
export function onJumpRequest(h: JumpHandler) {
  jumpHandlers.add(h);
  return () => {
    jumpHandlers.delete(h);
  };
}
/**
 * Ask an open chat to show a message. By default only the chat on screen answers (a link tapped while that chat is
 * already open scrolls it instead of opening a second copy); `anyScreen` also reaches the chat underneath (Search in
 * this chat → back to it).
 */
export function requestJump(j: Jump, opts: { anyScreen?: boolean } = {}): boolean {
  for (const h of jumpHandlers) if (h(j, { anyScreen: !!opts.anyScreen })) return true;
  return false;
}

/** Open a chat at a message (or just the chat): reuse the open copy when it's the one on screen. */
export function openChatAt(conversationId: string, messageId?: string | null, extra: Record<string, string> = {}, seq?: number) {
  if (messageId && requestJump({ conversationId, messageId, seq })) return;
  router.push({ pathname: "/chat/[id]", params: { id: conversationId, ...extra, ...(messageId ? { m: messageId } : {}), ...(messageId && seq ? { seq: String(seq) } : {}) } });
}

/**
 * Open a link from the server (`/chat/<id>?m=…`, `/tasks?t=JD-12`, `/leads?id=…`) in the matching phone screen.
 * A link with no phone screen (e.g. "/" on a test notification) opens Activity, or does nothing with
 * `{ fallback: false }` (used inside Activity itself, so it doesn't open a second copy of the same screen).
 * Returns whether it opened something.
 */
export function openUrl(url: string, opts: { fallback?: boolean } = {}): boolean {
  const chat = url.match(/^\/chat\/([0-9a-f-]{36})/i);
  const m = url.match(/[?&]m=([0-9a-f-]{36})/i)?.[1];
  if (chat) return openChatAt(chat[1]!, m), true;
  const task = url.match(/[?&]t=([A-Za-z]+-\d+)/);
  if (task) return router.push({ pathname: "/task/[key]", params: { key: task[1]! } }), true;
  const lead = url.match(/[?&]id=([0-9a-f-]{36})/i);
  if (url.startsWith("/leads") && lead) return router.push({ pathname: "/lead/[id]", params: { id: lead[1]! } }), true;
  if (opts.fallback === false) return false;
  router.push("/notifications" as never);
  return true;
}
