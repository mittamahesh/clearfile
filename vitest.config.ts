import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["packages/**/*.test.ts", "apps/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["packages/*/src/**/*.ts", "apps/*/src/**/*.ts"],
      exclude: ["**/*.test.ts"],
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 80,
        statements: 80,
        "packages/rules/src/**": { lines: 100, functions: 100, branches: 100, statements: 100 },
        "apps/web/src/features/money-gate/**": {
          lines: 100,
          functions: 100,
          branches: 100,
          statements: 100,
        },
        // Sign-in, sessions, throttling and the daily AI limit are security code.
        "apps/web/src/lib/auth/**": { lines: 100, functions: 100, branches: 100, statements: 100 },
        "packages/docs/src/**": { lines: 100, functions: 100, branches: 100, statements: 100 },
        "packages/core/src/money-gate/**": {
          lines: 100,
          functions: 100,
          branches: 100,
          statements: 100,
        },
      },
    },
  },
});
