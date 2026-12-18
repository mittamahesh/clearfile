# Clearfile: rules for every builder

Clearfile is an AI-native title production system. The AI reads and drafts. Plain code does the math and decides. A licensed person approves every external send, every legal field and every release of money.

Read `docs/product/build-plan.md` for the plan, work packages and demo story.

## Ground rules

1. **TypeScript only**, in this one monorepo (pnpm and Turborepo).
2. **Contracts first.** Shared data shapes live in `packages/core` and are merged before the work that uses them.
3. **Unknown is never zero.** A value the AI cannot read or cannot prove is "unknown" and goes to a person. Never guess a missing digit, amount or date.
4. **Every AI-read value carries a verbatim quote and a page.** If the quote is not on the cited page, the value is not trusted.
5. **Every outside effect is a draft until a person approves it.** Nothing sends and nothing moves money on its own.
6. **Synthetic data only.** No real customer documents, names, account numbers or emails, anywhere, including tests and fixtures.
7. **Patterns, not code, from other projects.** Do not copy code, prompts or data from any other repository unless the owner has confirmed it can be reused.
8. **Never switch off, skip or loosen a test, a coverage threshold or a lint rule to get a change through.**
9. **Two separate AI paths.** The app's own AI calls use `MODELGATE_API_KEY`, or `GEMINI_API_KEY` when `AI_PROVIDER=gemini` (set in the app's server environment only). Builders never read, print or commit those keys, and tests use recorded AI responses, not live calls. Builders run on the owner's Claude account.

## Layout and dependency direction

```
apps/web        UI and API routes        apps/worker   background jobs
packages/rules  pure money and date math (no dependencies)
packages/core   file model, stages, approvals, audit
packages/db  ai  docs  mail  ui  fixtures
e2e/            end-to-end tests         docs/         plans and decisions
```

- `rules` and `ui` depend on nothing else in the repo. `core` may use `rules`. `ai`, `docs` and `mail` may use `core`.
- Apps use packages. Packages never import from apps.
- Other code imports a package only through its `src/index.ts`.

## Money code

`packages/rules`, `packages/core/src/money-gate` and `apps/web/src/features/money-gate` are money code.

- 100% line and branch coverage in `packages/rules` and `packages/core/src/money-gate` (enforced).
- A person reviews every change to money code (see `.github/CODEOWNERS`).
- Money math uses a decimal library or whole cents, never floating point.
- A changed set of payment instructions always holds the payment until it is verified by phone.

## How to work

- Small pull requests, about 200 changed lines or less. One idea each.
- Tests go beside the code as `*.test.ts`. Write them with the change.
- Unfinished features ship behind a flag so `main` always works.
- Database changes are backward compatible.
- Files stay under about 300 lines. Names are kebab-case.

## Commands

```bash
pnpm install
pnpm lint            # Biome
pnpm typecheck       # TypeScript in every package
pnpm test:coverage   # tests plus the coverage gate
pnpm merges-per-hour # the number we watch
```

All three checks must pass before a change merges.
