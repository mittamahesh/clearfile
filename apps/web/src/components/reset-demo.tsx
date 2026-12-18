import { resetDemoAction } from "../app/actions";
import { ActionForm, SubmitButton } from "./action-form";

/**
 * The one control that puts the in-memory demo workspace back the way the morning began. It is
 * used on Settings and under the money gate, and both run the same action.
 */
export function ResetDemo({ note }: { note?: string }) {
  return (
    <ActionForm action={resetDemoAction}>
      <div className="flex flex-wrap items-center gap-3 text-[13px] text-muted">
        {note ? <p className="m-0 flex-1 basis-64">{note}</p> : null}
        <SubmitButton variant={note ? "ghost" : "secondary"}>Start the demo over</SubmitButton>
      </div>
    </ActionForm>
  );
}
