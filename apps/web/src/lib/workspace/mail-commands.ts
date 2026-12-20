import type { User } from "@clearfile/core";
import type { MailMessage, MailResult } from "@clearfile/mail";
import {
  approveForSending,
  type DemoRuntime,
  finishSend,
  type MailRoute,
  openDrafts,
  startSend,
} from "@clearfile/workflows";
import type { ActionResult } from "./commands";

/**
 * The two halves of sending a follow-up from a live office. The provider is asked between them, and
 * the workspace is saved before it is asked and again after (see lib/send-follow-up.ts).
 */
export type SendPlan = { done: ActionResult } | { send: { message: MailMessage; who: string } };

const refused = (message: string): SendPlan => ({ done: { ok: false, message } });

const whoIs = (to: string): string => to.split("<")[0]?.trim() || to;

/**
 * First half, for "Approve and send": a person other than the writer approves the follow-up, the
 * approval is bound to its exact words, and the send is started. Anything refused before the
 * approval changes nothing. If the approval holds but the send is refused (the address, say), the
 * approval is kept and the message stays approved, unsent, with the reason.
 */
export function approveAndPlanSend(
  rt: DemoRuntime,
  actor: User,
  draftId: string,
  route: MailRoute,
): SendPlan {
  const draft = openDrafts(rt.ctx).find((d) => d.id === draftId && d.status === "draft");
  if (draft === undefined) return refused("That follow-up is no longer waiting for approval.");
  const requester = rt.ctx.store.users.get(rt.ctx.tenantId, draft.createdBy);
  if (requester === undefined)
    return refused("The person who wrote this draft is not on the team.");
  const approved = approveForSending(rt.ctx, draftId, { requester, approver: actor });
  if (!approved.ok) {
    return refused(
      requester.id === actor.id
        ? `${approved.reason}. ${requester.name} wrote this draft, so someone else has to approve it.`
        : approved.reason,
    );
  }
  const start = startSend(rt.ctx, actor, draftId, route);
  if (!start.ok) return refused(`Approved, but not sent. ${start.reason}`);
  return { send: { message: start.message, who: whoIs(start.to) } };
}

/** First half, for "Send" or "Try again" on a follow-up that is already approved. */
export function planRetrySend(
  rt: DemoRuntime,
  actor: User,
  draftId: string,
  route: MailRoute,
): SendPlan {
  const start = startSend(rt.ctx, actor, draftId, route);
  if (!start.ok) return refused(`Not sent. ${start.reason}`);
  return { send: { message: start.message, who: whoIs(start.to) } };
}

/** Second half: writes down what the provider answered and says it in plain words. */
export function recordSendOutcome(
  rt: DemoRuntime,
  actor: User,
  draftId: string,
  result: MailResult,
  who: string,
  approvedNow: boolean,
): ActionResult {
  const recorded = finishSend(rt.ctx, actor, draftId, result);
  if (!recorded.ok) return { ok: false, message: recorded.reason };
  const lead = approvedNow ? "Approved. " : "";
  switch (result.status) {
    case "accepted":
      return { ok: true, message: `${approvedNow ? "Approved and sent" : "Sent"} to ${who}.` };
    case "rejected":
    case "refused":
      return { ok: false, message: `${lead}Not sent. ${result.reason}` };
    case "unknown":
      return {
        ok: false,
        message: `${lead}Unknown whether it was sent. ${result.reason} Check the mail provider. It will not be sent again on its own.`,
      };
  }
}
