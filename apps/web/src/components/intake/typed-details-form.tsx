"use client";

import { Input } from "@clearfile/ui";
import { type ChangeEvent, useActionState, useState } from "react";
import { enterDetailsAction } from "../../app/actions";
import type { TypedState } from "../../lib/workspace/new-file";
import { SubmitButton } from "../action-form";
import { useNotify } from "../toast";

export type TypedDefaults = {
  address: string;
  buyer: string;
  seller: string;
  price: string;
  closingDate: string;
};

export const NO_DEFAULTS: TypedDefaults = {
  address: "",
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
  const problem = (key: keyof TypedDefaults) => {
    const text = problems[key];
    return text === undefined ? {} : { error: text };
  };
  const bind = (key: keyof TypedDefaults) => ({
    name: key,
    value: values[key],
    onChange: (event: ChangeEvent<HTMLInputElement>) =>
      setValues((now) => ({ ...now, [key]: event.target.value })),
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
