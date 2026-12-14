import { requireOptionalNativeModule } from "expo";
import { createTransport, type WireRequest, type WireResponse } from "./transport";

/** A file to send as a form ("file" + `fields`), from this phone (file://…). */
export type WireFile = { uri: string; name: string; type: string; fields: Record<string, string> };
type Req = WireRequest & { file?: WireFile };
/** modules/connect-net: iPhone builds from 1.1.0 (9). Others use the two connections JavaScript can reach. */
type ConnectNet = {
  request: (line: number, id: string, url: string, method: string, headers: Record<string, string>, body: string | null, file: WireFile | null) => Promise<WireResponse>;
  cancel: (id: string) => void;
};
const native = requireOptionalNativeModule<ConnectNet>("ConnectNet");
export const canSendFiles = !!native;

const viaFetch = async (req: Req, signal: AbortSignal): Promise<WireResponse> => {
  const res = await fetch(req.url, { method: req.method, headers: req.headers, body: req.body, signal, credentials: "omit" });
  const headers: Record<string, string> = {};
  res.headers.forEach((v, k) => (headers[k.toLowerCase()] = v));
  return { status: res.status, text: await res.text(), headers };
};
/** The phone runs XMLHttpRequest over a separate connection from fetch. */
const viaXhr = (req: Req, signal: AbortSignal) =>
  new Promise<WireResponse>((ok, no) => {
    const x = new XMLHttpRequest();
    x.open(req.method, req.url);
    x.withCredentials = false;
    for (const [k, v] of Object.entries(req.headers)) x.setRequestHeader(k, v);
    x.onload = () => {
      const headers: Record<string, string> = {};
      for (const l of (x.getAllResponseHeaders() ?? "").split(/\r?\n/)) {
        const i = l.indexOf(":");
        if (i > 0) headers[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim();
      }
      ok({ status: x.status, text: x.responseText, headers });
    };
    x.onerror = () => no(new Error("network error"));
    x.onabort = () => no(new Error("aborted"));
    signal.addEventListener("abort", () => x.abort());
    x.send(req.body ?? null);
  });

let n = 0;
const viaNative = (net: ConnectNet, line: number, req: Req, signal: AbortSignal) => {
  const id = `r${++n}`;
  signal.addEventListener("abort", () => net.cancel(id)); // after a finished answer this does nothing
  return net.request(line, id, req.url, req.method, req.headers, req.body ?? null, req.file ?? null);
};

const silentListeners = new Set<() => void>();
/** A request found the connection silent: the live connection checks itself straight away (lib/realtime.tsx). */
export const onSilentConnection = (l: () => void) => {
  silentListeners.add(l);
  return () => {
    silentListeners.delete(l);
  };
};

export const transport = createTransport<Req>(
  (line, req, signal) => (native ? viaNative(native, line, req, signal) : line % 2 ? viaXhr(req, signal) : viaFetch(req, signal)),
  () => silentListeners.forEach((l) => l()),
);
