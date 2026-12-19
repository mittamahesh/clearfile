import type { StoredRole } from "@clearfile/db";
import { liveUsers } from "../live-db";
import { TEST_USERS } from "./auth-fixtures";
import { liveEnv } from "./live-db";

/** Puts a person straight into the test database, as if a manager had added them earlier. */
export async function addSavedPerson(
  email: string,
  options: {
    name?: string;
    role?: StoredRole;
    createdAt?: number;
    hash?: string;
  } = {},
): Promise<void> {
  const users = await liveUsers(liveEnv());
  const outcome = await users.add({
    email,
    name: options.name ?? "Saved Example",
    role: options.role ?? "closer",
    hash: options.hash ?? TEST_USERS[0].hash,
    createdBy: "max@example.test",
    createdAt: options.createdAt ?? 1_000,
  });
  if (outcome !== "added") throw new Error("fixture: already there");
}
