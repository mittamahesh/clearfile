"use client";

import { Card, Skeleton } from "@clearfile/ui";
import { useEffect, useReducer, useRef } from "react";
import {
  type FormState,
  readPastedContractAction,
  readSampleAction,
  readUploadedContractAction,
} from "../../app/actions";
import { INITIAL_INTAKE, intakeReducer } from "../../lib/intake-flow";
import { INTAKE_TOO_BIG_MESSAGE, intakeSizeProblem } from "../../lib/intake-limits";
import type { IntakeMode } from "../../lib/intake-mode";
import { PageHeader } from "../page-header";
import { IntakeStart } from "./intake-start";

const WENT_WRONG = "Something went wrong, and nothing was kept. Try again, or type the details.";

/** What the person gave us, kept until the read starts. */
type Job = { kind: "sample" } | { kind: "file"; file: File } | { kind: "paste"; text: string };

/** Starts the read for a job. A good result redirects from the server and never comes back here. */
function start(job: Job): Promise<FormState> {
  if (job.kind === "sample") return readSampleAction();
  const data = new FormData();
  if (job.kind === "file") {
    data.set("file", job.file);
    return readUploadedContractAction(data);
  }
  data.set("text", job.text);
  return readPastedContractAction(data);
}

/**
 * First step: give the assistant a contract, or type the details. A good file or pasted text
 * starts the real read on the server (which redirects to the result). Anything it cannot read
 * is turned away here, in plain words.
 */
export function IntakeFlow({ mode, aiReads }: { mode: IntakeMode; aiReads: boolean }) {
  const [state, dispatch] = useReducer(intakeReducer, INITIAL_INTAKE);
  const started = useRef(false);
  const job = useRef<Job>({ kind: "sample" });
  const reading = state.phase === "reading";

  useEffect(() => {
    if (!reading || started.current) return;
    started.current = true;
    const current = job.current;
    start(current)
      .then((result: FormState) => {
        if (result && !result.ok) dispatch({ type: "failed", message: result.message });
      })
      .catch(() =>
        // A body the server refused before our code ran (too big) throws here: say what to do.
        dispatch({
          type: "failed",
          message:
            current.kind === "file" && intakeSizeProblem(current.file.size) !== null
              ? INTAKE_TOO_BIG_MESSAGE
              : WENT_WRONG,
        }),
      )
      .finally(() => {
        started.current = false;
      });
  }, [reading]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="New file"
        crumbs={[{ label: "Files", href: "/files" }, { label: "New file" }]}
        subtitle="Drop in a contract and check what the assistant found, or type the details yourself."
      />
      {state.phase === "idle" || state.phase === "error" ? (
        <IntakeStart
          mode={mode}
          aiReads={aiReads}
          problem={state.phase === "error" ? state.message : undefined}
          onSample={() => {
            job.current = { kind: "sample" };
            dispatch({ type: "drop", fileName: "Sample purchase agreement.pdf", size: 1_400_000 });
          }}
          onFile={(file) => {
            job.current = { kind: "file", file };
            dispatch({ type: "drop", fileName: file.name, size: file.size });
          }}
          onPaste={(text) => {
            job.current = { kind: "paste", text };
            dispatch({ type: "paste", text });
          }}
        />
      ) : (
        <Card padding="lg" className="max-w-3xl" aria-busy="true">
          <p role="status" className="m-0 mb-4 font-medium">
            Reading {state.fileName}. This takes a moment.
          </p>
          <div aria-hidden="true" className="flex flex-col gap-3">
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/5" />
          </div>
        </Card>
      )}
    </div>
  );
}
