import { Card, CardHeader, Chip, EmptyState } from "@clearfile/ui";
import { approveFollowUpAction, sendFollowUpAction } from "../../app/actions";
import { formatShortDate } from "../../lib/format";
import type { SendingView } from "../../lib/mail-config";
import type { FollowUpRow } from "../../lib/workspace/file-extras";
import { ActionForm, SubmitButton } from "../action-form";

const CHIP = {
  draft: { tone: "review", label: "Draft" },
  // Approved by a person, but not mailed: it is not "Sent".
  approved: { tone: "waiting", label: "Approved, not sent" },
  sent: { tone: "clear", label: "Sent" },
} as const;

/** The chip for a row. Mail that failed, was held back or is in doubt says so, never "Sent". */
function chipFor(row: FollowUpRow): {
  tone: "review" | "waiting" | "clear" | "held";
  label: string;
} {
  if (row.mail?.state === "failed" || row.mail?.state === "refused") {
    return { tone: "held", label: "Not sent" };
  }
  if (row.mail?.state === "sending" || row.mail?.state === "unknown") {
    return { tone: "review", label: "Unknown: check the provider" };
  }
  return CHIP[row.status];
}

/** What a person needs to know under a follow-up that is approved but did not go out. */
function Outcome({ row }: { row: FollowUpRow }) {
  const mail = row.mail;
  if (mail === null) return null;
  if (mail.state === "failed" || mail.state === "refused") {
    return <p className="m-0 text-[13px] text-danger-fg">Not sent. {mail.reason}</p>;
  }
  if (mail.state === "sending" || mail.state === "unknown") {
    return (
      <p className="m-0 text-[13px] text-warning-fg">
        We could not confirm that this was sent.{mail.reason ? ` ${mail.reason}` : ""} Check the
        mail provider before doing anything else. It will not be sent again on its own.
      </p>
    );
  }
  return null;
}

/** Drafted messages. Nothing leaves until a second person approves it. */
export function FollowUpsCard({
  rows,
  sending = { kind: "demo" },
}: {
  rows: FollowUpRow[];
  sending?: SendingView;
}) {
  const waiting = rows.filter((row) => row.status === "draft").length;
  const canSend = sending.kind === "demo" || sending.kind === "ready";
  return (
    <Card as="section" id="follow-ups" aria-labelledby="fu" padding="none" className="scroll-mt-4">
      <CardHeader
        id="fu"
        title="Follow-ups"
        meta={waiting > 0 ? `${waiting} waiting for approval` : "Nothing waiting"}
      />
      {sending.kind === "off" ? (
        <p className="m-0 border-t border-line px-5 py-3 text-[13px] text-muted">
          {sending.message}
        </p>
      ) : null}
      {sending.kind === "ready" && sending.testMode !== null ? (
        <p className="m-0 border-t border-line px-5 py-3 text-[13px] text-warning-fg">
          {sending.testMode}
        </p>
      ) : null}
      {rows.length === 0 ? (
        <EmptyState icon="inbox" title="No follow-ups yet">
          When a document is late, the assistant drafts a request here. You approve it before it
          goes.
        </EmptyState>
      ) : (
        <ul className="m-0 list-none p-0">
          {rows.map((row) => {
            const chip = chipFor(row);
            return (
              <li key={row.id} className="flex flex-col gap-2 border-t border-line px-5 py-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Chip tone={chip.tone}>{chip.label}</Chip>
                  <p className="m-0 min-w-0 flex-1 font-medium">{row.subject}</p>
                </div>
                <p className="m-0 text-xs text-muted">
                  {row.mail?.sentAt ? `Sent to ${row.to} at ${row.mail.sentAt}` : `To ${row.to}`} ·
                  written by {row.writtenBy}
                  {row.sentOn && !row.mail ? ` · sent ${formatShortDate(row.sentOn)}` : ""}
                </p>
                <Outcome row={row} />
                <details>
                  <summary className="inline-flex min-h-11 cursor-pointer items-center text-[13px] text-muted md:min-h-0">
                    Read the message
                  </summary>
                  <p className="m-0 mt-1 whitespace-pre-line rounded-control bg-row-hover px-3 py-2 text-[13px]">
                    {row.body}
                  </p>
                </details>
                {row.status === "draft" ? (
                  <ActionForm action={approveFollowUpAction} fields={{ draftId: row.id }}>
                    <div className="flex flex-wrap items-center gap-3">
                      <SubmitButton variant="primary">
                        {canSend ? "Approve and send" : "Approve"}
                        <span className="sr-only"> {row.subject}</span>
                      </SubmitButton>
                      <span className="text-xs text-muted">
                        {row.approver
                          ? `Needs someone other than ${row.writtenBy}. ${row.approver} can approve it.`
                          : "Needs a second person to approve it."}
                      </span>
                    </div>
                  </ActionForm>
                ) : null}
                {row.mail?.retryable && sending.kind === "ready" ? (
                  <ActionForm action={sendFollowUpAction} fields={{ draftId: row.id }}>
                    <div className="flex flex-wrap items-center gap-3">
                      <SubmitButton variant="primary">
                        {row.mail.state === "approved" ? "Send" : "Try sending again"}
                        <span className="sr-only"> {row.subject}</span>
                      </SubmitButton>
                    </div>
                  </ActionForm>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
