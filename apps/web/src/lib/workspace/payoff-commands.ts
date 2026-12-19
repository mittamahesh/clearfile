import type { User } from "@clearfile/core";
import {
  acceptReadInstructions,
  type DemoRuntime,
  type EntryResult,
  enterPaymentInstructions,
  enterPayoffAmount,
  enterPayoffLender,
  type InstructionsInput,
  type InstructionsOutcome,
  type LenderInput,
  money,
} from "@clearfile/workflows";

/**
 * What the "Payoff and payment details" forms show after they ran: null before the first try. It
 * holds words only. It never holds a value that was typed, so an account or routing number cannot
 * come back out through it.
 */
export type PayoffState = {
  ok: boolean;
  message: string;
  /** One plain sentence per box that was wrong, so each shows beside its own box. */
  problems: Record<string, string>;
} | null;

type Saved = NonNullable<PayoffState>;

const text = (read: (key: string) => string, key: string): string => read(key);

export const lenderFromForm = (read: (key: string) => string): LenderInput => ({
  name: text(read, "name"),
  phone: text(read, "phone"),
  phoneSource: text(read, "phoneSource"),
});

export const instructionsFromForm = (read: (key: string) => string): InstructionsInput => ({
  beneficiary: text(read, "beneficiary"),
  bankName: text(read, "bankName"),
  routing: text(read, "routing"),
  account: text(read, "account"),
  phone: text(read, "phone"),
});

function answer<T>(result: EntryResult<T>, saved: (value: T) => string): Saved {
  if (result.ok) return { ok: true, message: saved(result.value), problems: {} };
  return {
    ok: false,
    message: result.reason,
    problems: Object.fromEntries(
      Object.entries(result.problems).filter((p): p is [string, string] => p[1] !== undefined),
    ),
  };
}

export function saveLender(
  rt: DemoRuntime,
  actor: User,
  fileId: string,
  input: LenderInput,
): Saved {
  return answer(
    enterPayoffLender(rt.ctx, actor, fileId, input),
    ({ name }) => `Saved. ${name} is the payoff lender, with the phone number you entered.`,
  );
}

export function saveAmount(rt: DemoRuntime, actor: User, fileId: string, typed: string): Saved {
  return answer(enterPayoffAmount(rt.ctx, actor, fileId, typed), ({ cents }) =>
    cents === null
      ? "Saved. The payoff amount is unknown."
      : `Saved. The payoff amount is ${money(cents)}.`,
  );
}

const OUTCOME: Record<InstructionsOutcome, string> = {
  "needs-verifying":
    "Saved. These instructions are not verified yet. A person has to phone the lender at the number on file before any money moves.",
  "change-held": "Saved as a change. The release is held until a person phones the number on file.",
  "matches-verified": "Saved. These are the same as the verified instructions.",
};

export function saveInstructions(
  rt: DemoRuntime,
  actor: User,
  fileId: string,
  input: InstructionsInput,
  key: Buffer | null,
): Saved {
  return answer(
    enterPaymentInstructions(rt.ctx, actor, fileId, input, key),
    ({ outcome }) => OUTCOME[outcome],
  );
}

export function acceptRead(rt: DemoRuntime, actor: User, fileId: string): Saved {
  return answer(acceptReadInstructions(rt.ctx, actor, fileId), ({ outcome }) => OUTCOME[outcome]);
}
