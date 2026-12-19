"use client";

import { Card, CardHeader, Chip } from "@clearfile/ui";
import { type ReactNode, useState } from "react";
import { plural } from "../../lib/format";
import { reviewHeadline } from "../../lib/workspace/review-headline";
import type { Focus, ReviewModel } from "../../lib/workspace/review-model";
import { FlagCard } from "./flag-card";
import { PayoffBlock } from "./payoff-block";
import { ReviewFields, type Selection } from "./review-fields";
import { ReviewPages } from "./review-pages";

/** The document review: the pages on one side, every value read from them on the other. */
export function ReviewPanel({
  model,
  id = "review",
  heading,
  footer,
}: {
  model: ReviewModel;
  id?: string;
  /** Replaces the document's name in the card title. */
  heading?: string;
  /** Rendered under the fields, for example the intake confirmation. */
  footer?: ReactNode;
}) {
  const [selection, setSelection] = useState<Selection | null>(null);
  const field = model.fields.find((f) => f.key === selection?.key);
  const candidate = field?.candidates.find((c) => c.read === selection?.candidate);
  const focus: Focus | null =
    candidate?.quote && candidate.page !== null
      ? { page: candidate.page, quote: candidate.quote }
      : (field?.focus ?? null);
  const guess = candidate === undefined && field?.focusIsGuess === true;

  return (
    <Card
      as="section"
      id={id}
      aria-labelledby={`${id}-title`}
      padding="none"
      className="scroll-mt-4"
    >
      <CardHeader
        id={`${id}-title`}
        title={heading ?? model.title}
        meta={reviewHeadline(model)}
        actions={
          model.counts.needsPerson > 0 ? (
            <Chip tone="review">{plural(model.counts.needsPerson, "value")} for you</Chip>
          ) : (
            <Chip tone="clear">All values accepted</Chip>
          )
        }
      />
      {model.payoff ? <PayoffBlock payoff={model.payoff} /> : null}
      {model.flags.length > 0 ? (
        <div className="flex flex-col gap-2 px-5 pb-4">
          {model.flags.map((flag) => (
            <FlagCard key={flag.queueItemId} flag={flag} />
          ))}
        </div>
      ) : null}
      <div className="grid items-start gap-0 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="min-w-0 xl:border-r xl:border-line">
          <p className="m-0 px-5 pt-1 pb-2 text-xs text-muted">
            Pick a value to see the exact words it came from, marked on the page.
          </p>
          <ReviewFields
            documentId={model.documentId}
            fields={model.fields}
            selection={selection}
            onSelect={setSelection}
          />
        </div>
        <div className="min-w-0 border-t border-line p-5 xl:sticky xl:top-4 xl:border-t-0">
          <ReviewPages pages={model.pages} focus={focus} guess={guess} />
        </div>
      </div>
      {footer ? <div className="border-t border-line bg-row-hover px-5 py-4">{footer}</div> : null}
    </Card>
  );
}
