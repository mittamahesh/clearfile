import { can, type User } from "@clearfile/core";
import type { Contact, ContactKey, WorkflowContext } from "./state";

/**
 * The people a file's follow-ups are written to (the HOA manager, the payoff desk, the agent...).
 * In a live workspace nothing else saves them, so a person types each one in. A contact is only
 * where a *draft* is addressed: nothing is sent until a second person approves it.
 */

/** Plain words for each kind of contact, in the order the screen lists them. */
export const CONTACT_LABELS: Record<ContactKey, string> = {
  hoa: "HOA manager",
  payoffLender: "Payoff lender's payoff desk",
  lender: "Buyer's lender",
  titlePlant: "Title plant or underwriter",
  agent: "Real estate agent",
  buyer: "Buyer",
  manager: "Office manager",
};
export const CONTACT_KEYS = Object.keys(CONTACT_LABELS) as ContactKey[];

const NAME_LIMIT = 120;
const EMAIL_LIMIT = 254;
/** One address, no spaces, one @, a dot in the domain. Not a promise that it exists. */
const EMAIL_SHAPE = /^[^\s@,;<>()]+@[^\s@,;<>()]+\.[^\s@,;<>()]+$/;

export type ContactInput = { key: string; name: string; email: string };
export type ContactProblems = Partial<Record<"key" | "name" | "email", string>>;
export type ContactResult =
  | { ok: true; value: { key: ContactKey } }
  | { ok: false; reason: string; problems: ContactProblems };

const isKey = (key: string): key is ContactKey => (CONTACT_KEYS as string[]).includes(key);
const noControl = (text: string): boolean => ![...text].some((ch) => ch < " " || ch === "\u007f");

type Checked =
  | { ok: true; value: { key: ContactKey; name: string; email: string } }
  | { ok: false; problems: ContactProblems };

/** Checks what a person typed, in plain words. Nothing is changed or repaired. */
export function checkContact(input: ContactInput): Checked {
  const problems: ContactProblems = {};
  const name = input.name.replace(/\s+/g, " ").trim();
  const email = input.email.trim();
  if (name === "") problems.name = "Enter the contact's name.";
  else if (name.length > NAME_LIMIT || !noControl(name)) {
    problems.name = `Use a name under ${NAME_LIMIT} characters, with no special characters.`;
  }
  if (email === "") problems.email = "Enter the contact's email address.";
  else if (email.length > EMAIL_LIMIT || !EMAIL_SHAPE.test(email)) {
    problems.email = "Enter one email address, like name@example.com.";
  }
  if (!isKey(input.key)) problems.key = "Choose who this contact is.";
  if (Object.keys(problems).length > 0 || !isKey(input.key)) return { ok: false, problems };
  return { ok: true, value: { key: input.key, name, email } };
}

const describe = (c: Contact | undefined): string | null =>
  c === undefined ? null : `${c.name} <${c.email}>`;

/** A person adds or changes one contact on a file. It is recorded with who entered it and when. */
export function enterContact(
  ctx: WorkflowContext,
  user: User,
  fileId: string,
  input: ContactInput,
): ContactResult {
  if (!can(user, "file:advance", { tenantId: ctx.tenantId, fileId })) {
    return { ok: false, reason: `A ${user.role} cannot change a file's contacts.`, problems: {} };
  }
  if (ctx.store.files.get(ctx.tenantId, fileId) === undefined) {
    return { ok: false, reason: "File not found", problems: {} };
  }
  const checked = checkContact(input);
  if (!checked.ok) {
    return { ok: false, reason: "Check the details marked below.", problems: checked.problems };
  }
  const { key, name, email } = checked.value;
  const book = ctx.ledger.contacts[fileId] ?? {};
  ctx.ledger.contacts[fileId] = book;
  const before = book[key];
  const entered: Contact = { name, email, enteredBy: user.id, enteredAt: ctx.deps.now() };
  book[key] = entered;
  ctx.audit.record({
    tenantId: ctx.tenantId,
    actorId: user.id,
    action: "contact.entered",
    subject: { type: "file", id: fileId },
    before: describe(before) === null ? null : `${CONTACT_LABELS[key]}: ${describe(before)}`,
    after: `${CONTACT_LABELS[key]}: ${describe(entered)} (entered by ${user.name})`,
  });
  return { ok: true, value: { key } };
}
