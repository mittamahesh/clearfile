import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: [
    "@clearfile/ui",
    "@clearfile/workflows",
    "@clearfile/core",
    "@clearfile/rules",
    "@clearfile/ai",
    "@clearfile/docs",
    "@clearfile/fixtures",
  ],
  // pdfjs-dist is loaded by Node itself (not bundled), as its own docs advise for servers. It also
  // finds its own worker file that way. See docs/decisions/0008-uploaded-documents.md.
  serverExternalPackages: ["pdfjs-dist"],
  reactStrictMode: true,
  poweredByHeader: false,
  // Keep generated agent notes out of the repository. The root AGENTS.md is the only one.
  agentRules: false,
  // A PDF travels inside the form post. The limit is a little over the 25 MB the upload accepts, so
  // a file just over it gets our plain message instead of a bare "too large" error.
  experimental: { agentUpgrade: false, serverActions: { bodySizeLimit: "30mb" } },
};

export default config;
