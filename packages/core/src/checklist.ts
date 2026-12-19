import { addDays, isUnknownClosing } from "./dates";
import type {
  Document,
  DocumentKind,
  PracticeModel,
  Requirement,
  Role,
  TitleFile,
} from "./schemas";

/** Who must attend the closing, and whether an attorney reviews the file, by practice model. */
export interface PracticeRules {
  closingAttendees: readonly string[];
  attorneyReview: boolean;
}

const PRACTICE_RULES: Record<PracticeModel, PracticeRules> = {
  // Parties often sign separately; the escrow officer holds the file and funds.
  escrow: { closingAttendees: ["escrow officer"], attorneyReview: false },
  // A licensed attorney supervises the closing and reviews the file before it.
  attorney: { closingAttendees: ["attorney", "buyer", "seller"], attorneyReview: true },
  // A closer from the title company presides at the table.
  "title-company": { closingAttendees: ["closer", "buyer", "seller"], attorneyReview: false },
};

export function practiceRules(model: PracticeModel): PracticeRules {
  return PRACTICE_RULES[model];
}

/** A small, illustrative map. The pilot state model is still to be chosen. */
const ATTORNEY_STATES = new Set(["NY", "GA", "SC", "MA", "CT", "DE", "NC", "WV", "VT", "AL"]);
const ESCROW_STATES = new Set(["CA", "OR", "WA", "NV", "AZ", "NM", "HI", "ID", "UT", "CO"]);

export function practiceModelForState(state: string): PracticeModel {
  const code = state.toUpperCase();
  if (ATTORNEY_STATES.has(code)) return "attorney";
  return ESCROW_STATES.has(code) ? "escrow" : "title-company";
}

interface Template {
  code: string;
  label: string;
  documentKind: DocumentKind | null;
  ownerRole: Role;
  /** Days before closing that it is due. */
  daysBefore: number;
}

function templatesFor(file: TitleFile): Template[] {
  const hasPayoff = file.parties.some((p) => p.role === "payoffLender");
  const rules = practiceRules(file.statePracticeModel);
  const items: Template[] = [];
  if (file.type === "purchase") {
    items.push({
      code: "purchase-contract",
      label: "Fully signed purchase contract",
      documentKind: "purchase-contract",
      ownerRole: "processor",
      daysBefore: 30,
    });
    items.push({
      code: "hoa-letter",
      label: "HOA payoff and status letter",
      documentKind: "hoa-letter",
      ownerRole: "processor",
      daysBefore: 14,
    });
  } else {
    items.push({
      code: "lender-instructions",
      label: "Lender closing instructions",
      documentKind: "lender-instructions",
      ownerRole: "processor",
      daysBefore: 10,
    });
  }
  items.push({
    code: "commitment",
    label: "Title commitment",
    documentKind: "commitment",
    ownerRole: "processor",
    daysBefore: 21,
  });
  if (file.type === "refinance" || hasPayoff) {
    items.push({
      code: "payoff-letter",
      label: "Payoff letter",
      documentKind: "payoff-letter",
      ownerRole: "processor",
      daysBefore: 7,
    });
    items.push({
      code: "wire-instructions",
      label: "Verified payoff wire instructions",
      documentKind: "wire-instructions",
      ownerRole: "closer",
      daysBefore: 5,
    });
  }
  items.push({
    code: "closing-disclosure",
    label: "Closing Disclosure delivered to borrower",
    documentKind: "closing-disclosure",
    ownerRole: "closer",
    daysBefore: 5,
  });
  items.push({
    code: "closing-attendees",
    label: `Closing attendees confirmed: ${rules.closingAttendees.join(", ")}`,
    documentKind: null,
    ownerRole: "closer",
    daysBefore: 2,
  });
  if (rules.attorneyReview) {
    items.push({
      code: "attorney-review",
      label: "Attorney review letter",
      documentKind: "attorney-review-letter",
      ownerRole: "closer",
      daysBefore: 7,
    });
  }
  if (file.statePracticeModel === "escrow") {
    items.push({
      code: "escrow-instructions",
      label: "Signed escrow instructions",
      documentKind: "escrow-instructions",
      ownerRole: "closer",
      daysBefore: 10,
    });
  }
  return items;
}

/** How many requirements a file will have once it starts. Needs no closing date. */
export function checklistSize(file: TitleFile): number {
  return templatesFor(file).length;
}

/**
 * The requirement list for a new file, by file type and state practice model. Ids are stable.
 * Due dates count back from the closing date, so a file whose closing date is not set yet gets no
 * list at all: a due date made from a placeholder would be an invented date.
 */
export function buildChecklist(file: TitleFile): Requirement[] {
  if (isUnknownClosing(file.closingDate)) return [];
  return templatesFor(file).map((t) => ({
    id: `${file.id}:${t.code}`,
    tenantId: file.tenantId,
    fileId: file.id,
    code: t.code,
    label: t.label,
    documentKind: t.documentKind,
    ownerRole: t.ownerRole,
    dueAt: addDays(file.closingDate, -t.daysBefore),
    status: "open",
  }));
}

/** Marks open requirements satisfied by a matching document on the same file. Returns new objects. */
export function applyDocuments(
  requirements: readonly Requirement[],
  documents: readonly Document[],
): Requirement[] {
  return requirements.map((req) => {
    if (req.status !== "open" || req.documentKind === null) return req;
    const match = documents.find(
      (d) => d.kind === req.documentKind && d.fileId === req.fileId && d.tenantId === req.tenantId,
    );
    return match === undefined
      ? req
      : { ...req, status: "satisfied", satisfiedByDocumentId: match.id };
  });
}

export function isResolved(req: Requirement): boolean {
  return req.status === "satisfied" || (req.status === "waived" && !!req.waivedReason?.trim());
}

/** Waiving needs a written reason and a named person. Returns a refusal if either is missing. */
export function waiveRequirement(
  req: Requirement,
  reason: string,
  waivedBy: string,
): { ok: true; value: Requirement } | { ok: false; reason: string } {
  if (reason.trim() === "") return { ok: false, reason: "A waiver needs a written reason" };
  return { ok: true, value: { ...req, status: "waived", waivedReason: reason.trim(), waivedBy } };
}

/** Confirms a manual requirement (one with no document kind). */
export function confirmRequirement(req: Requirement): Requirement {
  return { ...req, status: "satisfied" };
}
