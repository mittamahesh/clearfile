import type { User } from "@clearfile/core";
import { CONTACT_LABELS, type ContactResult, enterContact } from "./contacts";
import { resaleOf } from "./resale";
import { buildFacts, type Fact } from "./resale-facts";
import { readingOf, type WorkflowContext } from "./state";

/**
 * Contacts the documents on a file name, offered to a person to confirm. A suggestion is only a
 * name (and an email when the document printed one) with the quote and page it came from. It is
 * never saved on its own: one click by a person saves it as that person's entry. A phone number is
 * never suggested, because the number kept for call-backs is typed by a person (the money gate).
 */
export type SuggestableKey = "hoa" | "payoffLender";

export type ContactSuggestion = {
  key: SuggestableKey;
  label: string;
  name: string;
  /** The email the document printed, or null: then the person types it before saving. */
  email: string | null;
  source: { document: string; quote: string; page: number };
};

const settled = (fact: Fact | undefined): fact is Fact & { value: string } =>
  fact !== undefined &&
  (fact.state === "accepted" || fact.state === "entered") &&
  fact.value !== null &&
  fact.value !== "";

function fromReading(
  ctx: WorkflowContext,
  fileId: string,
  aiKind: "payoff-letter" | "hoa-statement",
  key: SuggestableKey,
): ContactSuggestion | null {
  const reading = readingOf(ctx, fileId, aiKind);
  const value = reading?.fields.payee_name?.value;
  if (reading === undefined || value?.status !== "accepted" || typeof value.value !== "string") {
    return null;
  }
  const document = ctx.ledger.docMeta[reading.documentId]?.upload?.fileName ?? "a document";
  return {
    key,
    label: CONTACT_LABELS[key],
    name: value.value,
    email: null,
    source: { document, quote: value.quote, page: value.page },
  };
}

/** The managing agent of a read resale package, with the email when the certificate printed one. */
function fromResale(ctx: WorkflowContext, fileId: string): ContactSuggestion | null {
  const record = resaleOf(ctx, fileId);
  if (record === undefined) return null;
  const { certificate } = buildFacts(record);
  const name = certificate.agent_name;
  if (!settled(name) || name.quote === null || name.page === null) return null;
  const email = certificate.agent_email;
  return {
    key: "hoa",
    label: CONTACT_LABELS.hoa,
    name: name.value,
    email: settled(email) ? email.value : null,
    source: { document: record.fileName, quote: name.quote, page: name.page },
  };
}

/** What the documents on a file suggest, for the contacts the file does not have yet. */
export function suggestContacts(ctx: WorkflowContext, fileId: string): ContactSuggestion[] {
  const book = ctx.ledger.contacts[fileId] ?? {};
  const found = [
    fromReading(ctx, fileId, "payoff-letter", "payoffLender"),
    fromResale(ctx, fileId) ?? fromReading(ctx, fileId, "hoa-statement", "hoa"),
  ];
  return found.filter((s): s is ContactSuggestion => s !== null && book[s.key] === undefined);
}

/**
 * A person confirms one suggestion. The name is the one the document proves (read again here, never
 * taken from the browser); the email is the one the document printed, or the one the person typed.
 * It is saved like any contact a person enters, and the audit trail notes where the name came from.
 */
export function confirmSuggestion(
  ctx: WorkflowContext,
  user: User,
  fileId: string,
  key: string,
  typedEmail: string,
): ContactResult {
  const suggestion = suggestContacts(ctx, fileId).find((s) => s.key === key);
  if (suggestion === undefined) {
    return { ok: false, reason: "That suggestion is no longer available.", problems: {} };
  }
  const saved = enterContact(ctx, user, fileId, {
    key: suggestion.key,
    name: suggestion.name,
    email: suggestion.email ?? typedEmail,
  });
  if (saved.ok) {
    ctx.audit.record({
      tenantId: ctx.tenantId,
      actorId: user.id,
      action: "contact.suggestion-confirmed",
      subject: { type: "file", id: fileId },
      before: null,
      after: `${suggestion.label}: name from ${suggestion.source.document}, page ${suggestion.source.page} (confirmed by ${user.name})`,
    });
  }
  return saved;
}
