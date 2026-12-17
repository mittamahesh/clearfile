"use client";

import { Button, Card, CardHeader, Chip, cx, Icon } from "@clearfile/ui";
import type { IntakeField, IntakeResult as Result } from "../../lib/demo-data";
import { readsLabel } from "../../lib/file-view";
import { DemoButton } from "../demo-button";
import { LinkButton } from "../link-button";

const BAR_WIDTHS = [92, 100, 78, 96, 70, 100, 88, 94, 60, 100, 82];

function ContractPreview({ result }: { result: Result }) {
  const { highlights } = result;
  return (
    <Card as="section" aria-label="Contract preview" padding="lg" className="flex-1 basis-96">
      <div className="mb-4 flex items-center gap-2">
        <h2 className="m-0 text-[14px] font-medium">{result.document}</h2>
        <span className="text-xs text-muted">Page 1 of {result.pages}</span>
        <div className="flex-1" />
        <DemoButton note="The document viewer opens here once documents are connected.">
          Open
        </DemoButton>
      </div>
      <div className="rounded-control border border-line bg-row-hover px-6 py-7 md:px-8">
        <p className="m-0 mb-4 text-center text-[15px] font-medium">
          Residential purchase and sale agreement
        </p>
        <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
          {highlights.map((highlight, i) => (
            <li key={highlight.id} className="flex flex-col gap-2.5">
              <div aria-hidden="true" className="flex flex-col gap-2.5">
                <div
                  className="h-2 rounded-sm bg-track"
                  style={{ width: `${BAR_WIDTHS[(i * 3) % BAR_WIDTHS.length]}%` }}
                />
                <div
                  className="h-2 rounded-sm bg-track"
                  style={{ width: `${BAR_WIDTHS[(i * 3 + 1) % BAR_WIDTHS.length]}%` }}
                />
              </div>
              <p className="m-0 rounded-md bg-highlight-bg px-1.5 py-0.5 text-[13px] text-highlight-fg">
                {highlight.text}
              </p>
            </li>
          ))}
        </ul>
        <div aria-hidden="true" className="mt-2.5 flex flex-col gap-2.5">
          <div className="h-2 w-[94%] rounded-sm bg-track" />
          <div className="h-2 w-3/5 rounded-sm bg-track" />
        </div>
      </div>
      <p className="m-0 mt-3 text-xs text-muted">Highlighted text is where each value was found.</p>
    </Card>
  );
}

function FieldRow({
  field,
  choice,
  onChoose,
}: {
  field: IntakeField;
  choice: string | undefined;
  onChoose: (value: string) => void;
}) {
  const needsEyes = Boolean(field.choices) && !choice;
  const reads = readsLabel(field.reads);
  return (
    <li
      className={cx(
        "grid gap-x-3 gap-y-1 border-t border-line px-5 py-3.5 sm:grid-cols-[120px_minmax(0,1fr)_auto]",
        needsEyes && "bg-attention",
      )}
    >
      <p className="m-0 text-muted">{field.label}</p>
      <div className="min-w-0">
        <p className="m-0 font-medium">{choice ?? field.value}</p>
        <p className="m-0 text-xs text-muted">{choice ? "You chose this answer." : field.detail}</p>
        {field.choices ? (
          <fieldset className="m-0 mt-2 flex min-w-0 flex-wrap gap-2 border-0 p-0">
            <legend className="sr-only">Choose the {field.label} answer</legend>
            {field.choices.map((option) => (
              <Button
                key={option}
                aria-pressed={choice === option}
                onClick={() => onChoose(option)}
              >
                {option}
              </Button>
            ))}
          </fieldset>
        ) : null}
      </div>
      <div className="flex flex-wrap items-start gap-1.5 sm:justify-end">
        {needsEyes ? (
          <Chip tone="review">
            <Icon name="eye" size={13} />
            Needs your eyes
          </Chip>
        ) : null}
        <Chip tone={choice ? "clear" : reads.tone}>{choice ? "You chose" : reads.label}</Chip>
      </div>
    </li>
  );
}

export type IntakeResultViewProps = {
  result: Result;
  choices: Record<string, string>;
  unresolved: string[];
  onChoose: (field: string, value: string) => void;
};

/** The assistant's read of the contract, next to the page it came from. */
export function IntakeResultView({ result, choices, unresolved, onChoose }: IntakeResultViewProps) {
  const total = result.fields.length;
  const toCheck = unresolved.length;
  return (
    <div className="flex flex-wrap items-start gap-6">
      <ContractPreview result={result} />
      <Card as="section" aria-labelledby="found" padding="none" className="flex-[1.4_1_460px]">
        <CardHeader
          id="found"
          title="What the assistant found"
          actions={
            <>
              <Chip tone="clear">{total - toCheck} clear</Chip>
              {toCheck > 0 ? <Chip tone="review">{toCheck} to check</Chip> : null}
            </>
          }
        />
        <ul className="m-0 list-none p-0">
          {result.fields.map((field) => (
            <FieldRow
              key={field.label}
              field={field}
              choice={choices[field.label]}
              onChoose={(value) => onChoose(field.label, value)}
            />
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-3 border-t border-line bg-row-hover px-5 py-4">
          <p className="m-0 min-w-52 flex-1 text-[13px] text-muted" role="status">
            {toCheck > 0
              ? `Choose an answer for ${unresolved.join(" and ")} to continue.`
              : `Starting the file builds a checklist of ${result.requirementsCount} requirements. Nothing is sent to anyone yet.`}
          </p>
          <DemoButton note="Editing a field opens its quote on the page. It arrives with the document review work.">
            Edit a field
          </DemoButton>
          {toCheck > 0 ? (
            <Button variant="primary" disabled>
              Confirm and start file
            </Button>
          ) : (
            <LinkButton href="/files/310-birch-ln" variant="primary">
              Confirm and start file
            </LinkButton>
          )}
        </div>
      </Card>
    </div>
  );
}
