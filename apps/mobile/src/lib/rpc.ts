import { api } from "./api";
import { t } from "./i18n/core";

/** Run one of the website's actions (see apps/web/src/app/api/m/rpc). Throws with the server's message on failure. */
export async function rpc<T = unknown>(action: string, ...args: unknown[]): Promise<T> {
  const r = await api<{ result: unknown }>("/api/m/rpc", { method: "POST", body: JSON.stringify({ action, args }) });
  const res = r.result as { ok?: boolean; error?: string; data?: unknown } | undefined;
  if (res && res.ok === false) throw new Error(res.error?.trim() ? res.error : t("errors.generic")
);
  return (res && "data" in res ? res.data : res) as T;
}
