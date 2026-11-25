import { router } from "expo-router";

/**
 * Open a link from the server (`/chat/<id>?m=…`, `/tasks?t=JD-12`, `/leads?id=…`) in the matching phone screen.
 * A link with no phone screen (e.g. "/" on a test notification) opens Activity, or does nothing with
 * `{ fallback: false }` (used inside Activity itself, so it doesn't open a second copy of the same screen).
 * Returns whether it opened something.
 */
export function openUrl(url: string, opts: { fallback?: boolean } = {}): boolean {
  const chat = url.match(/^\/chat\/([0-9a-f-]{36})/i);
  const m = url.match(/[?&]m=([0-9a-f-]{36})/i)?.[1];
  if (chat) return router.push({ pathname: "/chat/[id]", params: { id: chat[1]!, ...(m ? { m } : {}) } }), true;
  const task = url.match(/[?&]t=([A-Za-z]+-\d+)/);
  if (task) return router.push({ pathname: "/task/[key]", params: { key: task[1]! } }), true;
  const lead = url.match(/[?&]id=([0-9a-f-]{36})/i);
  if (url.startsWith("/leads") && lead) return router.push({ pathname: "/lead/[id]", params: { id: lead[1]! } }), true;
  if (opts.fallback === false) return false;
  router.push("/notifications" as never);
  return true;
}

