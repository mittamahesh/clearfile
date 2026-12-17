import { Callout, Card, CardHeader, Chip, cx } from "@clearfile/ui";
import type { DemoFile } from "../../lib/demo-data";
import { payoffWarning, readsLabel } from "../../lib/file-view";
import { plural } from "../../lib/format";
import { DemoButton } from "../demo-button";

/** The payoff letter review: what was read, where, and what the person decides. */
export function ReviewPanel({ file }: { file: DemoFile }) {
  const review = file.review;
  if (!review) return null;
  const warning = payoffWarning(review, file.closesOn);
  return (
    <Card as="section" aria-labelledby="review" padding="none">
      <CardHeader
        id="review"
        title={review.title}
        meta={`${review.source} · ${plural(review.pages, "page")}`}
        actions={
          <DemoButton note="The document viewer opens here once documents are connected.">
            Open document
          </DemoButton>
        }
      />
      {warning ? (
        <div className="px-5 pb-4">
          <Callout tone="warning">{warning}</Callout>
        </div>
      ) : null}
      <dl className="m-0">
        {review.fields.map((field) => {
          const reads = field.reads ? readsLabel(field.reads) : null;
          return (
            <div
              key={field.label}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 border-t border-line px-5 py-3.5"
            >
              <dt className="text-muted">{field.label}</dt>
              <dd
                className={cx(
                  "m-0 text-base font-medium",
                  field.emphasis === "review" && "text-review-fg",
                )}
              >
                {field.value}
              </dd>
              <dd className="col-span-2 m-0 mt-0.5 text-xs text-muted">{field.detail}</dd>
              {reads ? (
                <dd className="col-span-2 m-0 mt-1.5">
                  <Chip tone={reads.tone}>{reads.label}</Chip>
                </dd>
              ) : null}
            </div>
          );
        })}
      </dl>
      <div className="flex flex-wrap gap-2 border-t border-line bg-row-hover px-5 py-4">
        <DemoButton
          variant="primary"
          note="A person approves this before anything moves. The approval flow arrives with the document review work."
        >
          {review.actions.primary}
        </DemoButton>
        {review.actions.others.map((label) => (
          <DemoButton
            key={label}
            note="Drafted for your approval. Nothing is sent until you approve it."
          >
            {label}
          </DemoButton>
        ))}
      </div>
    </Card>
  );
}
