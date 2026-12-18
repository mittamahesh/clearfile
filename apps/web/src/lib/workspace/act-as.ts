import { ACTING_ROLES, type ActingRole, ROLE_LABEL } from "../acting-user";

/** The role cookie, the parser and the default person are shared with the money screens. */
export { ACTOR_COOKIE, parseActingRole } from "../acting-user";

export type StaffRole = ActingRole;

const BLURB: Record<StaffRole, string> = {
  processor: "Prepares files and drafts follow-ups",
  closer: "Approves, signs off and verifies wires",
  manager: "Everything a closer can do",
};

export const STAFF_CHOICES: ReadonlyArray<{ role: StaffRole; label: string; blurb: string }> =
  ACTING_ROLES.map((role) => ({ role, label: ROLE_LABEL[role], blurb: BLURB[role] }));
