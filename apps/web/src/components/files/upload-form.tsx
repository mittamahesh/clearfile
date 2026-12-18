"use client";

import { useId, useState } from "react";
import { uploadPdfAction } from "../../app/actions";
import {
  checkFileChoice,
  PRIVACY_NOTICE,
  UPLOAD_HELP,
  UPLOAD_KINDS,
} from "../../lib/workspace/upload-rules";
import { ActionForm, SubmitButton } from "../action-form";

const FIELD =
  "h-11 w-full rounded-control border border-line-control bg-surface px-3 text-sm text-ink md:h-10";

/**
 * Add a real PDF to a file and say what it is. Only the browser's own check of the size happens
 * here; the server checks everything again. In live mode the notice says where the text goes.
 */
export function UploadForm({ fileId, liveAi }: { fileId: string; liveAi: boolean }) {
  const [problem, setProblem] = useState<string | null>(null);
  const ids = { file: useId(), kind: useId(), help: useId() };
  return (
    <ActionForm
      action={uploadPdfAction}
      fields={{ fileId }}
      className="gap-3 border-t border-line px-5 py-4"
    >
      <h3 className="m-0 text-[13px] font-semibold">Upload a PDF</h3>
      <div className="flex flex-col gap-1">
        <label htmlFor={ids.file} className="text-xs font-medium text-muted">
          PDF file
        </label>
        <input
          id={ids.file}
          name="file"
          type="file"
          accept="application/pdf,.pdf"
          required
          aria-describedby={ids.help}
          aria-invalid={problem === null ? undefined : true}
          onChange={(event) => setProblem(checkFileChoice(event.currentTarget.files?.[0]))}
          className={`${FIELD} py-2 text-[13px] file:mr-3 file:rounded-sm file:border-0 file:bg-waiting-bg file:px-2 file:py-1 file:text-[13px] file:font-medium`}
        />
        <p id={ids.help} className="m-0 text-xs text-muted">
          {UPLOAD_HELP}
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
      <div className="flex flex-col gap-1">
        <label htmlFor={ids.kind} className="text-xs font-medium text-muted">
          What kind of document is it?
        </label>
        <select id={ids.kind} name="kind" required defaultValue="" className={FIELD}>
          <option value="" disabled>
            Choose a kind
          </option>
          {UPLOAD_KINDS.map((kind) => (
            <option key={kind.value} value={kind.value}>
              {kind.label}
            </option>
          ))}
        </select>
      </div>
      {liveAi ? <p className="m-0 text-xs text-muted">{PRIVACY_NOTICE}</p> : null}
      <div>
        <SubmitButton disabled={problem !== null}>Upload and read</SubmitButton>
      </div>
    </ActionForm>
  );
}
