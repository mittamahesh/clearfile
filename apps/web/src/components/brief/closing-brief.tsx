import { Card, cx } from "@clearfile/ui";
import Link from "next/link";
import { approveFollowUpAction } from "../../app/actions";
import type { Brief, Evidence, Gate, NextStep } from "../../lib/brief/types";
import { ActionForm, SubmitButton } from "../action-form";
import { LinkButton } from "../link-button";
import { StateChip } from "./state-chip";

const HEADLINE_TONES = {
  clear: "bg-clear-bg text-clear-fg",
  review: "bg-review-bg text-review-fg",
  held: "bg-held-bg text-held-fg",
  waiting: "bg-waiting-bg text-waiting-fg",
} as const;

function Quote({ evidence }: { evidence: Evidence }) {
  return (
    <Link
      href={evidence.href}
      className="inline-flex min-h-11 items-center rounded-sm text-xs text-accent underline underline-offset-2 md:min-h-0"
    >
      <span className="break-words">
        Page {evidence.page}: “{evidence.quote}”
      </span>
    </Link>
  );
}

function Row({ gate }: { gate: Gate }) {
  return (
    <li
      data-gate={gate.id}
      data-state={gate.state}
      className="flex flex-col gap-2 border-t border-line px-5 py-4"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <StateChip gate={gate} />
        <h3 className="m-0 min-w-0 flex-1 text-sm font-medium">{gate.label}</h3>
      </div>
      <p className="m-0 text-[13px] break-words">{gate.sentence}</p>
      {gate.evidence === null ? null : <Quote evidence={gate.evidence} />}
      {gate.notes.length === 0 ? null : (
        <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-[13px] text-muted">
          {gate.notes.map((note) => (
            <li key={note.text} className="break-words">
              {note.text}
              {note.evidence === undefined ? null : (
                <>
                  {" "}
                  <Quote evidence={note.evidence} />
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {gate.action === null ? null : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <LinkButton
            href={gate.action.href}
            variant={gate.state === "clear" ? "secondary" : "primary"}
          >
            <span className="whitespace-normal text-left">{gate.action.label}</span>
          </LinkButton>
          <span className="text-xs text-muted">
            {gate.action.who}
            {gate.action.when === null ? "" : ` · ${gate.action.when}`}
          </span>
        </div>
      )}
    </li>
  );
}

function Step({ step, n, canSend }: { step: NextStep; n: number; canSend: boolean }) {
  const { draft } = step;
  return (
    <li data-step={n} className="flex flex-col gap-2 border-t border-line px-5 py-4">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <span
          aria-hidden="true"
          className="inline-flex size-6 flex-none items-center justify-center rounded-pill bg-tint text-xs font-medium text-on-tint"
        >
          {n}
        </span>
        <div className="min-w-0 flex-1 basis-60">
          <p className="m-0 text-sm font-medium break-words">{step.label}</p>
          <p className="m-0 text-xs text-muted">
            {step.who}
            {step.when === null ? "" : ` · ${step.when}`}
          </p>
        </div>
        <LinkButton href={step.href}>Go there</LinkButton>
      </div>
      {draft === null ? null : (
        <div className="flex flex-col gap-2 rounded-control bg-row-hover px-3 py-3">
          <p className="m-0 text-xs text-muted">
            To {draft.to} · written by {draft.writtenBy}
          </p>
          <p className="m-0 text-[13px] font-medium">{draft.subject}</p>
          <p className="m-0 whitespace-pre-line text-[13px]">{draft.body}</p>
          <ActionForm action={approveFollowUpAction} fields={{ draftId: draft.id }}>
            <div className="flex flex-wrap items-center gap-3">
              <SubmitButton variant="primary">
                {canSend ? "Approve and send" : "Approve"}
                <span className="sr-only"> {draft.subject}</span>
              </SubmitButton>
              <span className="text-xs text-muted">
                {draft.approver
                  ? `Needs someone other than ${draft.writtenBy}. ${draft.approver} can approve it.`
                  : "Needs a second person to approve it."}
              </span>
            </div>
          </ActionForm>
        </div>
      )}
    </li>
  );
}

/**
 * The closing brief: one headline, what to do next, and every check with its state. It is worked
 * out by plain code from what is on the file. Nothing here sends anything: a drafted message still
 * waits for a person to approve it.
 */
export function ClosingBrief({ brief, canSend }: { brief: Brief; canSend: boolean }) {
  const { headline } = brief;
  return (
    <section aria-labelledby="brief" className="flex flex-col gap-4" data-brief={headline.kind}>
      <div className={cx("rounded-card px-5 py-4", HEADLINE_TONES[headline.tone])}>
        <h2 id="brief" className="m-0 text-xs font-medium tracking-wide uppercase">
          Closing brief
        </h2>
        <p data-testid="brief-headline" className="m-0 mt-1 text-xl font-semibold break-words">
          {headline.label}
        </p>
        <p className="m-0 mt-1 text-[13px] break-words">{headline.detail}</p>
      </div>
      {brief.next.length === 0 ? null : (
        <Card as="section" aria-labelledby="do-next" padding="none">
          <h2 id="do-next" className="m-0 px-5 py-4 text-base font-medium">
            Do next
          </h2>
          <ol className="m-0 list-none p-0">
            {brief.next.map((step, index) => (
              <Step
                key={`${step.gateId}-${step.label}`}
                step={step}
                n={index + 1}
                canSend={canSend}
              />
            ))}
          </ol>
        </Card>
      )}
      <Card as="section" aria-labelledby="readiness" padding="none">
        <h2 id="readiness" className="m-0 px-5 py-4 text-base font-medium">
          Ready to close?
        </h2>
        <ul className="m-0 list-none p-0">
          {brief.gates.map((gate) => (
            <Row key={gate.id} gate={gate} />
          ))}
        </ul>
      </Card>
    </section>
  );
}
