import type { FieldChoice, FieldDef, FieldType } from "./field-def";
import { LIEN_KIND_FIELDS } from "./fields-liens";
import type { DocumentKind } from "./types";

export type { FieldChoice, FieldDef, FieldType };

const f = (
  key: string,
  label: string,
  type: FieldType,
  hint: string,
  ...cues: RegExp[]
): FieldDef => ({ key, label, type, hint, cues });

/** The ways an assessment frequency is written. "unknown" is never an answer: it is null. */
export const FREQUENCY_CHOICES: readonly FieldChoice[] = [
  { value: "monthly", pattern: /\b(?:monthly|per month|every month|a month|each month)\b/i },
  { value: "quarterly", pattern: /\b(?:quarterly|per quarter|every quarter|each quarter)\b/i },
  {
    value: "semi-annually",
    pattern: /\b(?:semi[- ]?annual(?:ly)?|twice (?:a|per) year|every six months)\b/i,
  },
  {
    value: "annually",
    pattern:
      /(?<!semi[- ]?|twice )\b(?:annual(?:ly)?|yearly|per year|every year|a year|each year)\b/i,
  },
];

/** The choices a quote shows. A quote that shows two different ones proves neither. */
export function choicesIn(choices: readonly FieldChoice[], text: string): string[] {
  return choices.filter((choice) => choice.pattern.test(text)).map((choice) => choice.value);
}

/** The choice whose own name is the whole answer ("no-open-permits", "No open permits"). */
function exactChoice(choices: readonly FieldChoice[], text: string): string | null {
  const wanted = text
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-");
  return choices.find((choice) => choice.value === wanted)?.value ?? null;
}

const ROUTING = f(
  "routing_number",
  "Routing number",
  "routing",
  "The 9-digit ABA routing number exactly as printed. If any digit is smudged or missing, return null.",
  /routing|aba|rtn/i,
);
const ACCOUNT = f(
  "account_last_four",
  "Account number, last four digits",
  "last4",
  "Only the last four digits of the account number, exactly four digits.",
  /account|acct/i,
);

export const FIELDS_BY_KIND: Record<DocumentKind, readonly FieldDef[]> = {
  ...LIEN_KIND_FIELDS,
  "payoff-letter": [
    f(
      "payoff_amount",
      "Total payoff amount",
      "money",
      "The total amount needed to pay the loan off, not the principal.",
      /payoff/i,
    ),
    f(
      "per_diem",
      "Per diem interest",
      "money",
      "Daily interest added after the good-through date.",
      /per diem|daily/i,
    ),
    f(
      "good_through_date",
      "Good-through date",
      "date",
      "The last date the payoff amount is valid.",
      /good through|valid through|expires|expiration/i,
    ),
    f(
      "payee_name",
      "Payee name",
      "text",
      "Who the money is paid to.",
      /pay to|payable|payee|beneficiary|remit|make checks?/i,
    ),
    ROUTING,
    ACCOUNT,
    f("loan_number", "Loan number", "text", "The loan number as printed.", /loan/i),
  ],
  commitment: [
    f(
      "commitment_number",
      "Commitment number",
      "text",
      "The commitment number as printed.",
      /commitment/i,
    ),
    f("effective_date", "Effective date", "date", "The commitment effective date.", /effective/i),
    f(
      "proposed_insured",
      "Proposed insured",
      "text",
      "The proposed insured's name as printed.",
      /insured/i,
    ),
    f(
      "policy_amount",
      "Amount of insurance",
      "money",
      "The amount of insurance.",
      /insurance|policy/i,
    ),
  ],
  "wire-instructions": [
    f(
      "beneficiary_name",
      "Beneficiary name",
      "text",
      "Who receives the wire.",
      /beneficiary|pay to|payee/i,
    ),
    f("bank_name", "Bank name", "text", "The receiving bank.", /bank/i),
    ROUTING,
    ACCOUNT,
  ],
  "hoa-statement": [
    f(
      "monthly_dues",
      "Regular monthly assessment",
      "money",
      "The regular recurring assessment amount exactly as printed. Never convert between monthly, quarterly and annual amounts: how often it is charged is a separate field.",
      /monthly|assessment|dues/i,
    ),
    {
      ...f(
        "assessment_frequency",
        "How often the assessment is charged",
        "choice",
        "How often the regular assessment is charged. Answer exactly one of: monthly, quarterly, semi-annually, annually. Return null if the document does not say. Never assume monthly.",
        /frequen|monthly|quarterly|semi[- ]?annual|annual|yearly|per (?:month|quarter|year)|billed|charged|assessment/i,
      ),
      choices: FREQUENCY_CHOICES,
    },
    f(
      "balance_due",
      "Total balance due",
      "money",
      "The total balance owed today.",
      /balance|due|owed|outstanding|amount due/i,
    ),
    {
      ...f(
        "payee_name",
        "Payee name",
        "text",
        "Who to make payment to.",
        /pay to|\bpay\b|payable|payee|remit|make checks?|association/i,
      ),
      headingCues: [/association|homeowners/i],
    },
  ],
  "tax-bill": [
    {
      ...f(
        "parcel_number",
        "Parcel number",
        "text",
        "The parcel number as printed.",
        /parcel|account number|alt\.? key|folio|\bapn\b/i,
      ),
      headingCues: [/parcel/i],
    },
    f(
      "tax_amount",
      "Total tax due",
      "money",
      "The total tax amount due.",
      /tax|amount due|total due|assessments/i,
    ),
    {
      ...f(
        "due_date",
        "Due date",
        "date",
        "The date the tax is due. If the bill shows several dates depending on when it is paid, return null.",
        /due|postmarked|delinquent|pay by|good through/i,
      ),
      holdWhenSeveralDates: true,
    },
  ],
  "recording-fees": [
    f(
      "fee_estimate",
      "Estimated recording fees",
      "money",
      "The estimated recording fees.",
      /estimat/i,
    ),
    f("fee_final", "Final recording fees", "money", "The final recording fees.", /final/i),
  ],
  "purchase-contract": [
    f(
      "property_address",
      "Property address",
      "text",
      "The street address of the property being sold, as printed, with city and state if they are on the same line.",
      /property|address|premises/i,
    ),
    f(
      "buyer_name",
      "Buyer name",
      "text",
      "The buyer's name as printed. If there are several buyers, all of them as printed on the same line.",
      /buyer|purchaser/i,
    ),
    f(
      "seller_name",
      "Seller name",
      "text",
      "The seller's name as printed. If there are several sellers, all of them as printed on the same line.",
      /seller/i,
    ),
    f("purchase_price", "Purchase price", "money", "The purchase price.", /price/i),
    {
      ...f(
        "earnest_money",
        "Earnest money",
        "money",
        "The earnest money deposit. If the contract gives no amount, return null.",
        /earnest|deposit/i,
      ),
      optional: true,
    },
    {
      ...f(
        "contract_date",
        "Contract date",
        "date",
        "The date the contract was made or signed, not the closing date. If it is not printed, return null.",
        /contract date|dated|effective date|executed/i,
      ),
      optional: true,
    },
    f(
      "closing_date",
      "Closing date",
      "date",
      "The closing date. If the contract names more than one date, return null.",
      /clos/i,
    ),
  ],
};

