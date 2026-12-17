import type { Context } from "./context";
import type { Action } from "./permissions";
import { can } from "./permissions";
import { ok, type Result, refuse } from "./result";
import type { Approval, ApprovalSubject, User } from "./schemas";

const SUBJECT_ACTIONS: Record<ApprovalSubject["type"], { request: Action; approve: Action }> = {
  draft: { request: "draft:create", approve: "draft:approve" },
  waiver: { request: "requirement:update", approve: "requirement:waive" },
  settlement: { request: "file:advance", approve: "settlement:signoff" },
  "money-release": { request: "money:prepare", approve: "money:approve" },
};

function summary(a: Approval): string {
  return `${a.status} ${a.approvals.length}/${a.requiredApprovers}`;
}

/** Opens an approval request. The requester can never be one of the approvers. */
export function requestApproval(
  ctx: Context,
  requester: User,
  subject: ApprovalSubject,
  requiredApprovers: number,
): Result<Approval> {
  if (!Number.isInteger(requiredApprovers) || requiredApprovers < 1) {
    return refuse("An approval needs at least one approver");
  }
  if (!can(requester, SUBJECT_ACTIONS[subject.type].request, { tenantId: requester.tenantId })) {
    return refuse(`A ${requester.role} cannot request approval of a ${subject.type}`);
  }
  const approval: Approval = {
    id: ctx.deps.newId(),
    tenantId: requester.tenantId,
    subject,
    requestedBy: requester.id,
    requiredApprovers,
    approvals: [],
    status: "pending",
  };
  ctx.store.approvals.put(requester.tenantId, approval);
  ctx.audit.record({
    tenantId: requester.tenantId,
    actorId: requester.id,
    action: "approval.requested",
    subject: { type: "approval", id: approval.id },
    before: null,
    after: `${subject.type} ${subject.id}: ${summary(approval)}`,
  });
  return ok(approval);
}

/** Records one approver. Refuses the requester, a repeat approver, or a role without the right. */
export function recordApproval(ctx: Context, approver: User, approvalId: string): Result<Approval> {
  const current = ctx.store.approvals.get(approver.tenantId, approvalId);
  if (current === undefined) return refuse("Approval request not found");
  if (
    !can(approver, SUBJECT_ACTIONS[current.subject.type].approve, { tenantId: current.tenantId })
  ) {
    return refuse(`A ${approver.role} cannot approve a ${current.subject.type}`);
  }
  if (current.status === "approved") return refuse("Already approved");
  if (approver.id === current.requestedBy) return refuse("You cannot approve your own request");
  if (current.approvals.some((a) => a.userId === approver.id)) {
    return refuse("You have already approved this");
  }
  const approvals = [...current.approvals, { userId: approver.id, at: ctx.deps.now() }];
  const status = approvals.length >= current.requiredApprovers ? "approved" : "pending";
  const next: Approval = { ...current, approvals, status };
  ctx.store.approvals.put(approver.tenantId, next);
  ctx.audit.record({
    tenantId: approver.tenantId,
    actorId: approver.id,
    action: "approval.recorded",
    subject: { type: "approval", id: next.id },
    before: summary(current),
    after: summary(next),
  });
  return ok(next);
}
