import { Callout } from "@clearfile/ui";
import { markReviewedAction } from "../../app/actions";
import type { FlagRow } from "../../lib/workspace/review-model";
import { ActionForm, SubmitButton } from "../action-form";

/** A check that needs a person: shown until someone confirms it and says how. */
export function FlagCard({ flag }: { flag: FlagRow }) {
  if (!flag.open) {
    return (
      <p className="m-0 rounded-control bg-clear-bg px-3 py-2 text-[13px] text-clear-fg">
        Checked by {flag.resolved?.by}: {flag.resolved?.note}. ({flag.reason})
      </p>
    );
  }
  return (
    <Callout tone="warning">
      <p className="m-0">{flag.reason}</p>
      <ActionForm
        action={markReviewedAction}
        fields={{ itemId: flag.queueItemId }}
        className="mt-3"
      >
        <label className="flex flex-col gap-1 text-xs font-medium text-warning-fg">
          What did you check? (required)
          <input
            name="note"
            required
            placeholder="For example: confirmed the amount with the lender"
            className="h-11 rounded-control border border-line-control bg-surface px-3 text-sm font-normal text-ink md:h-10"
          />
        </label>
        <div>
          <SubmitButton variant="primary">Mark as checked</SubmitButton>
        </div>
      </ActionForm>
    </Callout>
  );
}
