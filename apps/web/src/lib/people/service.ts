import type { StoredRole, UserRepository } from "@clearfile/db";
import { ACTING_ROLES, type ActingRole, ROLE_LABEL } from "../acting-user";
import { MAX_PASSWORD_LENGTH } from "../auth/password";
import type { Session } from "../auth/session";
import { emailKey, type Throttle } from "../auth/throttle";
import {
  type AuthUser,
  findUser,
  looksLikeEmail,
  looksLikeName,
  normaliseEmail,
} from "../auth/users";
import { PEOPLE_MESSAGES as say } from "./messages";
import { temporaryPassword } from "./temporary-password";

export const MIN_PASSWORD_LENGTH = 12;

/** What the People section tells a person after they try something. */
export type PeopleResult =
  { ok: false; message: string } | { ok: true; message: string; temporaryPassword?: string };

/** One thing written to the office's audit trail, with the person's record if it must be kept. */
export type PeopleEvent = {
  action: "people.added" | "people.removed" | "people.role-changed" | "people.password-changed";
  by: Session;
  person: { email: string; name: string; role: ActingRole };
  /** The plain sentence kept as the entry's "after". */
  after: string;
  before: string | null;
  /** Add or update the person's record in the office (new people, role changes). */
  keepRecord: boolean;
};

export type PeopleDeps = {
  /** The people set up by the administrator. They win on a repeated email and cannot be changed here. */
  envUsers: readonly AuthUser[];
  users: UserRepository;
  now(): number;
  hash(password: string): Promise<string>;
  verify(password: string, hash: string): Promise<boolean>;
  throttle: Throttle;
  record(event: PeopleEvent): Promise<void>;
  /** Only a test replaces this. */
  newPassword?: () => string;
};

const refuse = (message: string): PeopleResult => ({ ok: false, message });
const roleOf = (value: string): ActingRole | undefined => ACTING_ROLES.find((r) => r === value);
const managersInEnv = (deps: PeopleDeps): number =>
  deps.envUsers.filter((user) => user.role === "manager").length;
/**
 * The change itself is already made when this runs, so a failure to write the audit entry is
 * reported, not undone: the person reading it can tell their administrator.
 */
async function recordAfterChange(deps: PeopleDeps, event: PeopleEvent): Promise<string> {
  try {
    await deps.record(event);
    return "";
  } catch {
    return ` ${say.notRecorded}`;
  }
}
const asStored = (role: ActingRole): StoredRole => role;

/** People are a manager's to change. The role is the current one (from the list), not the cookie's. */
function requireManager(by: Session): PeopleResult | null {
  return by.role === "manager" ? null : refuse(say.managersOnly);
}

export type PersonRow = {
  name: string;
  email: string;
  role: ActingRole;
  roleLabel: string;
  source: "admin" | "app";
  you: boolean;
};

/** Everyone who can sign in: the administrator's list first, then the people added in the app. */
export async function listPeople(deps: PeopleDeps, me: Session): Promise<PersonRow[]> {
  const row = (user: AuthUser, source: PersonRow["source"]): PersonRow => ({
    name: user.name,
    email: user.email,
    role: user.role,
    roleLabel: ROLE_LABEL[user.role],
    source,
    you: user.email === me.email,
  });
  const saved = (await deps.users.list()).filter(
    (user) => findUser(deps.envUsers, user.email) === undefined,
  );
  return [
    ...deps.envUsers.map((user) => row(user, "admin")),
    ...saved.map((user) => row(user, "app")),
  ];
}

export async function addPerson(
  deps: PeopleDeps,
  by: Session,
  input: { name: string; email: string; role: string },
): Promise<PeopleResult> {
  const denied = requireManager(by);
  if (denied !== null) return denied;
  const name = input.name.trim();
  const email = normaliseEmail(input.email);
  const role = roleOf(input.role);
  if (!looksLikeName(name)) return refuse(say.badName);
  if (!looksLikeEmail(email)) return refuse(say.badEmail);
  if (role === undefined) return refuse(say.badRole);
  if (findUser(deps.envUsers, email) !== undefined) return refuse(say.setUpByAdmin);

  const password = (deps.newPassword ?? temporaryPassword)();
  const now = deps.now();
  const outcome = await deps.users.add({
    email,
    name,
    role: asStored(role),
    hash: await deps.hash(password),
    createdBy: by.email,
    createdAt: now,
  });
  if (outcome === "exists") return refuse(say.alreadyHere);
  try {
    await deps.record({
      action: "people.added",
      by,
      person: { email, name, role },
      after: `${name} (${email}) was added as ${ROLE_LABEL[role].toLowerCase()}, added by ${by.name}`,
      before: null,
      keepRecord: true,
    });
  } catch (error) {
    // Nobody gets in without a line in the trail: take them out again, then say it failed.
    await deps.users.remove(email, 1000).catch(() => "not-found");
    throw error;
  }
  return {
    ok: true,
    message: `${name} can sign in now. Give them the temporary password below. It is shown only once.`,
    temporaryPassword: password,
  };
}

