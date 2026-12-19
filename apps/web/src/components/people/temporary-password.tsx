"use client";

import { Button, Callout } from "@clearfile/ui";
import { useId, useState } from "react";

/**
 * The temporary password of a person who was just added. It is on screen once: it is not kept
 * anywhere and cannot be shown again, so the Copy button is the way to hand it over. "Done" takes it
 * off the screen.
 */
export function TemporaryPassword({
  name,
  password,
  onDone,
}: {
  name: string;
  password: string;
  onDone: () => void;
}) {
  const id = useId();
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  async function copyIt() {
    try {
      await navigator.clipboard.writeText(password);
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
  }
  return (
    <Callout tone="info" title={`Temporary password for ${name}`} role="status">
      <p className="m-0 mb-2">
        Give it to them now. It is shown only once and we do not keep it, so copy it before you
        leave this page. Ask them to change it under Settings after they sign in.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <code
          id={id}
          className="min-w-0 rounded-control border border-line-control bg-surface px-3 py-2 font-mono text-sm break-all text-ink select-all"
        >
          {password}
        </code>
        <Button type="button" onClick={copyIt} aria-describedby={id}>
          {copy === "copied" ? "Copied" : "Copy"}
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Done
        </Button>
      </div>
      <p role="status" className="m-0 mt-2 min-h-5 text-xs">
        {copy === "copied" ? "Copied to your clipboard." : null}
        {copy === "failed"
          ? "Your browser did not allow copying. Select the password and copy it by hand."
          : null}
      </p>
    </Callout>
  );
}
