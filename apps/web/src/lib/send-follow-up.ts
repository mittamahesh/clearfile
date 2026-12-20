import type { User } from "@clearfile/core";
import type { MailProvider, MailResult } from "@clearfile/mail";
import type { DemoRuntime, MailRoute } from "@clearfile/workflows";
import type { WithWorkspaceOptions } from "./with-workspace";
import type { ActionResult } from "./workspace/commands";
import { approveAndPlanSend, planRetrySend, recordSendOutcome } from "./workspace/mail-commands";

/** What sending needs from the app, so the order of the steps can be tested without a server. */
export interface SendFollowUpDeps {
  /** `withWorkspace`: run on a fresh copy of the office and save it. */
  run<T>(fn: (rt: DemoRuntime) => T | Promise<T>, options?: WithWorkspaceOptions<T>): Promise<T>;
  actorOf(rt: DemoRuntime): Promise<User>;
  provider: MailProvider;
  route: MailRoute;
}

export const RESULT_NOT_SAVED_MESSAGE =
  "The mail provider was asked, but what it answered could not be saved. Check the mail provider to see whether it went. It will not be sent again on its own.";

const lost = (message: string): ActionResult => ({ ok: false, message });

/**
 * "Approve and send" (`approve`) or "Send" / "Try again" (`retry`) for one follow-up.
 *
 * 1. Save: approve (for `approve`), re-check everything, and store the attempt with its idempotency
 *    key. A lost race or an unreachable database stops here, and nothing was sent.
 * 2. Ask the provider, once. It never throws; whatever it says is the answer.
 * 3. Save the answer. Only an accepted message makes the draft "sent". This step has no effect
 *    outside the workspace, so a lost race may run it again on newer data.
 *
 * Because step 1 is saved before step 2, a second click, a retry or a reload finds the attempt
 * already stored and sends nothing. If step 3 cannot be saved, the attempt stays stored as
 * `sending`, which every screen shows as unknown and nothing ever sends again.
 */
export async function sendFollowUp(
  deps: SendFollowUpDeps,
  draftId: string,
  mode: "approve" | "retry",
): Promise<ActionResult> {
  const first = await deps.run(
    async (rt) => {
      const actor = await deps.actorOf(rt);
      return mode === "approve"
        ? approveAndPlanSend(rt, actor, draftId, deps.route)
        : planRetrySend(rt, actor, draftId, deps.route);
    },
    {
      onConflict: (message) => ({ done: lost(message) }),
      onUnavailable: (message) => ({ done: lost(message) }),
    },
  );
  if ("done" in first) return first.done;
  const { message, who } = first.send;

  let answer: MailResult;
  try {
    answer = await deps.provider.send(message);
  } catch {
    answer = { status: "unknown", reason: "The mail provider could not be reached." };
  }

  return deps.run(
    async (rt) =>
      recordSendOutcome(rt, await deps.actorOf(rt), draftId, answer, who, mode === "approve"),
    {
      retries: 5,
      onConflict: () => lost(RESULT_NOT_SAVED_MESSAGE),
      onUnavailable: () => lost(RESULT_NOT_SAVED_MESSAGE),
    },
  );
}
