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
};

export default config;
