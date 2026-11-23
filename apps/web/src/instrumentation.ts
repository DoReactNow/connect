/** Error logging: one JSON line per server error, visible with `docker logs connect-app-web`. */
export async function onRequestError(err: unknown, request: { path: string; method: string }) {
  const e = err instanceof Error ? { name: err.name, message: err.message, stack: err.stack } : err;
  console.error(JSON.stringify({ level: "error", service: "web", message: "request failed", path: request.path, method: request.method, error: e, time: new Date().toISOString() }));
}
