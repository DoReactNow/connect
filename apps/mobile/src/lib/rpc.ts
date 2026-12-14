import { api } from "./api";
import { t } from "./i18n/core";

/**
 * Actions that are safe to ask twice, so a late answer gets a second try over a new connection (lib/transport.ts):
 * they only read, or the server recognises a repeat ("chat.send" by its clientId, "chat.read" by position).
 */
const REPEATABLE = new Set(["chat.send", "chat.read", "chat.reminders", "chat.bookmarks", "chat.scheduled", "chat.edits", "chat.pollMine", "home.week", "template.list", "me.deletionPlan", "org.checkSlug"]);

/** Run one of the website's actions (see apps/web/src/app/api/m/rpc). Throws with the server's message on failure. */
export async function rpc<T = unknown>(action: string, ...args: unknown[]): Promise<T> {
  const r = await api<{ result: unknown }>("/api/m/rpc", { method: "POST", body: JSON.stringify({ action, args }), repeatable: REPEATABLE.has(action) && (action !== "chat.send" || !!(args[0] as { clientId?: string })?.clientId) });
  const res = r.result as { ok?: boolean; error?: string; data?: unknown } | undefined;
  if (res && res.ok === false) throw new Error(res.error?.trim() ? res.error : t("errors.generic")
);
  return (res && "data" in res ? res.data : res) as T;
}
