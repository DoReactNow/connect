import { API_URL } from "./config";
import { authClient } from "./auth-client";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

type Listener = (state: "ok" | "blocked" | "signed-out") => void;
const listeners = new Set<Listener>();
/** Screens can react when the server says "not on this network" (IP rules) or the session ended. */
export const onAccessChange = (l: Listener) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

/** Call the Connect API with the signed-in session. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const cookie = await authClient.getCookie();
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    credentials: "omit",
    headers: { Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}), ...(init.headers as Record<string, string> | undefined) },
  });
  if (res.status === 401) listeners.forEach((l) => l("signed-out"));
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (res.status === 403 && /network/i.test(data.error ?? "")) listeners.forEach((l) => l("blocked"));
  if (res.ok) listeners.forEach((l) => l("ok"));
  if (!res.ok) throw new ApiError(res.status, data.error ?? `Request failed (${res.status})`);
  return data as T;
}
