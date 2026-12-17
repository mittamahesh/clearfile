# 0001: Stack

Status: accepted

- TypeScript across the whole app, in one pnpm and Turborepo monorepo, so builders (human or AI) work in one language and merge quickly.
- Vitest for tests with a coverage gate. 100% for `packages/rules`, 80% overall to start, and the overall number only goes up.
- Biome for linting and formatting.
- Next.js, PostgreSQL, a job queue, and the Claude API come in as the work packages that need them are built.
- Apache License 2.0, because the work will be open-sourced.
