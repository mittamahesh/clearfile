"use client";

import { useState } from "react";
import { resolveFieldAction } from "../../app/actions";
import type { FieldRow } from "../../lib/workspace/review-model";
import { ActionForm, SubmitButton } from "../action-form";

const INPUT =
  "h-11 w-full rounded-control border border-line-control bg-surface px-3 text-sm text-ink md:h-10";

function inputProps(type: FieldRow["type"]) {
  switch (type) {
    case "date":
      return { type: "date" } as const;
    case "money":
      return { type: "text", inputMode: "decimal", placeholder: "For example 212400.18" } as const;
    case "routing":
    case "last4":
      return { type: "text", inputMode: "numeric", autoComplete: "off" } as const;
    default:
      return { type: "text" } as const;
  }
}

/**
 * A person's explicit choice. They pick one of the reads' answers or type their own, and say why.
 * The note is required and goes on the audit trail with their name.
 */
export function ResolveForm({ documentId, field }: { documentId: string; field: FieldRow }) {
  const [value, setValue] = useState("");
  const verified = field.candidates.filter((c) => c.verified);
  const choices = [
    ...field.suggestions.map((s) => ({
      value: s.value,
      label: s.label,
      from: "printed on the page",
    })),
    ...verified.map((c) => ({ value: c.value, label: c.display, from: `read ${c.read}` })),
  ].filter((choice, at, all) => all.findIndex((other) => other.value === choice.value) === at);
  const id = `resolve-${field.key}`;

  return (
    <ActionForm action={resolveFieldAction} fields={{ documentId, field: field.key }}>
      <fieldset className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
        <legend className="mb-1 text-[13px] font-medium">
          Your choice for {field.label.toLowerCase()}
        </legend>
        {choices.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {choices.map((choice) => (
              <button
                key={choice.value}
                type="button"
                aria-pressed={value === choice.value}
                onClick={() => setValue(choice.value)}
                className="inline-flex min-h-11 items-center rounded-control border border-line-control bg-surface px-3 text-[13px] font-medium aria-pressed:border-indigo-600 aria-pressed:bg-indigo-50 aria-pressed:text-indigo-800 md:min-h-9"
              >
                {choice.label}
                <span className="ml-1.5 text-xs font-normal text-muted">({choice.from})</span>
              </button>
            ))}
          </div>
        ) : null}
        <label
          htmlFor={`${id}-value`}
          className="flex flex-col gap-1 text-xs font-medium text-muted"
        >
          {choices.length > 0 ? "Or type the value" : "Type the value"}
          <input
            id={`${id}-value`}
            name="value"
            required
            value={value}
            onChange={(event) => setValue(event.target.value)}
            className={INPUT}
            {...inputProps(field.type)}
          />
        </label>
        <p className="m-0 -mt-1.5 text-xs text-muted">{field.hint}</p>
        <label
          htmlFor={`${id}-note`}
          className="flex flex-col gap-1 text-xs font-medium text-muted"
        >
          Why this value? (required)
          <input
            id={`${id}-note`}
            name="note"
            required
            placeholder="For example: confirmed with the agent by phone"
            className={INPUT}
          />
        </label>
        <div>
          <SubmitButton variant="primary">Use this value</SubmitButton>
        </div>
      </fieldset>
    </ActionForm>
  );
}
