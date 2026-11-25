import { API_URL } from "./config";
import { authClient } from "./auth-client";

export class ApiError extends Error {
  /** `raw`: the server's own error text (e.g. "not found"), kept for code that checks it; `message` is for people. */
  constructor(public status: number, message: string, public raw?: string) {
    super(message);
  }
}

export const OFFLINE_TEXT = "Can't reach Connect. Check your connection and try again.";
/** A server message that reads as a sentence for people ("Files can be up to 2 MB"), not a code word ("not found"). */
const human = (m?: string | null): m is string => !!m && /^[A-Z]/.test(m) && /\s/.test(m.trim()) && !/^[A-Z0-9_]{3,} /.test(m) && m.length <= 200;
/** Plain words for a failed request: the server's sentence when it sent one, else by status. */
export function friendlyText(status: number, server?: string | null): string {
  if (status === 0) return OFFLINE_TEXT;
  if (status >= 500) return "Connect had a problem. Try again in a moment.";
  if (human(server)) return server;
  if (status === 401) return "Please sign in again.";
  if (status === 403) return "You don't have access to this.";
  if (status === 404) return "This was deleted or moved.";
  if (status === 429) return "Too many tries — wait a moment.";
  return "Something went wrong. Try again.";
}

const TIMEOUT_MS = 30_000;

type Listener = (state: "ok" | "blocked" | "signed-out" | "needs-2fa" | "2fa-done") => void;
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

/** Call the Connect API with the signed-in session. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const cookie = await authClient.getCookie();
  // No answer in 30 s (or no network at all) → one friendly "can't reach" message instead of "Network request failed"
  const ctl = init.signal ? null : new AbortController();
  const timer = ctl ? setTimeout(() => ctl.abort(), TIMEOUT_MS) : null;
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      ...(ctl ? { signal: ctl.signal } : {}),
      credentials: "omit",
      headers: { Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}), ...(init.headers as Record<string, string> | undefined) },
    });
  } catch (e) {
    if (init.signal?.aborted) throw e; // the caller cancelled it on purpose
    throw new ApiError(0, OFFLINE_TEXT, e instanceof Error ? e.message : undefined);
  } finally {
    if (timer) clearTimeout(timer);
  }
  if (res.status === 401) listeners.forEach((l) => l("signed-out"));
  const data = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
  if (res.status === 403 && data.code === "2fa_required") listeners.forEach((l) => l("needs-2fa"));
  else if (res.status === 403 && /network/i.test(data.error ?? "")) listeners.forEach((l) => l("blocked"));
  if (res.ok) listeners.forEach((l) => l("ok"));
  if (!res.ok) throw new ApiError(res.status, friendlyText(res.status, data.error), data.error);
  return data as T;
}
