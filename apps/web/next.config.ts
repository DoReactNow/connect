import type { NextConfig } from "next";

const config: NextConfig = {
  output: "standalone", // small Docker image, same as Junkyard Gold
  transpilePackages: ["@connect/shared"],
};

export default config;
