import { defineConfig } from "vitest/config";

// Only for `pnpm eval:live`. Calls a real model with the key in your environment.
export default defineConfig({
  test: { include: ["packages/ai/live-eval/**/*.live.ts"], fileParallelism: false },
});
