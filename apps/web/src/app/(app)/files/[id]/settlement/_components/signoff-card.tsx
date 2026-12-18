import { Card, CardHeader, Chip, EmptyState } from "@clearfile/ui";
import Link from "next/link";
import { DemoButton } from "../../../../../../components/demo-button";
import type { Blocker } from "../../../../../../lib/settlement-view";

/**
 * What stands between this settlement and sign-off, in plain words. The button opens only when
 * the list is empty. Sign-off itself is not built in the service layer yet, so it says so.
 */
export function SignOffCard({
  blockers,
  canSignOff,
}: {
  blockers: readonly Blocker[];
  canSignOff: boolean;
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
            {canSignOff ? "Nothing in the way" : `${blockers.length} to clear`}
          </Chip>
        }
      />
      {canSignOff ? (
        <EmptyState title="Nothing is in the way">
          Every number is known and inside its limit. A closer can sign off this settlement.
        </EmptyState>
      ) : (
        <ul aria-label="Things to clear before sign-off" className="m-0 list-none p-0">
          {blockers.map((blocker) => (
            <li
              key={blocker.text}
              className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-5 py-3"
            >
              <p className="m-0 min-w-0 flex-1 basis-60 text-sm">{blocker.text}</p>
              <Link
                href={blocker.href}
                className="text-[13px] font-medium text-indigo-700 underline"
              >
                {blocker.action}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-3 border-t border-line bg-row-hover px-5 py-4">
        <p className="m-0 min-w-0 flex-1 basis-60 text-[13px] text-muted">
          {canSignOff
            ? "Sign-off is a person's decision. Nothing is sent when you sign."
            : "Sign-off stays closed until every item above is cleared."}
        </p>
        <DemoButton
          variant="primary"
          disabled={!canSignOff}
          note="Recording the sign-off is not built yet. Every check here already passes."
        >
          Sign off settlement
        </DemoButton>
      </div>
    </Card>
  );
}
