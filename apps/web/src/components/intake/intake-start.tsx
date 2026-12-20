"use client";

import { Button, Callout, Card, cx, Icon, Tabs, Textarea } from "@clearfile/ui";
import { type DragEvent, useState } from "react";
import { INTAKE_MAX_BYTES } from "../../lib/intake-limits";
import type { IntakeMode } from "../../lib/intake-mode";
import { DropZone } from "../files/drop-zone";
import { TypedDetailsForm } from "./typed-details-form";

export type IntakeStartProps = {
  /** The demo has a sample contract to try. A live workspace has none. */
  mode: IntakeMode;
  /** True when the server can read a contract with AI. */
  aiReads: boolean;
  onFile: (file: File) => void;
  onSample: () => void;
  onPaste: (text: string) => void;
  /** Shown above the choices when the last try failed. */
  problem?: string | undefined;
};

const DEMO_NOTE =
  "Demo mode: the recorded assistant has only seen one contract, the sample for 310 Birch Ln. Try the sample, or type the details yourself. It is read three times for real, and nothing is sent to anyone.";

function Dropzone({
  onFile,
  onSample,
  mode,
}: Pick<IntakeStartProps, "onFile" | "onSample" | "mode">) {
  const [dragging, setDragging] = useState(false);

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files[0];
    if (file) onFile(file);
  }

  return (
    <div className="flex flex-col gap-4">
      <label
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cx(
          "flex cursor-pointer flex-col items-center gap-3 rounded-card border-2 border-dashed px-6 py-12 text-center focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent",
          dragging ? "border-accent bg-tint" : "border-line-control bg-row-hover hover:bg-hover",
        )}
      >
        <span className="flex size-11 items-center justify-center rounded-full bg-tint text-on-tint">
          <Icon name="upload" size={20} />
        </span>
        <span className="text-base font-medium">Drag a contract here</span>
        <span className="text-sm text-muted">
          or choose a PDF, up to {INTAKE_MAX_BYTES / (1024 * 1024)} MB for now. Word files and
          photos are not read yet.
        </span>
        <input
          type="file"
          accept=".pdf,application/pdf"
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) onFile(file);
            event.target.value = "";
          }}
        />
        <span className="inline-flex min-h-11 items-center rounded-control border border-line-control bg-surface px-3.5 text-[13px] font-medium md:min-h-9">
          Choose a file
        </span>
      </label>
      {mode === "demo" ? (
        <p className="m-0 text-center text-sm text-muted">
          No contract handy?{" "}
          <button
            type="button"
            onClick={onSample}
            className="rounded-sm font-medium text-accent underline underline-offset-2"
          >
            Try the sample contract
          </button>
        </p>
      ) : null}
    </div>
  );
}

function PasteBox({ onPaste }: Pick<IntakeStartProps, "onPaste">) {
  const [text, setText] = useState("");
  return (
    <div className="flex flex-col gap-3">
      <Textarea
        label="Contract text"
        hint="Paste the text of a contract or an email that has the deal details."
        rows={9}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <div>
        <Button variant="primary" onClick={() => onPaste(text)}>
          Read it
        </Button>
      </div>
    </div>
  );
}

/** First step: give the assistant a contract. */
export function IntakeStart({
  mode,
  aiReads,
  onFile,
  onSample,
  onPaste,
  problem,
}: IntakeStartProps) {
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      {problem ? (
        <Callout tone="danger" role="alert" title="We could not read that">
          {problem}
        </Callout>
      ) : null}
      {aiReads ? (
        <DropZone
          fileId={null}
          heading="Drop everything"
          intro="Drop the whole stack at once: the purchase contract, title commitment, payoff letter, HOA papers, tax bill and the rest. The contract makes the file, and every document is read and checked against the checklist."
        />
      ) : null}
      <Card padding="lg">
        <Tabs
          label="How to add the contract"
          tabs={[
            {
              id: "upload",
              label: "Upload a file",
              content: <Dropzone onFile={onFile} onSample={onSample} mode={mode} />,
            },
            { id: "paste", label: "Paste text", content: <PasteBox onPaste={onPaste} /> },
            { id: "type", label: "Type the details", content: <TypedDetailsForm /> },
          ]}
        />
      </Card>
      <Callout tone="neutral">
        {mode === "demo"
          ? DEMO_NOTE
          : aiReads
            ? "The assistant reads your contract with AI. Every value comes with its quote and page, and anything it is not sure of is left for you."
            : "Reading a contract with AI is not switched on for this workspace. Type the details of the deal instead. Every value is saved as entered by you."}
      </Callout>
    </div>
  );
}
