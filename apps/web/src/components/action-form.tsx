"use client";

import { Button, type ButtonProps, cx } from "@clearfile/ui";
import { type ReactNode, useActionState } from "react";
import { useFormStatus } from "react-dom";
import type { FormState } from "../app/actions";
import { useNotify } from "./toast";

type Action = (state: FormState, data: FormData) => Promise<FormState>;

export type ActionFormProps = {
  action: Action;
  /** Values sent along with the form, such as the id of the thing acted on. */
  fields?: Record<string, string>;
  children: ReactNode;
  className?: string;
};

/**
 * A form that runs a server action. A refusal is shown as an alert right beside the button, in the
 * words of the rule that refused it. A success is a short toast, because the screen usually
 * changes under the form.
 */
export function ActionForm({ action, fields = {}, children, className }: ActionFormProps) {
  const notify = useNotify();
  const [state, formAction] = useActionState<FormState, FormData>(async (previous, data) => {
    const next = await action(previous, data);
    if (next?.ok) notify(next.message);
    return next;
  }, null);
  return (
    <form action={formAction} className={cx("flex min-w-0 flex-col gap-2", className)}>
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {children}
      {state && !state.ok ? (
        <p
          role="alert"
          className="m-0 rounded-control border border-danger-line bg-danger-bg px-3 py-2 text-[13px] text-danger-fg"
        >
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

/** A submit button that is disabled and says it is busy while the action runs. */
export function SubmitButton({ disabled, ...rest }: ButtonProps) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      disabled={pending || disabled}
      aria-busy={pending ? true : undefined}
      {...rest}
    />
  );
}