export type Normalised = { ok: true; value: string } | { ok: false; reason: string };

const bad = (reason: string): Normalised => ({ ok: false, reason });

function isRealDate(y: number, m: number, d: number): boolean {
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** Canonical money: no symbol, no commas, always two decimals. Strings only, never floats. */
export function canonicalMoney(raw: string): string | null {
  const cleaned = raw.replace(/[$,\s]/g, "");
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) return null;
  const whole = (match[1] ?? "0").replace(/^0+(?=\d)/, "");
  return `${whole}.${(match[2] ?? "").padEnd(2, "0")}`;
}

export function normaliseValue(
  type: FieldType,
  raw: string,
  choices?: readonly FieldChoice[],
): Normalised {
  const text = raw.trim();
  switch (type) {
    case "money": {
      const money = canonicalMoney(text);
      return money ? { ok: true, value: money } : bad("not a plain amount");
    }
    case "date": {
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
      if (!match || !isRealDate(Number(match[1]), Number(match[2]), Number(match[3]))) {
        return bad("not an ISO date (YYYY-MM-DD)");
      }
      return { ok: true, value: text };
    }
    case "routing": {
      const digits = text.replace(/[\s-]/g, "");
      if (!/^\d{9}$/.test(digits)) return bad("a routing number must be exactly 9 digits");
      return { ok: true, value: digits };
    }
    case "last4": {
      const digits = text.replace(/[\s-]/g, "");
      if (!/^\d{4}$/.test(digits)) return bad("expected exactly 4 digits");
      return { ok: true, value: digits };
    }
    case "choice": {
      const exact = exactChoice(choices ?? [], text);
      if (exact !== null) return { ok: true, value: exact };
      const found = choicesIn(choices ?? [], text);
      const only = found.length === 1 ? found[0] : undefined;
      return only === undefined ? bad("not one of the allowed answers") : { ok: true, value: only };
    }
    case "text": {
      const collapsed = text.replace(/\s+/g, " ");
      return collapsed ? { ok: true, value: collapsed } : bad("empty text");
    }
  }
}
