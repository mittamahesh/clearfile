import { ACTING_ROLES, type ActingRole, ROLE_LABEL } from "../acting-user";
import type { PersonRow } from "./service";

export const SOURCE_LABEL: Record<PersonRow["source"], string> = {
  admin: "Set up by admin",
  app: "Added in app",
};

/** The roles a person can be given, in the order they are offered. */
export const ROLE_CHOICES: ReadonlyArray<{ value: ActingRole; label: string }> = ACTING_ROLES.map(
  (value) => ({ value, label: ROLE_LABEL[value] }),
);

/** Only people added in the app can be changed, and never yourself. */
export const canChange = (row: PersonRow): boolean => row.source === "app" && !row.you;

/** The quiet line under a person who cannot be changed here, saying why. */
export function whyFixed(row: PersonRow): string | null {
  if (row.you) return "This is you. Ask another manager to change your role or remove you.";
  if (row.source === "admin")
    return "Set up by your administrator. Change it in the server settings.";
  return null;
}
