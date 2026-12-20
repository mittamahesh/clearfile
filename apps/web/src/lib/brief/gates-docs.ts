import { formatCents, formatShortDate, plural } from "../format";
import {
  accepted,
  allAccepted,
  centsOf,
  evidenceOf,
  gate,
  missing,
  places,
  reading,
  whenOf,
} from "./support";
import type { BriefInput, Evidence, Gate, Note } from "./types";

/** "2026-12-05" as "Dec 5", and anything else exactly as read (never repaired). */
const day = (value: string): string =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) ? formatShortDate(value) : value;

const money = (value: string | null): string | null => {
  const cents = centsOf(value);
  return cents === null ? null : formatCents(cents);
};

export function contractGate(i: BriefInput): Gate {
  const label = "Contract signed";
  const c = reading(i, "purchase-contract");
  if (c === null) {
    return missing(i, "contract", label, "purchase contract", "purchase-contract", "Processor");
  }
  const date = accepted(c, "contract_date");
  if (!allAccepted(c) || date === null) {
    return gate("contract", label, {
      state: "needs-you",
      sentence: "A value on the purchase contract needs a person to settle it.",
      action: {
        label: "Check the contract",
        href: places(i).review(c.documentId),
        who: "Processor",
        when: whenOf(i),
      },
    });
  }
  const price = money(accepted(c, "purchase_price")?.value ?? null);
  return gate("contract", label, {
    state: "clear",
    evidence: evidenceOf(i, c, date),
    sentence: `A purchase contract dated ${day(date.value ?? "")} is on file${price === null ? "" : ` for ${price}`}. The assistant reads its date, not the signatures.`,
    action: null,
  });
}

export function titleGate(i: BriefInput): Gate {
  const label = "Title commitment";
  const c = reading(i, "commitment");
  if (c === null) return missing(i, "title", label, "title commitment", "commitment", "Closer");
  const where = places(i);
  const open = (text: string, action: string): Gate =>
    gate("title", label, {
      state: "needs-you",
      sentence: text,
      action: { label: action, href: where.review(c.documentId), who: "Closer", when: whenOf(i) },
    });
  if (!allAccepted(c)) {
    return open(
      "A value on the title commitment needs a person to settle it.",
      "Check the commitment",
    );
  }
  const number = accepted(c, "commitment_number")?.value ?? "";
  const s = i.schedule;
  if (s === null) {
    return open(
      `Commitment ${number} is read, but its Schedule B could not be found in the text. Open it and list what is required and excepted.`,
      "Read Schedule B",
    );
  }
  const total = s.requirements.length + s.exceptions.length;
  if (total === 0) {
    return gate("title", label, {
      state: "clear",
      sentence: `Commitment ${number} lists no requirements and no exceptions in Schedule B.`,
      action: null,
    });
  }
  const notes: Note[] = [
    ...s.requirements.map((item) => ({
      text: `Requirement: ${plain(item.text)}`,
      evidence: evid(i, s.documentId, item),
    })),
    ...s.exceptions.map((item) => ({
      text: `Exception: ${plain(item.text)}`,
      evidence: evid(i, s.documentId, item),
    })),
  ];
  return gate("title", label, {
    state: "needs-you",
    sentence: `Commitment ${number} lists ${plural(s.requirements.length, "requirement")} and ${plural(s.exceptions.length, "exception")} in Schedule B. None are recorded as cleared.`,
    notes,
    action: {
      label: "Work through Schedule B",
      href: where.review(c.documentId),
      who: "Closer",
      when: whenOf(i),
    },
  });
}

const plain = (line: string): string => line.replace(/^\d+[.)]\s+/, "");

const evid = (
  i: BriefInput,
  documentId: string,
  item: { text: string; page: number },
): Evidence => ({
  quote: item.text,
  page: item.page,
  href: places(i).review(documentId),
});

/** The value each lien report line must have to be clear. Anything else, or unread, is not. */
const CLEAR: Record<string, { label: string; value: string }> = {
  tax_status_current_year: { label: "This year's property taxes", value: "paid" },
  prior_years_taxes_owed: { label: "Taxes owed for earlier years", value: "no" },
  utility_status: { label: "Utilities", value: "paid" },
  permit_status: { label: "Permits", value: "no-open-permits" },
  code_enforcement_status: { label: "Code enforcement", value: "none" },
  special_assessment_status: { label: "Special assessments", value: "none" },
};

/** Liens, taxes and city or county records, from the readers that exist. Unknown is not clear. */
export function liensGate(i: BriefInput): Gate {
  const label = "Liens, taxes and city or county";
  const lien = reading(i, "lien-search-report");
  const city = reading(i, "municipal-search-response");
  const tax = reading(i, "tax-bill");
  const where = places(i);
  if (lien === null) {
    const g = missing(i, "liens", label, "lien search report", "lien-search-report", "Processor");
    return city === null
      ? g
      : {
          ...g,
          sentence: `${g.sentence} A city or county reply is on file, but it does not replace it.`,
        };
  }
  const notes: Note[] = [];
  const problems: string[] = [];
  let first: Evidence | null = null;
  const note = (text: string, field: Parameters<typeof evidenceOf>[2], r = lien): void => {
    const evidence = evidenceOf(i, r, field);
    problems.push(text);
    notes.push(evidence === null ? { text } : { text, evidence });
    first ??= evidence;
  };
  for (const [key, want] of Object.entries(CLEAR)) {
    const f = lien.fields[key] ?? null;
    if (f === null || f.status !== "accepted") note(`${want.label}: not read with confidence.`, f);
    else if (f.value !== want.value) note(`${want.label}: ${f.value}.`, f);
  }
  if (city !== null) {
    const f = city.fields.finding ?? null;
    if (f === null || f.status !== "accepted")
      note("City or county reply: not read with confidence.", f, city);
    else if (f.value !== "none-found") note("City or county reply: it found items.", f, city);
  }
  const asOf = accepted(lien, "as_of_date")?.value;
  const when = asOf === undefined || asOf === null ? "" : ` of ${day(asOf)}`;
  const amount = money(accepted(tax, "tax_amount")?.value ?? null);
  const due = accepted(tax, "due_date")?.value;
  if (tax !== null && amount !== null) {
    notes.push({
      text: `Tax bill ${amount}${due === undefined || due === null ? "" : `, due ${day(due)}`}.`,
      evidence: evidenceOf(i, tax, accepted(tax, "tax_amount")) ?? undefined,
    } as Note);
  }
  if (problems.length > 0) {
    return gate("liens", label, {
      state: "needs-you",
      evidence: first,
      sentence: `Lien search${when}: ${problems.length === 1 ? "one thing needs" : `${problems.length} things need`} a look. ${problems[0] ?? ""}`,
      notes,
      action: {
        label: "Check the lien search",
        href: where.review(lien.documentId),
        who: "Processor",
        when: whenOf(i),
      },
    });
  }
  return gate("liens", label, {
    state: "clear",
    evidence: evidenceOf(i, lien, accepted(lien, "tax_status_current_year")),
    sentence: `Lien search${when}: this year's and earlier years' taxes, utilities, permits, code enforcement and special assessments are all clear. Recorded liens and judgments are not read here.`,
    notes,
    action: null,
  });
}
