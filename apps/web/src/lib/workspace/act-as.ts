import type { Role } from "@clearfile/core";
import { ROLE_LABEL } from "./team";

export const ACT_AS_COOKIE = "clearfile-act-as";

export type StaffRole = Exclude<Role, "client">;

export const STAFF_CHOICES: ReadonlyArray<{ role: StaffRole; label: string; blurb: string }> = [
  { role: "processor", label: ROLE_LABEL.processor, blurb: "Prepares files and drafts follow-ups" },
  { role: "closer", label: ROLE_LABEL.closer, blurb: "Approves, signs off and verifies wires" },
  { role: "manager", label: ROLE_LABEL.manager, blurb: "Everything a closer can do" },
];

export const DEFAULT_ROLE: StaffRole = "closer";

/** The role in the cookie, or the default when it is missing or not one we offer. */
export function parseActAs(value: string | undefined): StaffRole {
  return STAFF_CHOICES.find((choice) => choice.role === value)?.role ?? DEFAULT_ROLE;
}
