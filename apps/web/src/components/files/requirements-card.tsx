import { Card, CardHeader, Chip, cx, EmptyState } from "@clearfile/ui";
import type { DemoFile } from "../../lib/demo-data";
import { REQUIREMENT_CHIPS, requirementSummary } from "../../lib/file-view";
import { DemoButton } from "../demo-button";
import { LinkButton } from "../link-button";

export function RequirementsCard({ file }: { file: DemoFile }) {
  const { requirements } = file;
  return (
    <Card as="section" aria-labelledby="req" padding="none">
      <CardHeader id="req" title="Requirements" meta={requirementSummary(requirements)} />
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
                {req.action ? (
                  <DemoButton
                    className="max-sm:ml-[84px]"
                    note="Drafted for your approval. Nothing is sent until you approve it."
                  >
                    {req.action}
                    <span className="sr-only"> for {req.label}</span>
                  </DemoButton>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
