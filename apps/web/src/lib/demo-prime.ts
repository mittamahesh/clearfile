import { getDocument } from "@clearfile/fixtures";
import {
  type Attachment,
  type DemoRuntime,
  fixtureMail,
  processDocument,
  processInbound,
  uploadDocument,
} from "@clearfile/workflows";

const OAK = "file-48-oak";

/** Mail the demo story receives before the money and settlement screens have anything to show. */
const STORY_MAIL = [
  { email: "email-maple-payoff", documents: ["doc-payoff-maple"] },
  { email: "email-maple-wire-change", documents: ["doc-wire-maple-changed"] },
  { email: "email-oak-hoa", documents: ["doc-hoa-oak"] },
  { email: "email-oak-tax", documents: ["doc-tax-oak"] },
] as const;

/** The recording-fee schedule arrives as an upload, not an email. */
function recordingFeeSchedule(): Attachment {
  const fixture = getDocument("doc-fees-oak");
  return { id: fixture.id, kind: "other", pages: fixture.pages.map((page) => [...page.lines]) };
}

async function prime(rt: DemoRuntime): Promise<void> {
  const { ctx } = rt;
  for (const step of STORY_MAIL) {
    if (ctx.ledger.inbox[step.email] === undefined) {
      await processInbound(ctx, fixtureMail(step.email), rt.transport);
    }
    for (const id of step.documents) {
      if (ctx.ledger.readings[id] === undefined) await processDocument(ctx, id, rt.transport);
    }
  }
  const feeId = "doc-fees-oak";
  if (ctx.store.documents.get(ctx.tenantId, feeId) === undefined) {
    uploadDocument(ctx, rt.actAs("processor"), OAK, recordingFeeSchedule());
  }
  if (ctx.ledger.readings[feeId] === undefined) await processDocument(ctx, feeId, rt.transport);
}

const started = new WeakMap<DemoRuntime, Promise<void>>();

/**
 * Brings the shared workspace to the point the demo story reaches before the money and
 * settlement steps: the Maple payoff and its changed wire instructions have arrived and been
 * read, and the Oak HOA, tax and recording-fee documents are in. It only runs the same inbox
 * and reader paths the story uses, and only for what is not already there, so it is safe to
 * call on every request and alongside other screens. Nothing is sent and no money moves.
 */
export function primeDemo(rt: DemoRuntime): Promise<void> {
  const existing = started.get(rt);
  if (existing !== undefined) return existing;
  const running = prime(rt).catch((error: unknown) => {
    started.delete(rt);
    throw error;
  });
  started.set(rt, running);
  return running;
}
