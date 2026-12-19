import {
  createDemoRuntime,
  DEMO_NOW,
  type DemoRuntime,
  fixtureMail,
  processDocument,
  processInbound,
  runChasing,
} from "@clearfile/workflows";
import { cache } from "react";
import { primeDemo } from "./demo-prime";
import { isLiveMode, MONEY_OFF_MESSAGE } from "./live-mode";
import { openLive } from "./live-workspace";

/**
 * The one in-memory workspace the whole server shares. It lives on globalThis so
 * dev reloads and separate route bundles all see the same instance. It runs on
 * recorded AI answers unless AI_MODE=live is set in the server environment.
 */
const KEY = Symbol.for("clearfile.runtime");
const READY = Symbol.for("clearfile.runtime.ready");
type Holder = { [KEY]?: DemoRuntime; [READY]?: Promise<DemoRuntime> };

/**
 * The demo's shared workspace, as a plain synchronous call. A live workspace is a fresh copy per
 * request and needs the database, so it cannot be had this way: the one caller that still does
 * (the money actions) is refused, which keeps money out of a live workspace until it is reviewed.
 */
export function getRuntime(): DemoRuntime {
  if (isLiveMode()) throw new LiveMoneyOffError();
  const holder = globalThis as Holder;
  holder[KEY] ??= createDemoRuntime({ env: process.env });
  return holder[KEY];
}

/** Money actions are off in a live workspace. Thrown by {@link getRuntime}, so nothing runs. */
export class LiveMoneyOffError extends Error {
  constructor() {
    super(MONEY_OFF_MESSAGE);
    this.name = "LiveMoneyOffError";
  }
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
 * Plays the morning into a workspace with the same functions a person triggers later: the
 * overnight mail is sorted, the Maple payoff is read, and the Maple HOA follow-up is drafted.
 * Every step is skipped when it already happened, so it is safe next to {@link primeDemo}.
 * Nothing is sent.
 */
export async function playMorning(rt: DemoRuntime): Promise<DemoRuntime> {
  for (const id of MORNING_MAIL) {
    if (rt.ctx.ledger.inbox[id] === undefined) {
      await processInbound(rt.ctx, fixtureMail(id), rt.transport);
    }
  }
  for (const id of MORNING_READS) {
    if (rt.ctx.ledger.readings[id] === undefined) await processDocument(rt.ctx, id, rt.transport);
  }
  await runChasing(rt.ctx, DEMO_NOW, rt.transport, { fileId: MORNING_CHASE_FILE });
  return rt;
}

/**
 * One fresh copy of the saved office per request (React's cache shares it between the layout and
 * the page of the same request). Nothing saves it: reads never write. Actions use withWorkspace.
 */
const readLive = cache(async (): Promise<DemoRuntime> => (await openLive()).rt);

/**
 * The workspace every page needs.
 *
 * Demo (the default): the one shared in-memory workspace after the demo story's first steps have
 * played: the money and settlement priming shared with those screens (the Maple payoff and its
 * changed wire instructions, the Oak documents), then the morning.
 *
 * Live (`WORKSPACE_MODE=live`): a fresh copy of the saved office, which starts empty. Nothing is
 * primed or played. A missing or unusable database throws a LiveUnavailableError.
 */
export function getWorkspace(): Promise<DemoRuntime> {
  if (isLiveMode()) return readLive();
  const holder = globalThis as Holder;
  holder[READY] ??= (async () => {
    const rt = getRuntime();
    await primeDemo(rt);
    return playMorning(rt);
  })();
  return holder[READY];
}

/**
 * What the money screens read. Demo: the shared workspace, primed for the money story, exactly as
 * before. Live: the saved office, for reading only (money actions are off).
 */
export async function getMoneyWorkspace(): Promise<DemoRuntime> {
  if (isLiveMode()) return getWorkspace();
  const rt = getRuntime();
  await primeDemo(rt);
  return rt;
}

/** Drops the shared workspace so the next call starts from the seed again (tests, demo reset). */
export function resetRuntime(): void {
  const holder = globalThis as Holder;
  delete holder[KEY];
  delete holder[READY];
}
