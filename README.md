# Clearfile

An AI-native title production system. The file runs itself: AI reads documents and drafts messages, plain code does the math and owns the outcomes, and licensed people approve every external send, legal field and release of funds.

Everything in the demo is synthetic. No real customer data is used anywhere.

## Try it

Needs Node 24 or newer and pnpm.

```bash
pnpm install
pnpm --filter @clearfile/web build
pnpm --filter @clearfile/web start
```

Open http://localhost:3000. The demo runs on recorded AI answers, so it needs no API key. Use **Act as** at the bottom of the sidebar to switch between Processor, Closer and Manager, and **Settings > Start the demo over** to reset it.

### A five-minute tour

1. **Today** shows what needs a person, ranked.
2. **123 Maple St**: open the payoff letter review. Each value shows the verbatim quote and page it came from. The $1,900.18 gap against the estimate is flagged for a person.
3. **Inbox**: a phishing email and a wire-change email are held. The inbox agent can only classify and draft; it can never send.
4. **48 Oak Ave settlement**: recording fees are $6.00 over the 10% limit. Add the credit to clear the blocker.
5. **Money gate**: the changed First Bank wire (account ending 4417, not the verified 9082) is held. Record the call-back, re-verify, request the release, then approve with a second person. The requester can never approve their own release.
6. **Client view**: a signed, read-only status link for the buyer.

## How it works

| Piece                | What it does                                                                                                                                                                                                                      |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/rules`     | Pure money and date rules in whole cents: three-day Closing Disclosure clock, fee tolerance buckets, prorations, payoff per diem, trust three-way reconciliation, routing-number check digit. 100% test coverage.                 |
| `packages/core`      | File model, eight guarded stages, tamper-evident audit log, roles with tenant isolation, requirements engine, dual approvals, and the money gate (seven checks; release only when all pass).                                      |
| `packages/ai`        | Three-read document pipeline (a value is accepted only if all reads agree and the quote is on the cited page), inbox classifier that cannot send, draft writer. An evaluation set fails the build if any wrong value is accepted. |
| `packages/workflows` | Wires the pieces together and holds the end-to-end demo story test.                                                                                                                                                               |
| `packages/fixtures`  | Synthetic files, documents and emails.                                                                                                                                                                                            |
| `packages/ui`        | Indigo design system, with text contrast checked in tests.                                                                                                                                                                        |
| `apps/web`           | The Next.js app.                                                                                                                                                                                                                  |

Principles: unknown is never zero; every AI-read value carries its quote and page; every outside effect is a draft until a person approves it; nothing here moves money. See `AGENTS.md` and `docs/decisions/`.

## Live AI (optional)

By default the demo replays recorded answers. To call a model, set these in the server environment, never in the repo:

```bash
AI_MODE=live
MODELGATE_API_KEY=...                  # your ModelGate gateway key
AI_BASE_URL=https://your-gateway.example   # the gateway address (a placeholder: use your own)
AI_MODEL=claude-sonnet-5.5             # model names on the gateway use DOTS
AI_MODEL_HARD=claude-fable-5.1
# or, to call Google's Gemini directly instead of the gateway:
AI_PROVIDER=gemini
GEMINI_API_KEY=...                     # your Gemini key
CLEARFILE_LINK_SECRET=...              # signs client status links; a random one is used if unset
```

The built-in model names, `claude-sonnet-5-5` and `claude-fable-5-2` (dashes), are the names on the direct Anthropic API, which is what is called when `AI_BASE_URL` is empty. On the ModelGate gateway the same models are `claude-sonnet-5.5` and `claude-fable-5.1` (dots), so set `AI_MODEL` and `AI_MODEL_HARD` when you use it.

In live mode a person can upload a PDF on a file. The text of the PDF goes to the outside AI service, and for a scanned page (a page with no text) a picture of the page goes too. Use synthetic documents only until the plan terms in `docs/decisions/0006-gemini-transport.md` are checked.

See `.env.example`, `docs/decisions/0004-ai-gateway.md`, `docs/decisions/0006-gemini-transport.md` and `docs/decisions/0009-scans-in-the-web-upload.md`.

## Run in a container

The web app also builds into one Docker image, for any host that runs images (Fly.io, Railway, Render, a VM). Try it on your own machine:

```bash
docker build -t clearfile-web:local .
docker run --rm -p 3000:3000 -e AUTH_MODE=off clearfile-web:local
```

Run **exactly one** copy: the store is in memory (ADR 0003), so a restart or deploy resets the demo data and uploaded documents, and a second copy would hold different data. `AUTH_MODE=off` is only for trying it locally. `GET /api/health` is the health check. The step-by-step guide, every environment variable, the checklist before sharing a URL and what is not production ready are in [`docs/deploy.md`](docs/deploy.md). Host settings are in [`deploy/`](deploy/README.md); the decision is `docs/decisions/0010-one-container.md`.

## Run the checks

```bash
pnpm lint
pnpm typecheck
pnpm test:coverage          # unit and property tests plus the coverage gate
pnpm test:e2e               # browser tests with accessibility checks (build the web app first)
```

The coverage gate is 80% overall, and 100% for the money rules, the money gate and the money-gate screens. `pnpm merges-per-hour 24` prints the merge rate.

## Before real use

The money rules and the money gate encode title-closing practice (TRID timing and tolerance, trust reconciliation, wire verification). Have someone who closes files review them before this is used for real work. State practice models in the demo are illustrative.

## License

Apache License 2.0. See `LICENSE`.
