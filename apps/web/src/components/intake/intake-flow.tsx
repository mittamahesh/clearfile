"use client";

import { Card, Chip, Skeleton } from "@clearfile/ui";
import { useEffect, useReducer } from "react";
import { SAMPLE_INTAKE } from "../../lib/demo-data";
import { INITIAL_INTAKE, intakeReducer, unresolvedFields } from "../../lib/intake-flow";
import { PageHeader } from "../page-header";
import { IntakeResultView } from "./intake-result";
import { IntakeStart } from "./intake-start";

const READ_MS = 1400;

export function IntakeFlow() {
  const [state, dispatch] = useReducer(intakeReducer, INITIAL_INTAKE);
  const reading = state.phase === "reading";

  useEffect(() => {
    if (!reading) return;
    const timer = window.setTimeout(() => dispatch({ type: "read-done" }), READ_MS);
    return () => window.clearTimeout(timer);
  }, [reading]);

  const ready = state.phase === "ready";
  const crumbs = [{ label: "Files", href: "/files" }, { label: "New file" }];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={ready ? SAMPLE_INTAKE.address : "New file"}
        crumbs={crumbs}
        chips={ready ? <Chip tone="waiting">Stage 1 of 8: intake</Chip> : undefined}
        subtitle={
          ready
            ? "The assistant read the contract. Check what it found, then start the file."
            : "Drop in a contract. The assistant reads it, and you check what it found."
        }
      />

      {state.phase === "idle" || state.phase === "error" ? (
        <IntakeStart
          problem={state.phase === "error" ? state.message : undefined}
          onFile={(file) => dispatch({ type: "drop", fileName: file.name, size: file.size })}
          onPaste={(text) => dispatch({ type: "paste", text })}
        />
      ) : null}

      {reading ? (
        <Card padding="lg" className="max-w-3xl" aria-busy="true">
          <p role="status" className="m-0 mb-4 font-medium">
            Reading {state.fileName}. This takes a moment.
          </p>
          <div aria-hidden="true" className="flex flex-col gap-3">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-11/12" />
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-4 w-full" />
          </div>
        </Card>
      ) : null}

      {state.phase === "ready" ? (
        <IntakeResultView
          result={SAMPLE_INTAKE}
          choices={state.choices}
          unresolved={unresolvedFields(SAMPLE_INTAKE.fields, state.choices)}
          onChoose={(field, value) => dispatch({ type: "choose", field, value })}
        />
      ) : null}
    </div>
  );
}
