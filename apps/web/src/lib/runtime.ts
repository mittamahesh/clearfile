import {
  createDemoRuntime,
  DEMO_NOW,
  type DemoRuntime,
  fixtureMail,
  processDocument,
  processInbound,
  runChasing,
} from "@clearfile/workflows";

/**
 * The one in-memory workspace the whole server shares. It lives on globalThis so
 * dev reloads and separate route bundles all see the same instance. It runs on
 * recorded AI answers unless AI_MODE=live is set in the server environment.
 */
const KEY = Symbol.for("clearfile.runtime");
const READY = Symbol.for("clearfile.runtime.ready");
type Holder = { [KEY]?: DemoRuntime; [READY]?: Promise<DemoRuntime> };

export function getRuntime(): DemoRuntime {
  const holder = globalThis as Holder;
  holder[KEY] ??= createDemoRuntime({ env: process.env });
  return holder[KEY];
}

/** The mail that "arrived overnight", and the one document read from it. The rest is for the demo. */
export const MORNING_MAIL = [
  "email-maple-payoff",
  "email-ambiguous-payoffs",
  "email-phishing-verify",
  "email-unrelated-vendor",
] as const;
export const MORNING_READS = ["doc-payoff-maple"] as const;
export const MORNING_CHASE_FILE = "file-123-maple";

/**
 * Plays the morning into a fresh workspace with the same functions a person triggers later: the
 * overnight mail is sorted, the Maple payoff is read, and the Maple HOA follow-up is drafted.
 * Nothing is sent. The wire change, the Birch contract and the rest are left for the demo.
 */
export async function playMorning(rt: DemoRuntime): Promise<DemoRuntime> {
  for (const id of MORNING_MAIL) await processInbound(rt.ctx, fixtureMail(id), rt.transport);
  for (const id of MORNING_READS) await processDocument(rt.ctx, id, rt.transport);
  await runChasing(rt.ctx, DEMO_NOW, rt.transport, { fileId: MORNING_CHASE_FILE });
  return rt;
}

/** The workspace after the morning has played. Every page awaits this one. */
export function getWorkspace(): Promise<DemoRuntime> {
  const holder = globalThis as Holder;
  holder[READY] ??= playMorning(getRuntime());
  return holder[READY];
}

/** Drops the shared workspace so the next call starts from the seed again (tests, demo reset). */
export function resetRuntime(): void {
  const holder = globalThis as Holder;
  delete holder[KEY];
  delete holder[READY];
}
