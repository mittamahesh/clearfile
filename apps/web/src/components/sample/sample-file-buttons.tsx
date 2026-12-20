import type { ComponentProps } from "react";
import { removeSampleFileAction, trySampleFileAction } from "../../app/sample-actions";
import { ActionForm, SubmitButton } from "../action-form";

type Variant = ComponentProps<typeof SubmitButton>["variant"];

/** "Try a sample file": made-up documents, read from recorded answers, so it costs nothing. */
export function TrySampleFile({ variant = "secondary" }: { variant?: Variant }) {
  return (
    <ActionForm action={trySampleFileAction}>
      <div>
        <SubmitButton variant={variant}>Try a sample file</SubmitButton>
      </div>
    </ActionForm>
  );
}

/** One click takes the sample file and everything it brought away. */
export function RemoveSampleFile({ fileId }: { fileId: string }) {
  return (
    <ActionForm action={removeSampleFileAction} fields={{ fileId }}>
      <div>
        <SubmitButton variant="secondary">Remove the sample file</SubmitButton>
      </div>
    </ActionForm>
  );
}
