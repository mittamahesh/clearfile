import { Card, Chip } from "@clearfile/ui";
import type { ReactNode } from "react";
import { startFileAction } from "../../app/actions";
import { ActionForm, SubmitButton } from "../action-form";
import { PageHeader } from "../page-header";
import { type TypedDefaults, TypedDetailsForm } from "./typed-details-form";

/**
 * A file whose details a person typed in, waiting at intake. They can fill in what is missing, and
 * start the file once it has what the checklist needs. Nothing here was read by an assistant.
 */
export function TypedFileView({
  fileId,
  title,
  defaults,
  missing,
  extra = null,
}: {
  fileId: string;
  title: string;
  defaults: TypedDefaults;
  /** What the checklist still needs, in plain words. Empty when the file can start. */
  missing: string[];
  /** What documents dropped on this file did, shown above the details. */
  extra?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={title}
        crumbs={[{ label: "Files", href: "/files" }, { label: "New file" }]}
        chips={<Chip tone="waiting">Stage 1 of 8: intake</Chip>}
        subtitle="You entered these details. Add anything missing, then start the file."
      />
      {extra}
      <Card as="section" aria-label="Details you entered" padding="lg">
        <TypedDetailsForm fileId={fileId} defaults={defaults} submitLabel="Save details" />
      </Card>
      <Card as="section" aria-label="Start the file" padding="lg">
        <div className="flex flex-wrap items-start gap-3">
          <p role="status" className="m-0 min-w-52 flex-1 text-[13px] text-muted">
            {missing.length > 0
              ? `To start the file, add ${new Intl.ListFormat("en", { type: "conjunction" }).format(missing)}. Nothing is guessed for you.`
              : "Starting the file builds its checklist. Nothing is sent to anyone yet."}
          </p>
          <ActionForm action={startFileAction} fields={{ fileId }}>
            <SubmitButton variant="primary" disabled={missing.length > 0}>
              Start the file
            </SubmitButton>
          </ActionForm>
        </div>
      </Card>
    </div>
  );
}
