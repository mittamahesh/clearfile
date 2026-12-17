import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@clearfile/ui"],
  reactStrictMode: true,
  poweredByHeader: false,
  // Keep generated agent notes out of the repository. The root AGENTS.md is the only one.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default config;
