"use client";

import { Button, Callout, Card, cx, Icon, Tabs, Textarea } from "@clearfile/ui";
import { type DragEvent, useState } from "react";

export type IntakeStartProps = {
  onFile: (file: { name: string; size: number }) => void;
  onPaste: (text: string) => void;
  /** Shown above the choices when the last try failed. */
  problem?: string | undefined;
};

function Dropzone({ onFile }: Pick<IntakeStartProps, "onFile">) {
  const [dragging, setDragging] = useState(false);

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files[0];
    if (file) onFile({ name: file.name, size: file.size });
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
          "flex cursor-pointer flex-col items-center gap-3 rounded-card border-2 border-dashed px-6 py-12 text-center focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-indigo-600",
          dragging
            ? "border-indigo-600 bg-indigo-50"
            : "border-line-control bg-row-hover hover:bg-hover",
        )}
      >
        <span className="flex size-11 items-center justify-center rounded-full bg-indigo-50 text-indigo-800">
          <Icon name="upload" size={20} />
        </span>
        <span className="text-base font-medium">Drag a contract here</span>
        <span className="text-sm text-muted">
          or choose a file. PDF, Word or a clear photo, up to 25 MB.
        </span>
        <input
          type="file"
          accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.tif,.tiff"
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) onFile({ name: file.name, size: file.size });
            event.target.value = "";
          }}
        />
        <span className="inline-flex min-h-11 items-center rounded-control border border-line-control bg-surface px-3.5 text-[13px] font-medium md:min-h-9">
          Choose a file
        </span>
      </label>
      <p className="m-0 text-center text-sm text-muted">
        No contract handy?{" "}
        <button
          type="button"
          onClick={() => onFile({ name: "Sample purchase agreement.pdf", size: 1_400_000 })}
          className="rounded-sm font-medium text-indigo-600 underline underline-offset-2"
        >
          Try the sample contract
        </button>
      </p>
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
export function IntakeStart({ onFile, onPaste, problem }: IntakeStartProps) {
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      {problem ? (
        <Callout tone="danger" role="alert" title="We could not read that">
          {problem}
        </Callout>
      ) : null}
      <Card padding="lg">
        <Tabs
          label="How to add the contract"
          tabs={[
            { id: "upload", label: "Upload a file", content: <Dropzone onFile={onFile} /> },
            { id: "paste", label: "Paste text", content: <PasteBox onPaste={onPaste} /> },
          ]}
        />
      </Card>
      <Callout tone="neutral">
        Demo mode: the recorded assistant has only seen one contract, the sample for 310 Birch Ln,
        so whatever you add, that is the one it reads. It is read three times for real, and nothing
        is sent to anyone.
      </Callout>
    </div>
  );
}
