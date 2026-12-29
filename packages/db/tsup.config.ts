import { defineConfig } from "tsup";

// Self-contained scripts for the Docker image: dist/migrate.js, dist/seed.js and dist/review-account.js (drizzle + postgres bundled in).
export default defineConfig({
  entry: ["src/migrate.ts", "src/seed.ts", "src/review-account.ts", "src/check-texts.ts"],
  format: ["esm"],
  target: "node22",
  clean: true,
  noExternal: [/.*/],
  banner: { js: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);" },
});
