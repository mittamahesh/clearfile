"use client";

import { Callout } from "@clearfile/ui";
import { useActionState } from "react";
import type { FormState } from "../../app/actions";
import { verifyAuditAction } from "../../app/actions";
import { SubmitButton } from "../action-form";

/** Runs the audit-chain check and says plainly whether the chain is intact. */
export function VerifyChain() {
  const [state, run] = useActionState<FormState>(() => verifyAuditAction(), null);
  return (
    <form action={run} className="mt-4 flex flex-col gap-3 border-t border-line pt-4">
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton>Verify audit chain</SubmitButton>
        <p className="m-0 min-w-52 flex-1 text-xs text-muted">
          Checks every event for the whole office, not only this file, and that none was edited,
          added or removed.
        </p>
      </div>
      {state ? (
        <Callout tone={state.ok ? "info" : "danger"} role={state.ok ? "status" : "alert"}>
          {state.message}
        </Callout>
      ) : null}
    </form>
  );
}
