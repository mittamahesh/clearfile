import { Callout, Chip } from "@clearfile/ui";
import { isNewFileId } from "@clearfile/workflows";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ActionForm, SubmitButton } from "../../../../components/action-form";
import { FileStatePanel } from "../../../../components/files/file-state-panel";
import { IntakeFlow } from "../../../../components/intake/intake-flow";
import { TypedFileView } from "../../../../components/intake/typed-file-view";
import { PageHeader } from "../../../../components/page-header";
import { ReviewPanel } from "../../../../components/review/review-panel";
import { getActor } from "../../../../lib/actor";
import { intakeMode } from "../../../../lib/intake-mode";
import { getWorkspace } from "../../../../lib/runtime";
import { buildStateModel } from "../../../../lib/workspace/file-state";
import { intakeModel } from "../../../../lib/workspace/intake-model";
import { detailsOfFile, missingToStart } from "../../../../lib/workspace/new-file";
import { startFileAction } from "../../../actions";

export const metadata: Metadata = { title: "New file" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function NewFilePage({ searchParams }: Props) {
  const rt = await getWorkspace();
  const asked = (await searchParams).file;
  const wanted = typeof asked === "string" ? asked : null;
  const known = wanted === null ? undefined : rt.ctx.store.files.get(rt.ctx.tenantId, wanted);
  // A file that has already started has its own screen.
  if (known !== undefined && known.stage !== "intake") redirect(`/files/${known.id}`);
  // A plain visit is always the start of a new file, never somebody's unfinished one.
  const model = wanted === null ? null : intakeModel(rt.ctx, wanted);
  if (model === null) {
    // A file a person typed in has no contract to review: show what they entered.
    const details =
      known?.stage === "intake" && isNewFileId(known.id) ? detailsOfFile(rt.ctx, known.id) : null;
    if (known !== undefined && details !== null) {
      return (
        <TypedFileView
          fileId={known.id}
          title={known.address}
          defaults={details}
          missing={missingToStart(rt, known.id)}
        />
      );
    }
    return <IntakeFlow mode={intakeMode(process.env)} aiReads={rt.mode === "live"} />;
  }

  const fileState = buildStateModel(rt, model.file.id, await getActor(rt));
  const stateWaiting = fileState !== null && fileState.notice !== null;
  const waiting = model.unresolved.length > 0 || stateWaiting;
  const hint =
    model.unresolved.length > 0
      ? `Choose a value for ${new Intl.ListFormat("en", { type: "conjunction" }).format(model.unresolved).toLowerCase()} to continue. Nothing is guessed for you.`
      : stateWaiting
        ? "Confirm or change the state to continue. Nothing is guessed for you."
        : `Starting the file builds a checklist of ${model.requirementsCount} requirements. Nothing is sent to anyone yet.`;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={model.file.address}
        crumbs={[{ label: "Files", href: "/files" }, { label: "New file" }]}
        chips={<Chip tone="waiting">Stage 1 of 8: intake</Chip>}
        subtitle={
          model.notice === null
            ? "The assistant read the contract three times. Check what it found, then start the file."
            : "Nothing could be read from this document. Enter each value yourself, then start the file."
        }
      />
      {model.notice === null ? null : (
        <Callout tone="warning" role="status" title="The document is kept, but nothing was read">
          {model.notice}
        </Callout>
      )}
      {fileState === null ? null : <FileStatePanel model={fileState} />}
      <ReviewPanel
        model={model.review}
        id="intake-review"
        heading="What the assistant found"
        footer={
          <div className="flex flex-wrap items-start gap-3">
            <p role="status" className="m-0 min-w-52 flex-1 text-[13px] text-muted">
              {hint}
            </p>
            <ActionForm action={startFileAction} fields={{ fileId: model.file.id }}>
              <SubmitButton variant="primary" disabled={waiting}>
                Confirm and start file
              </SubmitButton>
            </ActionForm>
          </div>
        }
      />
    </div>
  );
}
