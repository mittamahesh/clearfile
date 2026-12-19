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

/** One approval that was given but no longer counts, and why. */
export interface VoidedApproval {
  userId: string;
  /** Plain language, no full stop, for example "no longer in the office". */
  reason: string;
}

export interface ApprovalStanding {
  /** Approvals by people who are in the office now and are still allowed to approve this. */
  counting: Approval["approvals"];
  voided: VoidedApproval[];
}

/**
 * Which approvals count right now. An approval is a person's yes at one moment, so it only counts
 * while that person is still in the office and their role may still approve this kind of request.
 * A removed person, or one whose role changed, no longer counts, and nothing is repaired: someone
 * else has to approve. Everything that decides on approvals must use this and never the raw list.
 */
export function standingApprovals(ctx: Context, approval: Approval): ApprovalStanding {
  const counting: Approval["approvals"] = [];
  const voided: VoidedApproval[] = [];
  for (const given of approval.approvals) {
    const person =
      ctx.presentPeople === undefined
        ? ctx.store.users.get(approval.tenantId, given.userId)
        : ctx.presentPeople.get(given.userId);
    if (person === undefined) {
      voided.push({ userId: given.userId, reason: "no longer in the office" });
    } else if (
      !can(person, SUBJECT_ACTIONS[approval.subject.type].approve, { tenantId: approval.tenantId })
    ) {
      voided.push({
        userId: given.userId,
        reason: `now a ${person.role}, and a ${person.role} cannot approve this`,
      });
    } else counting.push(given);
  }
  return { counting, voided };
}

function summary(a: Approval, counting: number): string {
  return `${a.status} ${counting}/${a.requiredApprovers}`;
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
    after: `${subject.type} ${subject.id}: ${summary(approval, 0)}`,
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
  const before = standingApprovals(ctx, current).counting.length;
  if (before >= current.requiredApprovers) return refuse("Already approved");
  if (approver.id === current.requestedBy) return refuse("You cannot approve your own request");
  if (current.approvals.some((a) => a.userId === approver.id)) {
    return refuse("You have already approved this");
  }
  const approvals = [...current.approvals, { userId: approver.id, at: ctx.deps.now() }];
  const status = before + 1 >= current.requiredApprovers ? "approved" : "pending";
  const next: Approval = { ...current, approvals, status };
  ctx.store.approvals.put(approver.tenantId, next);
  ctx.audit.record({
    tenantId: approver.tenantId,
    actorId: approver.id,
    action: "approval.recorded",
    subject: { type: "approval", id: next.id },
    before: summary(current, before),
    after: summary(next, before + 1),
  });
  return ok(next);
}
