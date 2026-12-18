import type { DocumentKind as AiKind, DocumentInput, InboundEmail } from "@clearfile/ai";
import type { Document, DocumentKind } from "@clearfile/core";
import {
  type DocumentFixture,
  type EmailFixture,
  type DocumentKind as FixtureKind,
  getDocument,
  getEmail,
} from "@clearfile/fixtures";

const CORE_KIND: Record<FixtureKind, DocumentKind> = {
  "payoff-letter": "payoff-letter",
  commitment: "commitment",
  "wire-instructions": "wire-instructions",
  "hoa-statement": "hoa-letter",
  "tax-bill": "other",
  "recording-fees": "other",
  "purchase-contract": "purchase-contract",
  "lien-search-report": "other",
  "municipal-search-response": "other",
  "assessor-record": "other",
};

/** Core's document kinds have no tax bill, recording-fee schedule or lien search document, so those become "other". */
export function toCoreKind(kind: FixtureKind): DocumentKind {
  return CORE_KIND[kind];
}

/**
 * The AI kind for a stored document, or null when the AI cannot read it.
 * "other" is told apart by the label printed on its first page.
 */
export function aiKindOf(doc: Document): AiKind | null {
  switch (doc.kind) {
    case "payoff-letter":
    case "commitment":
    case "wire-instructions":
    case "purchase-contract":
      return doc.kind;
    case "hoa-letter":
      return "hoa-statement";
    case "other": {
      const text = (doc.pages[0] ?? []).join("\n");
      if (text.includes("Total tax due:")) return "tax-bill";
      return text.includes("Estimated recording fees:") ? "recording-fees" : null;
    }
    default:
      return null;
  }
}

export function toDocumentInput(doc: Document, kind: AiKind): DocumentInput {
  return { id: doc.id, kind, pages: doc.pages.map((lines, i) => ({ page: i + 1, lines })) };
}

/** A document that arrives with an email, before it is attached to any file. */
export type Attachment = Omit<Document, "tenantId" | "fileId">;

export interface InboundMail extends InboundEmail {
  receivedAt: string;
  attachments: Attachment[];
}

export function attachmentFromFixture(fixture: DocumentFixture): Attachment {
  return {
    id: fixture.id,
    kind: toCoreKind(fixture.kind),
    pages: fixture.pages.map((page) => [...page.lines]),
  };
}

export function mailFromFixture(fixture: EmailFixture): InboundMail {
  return {
    id: fixture.id,
    from: fixture.from,
    subject: fixture.subject,
    body: fixture.body,
    receivedAt: fixture.receivedAt,
    attachments: fixture.attachmentDocumentIds.map((id) => attachmentFromFixture(getDocument(id))),
  };
}

/** A fixture email by id, shaped as the inbox receives it. */
export function fixtureMail(emailId: string): InboundMail {
  return mailFromFixture(getEmail(emailId));
}