export async function removePerson(
  deps: PeopleDeps,
  by: Session,
  emailGiven: string,
): Promise<PeopleResult> {
  const denied = requireManager(by);
  if (denied !== null) return denied;
  const email = normaliseEmail(emailGiven);
  if (email === by.email) return refuse(say.removeSelf);
  if (findUser(deps.envUsers, email) !== undefined) return refuse(say.setUpByAdmin);
  const person = await deps.users.find(email);
  if (person === null) return refuse(say.gone);
  const outcome = await deps.users.remove(email, managersInEnv(deps));
  if (outcome === "last-manager") return refuse(say.lastManager);
  if (outcome === "not-found") return refuse(say.gone);
  const note = await recordAfterChange(deps, {
    action: "people.removed",
    by,
    person: { email, name: person.name, role: person.role },
    after: `${person.name} (${email}) was removed, removed by ${by.name}`,
    before: `${person.name} (${email}) could sign in as ${ROLE_LABEL[person.role].toLowerCase()}`,
    keepRecord: false,
  });
  return { ok: true, message: `${person.name} was removed. They are signed out now.${note}` };
}

export async function changeRole(
  deps: PeopleDeps,
  by: Session,
  emailGiven: string,
  roleGiven: string,
): Promise<PeopleResult> {
  const denied = requireManager(by);
  if (denied !== null) return denied;
  const email = normaliseEmail(emailGiven);
  const role = roleOf(roleGiven);
  if (role === undefined) return refuse(say.badRole);
  if (email === by.email) return refuse(say.roleSelf);
  if (findUser(deps.envUsers, email) !== undefined) return refuse(say.setUpByAdmin);
  const person = await deps.users.find(email);
  if (person === null) return refuse(say.gone);
  if (person.role === role)
    return { ok: true, message: `${person.name} is already a ${ROLE_LABEL[role].toLowerCase()}.` };
  const outcome = await deps.users.setRole(email, asStored(role), managersInEnv(deps));
  if (outcome === "last-manager") return refuse(say.lastManager);
  if (outcome === "not-found") return refuse(say.gone);
  const note = await recordAfterChange(deps, {
    action: "people.role-changed",
    by,
    person: { email, name: person.name, role },
    after: `${person.name} (${email}) is now ${ROLE_LABEL[role].toLowerCase()}, changed by ${by.name}`,
    before: `${person.name} (${email}) was ${ROLE_LABEL[person.role].toLowerCase()}`,
    keepRecord: true,
  });
  return {
    ok: true,
    message: `${person.name} is now a ${ROLE_LABEL[role].toLowerCase()}.${note}`,
  };
}

/**
 * A person changes their own password. The current one is checked first (and counts against the
 * same limit as signing in). A person set up by the administrator has their password in the server
 * settings, so it cannot be changed here. Every older session of this person stops working; the
 * caller starts a new one for this browser.
 */
export async function changeOwnPassword(
  deps: PeopleDeps,
  me: Session,
  input: { current: string; next: string; again: string },
): Promise<PeopleResult> {
  if (findUser(deps.envUsers, me.email) !== undefined) return refuse(say.passwordFromAdmin);
  const person = await deps.users.find(me.email);
  if (person === null) return refuse(say.gone);
  const key = emailKey(me.email);
  const now = deps.now();
  if (deps.throttle.isBlocked(key, now)) return refuse(say.tooManyTries);
  if (input.next.length < MIN_PASSWORD_LENGTH) return refuse(say.passwordShort);
  if (input.next.length > MAX_PASSWORD_LENGTH) return refuse(say.passwordLong);
  if (input.next !== input.again) return refuse(say.passwordMismatch);
  if (!(await deps.verify(input.current, person.hash))) {
    deps.throttle.recordFailure(key, now);
    return refuse(say.currentWrong);
  }
  if (input.next === input.current) return refuse(say.passwordSame);
  deps.throttle.clear(key);
  const saved = await deps.users.setPassword(me.email, await deps.hash(input.next), now);
  if (!saved) return refuse(say.gone);
  const note = await recordAfterChange(deps, {
    action: "people.password-changed",
    by: me,
    person: { email: me.email, name: me.name, role: me.role },
    after: `${me.name} changed their own password`,
    before: null,
    keepRecord: false,
  });
  return { ok: true, message: `Your password is changed. Other devices are signed out.${note}` };
}
