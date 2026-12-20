"use client";

import { OFFICE_HOME_STATE, stateFromAddress, US_STATES } from "@clearfile/rules";
import { Input, Select } from "@clearfile/ui";
import { type ChangeEvent, useActionState, useState } from "react";
import { enterDetailsAction } from "../../app/actions";
import type { TypedState } from "../../lib/workspace/new-file";
import { SubmitButton } from "../action-form";
import { useNotify } from "../toast";

export type TypedDefaults = {
  address: string;
  state: string;
  buyer: string;
  seller: string;
  price: string;
  closingDate: string;
};

export const NO_DEFAULTS: TypedDefaults = {
  address: "",
  state: OFFICE_HOME_STATE,
  buyer: "",
  seller: "",
  price: "",
  closingDate: "",
};

/**
 * "Type the details": the person enters the deal themselves, with no AI. Each problem shows next to
 * its own box. With a `fileId` it completes a file that is waiting at intake.
 */
export function TypedDetailsForm({
  fileId,
  defaults = NO_DEFAULTS,
  submitLabel = "Create the file",
}: {
  fileId?: string;
  defaults?: TypedDefaults;
  submitLabel?: string;
}) {
  const notify = useNotify();
  const [state, formAction] = useActionState<TypedState, FormData>(async (previous, data) => {
    const next = await enterDetailsAction(previous, data);
    if (next?.ok) notify(next.message);
    return next;
  }, null);
  const problems = state?.problems ?? {};
  // Kept in state: a form action resets plain boxes when it finishes, which would wipe what was
  // typed just when a message asks the person to fix one box.
  const [values, setValues] = useState<TypedDefaults>(defaults);
  // The state follows the address until a person picks one themselves.
  const [stateChosen, setStateChosen] = useState(false);
  const problem = (key: keyof TypedDefaults) => {
    const text = problems[key];
    return text === undefined ? {} : { error: text };
  };
  const bind = (key: keyof TypedDefaults) => ({
    name: key,
    value: values[key],
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      const typed = event.target.value;
      setValues((now) => ({
        ...now,
        [key]: typed,
        ...(key === "address" && !stateChosen
          ? { state: stateFromAddress(typed) ?? defaults.state }
          : {}),
      }));
    },
  });
  return (
    <form action={formAction} className="flex max-w-xl flex-col gap-4" noValidate>
      {fileId === undefined ? null : <input type="hidden" name="fileId" value={fileId} />}
      <p className="m-0 text-sm text-muted">
        You type these in yourself, so nothing is read by the assistant. Each one is saved as
        entered by you.
      </p>
      <Input
        label="Property address (required)"
        {...bind("address")}
        autoComplete="off"
        {...problem("address")}
      />
      <Select
        label="State (required)"
        name="state"
        value={values.state}
        onChange={(event) => {
          setStateChosen(true);
          setValues((now) => ({ ...now, state: event.target.value }));
        }}
        hint="Read from the end of the address. Change it if it is wrong."
        {...problem("state")}
      >
        {US_STATES.map(([code, name]) => (
          <option key={code} value={code}>
            {code}, {name}
          </option>
        ))}
      </Select>
      <Input label="Buyer" {...bind("buyer")} autoComplete="off" {...problem("buyer")} />
      <Input label="Seller" {...bind("seller")} autoComplete="off" {...problem("seller")} />
      <Input
        label="Purchase price in whole dollars"
        {...bind("price")}
        inputMode="numeric"
        autoComplete="off"
        hint="Optional. For example 425000."
        {...problem("price")}
      />
      <Input
        label="Closing date"
        {...bind("closingDate")}
        type="date"
        hint="Optional. Add it when you know it."
        {...problem("closingDate")}
      />
      {state && !state.ok ? (
        <p
          role="alert"
          className="m-0 rounded-control border border-danger-line bg-danger-bg px-3 py-2 text-[13px] text-danger-fg"
        >
          {state.message}
        </p>
      ) : null}
      <div>
        <SubmitButton variant="primary">{submitLabel}</SubmitButton>
      </div>
    </form>
  );
}
