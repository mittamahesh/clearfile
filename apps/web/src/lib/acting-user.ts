import type { Role } from "@clearfile/core";

/** The people the demo can act as. A client link can never act on money. */
export const ACTING_ROLES = ["processor", "closer", "manager"] as const;
export type ActingRole = (typeof ACTING_ROLES)[number] & Role;

export const ACTOR_COOKIE = "clearfile-acting-as";

/** Cleo, the closer, does most of the phone work in the demo story. */
export const DEFAULT_ACTING_ROLE: ActingRole = "closer";

/** Reads the cookie value. Anything unknown (or missing) means the default person. */
export function parseActingRole(value: string | undefined): ActingRole {
  return ACTING_ROLES.find((role) => role === value) ?? DEFAULT_ACTING_ROLE;
}

export const ROLE_LABEL: Record<ActingRole, string> = {
  processor: "Processor",
  closer: "Closer",
  manager: "Manager",
};
