# 0019: The closing brief, worked out by plain code

Status: accepted

- **Problem:** a file page was a long list of cards with no single answer to "can this close, what is
  wrong, what do I do next?".
- **What it is.** A "Closing brief" at the top of the file page: one headline, a "Do next" panel (at most
  three steps) and a readiness list. `apps/web/src/lib/brief` works it out from what is already on the
  file. It makes no AI call, sends nothing and moves no money. `gather.ts` reads the workspace into one
  plain input; `compute.ts` and the `gates-*.ts` files are pure functions of that input.
- **The headline.** "Ready to close" only when every row is clear. "Waiting on others" when nothing
  needs a person and something is awaited. Otherwise "Not ready: N things to fix", red when a payment is
  held. "Closed" for a closed file. The same headline is on the file page, in the Files list (with the
  most urgent reason) and in Today's next closings and counts. `FileCard.brief` carries it; the older
  `FileCard.status` stays for the client page and search.
- **Rows** (payoff, payment instructions and release, HOA, title commitment, liens/taxes/city or
  county, contract, Closing Disclosure clock, rest of the checklist). Each is Clear, Needs you, Waiting
  on others or Not seen yet, with one plain sentence, the quote and page it came from, and one button to
  the exact place. A value that was not read, or not accepted, is "Not seen yet" or "Needs you", never
  zero and never clear.
- **The money gate is read, not changed.** The payment row says what `evaluateFileRelease` says (the
  Closing Disclosure clock has its own row). A changed wire is shown as held, and the payoff row is held
  with it. Nothing in `packages/rules`, `packages/core/src/money-gate` or `features/money-gate` changed.
- **Drafts.** A drafted follow-up is shown inline in "Do next" with the same approve button as the
  Follow-ups card. Sending stays gated as before.
- **Limits.** The reader does not read signatures, so "Contract signed" means a dated contract is on
  file. Schedule B items are counted from the commitment's own text and cannot yet be marked cleared, so
  a commitment with items stays "Needs you". No loan (a cash purchase) is not yet a thing a person can
  record, so a file with no payoff lender is "Not seen yet" on the payoff row. Nothing records when the
  borrower received the Closing Disclosure outside the seed, so that row stays "Not seen yet" in a live
  office.
