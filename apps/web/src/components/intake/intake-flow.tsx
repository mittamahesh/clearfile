"use client";

import { Card, Skeleton } from "@clearfile/ui";
import { useEffect, useReducer, useRef } from "react";
import { type FormState, readSampleAction } from "../../app/actions";
import { INITIAL_INTAKE, intakeReducer } from "../../lib/intake-flow";
import { PageHeader } from "../page-header";
import { IntakeStart } from "./intake-start";

/**
 * First step: give the assistant a contract. A good file or pasted text starts the real read on
 * the server (which redirects to the result). Anything it cannot read is turned away here.
 */
export function IntakeFlow() {
  const [state, dispatch] = useReducer(intakeReducer, INITIAL_INTAKE);
  const started = useRef(false);
  const reading = state.phase === "reading";

  useEffect(() => {
    if (!reading || started.current) return;
    started.current = true;
    readSampleAction()
      .then((result: FormState) => {
        if (result && !result.ok) dispatch({ type: "failed", message: result.message });
      })
      .catch(() => undefined)
      .finally(() => {
        started.current = false;
      });
  }, [reading]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="New file"
        crumbs={[{ label: "Files", href: "/files" }, { label: "New file" }]}
        subtitle="Drop in a contract. The assistant reads it, and you check what it found."
      />
      {state.phase === "idle" || state.phase === "error" ? (
        <IntakeStart
          problem={state.phase === "error" ? state.message : undefined}
          onFile={(file) => dispatch({ type: "drop", fileName: file.name, size: file.size })}
          onPaste={(text) => dispatch({ type: "paste", text })}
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
