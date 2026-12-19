"use client";

import { Card, Skeleton } from "@clearfile/ui";
import { useEffect, useReducer, useRef } from "react";
import { type FormState, readSampleAction } from "../../app/actions";
import { INITIAL_INTAKE, intakeReducer } from "../../lib/intake-flow";
import type { IntakeMode } from "../../lib/intake-mode";
import { PageHeader } from "../page-header";
import { IntakeStart } from "./intake-start";

const NOT_YET =
  "Reading a contract with AI is not switched on in this version yet. Use the Type the details tab.";
const WENT_WRONG = "Something went wrong, and nothing was kept. Try again, or type the details.";

/**
 * First step: give the assistant a contract, or type the details. A good file or pasted text
 * starts the real read on the server (which redirects to the result). Anything it cannot read
 * is turned away here, in plain words.
 */
export function IntakeFlow({ mode, aiReads }: { mode: IntakeMode; aiReads: boolean }) {
  const [state, dispatch] = useReducer(intakeReducer, INITIAL_INTAKE);
  const started = useRef(false);
  const reading = state.phase === "reading";

  useEffect(() => {
    if (!reading || started.current) return;
    started.current = true;
    // Until contracts are read for real, the demo reads its one sample, and a live workspace says so.
    const run: Promise<FormState> =
      mode === "demo" ? readSampleAction() : Promise.resolve({ ok: false, message: NOT_YET });
    run
      .then((result: FormState) => {
        if (result && !result.ok) dispatch({ type: "failed", message: result.message });
      })
      .catch(() => dispatch({ type: "failed", message: WENT_WRONG }))
      .finally(() => {
        started.current = false;
      });
  }, [reading, mode]);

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
            dispatch({ type: "drop", fileName: "Sample purchase agreement.pdf", size: 1_400_000 });
          }}
          onFile={(file) => {
            dispatch({ type: "drop", fileName: file.name, size: file.size });
          }}
          onPaste={(text) => {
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
