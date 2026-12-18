"use client";

import { Callout } from "@clearfile/ui";
import { type ReactNode, useActionState } from "react";
import { useNotify } from "../../../components/toast";
import type { ActionResult } from "../types";

export type GateAction = (previous: ActionResult | null, data: FormData) => Promise<ActionResult>;

export type ActionFormProps = {
  action: GateAction;
  fileId: string;
  children: ReactNode;
  className?: string;
};

/**
 * One server action behind one form. The answer is said in a toast and, when the action did
 * not go through, stays on screen under the form so the person can see why.
 */
export function ActionForm({ action, fileId, children, className }: ActionFormProps) {
  const notify = useNotify();
  const [result, submit] = useActionState<ActionResult | null, FormData>(async (previous, data) => {
    const answer = await action(previous, data);
    notify(answer.message);
    return answer;
  }, null);
  return (
    <form action={submit} className={className}>
      <input type="hidden" name="fileId" value={fileId} />
      {children}
      {result && !result.ok ? (
        <Callout
          tone={result.tone === "error" ? "danger" : "warning"}
          role="alert"
          className="mt-3"
        >
          {result.message}
        </Callout>
      ) : null}
    </form>
  );
}
