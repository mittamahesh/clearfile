import { type ChildProcess, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { hashPassword } from "../apps/web/src/lib/auth/password.ts";
import { AUTH_PASSWORD, AUTH_PEOPLE } from "./auth-fixtures";
import { GATEWAY_KEY, GATEWAY_URL } from "./gateway-fixtures";
import { E2E_DATABASE_URL } from "./people-fixtures";

/**
 * Starts one more copy of the live workspace (`next start`) for a single test: a server process
 * that has never seen what the other copy saved, on the same throwaway database and the same
 * scripted AI gateway. A test uses it to prove something survives a restart, or to try settings
 * (like a small daily AI limit) that the shared copy cannot change. The three made-up people share
 * the usual throwaway password. Stop it when the test is done.
 */
export type RunningApp = { url: string; stop(): Promise<void> };

const ROOT = fileURLToPath(new URL("..", import.meta.url));

async function people(): Promise<string> {
  return JSON.stringify(
    await Promise.all(
      AUTH_PEOPLE.map(async (person) => ({
        ...person,
        hash: await hashPassword(AUTH_PASSWORD, { N: 16384, r: 8, p: 1 }),
      })),
    ),
  );
}

async function waitUntilUp(url: string, child: ChildProcess): Promise<void> {
  for (let i = 0; i < 120; i += 1) {
    if (child.exitCode !== null) throw new Error("The extra copy of the app stopped at start.");
    try {
      if ((await fetch(`${url}/login`)).ok) return;
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("The extra copy of the app did not start in time.");
}

export async function startLiveApp(
  port: number,
  settings: Record<string, string> = {},
): Promise<RunningApp> {
  const url = `http://localhost:${port}`;
  const child = spawn(
    "pnpm",
    ["--filter", "@clearfile/web", "exec", "next", "start", "-p", `${port}`],
    {
      cwd: ROOT,
      detached: true,
      stdio: "ignore",
      env: {
        ...process.env,
        WORKSPACE_MODE: "live",
        AUTH_MODE: "password",
        SESSION_SECRET: randomBytes(48).toString("base64"),
        CLEARFILE_USERS: await people(),
        DATABASE_URL: E2E_DATABASE_URL,
        OFFICE_NAME: "Example Title Office",
        MODELGATE_API_KEY: GATEWAY_KEY,
        AI_BASE_URL: GATEWAY_URL,
        AI_UPLOADS_PER_USER_PER_DAY: "10000",
        AI_UPLOADS_PER_DAY: "10000",
        ...settings,
      },
    },
  );
  const stop = async (): Promise<void> => {
    if (child.pid !== undefined && child.exitCode === null) {
      try {
        process.kill(-child.pid, "SIGTERM");
      } catch {
        // already gone
      }
    }
  };
  try {
    await waitUntilUp(url, child);
  } catch (error) {
    await stop();
    throw error;
  }
  return { url, stop };
}
