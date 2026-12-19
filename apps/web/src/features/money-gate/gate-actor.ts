import type { Action, Approval, User } from "@clearfile/core";
import type { FileRelease } from "@clearfile/workflows";
import { ACTING_ROLES, type ActingRole, ROLE_LABEL } from "../../lib/acting-user";

export type Ability = { enabled: boolean; reason: string | null };

export type ActorModel = {
  role: ActingRole;
  name: string;
  /** Everyone the demo can act as, for the "acting as" switch. */
  people: Array<{ role: ActingRole; name: string; roleLabel: string; active: boolean }>;
  callBack: Ability;
  verify: Ability;
  request: Ability;
  approve: Ability;
  authorise: Ability;
  /** People who could approve this release: allowed to, and not the one who prepared it. */
  eligibleApprovers: number;
};

export type ActorInput = {
  user: User;
  users: readonly User[];
  approval: Approval | undefined;
  gate: FileRelease;
  authorised: boolean;
  /** Instructions are waiting for a phone check: a change is pending, or none were ever verified. */
  pending: boolean;
  can: (user: User, action: Action) => boolean;
};

const yes: Ability = { enabled: true, reason: null };
const no = (reason: string): Ability => ({ enabled: false, reason });

export function buildActor(input: ActorInput): ActorModel {
  const { user, users, approval, gate, authorised, pending } = input;
  const role = user.role as ActingRole;
  const checks = gate.decision.checks;
  const status = (name: string) => checks.find((c) => c.name === name)?.status;
  const blocking = gate.open.find((o) => o.check.name !== "dual-approval");
  const requestedBy = approval?.requestedBy ?? null;
  const first = user.name.replace(/ .*/, "");

  const callBack = !input.can(user, "money:callback")
    ? no(`A ${role} cannot record call-backs.`)
    : status("call-back-verified") === "pass"
      ? no("The call is already recorded.")
      : yes;

  const verify = !input.can(user, "money:callback")
    ? no(`A ${role} cannot verify payment instructions.`)
    : !pending
      ? no("No new instructions are waiting to be verified.")
      : status("call-back-verified") !== "pass"
        ? no("Record a call to a number on file first.")
        : yes;

  const request = !input.can(user, "money:prepare")
    ? no(`A ${role} cannot ask for a release.`)
    : approval !== undefined
      ? no("A release has already been requested.")
      : blocking !== undefined
        ? no(blocking.nextStep)
        : yes;

  const approve =
    approval === undefined
      ? no("Nobody has asked for this release yet.")
      : approval.status === "approved"
        ? no("Both approvals are in.")
        : requestedBy === user.id
          ? no(
              `${first} asked for this release, so ${first} cannot approve it. Switch to someone else.`,
            )
          : !input.can(user, "money:approve")
            ? no(`A ${role} cannot approve a release.`)
            : approval.approvals.some((a) => a.userId === user.id)
              ? no(`${first} has already approved.`)
              : yes;

  const authorise = authorised
    ? no("This release is already authorised.")
    : !gate.decision.canRelease
      ? no("Every check has to pass first.")
      : !input.can(user, "money:approve")
        ? no(`A ${role} cannot authorise a release.`)
        : requestedBy === user.id
          ? no(`${first} prepared this release, so someone else has to authorise it.`)
          : yes;

  return {
    role,
    name: user.name,
    people: users.flatMap((u) => {
      const r = ACTING_ROLES.find((acting) => acting === u.role);
      return r === undefined
        ? []
        : [{ role: r, name: u.name, roleLabel: ROLE_LABEL[r], active: u.id === user.id }];
    }),
    callBack,
    verify,
    request,
    approve,
    authorise,
    eligibleApprovers: users.filter((u) => u.id !== requestedBy && input.can(u, "money:approve"))
      .length,
  };
}
