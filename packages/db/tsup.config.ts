import { defineConfig } from "tsup";

// Self-contained scripts for the Docker image: dist/migrate.js and dist/seed.js (drizzle + postgres bundled in).
export default defineConfig({
  entry: ["src/migrate.ts", "src/seed.ts"],
  format: ["esm"],
  target: "node22",
  clean: true,
  noExternal: [/.*/],
  banner: { js: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);" },
});
