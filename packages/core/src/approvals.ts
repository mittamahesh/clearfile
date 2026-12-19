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
  /** One clause in plain language, no full stop. `{who}` stands for the person who approved. */
  reason: string;
}

export interface ApprovalStanding {
  /** Approvals by people who are in the office now and are still allowed to approve this. */
  counting: Approval["approvals"];
  voided: VoidedApproval[];
}

/** The person is a different stay in the office from the one the record was made in. */
function joinedAgain(person: User & { memberSince?: number }, then: number | undefined): boolean {
  return person.memberSince !== then;
}

/** A field that is only there when there is a time to record. */
const since = <K extends string>(key: K, at: number | undefined): { [P in K]?: number } =>
  at === undefined ? {} : ({ [key]: at } as { [P in K]?: number });

/** The time a person was last added to the office, as far as this office tracks it. */
export function memberSinceOf(ctx: Context, userId: string): number | undefined {
  return ctx.presentPeople?.get(userId)?.memberSince;
}

/**
 * Whether the person who asked for an approval is still the person who asked: in the office now,
 * and not removed and added again since. A request from someone who is gone is not finished by
 * others: it has to be asked for again, so the person who prepares a release is always someone the
 * office still has. `reason` is a clause with `{who}` for the requester's name.
 */
export function requestStanding(
  ctx: Context,
  approval: Approval,
): { stands: true } | { stands: false; reason: string } {
  const person =
    ctx.presentPeople === undefined
      ? ctx.store.users.get(approval.tenantId, approval.requestedBy)
      : ctx.presentPeople.get(approval.requestedBy);
  if (person === undefined) return { stands: false, reason: "{who} is no longer in the office" };
  if (ctx.presentPeople !== undefined && joinedAgain(person, approval.requestedBySince)) {
    return { stands: false, reason: "{who} was removed and added again since asking" };
  }
  return { stands: true };
}

/**
 * Which approvals count right now. An approval is a person's yes at one moment, so it only counts
 * while that person is still in the office and their role may still approve this kind of request.
 * A removed person, or one whose role changed, no longer counts, and nothing is repaired: someone
 * else has to approve. Everything that decides on approvals must use this and never the raw list.
 *
 * `boundTo` is for a request about one fixed thing: only an approval given for exactly that thing
 * counts (a money release: the verified payment instructions). Change the thing and every earlier
 * approval stops counting, one that carries no record of what it approved included. Left out, an
 * approval is not tied to anything.
 */
export function standingApprovals(
  ctx: Context,
  approval: Approval,
  boundTo?: string,
): ApprovalStanding {
  const counting: Approval["approvals"] = [];
  const voided: VoidedApproval[] = [];
  for (const given of approval.approvals) {
    const person =
      ctx.presentPeople === undefined
        ? ctx.store.users.get(approval.tenantId, given.userId)
        : ctx.presentPeople.get(given.userId);
    const drop = (reason: string) => voided.push({ userId: given.userId, reason });
    if (person === undefined) drop("{who} is no longer in the office");
    else if (ctx.presentPeople !== undefined && joinedAgain(person, given.memberSince)) {
      drop("{who} was removed and added again since approving, so it has to be given again");
    } else if (
      !can(person, SUBJECT_ACTIONS[approval.subject.type].approve, { tenantId: approval.tenantId })
    ) {
      drop(`{who} is now a ${person.role}, and a ${person.role} cannot approve this`);
    } else if (boundTo !== undefined && given.instructions === undefined) {
      drop(
        "{who} approved before approvals were tied to payment instructions, so it has to be given again",
      );
    } else if (boundTo !== undefined && given.instructions !== boundTo) {
      drop("{who} approved different payment instructions, not the ones verified now");
    } else counting.push(given);
  }
  return { counting, voided };
}

function summary(a: Approval, counting: number): string {
  return `${a.status} ${counting}/${a.requiredApprovers}`;
}

/**
 * Why `approver` could not approve a request `requester` opens for this kind of subject, or null
 * when nothing stops them. It writes nothing. Run it before opening a request, so a refusal that
 * is already certain never leaves a pending request or an audit entry behind.
 */
export function approvalBlocker(
  requester: User,
  approver: User,
  subjectType: ApprovalSubject["type"],
): string | null {
  const actions = SUBJECT_ACTIONS[subjectType];
  if (!can(requester, actions.request, { tenantId: requester.tenantId })) {
    return `A ${requester.role} cannot request approval of a ${subjectType}`;
  }
  if (!can(approver, actions.approve, { tenantId: requester.tenantId })) {
    return `A ${approver.role} cannot approve a ${subjectType}`;
  }
  return approver.id === requester.id ? "You cannot approve your own request" : null;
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
    ...since("requestedBySince", memberSinceOf(ctx, requester.id)),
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
export function recordApproval(
  ctx: Context,
  approver: User,
  approvalId: string,
  boundTo?: string,
): Result<Approval> {
  const current = ctx.store.approvals.get(approver.tenantId, approvalId);
  if (current === undefined) return refuse("Approval request not found");
  if (
    !can(approver, SUBJECT_ACTIONS[current.subject.type].approve, { tenantId: current.tenantId })
  ) {
    return refuse(`A ${approver.role} cannot approve a ${current.subject.type}`);
  }
  const standing = standingApprovals(ctx, current, boundTo).counting;
  const before = standing.length;
  if (before >= current.requiredApprovers) return refuse("Already approved");
  if (approver.id === current.requestedBy) return refuse("You cannot approve your own request");
  if (standing.some((a) => a.userId === approver.id)) {
    return refuse("You have already approved this");
  }
  // An earlier approval by the same person that no longer counts is replaced by this one.
  const approvals = [
    ...current.approvals.filter((a) => a.userId !== approver.id),
    {
      userId: approver.id,
      at: ctx.deps.now(),
      ...(boundTo === undefined ? {} : { instructions: boundTo }),
      ...since("memberSince", memberSinceOf(ctx, approver.id)),
    },
  ];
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
