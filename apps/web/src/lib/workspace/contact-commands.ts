import type { User } from "@clearfile/core";
import {
  CONTACT_KEYS,
  CONTACT_LABELS,
  type ContactInput,
  type DemoRuntime,
  enterContact,
  shortDate,
  type WorkflowContext,
} from "@clearfile/workflows";
import { actorName } from "./team";

/** What the contacts form shows after it ran. It holds words only, never what was typed. */
export type ContactState = {
  ok: boolean;
  message: string;
  problems: Record<string, string>;
} | null;

export function saveContact(
  rt: DemoRuntime,
  actor: User,
  fileId: string,
  input: ContactInput,
): NonNullable<ContactState> {
  const saved = enterContact(rt.ctx, actor, fileId, input);
  if (saved.ok) {
    return {
      ok: true,
      message: `Saved. ${CONTACT_LABELS[saved.value.key]} is on the file.`,
      problems: {},
    };
  }
  return {
    ok: false,
    message: saved.reason,
    problems: Object.fromEntries(
      Object.entries(saved.problems).filter((p): p is [string, string] => p[1] !== undefined),
    ),
  };
}

export type ContactRow = { key: string; label: string; name: string; email: string; entry: string };

/** The contacts a file has, in the order of the form's choices, with who entered each. */
export function contactRows(ctx: WorkflowContext, fileId: string): ContactRow[] {
  const book = ctx.ledger.contacts[fileId] ?? {};
  return CONTACT_KEYS.flatMap((key) => {
    const contact = book[key];
    if (contact === undefined) return [];
    const entry =
      contact.enteredBy === undefined || contact.enteredAt === undefined
        ? "Came with the order."
        : `Entered by ${actorName(ctx, contact.enteredBy)} on ${shortDate(contact.enteredAt.slice(0, 10))}.`;
    return [{ key, label: CONTACT_LABELS[key], name: contact.name, email: contact.email, entry }];
  });
}

export const CONTACT_CHOICES = CONTACT_KEYS.map((key) => ({ key, label: CONTACT_LABELS[key] }));
