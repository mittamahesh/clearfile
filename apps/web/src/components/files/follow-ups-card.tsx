import { Card, CardHeader, Chip, EmptyState } from "@clearfile/ui";
import { approveFollowUpAction } from "../../app/actions";
import { formatShortDate } from "../../lib/format";
import type { FollowUpRow } from "../../lib/workspace/file-extras";
import { ActionForm, SubmitButton } from "../action-form";

const CHIP = {
  draft: { tone: "review", label: "Draft" },
  // Approved by a person, but this office cannot mail it yet: it is not "Sent".
  approved: { tone: "waiting", label: "Approved, not sent" },
  sent: { tone: "clear", label: "Sent" },
} as const;

/** Drafted messages. Nothing leaves until a second person approves it. */
export function FollowUpsCard({ rows }: { rows: FollowUpRow[] }) {
  const waiting = rows.filter((row) => row.status === "draft").length;
  return (
    <Card as="section" id="follow-ups" aria-labelledby="fu" padding="none" className="scroll-mt-4">
      <CardHeader
        id="fu"
        title="Follow-ups"
        meta={waiting > 0 ? `${waiting} waiting for approval` : "Nothing waiting"}
      />
      {rows.length === 0 ? (
        <EmptyState icon="inbox" title="No follow-ups yet">
          When a document is late, the assistant drafts a request here. You approve it before it
          goes.
        </EmptyState>
      ) : (
        <ul className="m-0 list-none p-0">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-col gap-2 border-t border-line px-5 py-4">
              <div className="flex flex-wrap items-center gap-2">
                <Chip tone={CHIP[row.status].tone}>{CHIP[row.status].label}</Chip>
                <p className="m-0 min-w-0 flex-1 font-medium">{row.subject}</p>
              </div>
              <p className="m-0 text-xs text-muted">
                To {row.to} · written by {row.writtenBy}
                {row.sentOn ? ` · sent ${formatShortDate(row.sentOn)}` : ""}
              </p>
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
                      Approve and send<span className="sr-only"> {row.subject}</span>
                    </SubmitButton>
                    <span className="text-xs text-muted">
                      {row.approver
                        ? `Needs someone other than ${row.writtenBy}. ${row.approver} can approve it.`
                        : "Needs a second person to approve it."}
                    </span>
                  </div>
                </ActionForm>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
