"use client";

import { useId } from "react";
import { enterResaleValueAction } from "../../app/(app)/files/[id]/resale-actions";
import type { FactRow } from "../../lib/workspace/resale-rows";
import { PERIOD_LABEL } from "../../lib/workspace/resale-rows";
import { ActionForm, SubmitButton } from "../action-form";

const FIELD =
  "h-11 w-full rounded-control border border-line-control bg-surface px-3 text-sm font-normal text-ink md:h-10";

const choiceLabel = (choice: string): string =>
  PERIOD_LABEL[choice] ?? `${choice.slice(0, 1).toUpperCase()}${choice.slice(1)}`;

/**
 * Where a person types or chooses a value the reads could not settle, or corrects one they did. A
 * note is required. The value is kept beside what the AI read, with who entered it and when, and
 * written to the audit trail. Nothing here is sent anywhere.
 */
export function EntryForm({ fileId, row }: { fileId: string; row: FactRow }) {
  const ids = { value: useId(), note: useId() };
  const kind = row.type === "date" ? "date" : row.type === "email" ? "email" : "text";
  return (
    <details className="mt-1 text-[13px]">
      <summary className="inline-flex min-h-11 cursor-pointer items-center rounded-sm text-muted md:min-h-0">
        {row.entry === null && row.state === "accepted" ? "Correct this value" : "Enter this value"}
        <span className="sr-only">: {row.label}</span>
      </summary>
      <ActionForm
        action={enterResaleValueAction}
        fields={{ fileId, path: row.path }}
        className="mt-2 max-w-xl"
      >
        <div className="flex flex-col gap-1">
          <label htmlFor={ids.value} className="text-xs font-medium text-muted">
            Value
          </label>
          {row.choices === null ? (
            <input
              id={ids.value}
              name="value"
              type={kind}
              required
              autoComplete="off"
              placeholder={row.type === "money" ? "250.00" : undefined}
              className={FIELD}
            />
          ) : (
            <select id={ids.value} name="value" required defaultValue="" className={FIELD}>
              <option value="" disabled>
                Choose
              </option>
              {row.choices.map((choice) => (
                <option key={choice} value={choice}>
                  {choiceLabel(choice)}
                </option>
              ))}
            </select>
          )}
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={ids.note} className="text-xs font-medium text-muted">
            Why are you entering it?
          </label>
          <input id={ids.note} name="note" required autoComplete="off" className={FIELD} />
        </div>
        <div>
          <SubmitButton>Save the value</SubmitButton>
        </div>
      </ActionForm>
    </details>
  );
}
