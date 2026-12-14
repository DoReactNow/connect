import { API_URL } from "./config";
import { authClient } from "./auth-client";
import { t } from "./i18n/core";
import { transport } from "./net";

export class ApiError extends Error {
  /** `raw`: the server's own error text (e.g. "not found"), kept for code that checks it; `message` is for people. */
  constructor(public status: number, message: string, public raw?: string) {
    super(message);
  }
}

/** In the person's language (English before sign-in). */
export const offlineText = () => t("errors.offline");
/** A server message that reads as a sentence for people ("Files can be up to 2 MB"), not a code word ("not found"). */
const human = (m?: string | null): m is string => !!m && /^[A-Z]/.test(m) && /\s/.test(m.trim()) && !/^[A-Z0-9_]{3,} /.test(m) && m.length <= 200;
/** Plain words for a failed request: the server's sentence when it sent one, else by status. */
export function friendlyText(status: number, server?: string | null): string {
  if (status === 0) return offlineText();
  if (status >= 500) return t("errors.server");
  if (human(server)) return server;
  if (status === 401) return t("errors.signIn");
  if (status === 403) return t("errors.noAccess");
  if (status === 404) return t("errors.gone");
  if (status === 429) return t("errors.tooMany");
  return t("errors.generic");
}

type Listener = (state: "ok" | "blocked" | "signed-out" | "needs-2fa" | "2fa-done" | "no-org" | "org-ready") => void;
const listeners = new Set<Listener>();
/** Screens can react when the server says "not on this network" (IP rules) or the session ended. */
export const onAccessChange = (l: Listener) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

/** The required two-step set-up screen says when it's finished (after the backup codes are saved). */
export const twoFactorDone = () => listeners.forEach((l) => l("2fa-done"));
/** The Get started screen says when the person has joined or opened an organisation. */
export const orgReady = () => listeners.forEach((l) => l("org-ready"));

/** `repeatable`: a POST that does no harm when it arrives twice (lib/rpc.ts). */
type Init = { method?: string; body?: string; headers?: Record<string, string>; signal?: AbortSignal; repeatable?: boolean };

/** Call the Connect API with the signed-in session. Time limits and the second connection: lib/transport.ts. */
export async function api<T>(path: string, init: Init = {}): Promise<T> {
  const cookie = await authClient.getCookie();
  const method = (init.method ?? "GET").toUpperCase();
  const req = {
    url: `${API_URL}${path}`,
    method,
    headers: { Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}), ...init.headers },
    body: init.body,
  };
  let res: { status: number; text: string };
  try {
    res = await (method === "GET" || init.repeatable ? transport.get(req, init.signal) : transport.write(req, init.signal));
  } catch (e) {
    if (init.signal?.aborted) throw e; // the caller cancelled it on purpose
    // No answer in time (or no network at all) → one friendly "can't reach" message instead of "Network request failed"
    throw new ApiError(0, offlineText(), e instanceof Error ? e.message : undefined);
  }
  const ok = res.status >= 200 && res.status < 300;
  let data: { error?: string; code?: string } = {};
  try {
    data = (JSON.parse(res.text) ?? {}) as typeof data;
  } catch {
    // An "OK" that isn't our JSON (a Wi-Fi sign-in page, a proxy's error page) must not reach a screen as data
    if (ok && res.text.trim()) throw new ApiError(0, offlineText(), "not JSON");
  }
  if (res.status === 401) listeners.forEach((l) => l("signed-out"));
  if (res.status === 403 && data.code === "2fa_required") listeners.forEach((l) => l("needs-2fa"));
  else if (res.status === 403 && data.code === "no_org") listeners.forEach((l) => l("no-org")); // signed in, no organisation yet
  else if (res.status === 403 && /network/i.test(data.error ?? "")) listeners.forEach((l) => l("blocked"));
  if (!ok) throw new ApiError(res.status, friendlyText(res.status, data.error), data.error);
  listeners.forEach((l) => l("ok"));
  return data as T;
}
