import { Card, CardHeader, Chip, EmptyState } from "@clearfile/ui";
import Link from "next/link";
import { signOffAction } from "../../../../../../features/money-gate/actions";
import { ActionForm } from "../../../../../../features/money-gate/components/action-form";
import { SubmitButton } from "../../../../../../features/money-gate/components/submit-button";
import { MONEY_OFF_MESSAGE } from "../../../../../../lib/live-mode";
import type { Blocker, SettlementModel } from "../../../../../../lib/settlement-view";

/**
 * What stands between this settlement and sign-off, in plain words. The button opens only when
 * the list is empty, and only a closer or manager can press it. Once signed, it says who and when.
 */
export function SignOffCard({
  blockers,
  canSignOff,
  signedOff,
  fileId,
  actionsOff = false,
}: {
  blockers: readonly Blocker[];
  canSignOff: boolean;
  signedOff: SettlementModel["signedOff"];
  fileId: string;
  /** True in a live workspace, where money actions are not switched on yet. */
  actionsOff?: boolean;
}) {
  return (
    <Card
      as="section"
      id="signoff"
      aria-labelledby="signoff-title"
      padding="none"
      className="scroll-mt-6"
    >
      <CardHeader
        id="signoff-title"
        title="Before sign-off"
        actions={
          <Chip tone={canSignOff ? "clear" : "review"}>
            {signedOff
              ? "Signed off"
              : canSignOff
                ? "Nothing in the way"
                : `${blockers.length} to clear`}
          </Chip>
        }
      />
      {canSignOff ? (
        <EmptyState title="Nothing is in the way">
          {signedOff
            ? "Every number was known and inside its limit when it was signed."
            : "Every number is known and inside its limit. A closer can sign off this settlement."}
        </EmptyState>
      ) : (
        <ul aria-label="Things to clear before sign-off" className="m-0 list-none p-0">
          {blockers.map((blocker) => (
            <li
              key={blocker.text}
              className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-5 py-3"
            >
              <p className="m-0 min-w-0 flex-1 basis-60 text-sm">{blocker.text}</p>
              <Link href={blocker.href} className="text-[13px] font-medium text-accent underline">
                {blocker.action}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-3 border-t border-line bg-row-hover px-5 py-4">
        {signedOff ? (
          <p className="m-0 min-w-0 flex-1 basis-60 text-[13px]" data-testid="signed-off">
            Signed off by <strong>{signedOff.by}</strong> on {signedOff.when}. Nothing was sent and
            no money moved.
          </p>
        ) : (
          <>
            <p className="m-0 min-w-0 flex-1 basis-60 text-[13px] text-muted">
              {canSignOff
                ? "Sign-off is a person's decision. Only a closer or manager can sign. Nothing is sent when you sign."
                : "Sign-off stays closed until every item above is cleared."}
            </p>
            {actionsOff ? (
              <p className="m-0 text-[13px] text-muted">{MONEY_OFF_MESSAGE}</p>
            ) : (
              <ActionForm action={signOffAction} fileId={fileId}>
                <SubmitButton variant="primary" disabled={!canSignOff}>
                  Sign off settlement
                </SubmitButton>
              </ActionForm>
            )}
          </>
        )}
      </div>
    </Card>
  );
}
