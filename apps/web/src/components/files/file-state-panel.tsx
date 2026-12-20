import { US_STATES } from "@clearfile/rules";
import { Callout, Card, CardHeader, Select } from "@clearfile/ui";
import { changeStateAction } from "../../app/actions";
import type { StateModel } from "../../lib/workspace/file-state";
import { ActionForm, SubmitButton } from "../action-form";

/**
 * The file's own state and practice model. While the state is only assumed (the address gave none)
 * it says so in plain words and asks a person to change it or confirm it.
 */
export function FileStatePanel({ model }: { model: StateModel }) {
  return (
    <Card as="section" aria-label="State of the file" padding="none">
      <CardHeader title="State" meta={model.heading} />
      <div className="flex flex-col gap-3 border-t border-line px-5 py-4 text-[13px]">
        <p className="m-0 text-muted">{model.practice}</p>
        {model.notice === null ? null : (
          <Callout tone="warning" role="status" title="Check the state">
            {model.notice}
          </Callout>
        )}
        {model.canChange ? (
          <ActionForm
            action={changeStateAction}
            fields={{ fileId: model.fileId }}
            className="max-w-xs"
          >
            <Select
              key={`${model.state}-${model.notice === null}`}
              label="Change the state"
              name="state"
              defaultValue={model.state}
            >
              {US_STATES.map(([code, name]) => (
                <option key={code} value={code}>
                  {code}, {name}
                </option>
              ))}
            </Select>
            <div>
              <SubmitButton variant="secondary">
                {model.notice === null ? "Save the state" : "Confirm the state"}
              </SubmitButton>
            </div>
          </ActionForm>
        ) : null}
      </div>
    </Card>
  );
}
