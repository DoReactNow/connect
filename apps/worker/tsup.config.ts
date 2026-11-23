import { defineConfig } from "tsup";

// Bundle @connect/shared into the output so the Docker image only needs dist/ + node_modules.
export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  target: "node22",
  clean: true,
  noExternal: ["@connect/shared"],
});
