import { checkRoutingNumber, parseMoney } from "@clearfile/rules";

/**
 * Checks for what a person types in the "Payoff and payment details" section. Pure functions: they
 * only say what is wrong, in plain words, and never change or repair a value. A problem sentence
 * never repeats what was typed, so a routing or account number cannot leak through an error.
 */

const NAME_LIMIT = 120;
const SOURCE_LIMIT = 160;
/** A phone needs ten digits for the money gate to accept a call to it (see core's checkCallBack). */
const PHONE_MIN_DIGITS = 10;
const PHONE_MAX_DIGITS = 15;
const ACCOUNT_MIN_DIGITS = 4;
const ACCOUNT_MAX_DIGITS = 17;
/** The most a typed payoff may be, in cents: $999,999,999.99. A typo of extra digits is refused. */
const MAX_PAYOFF_CENTS = 99_999_999_999;

export type Checked<T, K extends string> =
  { ok: true; value: T } | { ok: false; problems: Partial<Record<K, string>> };

const hasControlCharacters = (text: string): boolean =>
  [...text].some((ch) => ch < " " || ch === "\u007f");

const squash = (text: string): string => text.replace(/\s+/g, " ").trim();

/** Text that may be empty (when `required` is false). Returns the cleaned text and a problem, if any. */
function cleanText(
  raw: string,
  label: string,
  limit: number,
  required: boolean,
): [string, string | null] {
  if (hasControlCharacters(raw.replace(/\s/g, " "))) {
    return ["", `${label} has a character we cannot use.`];
  }
  const text = squash(raw);
  if (text === "") return ["", required ? `Enter ${label.toLowerCase()}.` : null];
  if (text.length > limit)
    return [text, `${label} is too long. Keep it under ${limit} characters.`];
  return [text, null];
}

/** A phone number as typed, if it is a real-looking one. Digits count, not spelling. */
function cleanPhone(raw: string, label: string, required: boolean): [string, string | null] {
  const text = squash(raw);
  if (text === "") return ["", required ? `Enter ${label.toLowerCase()}.` : null];
  if (!/^\+?[0-9()\-.\s]+$/.test(text)) {
    return [text, `${label} can only have digits, spaces, dashes, dots and brackets.`];
  }
  const digits = text.replace(/\D/g, "").length;
  if (digits < PHONE_MIN_DIGITS || digits > PHONE_MAX_DIGITS) {
    return [
      text,
      `${label} needs ${PHONE_MIN_DIGITS} to ${PHONE_MAX_DIGITS} digits, with the area code.`,
    ];
  }
  return [text, null];
}

// ---- The payoff lender and the phone kept for call-backs ----

export type LenderInput = { name: string; phone: string; phoneSource: string };
export type LenderField = keyof LenderInput;

export function checkLender(input: LenderInput): Checked<LenderInput, LenderField> {
  const problems: Partial<Record<LenderField, string>> = {};
  const [name, nameProblem] = cleanText(input.name, "The lender's name", NAME_LIMIT, true);
  if (nameProblem !== null) problems.name = nameProblem;
  const [phone, phoneProblem] = cleanPhone(input.phone, "The lender's phone number", true);
  if (phoneProblem !== null) problems.phone = phoneProblem;
  const [phoneSource, sourceProblem] = cleanText(
    input.phoneSource,
    "Where you got the number",
    SOURCE_LIMIT,
    true,
  );
  if (sourceProblem !== null) problems.phoneSource = sourceProblem;
  return Object.keys(problems).length > 0
    ? { ok: false, problems }
    : { ok: true, value: { name, phone, phoneSource } };
}

// ---- The payoff amount ----

/** Dollars and cents typed by a person, as whole cents. Empty means unknown (null); zero is refused. */
export function checkPayoffAmount(raw: string): Checked<number | null, "amount"> {
  const text = raw.replace(/\s+/g, "");
  if (text === "") return { ok: true, value: null };
  const parsed = text.startsWith("-") ? null : parseMoney(text);
  if (parsed === null || !parsed.ok) {
    return {
      ok: false,
      problems: {
        amount: "Enter dollars and cents, like 184206.07. Leave it empty if you do not know it.",
      },
    };
  }
  if (parsed.value === 0) {
    return {
      ok: false,
      problems: { amount: "The payoff cannot be zero. Leave it empty if you do not know it." },
    };
  }
  if (parsed.value > MAX_PAYOFF_CENTS) {
    return { ok: false, problems: { amount: "That amount looks too large. Check the digits." } };
  }
  return { ok: true, value: parsed.value };
}

// ---- Payment instructions ----

export type InstructionsInput = {
  beneficiary: string;
  bankName: string;
  routing: string;
  account: string;
  phone: string;
};
export type InstructionsField = keyof InstructionsInput;

/** What is kept of a checked entry. The account number is cut to its last four digits here. */
export type CleanInstructions = {
  beneficiary: string;
  bankName: string | null;
  routing: string;
  accountLastFour: string;
  phone: string | null;
};

export function checkInstructions(
  input: InstructionsInput,
): Checked<CleanInstructions, InstructionsField> {
  const problems: Partial<Record<InstructionsField, string>> = {};
  const [beneficiary, beneficiaryProblem] = cleanText(
    input.beneficiary,
    "The beneficiary's name",
    NAME_LIMIT,
    true,
  );
  if (beneficiaryProblem !== null) problems.beneficiary = beneficiaryProblem;
  const [bankName, bankProblem] = cleanText(input.bankName, "The bank's name", NAME_LIMIT, false);
  if (bankProblem !== null) problems.bankName = bankProblem;
  const [phone, phoneProblem] = cleanPhone(
    input.phone,
    "The phone number on the instructions",
    false,
  );
  if (phoneProblem !== null) problems.phone = phoneProblem;

  const routing = input.routing.replace(/\s+/g, "");
  if (routing === "") problems.routing = "Enter the routing number.";
  else if (!/^\d+$/.test(routing)) problems.routing = "The routing number is digits only.";
  else if (!checkRoutingNumber(routing).valid) {
    problems.routing =
      "This is not a valid routing number (nine digits that pass the check digit). Check it against the lender's document. It is never corrected here.";
  }

  const account = input.account.replace(/\s+/g, "");
  if (account === "") problems.account = "Enter the account number.";
  else if (!/^\d+$/.test(account)) problems.account = "The account number is digits only.";
  else if (account.length < ACCOUNT_MIN_DIGITS || account.length > ACCOUNT_MAX_DIGITS) {
    problems.account = `An account number has ${ACCOUNT_MIN_DIGITS} to ${ACCOUNT_MAX_DIGITS} digits.`;
  }

  if (Object.keys(problems).length > 0) return { ok: false, problems };
  return {
    ok: true,
    value: {
      beneficiary,
      bankName: bankName === "" ? null : bankName,
      routing,
      accountLastFour: account.slice(-4),
      phone: phone === "" ? null : phone,
    },
  };
}
