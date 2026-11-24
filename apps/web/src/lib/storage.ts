import "server-only";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * File storage (decision D07): files live on the VPS volume at FILES_DIR for now.
 * Everything goes through put/get/remove so a cloud bucket (e.g. Cloudflare R2) can replace this later.
 */
// Runtime path only — tell the bundler not to trace it (it would pull the whole project into the image).
const root = () => path.resolve(/*turbopackIgnore: true*/ process.env.FILES_DIR ?? path.join(/*turbopackIgnore: true*/ process.cwd(), ".data/files"));

function safePath(key: string) {
  if (!/^[a-z0-9_/-]+\.[a-z0-9]+$/i.test(key) || key.includes("..")) throw new Error("bad storage key");
  return path.join(/*turbopackIgnore: true*/ root(), key);
}

export async function putFile(key: string, data: Uint8Array) {
  const p = safePath(key);
  await mkdir(path.dirname(p), { recursive: true });
  await writeFile(p, data, { flag: "wx" });
}

export async function getFile(key: string) {
  const p = safePath(key);
  const [data, info] = await Promise.all([readFile(p), stat(p)]);
  return { data, size: info.size };
}

export async function removeFile(key: string) {
  await rm(safePath(key), { force: true });
}
