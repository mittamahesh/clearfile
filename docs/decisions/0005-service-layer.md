# 0005: Service layer and the demo runtime

Status: accepted

`packages/workflows` wires `rules`, `core`, `ai` and `fixtures` into the steps a title company does. It holds no screens and no network code. Every function takes its clock and ids through `Deps` and its model through a `ModelTransport`, so the whole product runs deterministically in a test.

- **One context.** `WorkflowContext` is core's `Context` plus a `tenantId` and a `ledger`. The ledger keeps what core has no place for yet: what was read (with every candidate), inbox results, review flags, who each queue item is assigned to, payment-instruction state, chase history, per-file order facts and the trust balances. Core's store stays the source of truth for files, documents, requirements, drafts, approvals and the audit chain.
- **Nothing sends, nothing pays.** The inbox path only classifies and attaches. Chasing only drafts. A draft becomes "sent" through `approveAndMarkSent` (request, second approver, link, mark sent), and then goes to a `Sender`; the demo `Sender` is an outbox that keeps a copy. The money gate says whether a person may be asked to release, and nothing in this package moves funds.
- **Unknown is never zero.** A value counts only when all three reads agree and the quote is on the page, or a person entered it (checked: a routing number must pass its check digit). Settlement shows "unknown" for anything not read and lists it as a sign-off blocker.
- **Reads become requirements.** A document satisfies its requirement only when every field is accepted and no review flag on it is open. Checks that need the order (payoff against the estimate, per diem against balance and rate, good-through against closing) raise review items, they never change a value. The wire-instructions requirement is the exception: it means "verified by phone" and only `verifyNewInstructions` can satisfy it.
- **Payment instructions.** Reads give a routing number and the last four of the account, so the gate compares `****NNNN` strings. A changed instruction sets `changePending` the moment the email arrives, and the gate's own checks (call-back to a number already on file, made after the change; two approvers who are not the preparer) decide the rest. A smudged change is passed to the gate blank so it fails closed.
- **Chasing.** Level rises with days late (up to 3: nudge, up to 10: second request, then escalate to the manager), with a two-day cooldown after a send, at most one open draft per requirement, and no chase for a document already on the file.
- **Settlement from rules.** The payoff letter's single all-in figure goes into `payoffTotal` as the quoted amount, then one per diem for each day past good-through. A cure credit lowers a charge only, so the Closing Disclosure date and the three-day clock do not move.
- **Demo runtime.** `createDemoRuntime()` returns the seeded workspace, the "act as" users, an outbox and a transport. The transport is recorded by default (answers built from the synthetic fixtures, so the demo needs no key) and live only when `AI_MODE=live` and `MODELGATE_API_KEY` is set. A request that was not recorded fails closed: reads become unknown, drafts fall back to the template, an email goes to a person.

## Known limits

- Core's `QueueItem` has no assignee, no "unfiled" file and no inbound source type, so items use the owning role, a `source` of type `conflict`, and the file id `unfiled`; the assignee lives in the ledger.
- Core's `DocumentKind` has no tax bill or recording-fee schedule; both are stored as `other` and told apart by their printed label.
- The reader returns only the last four digits of an account, so instructions are locked on routing number and last four, not the full account number.
