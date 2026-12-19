import { livePersonId } from "@clearfile/workflows";
import { type AuthConfig, currentAuthConfig } from "../auth/config";
import { isLiveMode } from "../live-mode";

type Saved = () => Promise<ReadonlyArray<{ email: string }>>;

/**
 * Who can sign in right now, as the ids the workspace uses for people: the administrator's list
 * and the people added in the app. The workspace keeps a record for everyone who ever signed in
 * (the audit trail still names them), so this is what tells a person who was removed from one
 * who is still here. Null when there is no list to check (the demo): everyone in the workspace
 * counts.
 */
export async function activePersonIds(
  saved: Saved,
  live: boolean = isLiveMode(),
  config: AuthConfig = currentAuthConfig(),
): Promise<ReadonlySet<string> | null> {
  if (!live || config.mode !== "password") return null;
  const emails = [...config.users, ...(await saved())].map((user) => user.email);
  return new Set(emails.map(livePersonId));
}
