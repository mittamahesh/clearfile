import { Callout, Card, CardHeader, Chip } from "@clearfile/ui";
import type { PayoffModel } from "../../../../../../lib/settlement-view";

function Item({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="m-0 font-medium">{value}</dd>
    </div>
  );
}

/** The payoff to wire: the lender's figure, interest to closing day, and where the figure was read. */
export function PayoffCard({ payoff, fileHref }: { payoff: PayoffModel; fileHref: string }) {
  const known = payoff.status === "ready";
  return (
    <Card
      as="section"
      id="payoff"
      aria-labelledby="payoff-title"
      padding="none"
      className="scroll-mt-6"
    >
      <CardHeader
        id="payoff-title"
        title="Payoff"
        actions={
          known ? (
            <Chip tone={payoff.stale ? "review" : "clear"}>
              {payoff.stale ? "Expires before closing" : "Covers closing"}
            </Chip>
          ) : (
            <Chip tone="waiting">Not read yet</Chip>
          )
        }
      />
      <div className="flex flex-col gap-4 px-5 pb-5">
        {known ? (
          <>
            <div>
              <p className="m-0 text-xs text-muted">Payoff to wire at closing</p>
              <p className="m-0 text-2xl font-medium md:text-[28px]">{payoff.total}</p>
            </div>
            <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <Item label="Lender's figure" value={payoff.quoted} />
              <Item label="Per diem" value={payoff.perDiem} />
              <Item label="Good through" value={payoff.goodThrough} />
              <Item label="Interest to closing" value={payoff.extraLine} />
              <Item label="Order estimate" value={payoff.estimate} />
            </dl>
            {payoff.stale ? (
              <Callout tone="warning" title="This letter runs out before closing">
                {payoff.stale}
              </Callout>
            ) : null}
            {payoff.varianceNote ? <Callout tone="info">{payoff.varianceNote}</Callout> : null}
            {payoff.evidence ? (
              <figure className="m-0 rounded-control border border-line bg-row-hover px-3.5 py-3">
                <blockquote className="m-0 text-[13px]">
                  &ldquo;{payoff.evidence.quote}&rdquo;
                </blockquote>
                <figcaption className="mt-1 text-xs text-muted">
                  Read from page {payoff.evidence.page} of the payoff letter.{" "}
                  <a href={fileHref} className="font-medium text-indigo-700 underline">
                    Check it on the file
                  </a>
                </figcaption>
              </figure>
            ) : null}
          </>
        ) : (
          <p className="m-0 text-sm text-muted">
            {payoff.reason} The payoff total is unknown until a person has confirmed the letter.
          </p>
        )}
      </div>
    </Card>
  );
}
