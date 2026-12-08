import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// Every screen must be declared inside a Stack.Protected group in app/_layout.tsx. A screen that isn't listed stays
// reachable when signed out, and a signed-out (or freshly installed) app can land on it instead of sign-in (QA 2026-12-09).
const appDir = new URL("../src/app/", import.meta.url).pathname;
const layout = readFileSync(join(appDir, "_layout.tsx"), "utf8");
const declared = new Set([...layout.matchAll(/<Stack\.Screen\s+name="([^"]+)"/g)].map((m) => m[1]));

/** Top-level route names expo-router creates from the app folder. */
function routeNames() {
  const out = [];
  for (const entry of readdirSync(appDir)) {
    if (entry.startsWith("_") || entry.startsWith("+")) continue;
    const full = join(appDir, entry);
    if (statSync(full).isDirectory()) {
      if (entry.startsWith("(")) out.push(entry); // group, e.g. (tabs)
      else for (const f of readdirSync(full)) if (/\.tsx$/.test(f) && !f.startsWith("_")) out.push(`${entry}/${f.replace(/\.tsx$/, "")}`);
    } else if (/\.tsx$/.test(entry)) out.push(entry.replace(/\.tsx$/, ""));
  }
  return out;
}

describe("route guards", () => {
  it("declares every screen in _layout.tsx so signed-out people always reach sign-in", () => {
    const missing = routeNames().filter((r) => !declared.has(r));
    assert.deepEqual(missing, [], `Add these to a Stack.Protected group in app/_layout.tsx: ${missing.join(", ")}`);
  });
});
