"use client";

import { useId, useState } from "react";
import {
  readSampleResaleAction,
  uploadResaleAction,
} from "../../app/(app)/files/[id]/resale-actions";
import { checkResaleChoice, RESALE_HELP } from "../../lib/workspace/resale-rules";
import { PRIVACY_NOTICE } from "../../lib/workspace/upload-rules";
import { ActionForm, SubmitButton } from "../action-form";

const FIELD =
  "h-11 w-full rounded-control border border-line-control bg-surface px-3 text-sm text-ink md:h-10";

/**
 * Where a resale package is read. A live workspace takes a PDF (the browser only checks the size;
 * the server checks everything again). The demo reads its made-up sample package instead, through
 * recorded answers, so it can be seen without a model.
 */
export function ResaleUpload({
  fileId,
  mode,
  replaces,
}: {
  fileId: string;
  mode: "upload" | "sample";
  /** True when the file already has a package: reading another replaces it. */
  replaces: boolean;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const ids = { file: useId(), help: useId() };
  const verb = replaces ? "Read another package" : "Upload and read";
  if (mode === "sample") {
    return (
      <ActionForm action={readSampleResaleAction} fields={{ fileId }} className="px-5 py-4">
        <p className="m-0 text-[13px] text-muted">
          This demo reads a made-up resale package, with recorded answers. Nothing leaves this
          machine.
        </p>
        <div>
          <SubmitButton>
            {replaces ? "Read the sample again" : "Read the sample package"}
          </SubmitButton>
        </div>
      </ActionForm>
    );
  }
  return (
    <ActionForm action={uploadResaleAction} fields={{ fileId }} className="gap-3 px-5 py-4">
      <div className="flex flex-col gap-1">
        <label htmlFor={ids.file} className="text-xs font-medium text-muted">
          Resale package (PDF)
        </label>
        <input
          id={ids.file}
          name="file"
          type="file"
          accept="application/pdf,.pdf"
          required
          aria-describedby={ids.help}
          aria-invalid={problem === null ? undefined : true}
          onChange={(event) => setProblem(checkResaleChoice(event.currentTarget.files?.[0]))}
          className={`${FIELD} py-2 text-[13px] file:mr-3 file:rounded-sm file:border-0 file:bg-waiting-bg file:px-2 file:py-1 file:text-[13px] file:font-medium`}
        />
        <p id={ids.help} className="m-0 text-xs text-muted">
          {RESALE_HELP}
        </p>
        {problem === null ? null : (
          <p
            role="alert"
            className="m-0 rounded-control border border-danger-line bg-danger-bg px-3 py-2 text-[13px] text-danger-fg"
          >
            {problem}
          </p>
        )}
      </div>
      <p className="m-0 text-xs text-muted">{PRIVACY_NOTICE}</p>
      {replaces ? (
        <p className="m-0 text-xs text-muted">
          Reading another package replaces this one. Values people entered stay on the audit trail.
        </p>
      ) : null}
      <div>
        <SubmitButton disabled={problem !== null}>{verb}</SubmitButton>
      </div>
    </ActionForm>
  );
}
