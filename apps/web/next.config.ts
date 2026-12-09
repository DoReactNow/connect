import path from "node:path";
import type { NextConfig } from "next";

// Local dev: read the repo-root .env (production gets its env from Docker).
try {
  process.loadEnvFile(path.resolve(import.meta.dirname, "../../.env"));
} catch {}

const config: NextConfig = {
  output: "standalone", // small Docker image, same as Junkyard Gold
  outputFileTracingRoot: path.resolve(import.meta.dirname, "../.."),
  transpilePackages: ["@connect/shared", "@connect/db"],
  poweredByHeader: false,
  // Security headers on every page and API (QA 2026-12-10). Only Connect itself may frame Connect (the PDF preview).
  async headers() {
    const common = [
      { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      // Microphone: voice messages. Camera: photo capture from the browser.
      { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(), usb=(), serial=(), bluetooth=()" },
    ];
    return [
      { source: "/:path*", headers: common },
      // The file route sets its own, stricter policy (sandbox) — don't send a second one there
      { source: "/((?!api/chat/files/).*)", headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'" }] },
    ];
  },
};

export default config;
