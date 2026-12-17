# Clearfile

An AI-native title production system. The file runs itself: AI reads documents and drafts messages, plain code does the math and owns the outcomes, and licensed people approve every external send, legal field and release of funds.

**Status:** early. The repo has the project skeleton, the checks that gate every change, and the first tested rules.

## What is here

- `docs/product/build-plan.md`: the build plan and the demo story.
- `AGENTS.md`: the rules every builder, human or AI, follows.
- `packages/rules`: pure money and date rules (routing-number check so far).
- `packages/core`: the eight file stages.
- `packages/ui`: Indigo design tokens, tested for text contrast.

## Run the checks

Needs Node 24 or newer and pnpm.

```bash
pnpm install
pnpm lint
pnpm typecheck
pnpm test:coverage
```

## Merges per hour

```bash
pnpm merges-per-hour 24
```

## License

Apache License 2.0. See `LICENSE`.
