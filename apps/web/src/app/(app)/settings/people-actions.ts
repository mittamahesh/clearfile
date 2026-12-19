"use server";

import { WorkspaceConflictError } from "@clearfile/db";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { currentAuthConfig } from "../../../lib/auth/config";
import { requireSession } from "../../../lib/auth/current";
import {
  SESSION_COOKIE,
  type Session,
  secureCookieFor,
  sessionCookieSettings,
  signSession,
  startSession,
} from "../../../lib/auth/session";
import { isLiveMode, LiveUnavailableError } from "../../../lib/live-mode";
import { livePeopleDeps } from "../../../lib/people/live";
import { PEOPLE_MESSAGES as say } from "../../../lib/people/messages";
import {
  addPerson,
  changeOwnPassword,
  changeRole,
  type PeopleDeps,
  type PeopleResult,
  removePerson,
} from "../../../lib/people/service";

/** What a People form shows after it ran: null before the first try. */
export type PeopleState = PeopleResult | null;

const text = (data: FormData, key: string): string => {
  const value = data.get(key);
  return typeof value === "string" ? value.slice(0, 1100) : "";
};

/**
 * Every People action starts here. The person is the one on the signed session, looked up in the
 * current list of people, so a manager who was just demoted or removed is refused at once. A demo
 * has no people to manage. The role check itself is in the service (lib/people/service.ts).
 */
async function run(
  work: (session: Session, deps: PeopleDeps) => Promise<PeopleResult>,
): Promise<PeopleResult> {
  const config = currentAuthConfig();
  const session = await requireSession();
  if (config.mode !== "password" || session === null || !isLiveMode()) {
    return { ok: false, message: say.notLive };
  }
  try {
    const result = await work(session, await livePeopleDeps(config));
    revalidatePath("/", "layout");
    return result;
  } catch (error) {
    // A lost race or an unreachable database are told in their own plain sentences. Anything else
    // is a bug, and is allowed to fail loudly rather than be shown as a refusal.
    if (error instanceof WorkspaceConflictError || error instanceof LiveUnavailableError) {
      return { ok: false, message: error.message };
    }
    throw error;
  }
}

export async function addPersonAction(_: PeopleState, data: FormData): Promise<PeopleState> {
  return run((session, deps) =>
    addPerson(deps, session, {
      name: text(data, "name"),
      email: text(data, "email"),
      role: text(data, "role"),
    }),
  );
}

export async function removePersonAction(_: PeopleState, data: FormData): Promise<PeopleState> {
  return run((session, deps) => removePerson(deps, session, text(data, "email")));
}

export async function changeRoleAction(_: PeopleState, data: FormData): Promise<PeopleState> {
  return run((session, deps) => changeRole(deps, session, text(data, "email"), text(data, "role")));
}

/**
 * A person changes their own password. Every older session of theirs stops working, so this
 * browser gets a new one at once.
 */
export async function changePasswordAction(_: PeopleState, data: FormData): Promise<PeopleState> {
  return run(async (session, deps) => {
    const result = await changeOwnPassword(deps, session, {
      current: text(data, "current"),
      next: text(data, "next"),
      again: text(data, "again"),
    });
    const config = currentAuthConfig();
    if (result.ok && config.mode === "password") {
      const now = Date.now();
      const payload = startSession(session, now);
      (await cookies()).set(
        SESSION_COOKIE,
        signSession(payload, config.secret),
        sessionCookieSettings(payload, now, secureCookieFor(await headers())),
      );
    }
    return result;
  });
}
