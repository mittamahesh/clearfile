# Clearfile build plan

This plan turns the workflow plan and the Indigo UI prototype into a sequence of merges. It is a recommendation and an inference from earlier research, not a tested schedule. It has no dates, because the competition deadline and team size are not yet known. Phases are ordered by dependency and can be stretched or squeezed to fit.

## 1. What the scoring asks for

| Score                         | Weight | What it means for the plan                                                                                          |
| ----------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------- |
| Factory speed                 | 20%    | Small pull requests, fast checks, auto-merge, and a merges-per-hour number we watch.                                |
| Test coverage                 | 20%    | A coverage gate on day one, so coverage never has to be caught up later.                                            |
| Product quality, taste and UX | 60%    | Time is reserved for polish, a usability walk-through and accessibility checks. We do not spend it all on features. |

## 2. Decisions to fix before anyone builds

1. One language, TypeScript, in a single monorepo.
2. One pilot state model. Pick one before building the requirements engine, because forms and who closes differ by state.
3. Synthetic documents only. No real customer files, for privacy and because the work will be open-sourced.
4. Patterns from the reference repo only, not its code, prompts or data, unless reuse is confirmed.
5. Contracts first. The shared data shapes (Zod schemas for file, requirement, document field, approval, audit event) are written and merged before the lanes split.
6. Every external effect is a draft until a person approves it. Nothing sends, and nothing moves money, without that.

## 3. Repo layout

```
clearfile/
  apps/web        Next.js: screens and API routes
  apps/worker     background jobs
  packages/core   file model, eight-stage state machine, audit log, roles
  packages/rules  settlement math, three-day clock, prorations, tolerance buckets,
                  routing-number check digit (pure functions, no I/O)
  packages/ai     one model-call factory, schemas, three-read voting, cost budgets
  packages/docs   document pipeline: identify, extract with quote and page, review rules
  packages/mail   inbound parsing, matching to files, draft writer
  packages/ui     Lavender tokens and components
  packages/fixtures  synthetic documents, the messy demo file, frozen test set
  e2e/            Playwright tests
  docs/           short decision records
```

`packages/rules` has no dependencies on anything else, so it can be built and tested from the first hour.

## 4. The factory (build this first)

**Merge flow**

- Trunk-based. Pull requests stay under about 200 changed lines.
- Required checks: lint, type check, unit tests, coverage gate, and a smoke end-to-end test. Target under 5 minutes in total.
- Auto-merge when checks are green and the reviewer agent has passed it.
- Unfinished work ships behind a flag so main always works.
- Database changes are backward compatible, so any merge can be deployed.

**Gates**

- `packages/rules`: 100% line and branch coverage.
- Everything else: 80% overall at the start, with a ratchet that only allows the number to go up.
- Accessibility check (axe) inside the Playwright run on every screen.

**Numbers to watch**

- Merges per hour, from a small script on the GitHub API, shown in the README.
- CI time, coverage trend, and the count of flaky tests (the target is zero).

**Roles for the AI builders**

- A lead plans the backlog and owns the contracts.
- Builders each own one lane (section 5).
- A reviewer agent checks every pull request against the rules in section 2.
- A test writer adds tests alongside each feature.
- No two builders edit the same package at once.

## 5. Work packages

