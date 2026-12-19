import { Callout, Card, CardHeader, Chip } from "@clearfile/ui";
import Link from "next/link";
import { closeItemAction } from "../../app/actions";
import { activityStamp, plural } from "../../lib/format";
import { nowLocal } from "../../lib/workspace/basics";
import type { InboxDetail } from "../../lib/workspace/inbox-model";
import { ActionForm, SubmitButton } from "../action-form";

function decision(detail: InboxDetail): string {
  switch (detail.outcome) {
    case "attached":
      return `Matched to ${detail.address} and attached ${plural(detail.attachments.length, "document")}.`;
    case "held":
      return detail.address
        ? `Matched to ${detail.address}, but held: it is not acted on until a person looks.`
        : "Held. It was not attached to any file.";
    case "needs-person":
      return "Could not place it with enough confidence, so it went to a person.";
  }
}

/** What the assistant decided and why, in the order a person would ask. */
export function InboxDetailPane({ detail }: { detail: InboxDetail }) {
  return (
    <Card as="article" aria-labelledby="email-title" padding="none">
      <CardHeader
        id="email-title"
        title={detail.subject}
        actions={<Chip tone={detail.chip.tone}>{detail.chip.label}</Chip>}
      />
      <div className="flex flex-col gap-5 px-5 pb-5">
        <p className="m-0 -mt-2 text-[13px] text-muted">
          From {detail.fromName ? `${detail.fromName} <${detail.from}>` : detail.from} ·{" "}
          {activityStamp(detail.receivedAt, nowLocal())} · {detail.fileLabel}
        </p>

        {detail.warnings.map((warning) => (
          <Callout key={warning} tone="danger" title="Be careful with this one">
            {warning}
          </Callout>
        ))}

        <section aria-labelledby="decided" className="flex flex-col gap-2">
          <h3 id="decided" className="m-0 text-sm font-medium">
            What the assistant decided
          </h3>
          {detail.summary ? (
            <p className="m-0 text-[13px]" data-testid="email-summary">
              <span className="font-medium">Summary: </span>
              {detail.summary}
            </p>
          ) : null}
          <p className="m-0 text-[13px]">{decision(detail)}</p>
          <p className="m-0 text-xs text-muted">
            Confidence {detail.confidence}% · looks like {detail.category.replace("-", " ")}
          </p>
          <ul className="m-0 list-disc pl-5 text-[13px] text-muted">
            {detail.reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
          {detail.candidates.length > 0 && detail.outcome === "needs-person" ? (
            <div>
              <p className="m-0 mb-1 text-xs font-medium text-muted">Closest files</p>
              <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[13px]">
                {detail.candidates.map((candidate) => (
                  <li key={candidate.fileId}>
                    <Link
                      href={`/files/${candidate.fileId}`}
                      className="font-medium hover:underline"
                    >
                      {candidate.address}
                    </Link>{" "}
                    <span className="text-muted">
                      score {candidate.score}%: {candidate.reasons.join(", ") || "weak match"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>

        <section aria-labelledby="not-done" className="rounded-control bg-row-hover px-4 py-3">
          <h3 id="not-done" className="m-0 text-sm font-medium">
            What it cannot do
          </h3>
          <p className="m-0 mt-1 text-[13px] text-muted">
            The inbox agent can only sort and draft. It sent no reply, forwarded nothing, approved
            nothing and moved no money. Anything that goes out is a draft until two people approve
            it.
          </p>
        </section>

        {detail.attachments.length > 0 && detail.fileId ? (
          <section aria-labelledby="attached" className="flex flex-col gap-1.5">
            <h3 id="attached" className="m-0 text-sm font-medium">
              Attachments
            </h3>
            <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[13px]">
              {detail.attachments.map((doc) => (
                <li key={doc.id}>
                  <Link
                    href={`/files/${detail.fileId}?doc=${doc.id}#review`}
                    className="font-medium text-accent underline underline-offset-2"
                  >
                    {doc.name}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {detail.body ? (
          <section aria-labelledby="body" className="flex flex-col gap-1.5">
            <h3 id="body" className="m-0 text-sm font-medium">
              The email
            </h3>
            <p className="m-0 whitespace-pre-line rounded-control border border-line bg-surface px-4 py-3 text-[13px]">
              {detail.body}
            </p>
          </section>
        ) : null}

        {detail.queueItem ? (
          <section
            aria-labelledby="person"
            className="flex flex-col gap-2 border-t border-line pt-4"
          >
            <h3 id="person" className="m-0 text-sm font-medium">
              {detail.queueItem.open ? "Waiting for a person" : "Closed by a person"}
            </h3>
            {detail.queueItem.open ? (
              <ActionForm action={closeItemAction} fields={{ itemId: detail.queueItem.id }}>
                <label className="flex flex-col gap-1 text-xs font-medium text-muted">
                  What did you do about it? (required)
                  <input
                    name="note"
                    required
                    placeholder="For example: not ours, deleted by Max"
                    className="h-11 rounded-control border border-line-control bg-surface px-3 text-sm font-normal text-ink md:h-10"
                  />
                </label>
                <div>
                  <SubmitButton variant="primary">Close this item</SubmitButton>
                </div>
              </ActionForm>
            ) : (
              <p className="m-0 text-[13px] text-muted">{detail.queueItem.closedNote}</p>
            )}
          </section>
        ) : null}
      </div>
    </Card>
  );
}
