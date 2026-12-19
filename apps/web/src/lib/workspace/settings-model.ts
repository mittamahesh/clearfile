import { ACTIONS, type Action, can, type User } from "@clearfile/core";
import { CD_WAITING_BUSINESS_DAYS } from "@clearfile/rules";
import {
  type DemoRuntime,
  PAYOFF_VARIANCE_LIMIT_CENTS,
  PER_DIEM_TOLERANCE_CENTS,
} from "@clearfile/workflows";
import { formatCents } from "../format";
import { ROLE_LABEL, staff } from "./team";

export type Rule = { id: string; title: string; detail: string };

export type PermissionRow = { action: string; can: Record<string, boolean> };

const ACTION_WORDS: Record<Action, string> = {
  "file:create": "Open a file",
  "file:read": "Read a file",
  "file:advance": "Move a file to its next stage",
  "document:upload": "Add a document",
  "requirement:update": "Update a requirement or enter a value",
  "requirement:waive": "Waive a requirement",
  "queue:read": "See the queue",
  "draft:create": "Write a draft message",
  "draft:approve": "Approve a draft message",
  "draft:send": "Mark a message as sent",
  "settlement:signoff": "Sign off a settlement",
  "money:prepare": "Prepare a release of money",
  "money:callback": "Record a call-back and verify instructions",
  "money:approve": "Approve a release of money",
  "payoff:enter": "Enter the payoff lender, its phone number and the payment instructions",
  "audit:read": "Read and verify the audit trail",
  "status:read": "Open a client status link",
};

/** The rules in force, as plain sentences. Read-only: they are set in code, not in a form. */
export function rulesInForce(rt: DemoRuntime): Rule[] {
  return [
    {
      id: "tolerance-zero",
      title: "Fees that may not rise",
      detail:
        "Lender and transfer fees in the zero-tolerance group may not go above the Loan Estimate. If they do, a credit is needed.",
    },
    {
      id: "tolerance-ten",
      title: "Recording fees: 10% limit",
      detail:
        "Recording fees and other 10% group fees may rise by up to 10% over the estimate in total. Anything above that is shown to the closer as an amount to credit.",
    },
    {
      id: "clock",
      title: "Three-day clock",
      detail: `The borrower must have the Closing Disclosure ${CD_WAITING_BUSINESS_DAYS} business days before closing. A credit that only lowers a charge does not restart the clock.`,
    },
    {
      id: "payoff",
      title: "Payoff checks",
      detail: `A payoff more than ${formatCents(PAYOFF_VARIANCE_LIMIT_CENTS)} from the estimate, or a per diem more than ${formatCents(PER_DIEM_TOLERANCE_CENTS)} from balance times rate over 365, goes to a person. A letter that expires before closing is flagged.`,
    },
    {
      id: "reads",
      title: "Three reads, a quote and a page",
      detail:
        "Every value is read three times. It counts only when all three agree and the quote is on the cited page. Anything else is unknown and goes to a person. Unknown is never zero.",
    },
    {
      id: "approval",
      title: "Two people for anything that goes out",
      detail:
        "A follow-up is a draft until someone other than its writer approves it. Releasing money needs two approvers who did not prepare it.",
    },
    {
      id: "wire",
      title: "Changed payment instructions",
      detail:
        "A changed account is held until a person phones a number already on the file and verifies it. A phone number taken from an email never counts.",
    },
    {
      id: "inbox",
      title: "The inbox agent cannot send",
      detail:
        "It can only say where an email belongs and what is wrong with it. It has no way to reply, forward, approve or pay.",
    },
    {
      id: "ai",
      title: `AI mode: ${rt.mode}`,
      detail:
        rt.mode === "recorded"
          ? "Answers come from recorded responses built from the synthetic files, so the demo needs no key. Set AI_MODE=live on the server to use the live model."
          : "Answers come from the live model through the server's key. The key never reaches the browser.",
    },
  ];
}

/** Which role may do what, by asking the real permission check. */
export function permissionRows(rt: DemoRuntime): { roles: string[]; rows: PermissionRow[] } {
  const people: User[] = staff(rt.ctx);
  const client = rt.ctx.store.users.list(rt.ctx.tenantId).find((user) => user.role === "client");
  const everyone = client === undefined ? people : [...people, client];
  const roles = everyone.map((user) => ROLE_LABEL[user.role]);
  const rows = ACTIONS.map((action) => ({
    action: ACTION_WORDS[action],
    can: Object.fromEntries(
      everyone.map((user) => [
        ROLE_LABEL[user.role],
        can(user, action, {
          tenantId: rt.ctx.tenantId,
          ...(user.fileId ? { fileId: user.fileId } : {}),
        }),
      ]),
    ),
  }));
  return { roles, rows };
}
