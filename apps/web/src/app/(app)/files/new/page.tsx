import { Chip } from "@clearfile/ui";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ActionForm, SubmitButton } from "../../../../components/action-form";
import { IntakeFlow } from "../../../../components/intake/intake-flow";
import { PageHeader } from "../../../../components/page-header";
import { ReviewPanel } from "../../../../components/review/review-panel";
import { getWorkspace } from "../../../../lib/runtime";
import { intakeFiles, intakeModel } from "../../../../lib/workspace/intake-model";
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
  const target =
    wanted ?? intakeFiles(rt.ctx).find((file) => intakeModel(rt.ctx, file.id) !== null)?.id ?? null;
  const model = target === null ? null : intakeModel(rt.ctx, target);
  if (model === null) return <IntakeFlow />;

  const waiting = model.unresolved.length > 0;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={model.file.address}
        crumbs={[{ label: "Files", href: "/files" }, { label: "New file" }]}
        chips={<Chip tone="waiting">Stage 1 of 8: intake</Chip>}
        subtitle="The assistant read the contract three times. Check what it found, then start the file."
      />
      <ReviewPanel
        model={model.review}
        id="intake-review"
        heading="What the assistant found"
        footer={
          <div className="flex flex-wrap items-start gap-3">
            <p role="status" className="m-0 min-w-52 flex-1 text-[13px] text-muted">
              {waiting
                ? `Choose a value for ${model.unresolved.join(" and ").toLowerCase()} to continue. Nothing is guessed for you.`
                : `Starting the file builds a checklist of ${model.requirementsCount} requirements. Nothing is sent to anyone yet.`}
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