| #   | Package                                                                                  | Depends on | Done when                                                                                           |
| --- | ---------------------------------------------------------------------------------------- | ---------- | --------------------------------------------------------------------------------------------------- |
| 0   | Factory: monorepo, CI, coverage gate, merges-per-hour script, preview deploys, seed data | none       | A trivial change merges automatically in under 5 minutes.                                           |
| 1   | Core: file model, state machine, append-only audit log, roles and tenant isolation       | 0          | A file can move through all eight stages in tests, and every change is in the audit log.            |
| 2   | Design system and shell: Lavender tokens, sidebar, mobile tab bar, Today queue           | 0          | The Today screen matches the prototype on fake data.                                                |
| 3   | Requirements engine and queue                                                            | 1          | A new file builds its checklist, and exceptions land in the queue.                                  |
| 4   | Inbox and matching                                                                       | 1          | Fixture emails attach to the right file, and the inbox agent cannot send.                           |
| 5   | Document pipeline and review screen                                                      | 1, 4       | A payoff letter is read three times, quotes and pages are shown, and disagreement goes to a person. |
| 6   | Chasing engine                                                                           | 3, 4       | Follow-ups are drafted on a timer and only sent after approval.                                     |
| 7   | Settlement engine                                                                        | 0          | Fee limits, three-day clock and prorations pass property-based tests. Start in hour one.            |
| 8   | Money gate                                                                               | 1, 7       | Release is impossible unless every check passes.                                                    |
| 9   | Client status page                                                                       | 1          | A signed, read-only link shows plain-language progress.                                             |
| 10  | Messy demo file, end-to-end test and polish                                              | all        | The full story below runs end to end from a script.                                                 |

## 6. Phases

**Phase 0: foundations.** Work package 0, the contracts from package 1, and the start of package 7 (pure functions, no dependencies).

**Phase 1: three lanes in parallel.** Packages 2, 3 and 4, with package 7 continuing.

**Phase 2: the AI and money work.** Packages 5, 6 and 8. This is the riskiest phase, so it gets the most review.

**Phase 3: finish.** Packages 9 and 10, then hardening: accessibility, empty and error states, a usability walk-through, and the demo script.

If time runs short, cut in this order: the real email adapter (use the fixture inbox), the mobile polish, and the trust account screen. Do not cut the money gate, the document review screen, the settlement reconciliation or the queue.

## 7. Test strategy

| Layer                   | What it checks                                                                                                                                                                       |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Unit and property tests | Money math, clock, prorations, routing-number check digit. Use fast-check.                                                                                                           |
| Contract tests          | Every AI answer must match its schema, or the field is treated as unknown.                                                                                                           |
| Money-gate invariants   | Release is impossible without all checks. One approver can never release. Changed instructions always hold. A missing digit is never guessed.                                        |
| AI evaluation           | About 30 synthetic documents with known answers (contract, payoff, HOA, Closing Disclosure). Measure field accuracy. The number of wrong values accepted automatically must be zero. |
| End-to-end              | The messy demo file, driven by Playwright, including a mobile viewport.                                                                                                              |

For cost, unit tests use recorded model responses. The full AI evaluation runs nightly and before demos, with a small cached smoke version on each pull request.

## 8. The demo story (also the main end-to-end test)

1. A contract for 310 Birch Ln arrives and is read. One field is ambiguous, so you choose.
2. The checklist builds itself and the first requests are drafted. You approve them.
3. The payoff letter for 123 Maple St arrives. It is $1,900.18 above the estimate and expires a day before closing. The review screen shows the quotes.
4. The HOA is silent for five days. A follow-up is drafted for approval.
5. A wire change arrives by email. It is held, and the money gate stays locked.
6. On 48 Oak Ave, recording fees are $6.00 over the 10% limit. A credit is added and the clock does not restart.
7. You verify the wire by phone, a second person approves, and the file clears.

## 9. Risks

| Risk                                                          | Response                                                                                                  |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| AI reads look right but are wrong.                            | Verbatim quote and page for every field, three reads, zero-wrong-accepted rule, fail closed to a person.  |
| Money-gate bug.                                               | Invariant and property tests, a second approver, and review by a person for every change in that package. |
| Slow CI hurts merge rate.                                     | Keep checks under 5 minutes, and cache model responses.                                                   |
| Scope growth.                                                 | Use the cut line in section 6.                                                                            |
| Thresholds borrowed from the repo do not fit title documents. | Tune them on the synthetic set and record the result.                                                     |
| Real-world fit is unknown.                                    | Get at least one short walk-through with a working title professional before the final polish.            |

## 10. Open questions

- When is the deadline, and how many builder agents and subscriptions are available?
- Which pilot state model do we use?
- Which open-source licence do we use?
- May we reuse any code, prompts or data from the reference repo, or only its patterns?
- Where will the demo run, and who needs access?
