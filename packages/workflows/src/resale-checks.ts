import { ATTACHMENT_LABELS, type AttachmentKind, REQUIRED_ATTACHMENTS } from "@clearfile/ai";
import { formatMoney, parseMoney } from "@clearfile/rules";
import { type DuplicateRun, findDuplicates } from "./resale-duplicates";
import type { ResaleFacts } from "./resale-facts";
import { type TransferFees, transferFeeTotal } from "./resale-fees";
import type { ResaleFlag } from "./resale-flags";
import { type PolicyStatus, policyStatus } from "./resale-insurance";
import { paymentFlags } from "./resale-payees";

export type ChecklistRow = {
  kind: AttachmentKind;
  label: string;
  /** "seen": both reads found it with its title on the page. Anything else is "not seen". */
  status: "seen" | "not-seen";
  /** "pages 8 to 9", or null when it was not seen. */
  pages: string | null;
  /** Said when only one read saw something: a person should look. */
  note: string | null;
};

export type ResaleChecks = {
  certificateSeen: boolean;
  checklist: ChecklistRow[];
  duplicates: DuplicateRun[];
  insurance: PolicyStatus[];
  transferFees: TransferFees;
  flags: ResaleFlag[];
};

export type CheckContext = {
  /** Today, YYYY-MM-DD. Passed in so a test can set it; never read from the clock here. */
  today: string;
  closingDate: string | null;
};

const pageRange = (from: number, to: number): string =>
  from === to ? `page ${from}` : `pages ${from} to ${to}`;

function buildChecklist(facts: ResaleFacts): ChecklistRow[] {
  return REQUIRED_ATTACHMENTS.map((kind) => {
    const found = facts.documents.filter((doc) => doc.kind === kind);
    const confirmed = found.find((doc) => doc.confirmedBy >= 2);
    const label = ATTACHMENT_LABELS[kind];
    if (confirmed !== undefined) {
      return {
        kind,
        label,
        status: "seen",
        pages: pageRange(confirmed.firstPage, confirmed.lastPage),
        note: null,
      };
    }
    const maybe = found[0];
    return {
      kind,
      label,
      status: "not-seen",
      pages: null,
      note:
        maybe === undefined
          ? null
          : `Only one of two reads saw something like this, on page ${maybe.titlePage}. Look at that page.`,
    };
  });
}

function duplicateFlags(runs: DuplicateRun[]): ResaleFlag[] {
  return runs.map((run) => ({
    code: "duplicate-pages",
    severity: "info",
    title: "A document appears more than once",
    detail: `${pageRange(run.from, run.to)} repeat ${pageRange(run.ofFrom, run.ofTo)}. Values are read from the first copy; a person should check the copies do not differ.`,
    evidence: [],
  }));
}

function insuranceFlags(statuses: PolicyStatus[]): ResaleFlag[] {
  return statuses.flatMap((status): ResaleFlag[] => {
    if (status.code === "in-force") return [];
    const high = status.code === "expired" || status.code === "expires-before-closing";
    return [
      {
        code: `insurance-${status.code}`,
        severity: high ? "high" : "medium",
        title: `${status.label} policy: ${INSURANCE_TITLE[status.code]}`,
        detail: status.note,
        evidence: [],
      },
    ];
  });
}

const INSURANCE_TITLE: Record<Exclude<PolicyStatus["code"], "in-force">, string> = {
  expired: "expired",
  "expires-before-closing": "ends before closing",
  "expiring-soon": "ends soon",
  unknown: "end date not known",
};

const cents = (text: string | null): number | null => {
  const parsed = text === null ? null : parseMoney(text);
  return parsed?.ok ? parsed.value : null;
};

function dollars(amount: number): string {
  const text = formatMoney(amount);
  return text.ok ? text.value : "an amount";
}

function totalDueFlags(facts: ResaleFacts): ResaleFlag[] {
  const due = facts.certificate.total_due_unpaid;
  const regular = facts.certificate.regular_assessment_amount;
  const period = facts.certificate.regular_assessment_period;
  if (due === undefined || regular === undefined) return [];
  const owed = cents(due.value);
  const each = cents(regular.value);
  if (owed === null || each === null) {
    return [
      {
        code: "total-due-not-compared",
        severity: "info",
        title: "Total due was not compared with the regular assessment",
        detail:
          "Either the total due and unpaid or the regular assessment is not known, so they were not compared. Nothing is assumed to be zero.",
        evidence: [],
      },
    ];
  }
  if (owed <= each) return [];
  const every = period?.value === null || period === undefined ? "" : ` ${period.value}`;
  return [
    {
      code: "total-due-over-one-period",
      severity: "high",
      title: "More than one regular assessment is due and unpaid",
      detail: `The certificate says ${dollars(owed)} is due and unpaid, which is more than one regular assessment of ${dollars(each)}${every}. Ask for the ledger and a figure for the closing date.`,
      evidence: [due, regular].map((fact) => ({
        label: fact.label,
        value: fact.value,
        quote: fact.quote,
        page: fact.page,
      })),
    },
  ];
}

function boxFlags(facts: ResaleFacts): ResaleFlag[] {
  return ["first_refusal", "foreclosure_allowed"].flatMap((key): ResaleFlag[] => {
    const fact = facts.certificate[key];
    if (fact === undefined) return [];
    if (fact.value === null) {
      return [
        {
          code: `box-unclear-${key}`,
          severity: "medium",
          title: `Checked box unclear: ${fact.label.toLowerCase()}`,
          detail:
            "The checked box could not be read with certainty, so the answer is unknown. A person must look at the page.",
          evidence: [],
        },
      ];
    }
    if (key === "first_refusal" && fact.value === "yes") {
      return [
        {
          code: "first-refusal-yes",
          severity: "medium",
          title: "The property is subject to a right of first refusal",
          detail: "Tell the title officer. The sale may need a waiver before it can close.",
          evidence: [{ label: fact.label, value: fact.value, quote: fact.quote, page: fact.page }],
        },
      ];
    }
    return [];
  });
}

/**
 * Every deterministic check on a resale package. The AI only read the values; these checks decide.
 * Nothing here marks anything verified, sends anything or moves money. `today` is passed in.
 */
export function checkResale(
  facts: ResaleFacts,
  pages: readonly (readonly string[])[],
  context: CheckContext,
): ResaleChecks {
  const certificateSeen = facts.documents.some(
    (doc) => doc.kind === "resale-certificate" && doc.confirmedBy >= 2,
  );
  const duplicates = findDuplicates(pages);
  const insurance = facts.policies.map((policy) =>
    policyStatus(policy, {
      today: context.today,
      closingDate: context.closingDate,
      certificateDate: facts.certificateDate.value,
    }),
  );
  const transferFees = transferFeeTotal(facts.fees);
  const flags: ResaleFlag[] = [
    ...(certificateSeen
      ? []
      : [
          {
            code: "certificate-not-seen",
            severity: "high" as const,
            title: "The resale certificate form was not seen in this package",
            detail:
              "Both reads did not find the Subdivision Information, including Resale Certificate form. Check the package yourself before relying on any value here.",
            evidence: [],
          },
        ]),
    ...paymentFlags(facts),
    ...totalDueFlags(facts),
    ...insuranceFlags(insurance),
    ...boxFlags(facts),
    ...duplicateFlags(duplicates),
  ];
  return {
    certificateSeen,
    checklist: buildChecklist(facts),
    duplicates,
    insurance,
    transferFees,
    flags,
  };
}
