"use client";

import { cx } from "@clearfile/ui";
import { type ReactNode, useActionState } from "react";
import type { PeopleState } from "../../app/(app)/settings/people-actions";
import { useNotify } from "../toast";

export type PeopleAction = (state: PeopleState, data: FormData) => Promise<PeopleState>;

export type PeopleFormProps = {
  action: PeopleAction;
  /** Values sent along with the form, such as the email of the person acted on. */
  fields?: Record<string, string>;
  /** Called with a successful answer (for example to show a one-time secret). */
  onDone?: (result: NonNullable<PeopleState>) => void;
  /** Say a success as a short toast. Leave off where the answer is shown in place. */
  toast?: boolean;
  className?: string;
  children: ReactNode;
  "aria-label"?: string;
};

/** A form that runs a People action. A refusal shows as an alert beside the button, in plain words. */
export function PeopleForm({
  action,
  fields = {},
  onDone,
  toast = true,
  className,
  children,
  ...rest
}: PeopleFormProps) {
  const notify = useNotify();
  const [state, formAction] = useActionState<PeopleState, FormData>(async (previous, data) => {
    const next = await action(previous, data);
    if (next?.ok) {
      if (toast) notify(next.message);
      onDone?.(next);
    }
    return next;
  }, null);
  return (
    <form action={formAction} className={cx("flex min-w-0 flex-col gap-3", className)} {...rest}>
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
