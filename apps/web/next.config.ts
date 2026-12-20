import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

const config: NextConfig = {
  // One self-contained server folder for the container image (docs/decisions/0010). The trace root is
  // the repo root so files from the workspace packages and the root node_modules are followed too.
  // Vercel builds and packs the app its own way, so the standalone folder is only for the container.
  ...(process.env.VERCEL ? {} : { output: "standalone" as const }),
  outputFileTracingRoot: repoRoot,
  // The trace follows imports, but pdfjs-dist finds its worker file by name at run time and its own
  // package.json (needed to resolve "pdfjs-dist/legacy/build/pdf.mjs") is never imported, so neither
  // would be copied. The native canvas binary for the machine that builds the image (linux x64 or
  // arm64, glibc) is followed from @napi-rs/canvas itself.
  outputFileTracingIncludes: {
    "/**": [
      "./node_modules/pdfjs-dist/package.json",
      "./node_modules/pdfjs-dist/legacy/build/pdf.mjs",
      "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs",
    ],
  },
  transpilePackages: [
    "@clearfile/ui",
    "@clearfile/workflows",
    "@clearfile/core",
    "@clearfile/db",
    "@clearfile/rules",
    "@clearfile/ai",
    "@clearfile/docs",
    "@clearfile/fixtures",
    "@clearfile/mail",
  ],
  // pdfjs-dist is loaded by Node itself (not bundled), as its own docs advise for servers. It also
  // finds its own worker file that way. @napi-rs/canvas is a native module (page pictures for scans)
  // and cannot be bundled at all. See docs/decisions/0008-uploaded-documents.md. pg (the live
  // workspace's database driver) is loaded by Node itself too, as Next advises for server drivers.
  serverExternalPackages: ["pdfjs-dist", "@napi-rs/canvas", "pg"],
  reactStrictMode: true,
  poweredByHeader: false,
  // Keep generated agent notes out of the repository. The root AGENTS.md is the only one.
  agentRules: false,
  // A PDF travels inside the form post. The limit is a little over the 25 MB the upload accepts, so
  // a file just over it gets our plain message instead of a bare "too large" error. New file takes
  // less (apps/web/src/lib/intake-limits.ts, 4 MB, for Vercel's body limit) and a test keeps this
  // number above it.
  experimental: { agentUpgrade: false, serverActions: { bodySizeLimit: "30mb" } },
};

export default config;
