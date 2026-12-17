import type { DocumentKind } from "./types";

export type FieldType = "money" | "date" | "text" | "routing" | "last4";

export type FieldDef = {
  key: string;
  label: string;
  type: FieldType;
  hint: string;
  /** At least one must match the quote, so a number quoted from the wrong line is not trusted. */
  cues: readonly RegExp[];
};

const f = (
  key: string,
  label: string,
  type: FieldType,
  hint: string,
  ...cues: RegExp[]
): FieldDef => ({ key, label, type, hint, cues });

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
      /pay to|payable|payee|beneficiary|remit/i,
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
      "The regular monthly dues.",
      /monthly|assessment|dues/i,
    ),
    f(
      "balance_due",
      "Total balance due",
      "money",
      "The total balance owed today.",
      /balance|due|owed/i,
    ),
    f("payee_name", "Payee name", "text", "Who to make payment to.", /pay to|payable|payee/i),
  ],
  "tax-bill": [
    f("parcel_number", "Parcel number", "text", "The parcel number as printed.", /parcel/i),
    f("tax_amount", "Total tax due", "money", "The total tax amount due.", /tax/i),
    f("due_date", "Due date", "date", "The date the tax is due.", /due/i),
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
    f("buyer_name", "Buyer name", "text", "The buyer's name as printed.", /buyer|purchaser/i),
    f("purchase_price", "Purchase price", "money", "The purchase price.", /price/i),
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

export function normaliseValue(type: FieldType, raw: string): Normalised {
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
    case "text": {
      const collapsed = text.replace(/\s+/g, " ");
      return collapsed ? { ok: true, value: collapsed } : bad("empty text");
    }
  }
}
