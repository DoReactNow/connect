/**
 * Server-side requests to addresses that customers type in (outgoing webhooks, lead-site sync, link previews).
 * Only public internet addresses: never our own server, the Docker network (Postgres, Redis, Zulip …) or cloud
 * metadata. Node only (node:dns, node:http).
 */
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP } from "node:net";

const blocked = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], // "this network"
  ["10.0.0.0", 8],
  ["100.64.0.0", 10], // carrier-grade NAT
  ["127.0.0.0", 8],
  ["169.254.0.0", 16], // link-local + cloud metadata
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3], // multicast + reserved + broadcast
] as const)
  blocked.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [
  ["::", 128],
  ["::1", 128],
  ["::", 96], // IPv4-compatible (deprecated)
  ["64:ff9b::", 96], // NAT64 can point at private IPv4
  ["64:ff9b:1::", 48],
  ["100::", 64],
  ["2001:db8::", 32],
  ["fc00::", 7], // unique local
  ["fe80::", 10], // link-local
  ["fec0::", 10],
  ["ff00::", 8], // multicast
] as const)
  blocked.addSubnet(net, bits, "ipv6");

/** True for loopback / private / link-local / reserved addresses (IPv4, IPv6 and IPv4-mapped IPv6). */
export function isPrivateIp(ip: string): boolean {
  const v = ip.replace(/^\[|\]$/g, "").replace(/%.*$/, "").toLowerCase();
  const kind = isIP(v);
  if (kind === 4) return blocked.check(v, "ipv4");
  if (kind !== 6) return true; // not an address at all: refuse
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v)?.[1];
  if (mapped) return blocked.check(mapped, "ipv4");
  if (/^::ffff:[0-9a-f]{1,4}:[0-9a-f]{1,4}$/.test(v)) {
    const [hi, lo] = v.slice(7).split(":").map((h) => parseInt(h, 16)) as [number, number];
    return blocked.check(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`, "ipv4");
  }
  return blocked.check(v, "ipv6");
}

/** Throws unless `url` is http(s), has no user:password, and its host resolves only to public addresses. */
export async function assertPublicUrl(url: URL, opts: { ports?: string[] } = {}) {
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("only http(s) addresses");
  if (opts.ports && url.port && !opts.ports.includes(url.port)) throw new Error("port not allowed");
  if (url.username || url.password) throw new Error("no user:password in the address");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!host.includes(".") && !isIP(host)) throw new Error("not a public host"); // docker service names
  if (/^(localhost|.*\.localhost|.*\.local|.*\.internal)$/i.test(host)) throw new Error("not a public host");
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
  if (!addrs.length) throw new Error(`couldn't find ${host}`);
  if (addrs.some((a) => isPrivateIp(a.address))) throw new Error(`${host} is a private address`);
}

/**
 * DNS lookup for http(s).request that refuses private addresses. Checked again at connect time, so a host that
 * resolved to a public address a moment ago can't switch to 127.0.0.1 (DNS rebinding).
 */
function guardedLookup(hostname: string, options: { all?: boolean; family?: number }, cb: (err: Error | null, address?: string | LookupAddress[], family?: number) => void) {
  dnsLookup(hostname, { family: options.family ?? 0, all: true }, (err, addrs) => {
    if (err) return cb(err);
    if (!addrs.length) return cb(new Error(`couldn't find ${hostname}`));
    if (addrs.some((a) => isPrivateIp(a.address))) return cb(new Error(`${hostname} is a private address`));
    if (options.all) cb(null, addrs);
    else cb(null, addrs[0]!.address, addrs[0]!.family);
  });
}

export interface PublicResponse {
  ok: boolean;
  status: number;
  text(): Promise<string>;
}

/**
 * POST/GET to a public address. Redirects are NOT followed (a 3xx is returned as-is, ok = false), so a public
 * address can't bounce the request into our network. `allowPrivate` only for local testing (not production).
 */
export async function publicRequest(
  raw: string,
  init: { method?: string; headers?: Record<string, string>; body?: string; timeoutMs?: number; allowPrivate?: boolean; maxResponseBytes?: number },
): Promise<PublicResponse> {
  const url = new URL(raw);
  if (!init.allowPrivate) await assertPublicUrl(url);
  const lib = url.protocol === "https:" ? https : http;
  const max = init.maxResponseBytes ?? 64 * 1024;
  return new Promise<PublicResponse>((resolve, reject) => {
    const req = lib.request(
      url,
      {
        method: init.method ?? "POST",
        headers: { ...(init.body !== undefined ? { "content-length": String(Buffer.byteLength(init.body)) } : {}), ...init.headers },
        timeout: init.timeoutMs ?? 10_000,
        signal: AbortSignal.timeout(init.timeoutMs ?? 10_000), // whole request, not just idle time
        ...(init.allowPrivate ? {} : { lookup: guardedLookup as never }),
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (c: Buffer) => {
          if (size < max) chunks.push(c);
          size += c.length;
        });
        res.on("error", () => {});
        const body = new Promise<string>((done) => {
          res.on("end", () => done(Buffer.concat(chunks).toString("utf8").slice(0, max)));
          res.on("close", () => done(Buffer.concat(chunks).toString("utf8").slice(0, max)));
        });
        resolve({ ok: status >= 200 && status < 300, status, text: () => body });
      },
    );
    req.on("timeout", () => req.destroy(new Error("timed out")));
    req.on("error", reject);
    if (init.body !== undefined) req.write(init.body);
    req.end();
  });
}
