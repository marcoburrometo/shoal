import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@aq/domain", "@aq/scene", "@aq/simulation-core", "@aq/protocol"],
  output: "standalone",
};

export default config;
