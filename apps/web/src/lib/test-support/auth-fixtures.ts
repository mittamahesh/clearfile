import { hashPassword } from "../auth/password";

/** Made-up values for tests. None of them protects anything. */
export const TEST_PASSWORD = "synthetic test password 1";
export const TEST_SECRET = "synthetic-session-secret-for-tests-0123456789";

const CHEAP = { N: 16384, r: 8, p: 1 };
const hash = await hashPassword(TEST_PASSWORD, CHEAP);

export const TEST_USERS = [
  { email: "pat@example.test", name: "Pat Example", role: "processor", hash },
  { email: "cleo@example.test", name: "Cleo Example", role: "closer", hash },
  { email: "max@example.test", name: "Max Example", role: "manager", hash },
] as const;

/** The environment of a server with sign-in on and set up. */
export const passwordEnv = (
  extra: Record<string, string> = {},
  users: readonly unknown[] = TEST_USERS,
): Record<string, string> => ({
  AUTH_MODE: "password",
  SESSION_SECRET: TEST_SECRET,
  CLEARFILE_USERS: JSON.stringify(users),
  ...extra,
});
