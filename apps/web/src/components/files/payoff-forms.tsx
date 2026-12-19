"use client";

import { Input } from "@clearfile/ui";
import { type ChangeEvent, useActionState, useEffect, useState } from "react";
import {
  acceptReadInstructionsAction,
  savePaymentInstructionsAction,
  savePayoffAmountAction,
  savePayoffLenderAction,
} from "../../app/(app)/files/[id]/payoff-actions";
import type { PayoffState } from "../../lib/workspace/payoff-commands";
import type { PayoffSectionModel } from "../../lib/workspace/payoff-model";
import { SubmitButton } from "../action-form";
import { useNotify } from "../toast";

type Action = (state: PayoffState, data: FormData) => Promise<PayoffState>;

/** A form action whose success is a short toast and whose refusal shows beside the boxes. */
function useEntry(action: Action) {
  const notify = useNotify();
  return useActionState<PayoffState, FormData>(async (previous, data) => {
    const next = await action(previous, data);
    if (next?.ok) notify(next.message);
    return next;
  }, null);
}

function Refusal({ state }: { state: PayoffState }) {
  if (state === null || state.ok) return null;
  return (
    <p
      role="alert"
      className="m-0 rounded-control border border-danger-line bg-danger-bg px-3 py-2 text-[13px] text-danger-fg"
    >
      {state.message}
    </p>
  );
}

/** Boxes kept in state: a form action resets plain boxes when it ends, which would wipe a fix-up. */
function useBoxes<T extends Record<string, string>>(start: T) {
  const [values, setValues] = useState<T>(start);
  const bind = (key: keyof T & string) => ({
    name: key,
    value: values[key],
    onChange: (event: ChangeEvent<HTMLInputElement>) =>
      setValues((now) => ({ ...now, [key]: event.target.value })),
  });
  return { values, setValues, bind };
}

const problem = (state: PayoffState, key: string) => {
  const text = state?.problems[key];
  return text === undefined ? {} : { error: text };
};

const FORM = "flex max-w-xl flex-col gap-4";

export function LenderForm({ model }: { model: PayoffSectionModel }) {
  const [state, action] = useEntry(savePayoffLenderAction);
  const { bind } = useBoxes({
    name: model.defaults.lenderName,
    phone: model.defaults.lenderPhone,
    phoneSource: "",
  });
  return (
    <form action={action} className={FORM} noValidate aria-label="Payoff lender">
      <input type="hidden" name="fileId" value={model.fileId} />
      <Input
        label="Payoff lender's name"
        {...bind("name")}
        autoComplete="off"
        {...problem(state, "name")}
      />
      <Input
        label="Lender's phone number on file"
        {...bind("phone")}
        type="tel"
        autoComplete="off"
        hint="This is the number a call-back must reach. Type it yourself."
        {...problem(state, "phone")}
      />
      <Input
        label="Where you got this number"
        {...bind("phoneSource")}
        autoComplete="off"
        hint="Not the wire instructions, and not an email asking for a change. For example: the lender's website, or a verified call on an earlier file."
        {...problem(state, "phoneSource")}
      />
      <Refusal state={state} />
      <div>
        <SubmitButton variant="primary">
          {model.lender === null ? "Add the payoff lender" : "Change the payoff lender"}
        </SubmitButton>
      </div>
    </form>
  );
}

export function AmountForm({ model }: { model: PayoffSectionModel }) {
  const [state, action] = useEntry(savePayoffAmountAction);
  const { bind } = useBoxes({ amount: model.defaults.amount });
  return (
    <form action={action} className={FORM} noValidate aria-label="Payoff amount">
      <input type="hidden" name="fileId" value={model.fileId} />
      <Input
        label="Payoff amount you expect, in dollars and cents"
        {...bind("amount")}
        inputMode="decimal"
        autoComplete="off"
        hint="For example 184206.07. Leave it empty if you do not know it: it stays unknown, never zero."
        {...problem(state, "amount")}
      />
      <Refusal state={state} />
      <div>
        <SubmitButton variant="primary">Save the amount</SubmitButton>
      </div>
    </form>
  );
}

const EMPTY_WIRE = { routing: "", account: "", phone: "" };

export function InstructionsForm({ model }: { model: PayoffSectionModel }) {
  const [state, action] = useEntry(savePaymentInstructionsAction);
  const { setValues, bind } = useBoxes({
    beneficiary: model.defaults.beneficiary,
    bankName: model.defaults.bankName,
    ...EMPTY_WIRE,
  });
  // Once saved, the routing and account boxes are emptied so the numbers do not sit on the page.
  useEffect(() => {
    if (state?.ok) setValues((now) => ({ ...now, ...EMPTY_WIRE }));
  }, [state, setValues]);
  return (
    <form action={action} className={FORM} noValidate aria-label="Payment instructions">
      <input type="hidden" name="fileId" value={model.fileId} />
      <Input
        label="Beneficiary (who is paid)"
        {...bind("beneficiary")}
        autoComplete="off"
        {...problem(state, "beneficiary")}
      />
      <Input
        label="Bank name (optional)"
        {...bind("bankName")}
        autoComplete="off"
        {...problem(state, "bankName")}
      />
      <Input
        label="Routing number"
        {...bind("routing")}
        inputMode="numeric"
        autoComplete="off"
        spellCheck={false}
        hint="Nine digits. It is checked, never corrected."
        {...problem(state, "routing")}
      />
      <Input
        label="Account number"
        {...bind("account")}
        inputMode="numeric"
        autoComplete="off"
        spellCheck={false}
        hint="Digits only. Only the last four digits and a one-way fingerprint are kept, so a different account that ends the same still counts as a change."
        {...problem(state, "account")}
      />
      <Input
        label="Phone number shown on the instructions (optional)"
        {...bind("phone")}
        type="tel"
        autoComplete="off"
        hint="Kept for reference only. A call-back never uses it."
        {...problem(state, "phone")}
      />
      <Refusal state={state} />
      <div>
        <SubmitButton variant="primary">
          {model.instructions === null ? "Save the instructions" : "Change the instructions"}
        </SubmitButton>
      </div>
    </form>
  );
}

export function AcceptReadForm({ model }: { model: PayoffSectionModel }) {
  const [state, action] = useEntry(acceptReadInstructionsAction);
  return (
    <form
      action={action}
      className="flex flex-col gap-2"
      aria-label="Use the instructions read from the document"
    >
      <input type="hidden" name="fileId" value={model.fileId} />
      <Refusal state={state} />
      <div>
        <SubmitButton variant="secondary">I have checked them. Use these instructions</SubmitButton>
      </div>
    </form>
  );
}
