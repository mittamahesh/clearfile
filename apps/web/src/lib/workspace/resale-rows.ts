import type { ResaleFieldType } from "@clearfile/ai";
import { parseMoney } from "@clearfile/rules";
import { type Fact, type FactState, typeOfPath, type WorkflowContext } from "@clearfile/workflows";
import { formatCents, formatFullDate, formatShortDate } from "../format";
import { actorName } from "./team";
import type { StatusTone } from "./types";

// One value of a resale package as the screen shows it: what it says, how far to trust it, the quote
// and page it stands on, what each read said, and who entered it if a person did.

export type CandidateRow = {
  read: number;
  display: string;
  quote: string | null;
  page: number | null;
  trusted: boolean;
  problem: string | null;
  /** The page's own spaced-out text for the quote, when the page's letters are spaced apart. */
  onPage: string | null;
};

export type FactRow = {
  path: string;
  label: string;
  type: ResaleFieldType;
  display: string;
  state: FactState;
  stateLabel: string;
  tone: StatusTone;
  quote: string | null;
  page: number | null;
  reason: string;
  candidates: CandidateRow[];
  entry: { by: string; on: string; note: string; was: string | null } | null;
  /** The answers to choose from, for a yes/no or a how-often value. Null for a typed value. */
  choices: string[] | null;
  mayEnter: boolean;
};

export const PERIOD_LABEL: Record<string, string> = {
  monthly: "Monthly",
  quarterly: "Quarterly",
  "semi-annually": "Semi-annually",
  annually: "Annually",
};

/** How a value reads on the screen. A value that does not parse is shown as it came, never repaired. */
export function showValue(type: ResaleFieldType, value: string): string {
  switch (type) {
    case "money": {
      const cents = parseMoney(value);
      return cents.ok ? formatCents(cents.value) : value;
    }
    case "date":
      return /^\d{4}-\d{2}-\d{2}$/.test(value) ? formatFullDate(value) : value;
    case "yes-no":
      return value === "yes" ? "Yes" : value === "no" ? "No" : value;
    case "period":
      return PERIOD_LABEL[value] ?? value;
    default:
      return value;
  }
}

const STATES: Record<FactState, { label: string; tone: StatusTone }> = {
  accepted: { label: "Two reads agree", tone: "clear" },
  entered: { label: "Entered by a person", tone: "clear" },
  "needs-person": { label: "Needs a person", tone: "review" },
  unknown: { label: "Unknown", tone: "held" },
};

const CHOICES: Partial<Record<ResaleFieldType, string[]>> = {
  "yes-no": ["yes", "no"],
  period: ["monthly", "quarterly", "semi-annually", "annually"],
};

export function rowOf(
  ctx: WorkflowContext,
  fact: Fact,
  type: ResaleFieldType,
  mayEnter: boolean,
): FactRow {
  const state = STATES[fact.state];
  const entry =
    fact.entry === null
      ? null
      : {
          by: actorName(ctx, fact.entry.by),
          on: formatShortDate(fact.entry.at.slice(0, 10)),
          note: fact.entry.note,
          was: fact.entry.was === null ? null : showValue(type, fact.entry.was),
        };
  const display =
    fact.value !== null
      ? showValue(type, fact.value)
      : fact.state === "unknown"
        ? "Unknown"
        : "Needs a person";
  return {
    path: fact.path,
    label: fact.label,
    type,
    display,
    state: fact.state,
    stateLabel: state.label,
    tone: state.tone,
    quote: fact.state === "accepted" ? fact.quote : null,
    page: fact.state === "accepted" ? fact.page : null,
    reason: fact.reason,
    candidates: fact.candidates.map((candidate) => ({
      read: candidate.readIndex + 1,
      display: showValue(type, candidate.value),
      quote: candidate.quote,
      page: candidate.page,
      trusted: candidate.verified,
      problem: candidate.problem,
      onPage: candidate.onPage ?? null,
    })),
    entry,
    choices: CHOICES[type] ?? null,
    mayEnter: mayEnter && typeOfPath(fact.path) !== null,
  };
}
