import { Card, CardHeader, Chip, cx, EmptyState } from "@clearfile/ui";
import { runChasingAction } from "../../app/actions";
import { REQUIREMENT_CHIPS, requirementSummary } from "../../lib/file-view";
import type { RequirementRow } from "../../lib/workspace/types";
import { ActionForm, SubmitButton } from "../action-form";
import { LinkButton } from "../link-button";

export function RequirementsCard({
  fileId,
  requirements,
  canChase,
}: {
  fileId: string;
  requirements: RequirementRow[];
  /** Some requirement is open and waiting on someone else. */
  canChase: boolean;
}) {
  return (
    <Card as="section" aria-labelledby="req" padding="none">
      <CardHeader
        id="req"
        title="Requirements"
        meta={requirementSummary(requirements)}
        actions={
          canChase ? (
            <ActionForm action={runChasingAction} fields={{ fileId }}>
              <SubmitButton>Run chasing now</SubmitButton>
            </ActionForm>
          ) : undefined
        }
      />
      {requirements.length === 0 ? (
        <EmptyState
          icon="files"
          title="No checklist yet"
          action={<LinkButton href="/files/new">Confirm the contract</LinkButton>}
        >
          Confirm what the assistant read, and the checklist builds itself.
        </EmptyState>
      ) : (
        <ul className="m-0 list-none p-0">
          {requirements.map((req) => {
            const chip = REQUIREMENT_CHIPS[req.state];
            return (
              <li
                key={req.id}
                className={cx(
                  "flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line px-5 py-3",
                  req.state === "review" && "bg-selected",
                )}
              >
                <Chip tone={chip.tone} className="w-[72px] justify-center">
                  {chip.label}
                </Chip>
                <div className="min-w-40 flex-1">
                  <p className={cx("m-0", req.state === "review" && "font-medium")}>{req.label}</p>
                  {req.note ? <p className="m-0 text-xs text-muted">{req.note}</p> : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
