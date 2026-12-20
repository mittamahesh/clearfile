"use client";

import { Button, Card, Chip, cx, Icon, Input } from "@clearfile/ui";
import { useRouter } from "next/navigation";
import { type DragEvent, useId, useRef, useState } from "react";
import { dropDocumentAction, openFileFromAddressAction } from "../../app/(app)/files/drop-actions";
import { MAX_DROP_FILES } from "../../lib/workspace/drop-plan";
import { type DropEntry, type EntryState, entryOf, runDrop } from "../../lib/workspace/drop-run";
import { BundleOffer } from "./bundle-offer";

const CHIP: Record<EntryState, { tone: "clear" | "review" | "held" | "waiting"; label: string }> = {
  waiting: { tone: "waiting", label: "Queued" },
  reading: { tone: "waiting", label: "Reading" },
  read: { tone: "clear", label: "Read" },
  "needs-person": { tone: "review", label: "Needs a person" },
  deferred: { tone: "waiting", label: "Waiting for a file" },
  refused: { tone: "held", label: "Not read" },
  offer: { tone: "review", label: "Your choice" },
};

/** What is sent for a file: the file, and what the person chose when it held several documents. */
type Payload = { file: File; choice: string };
type Entries = DropEntry<Payload>[];

/**
 * Drop the whole stack at once: the contract, the commitment, the payoff letter, the HOA papers,
 * the tax bill. Each file goes to the server on its own, in turn, where the assistant says what it
 * is and reads it. Nothing is read in the browser and nothing is sent to anyone. With no file yet,
 * a purchase contract makes one; without a contract a person types the address.
 */
export function DropZone({
  fileId,
  heading,
  intro,
}: {
  /** The file the stack goes on, or null on New file (a contract makes the file). */
  fileId: string | null;
  heading: string;
  intro: string;
}) {
  const router = useRouter();
  const ids = { input: useId(), help: useId(), address: useId() };
  const [entries, setEntries] = useState<Entries>([]);
  const counter = useRef(0);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [address, setAddress] = useState("");
  const [addressProblem, setAddressProblem] = useState<string | null>(null);
  const waiting = !busy && entries.some((entry) => entry.state === "deferred");
  // The file the stack is on once something made it, so a choice made later lands on the same file.
  const [current, setCurrent] = useState<string | null>(fileId);

  async function run(start: Entries, onFile: string | null): Promise<void> {
    setBusy(true);
    const done = await runDrop(
      start,
      onFile,
      async ({ file, choice }, target) => {
        const data = new FormData();
        data.set("file", file);
        data.set("choice", choice);
        if (target !== null) data.set("fileId", target);
        return dropDocumentAction(data);
      },
      setEntries,
      ({ file }, groups) => ({ file, choice: JSON.stringify(groups) }),
    );
    setBusy(false);
    setCurrent(done.fileId);
    // A PDF that waits for the person's choice keeps the page where it is.
    const stillWaiting = done.entries.some(
      (entry) => entry.state === "deferred" || entry.state === "offer",
    );
    if (done.fileId !== null && !stillWaiting) {
      // A new file has its own screen; on a file the page is drawn again with what was read.
      if (fileId === null) router.push(`/files/new?file=${done.fileId}`);
      else router.refresh();
    }
  }

  function take(list: FileList | null): void {
    const files = [...(list ?? [])];
    if (files.length === 0 || busy) return;
    const first = counter.current;
    counter.current += files.length;
    void run(
      files.map((file, index) => entryOf(first + index + 1, file, { file, choice: "" })),
      current,
    );
  }

  /** One click on an offer: read the PDF as the groups proposed, or as one document. */
  function choose(id: number, choice: string): void {
    if (busy) return;
    const next = entries.map((entry) =>
      entry.id === id
        ? {
            ...entry,
            state: "waiting" as const,
            message: "",
            payload: { ...entry.payload, choice },
          }
        : entry,
    );
    void run(next, current);
  }

  async function openWithAddress(): Promise<void> {
    const data = new FormData();
    data.set("address", address);
    const opened = await openFileFromAddressAction(data);
    if (!opened.ok || opened.fileId === undefined) {
      setAddressProblem(opened.message);
      return;
    }
    setAddressProblem(null);
    await run(entries, opened.fileId);
  }

  return (
    <Card as="section" aria-labelledby={`${ids.input}-h`} padding="lg" className="max-w-3xl">
      <h2 id={`${ids.input}-h`} className="m-0 mb-1 text-base font-semibold">
        {heading}
      </h2>
      <p className="m-0 mb-4 text-sm text-muted">{intro}</p>
      <label
        htmlFor={ids.input}
        onDragOver={(event: DragEvent<HTMLLabelElement>) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event: DragEvent<HTMLLabelElement>) => {
          event.preventDefault();
          setDragging(false);
          take(event.dataTransfer.files);
        }}
        className={cx(
          "flex cursor-pointer flex-col items-center gap-3 rounded-card border-2 border-dashed px-6 py-10 text-center focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent",
          dragging ? "border-accent bg-tint" : "border-line-control bg-row-hover hover:bg-hover",
          busy && "pointer-events-none opacity-60",
        )}
      >
        <span className="flex size-11 items-center justify-center rounded-full bg-tint text-on-tint">
          <Icon name="upload" size={20} />
        </span>
        <span className="text-base font-medium">Drop all the documents here</span>
        <span className="text-sm text-muted">or choose several PDFs at once</span>
        <input
          id={ids.input}
          type="file"
          multiple
          accept=".pdf,application/pdf"
          aria-describedby={ids.help}
          className="sr-only"
          disabled={busy}
          onChange={(event) => {
            take(event.target.files);
            event.target.value = "";
          }}
        />
        <span className="inline-flex min-h-11 items-center rounded-control border border-line-control bg-surface px-3.5 text-[13px] font-medium md:min-h-9">
          Choose files
        </span>
      </label>
      <p id={ids.help} className="m-0 mt-3 text-xs text-muted">
        Up to {MAX_DROP_FILES} PDFs, each under 4 MB. Each PDF is sent to an outside AI service to
        be read, and for scanned pages a picture of the page goes too. Nothing is stored except what
        was read.
      </p>
      <div aria-live="polite" className="mt-4">
        {entries.length === 0 ? null : (
          <ul
            aria-label="Documents being read"
            className="m-0 list-none divide-y divide-line rounded-card border border-line p-0"
          >
            {entries.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-start gap-x-3 gap-y-1 px-4 py-3">
                <div className="min-w-40 flex-1">
                  <p className="m-0 break-words text-[13px] font-medium">{entry.name}</p>
                  {entry.message === "" ? null : (
                    <p className="m-0 mt-0.5 break-words text-xs text-muted">{entry.message}</p>
                  )}
                  {entry.details === undefined ? null : (
                    <ul className="m-0 mt-1 list-disc pl-4 text-xs text-muted">
                      {entry.details.map((line) => (
                        <li key={line} className="break-words">
                          {line}
                        </li>
                      ))}
                    </ul>
                  )}
                  {entry.offer === undefined || entry.state !== "offer" ? null : (
                    <BundleOffer
                      offer={entry.offer}
                      disabled={busy}
                      onRead={() =>
                        choose(
                          entry.id,
                          JSON.stringify(entry.offer?.parts.map((part) => part.pages)),
                        )
                      }
                      onWhole={() => choose(entry.id, "whole")}
                    />
                  )}
                </div>
                <Chip tone={CHIP[entry.state].tone}>{CHIP[entry.state].label}</Chip>
              </li>
            ))}
          </ul>
        )}
      </div>
      {waiting ? (
        <form
          aria-label="Address for these documents"
          className="mt-4 flex flex-col gap-3 border-t border-line pt-4"
          onSubmit={(event) => {
            event.preventDefault();
            void openWithAddress();
          }}
        >
          <p className="m-0 text-[13px]">
            There is no purchase contract in this stack, so there is no file to put the other
            documents on. Type the property address and they will land on it. Nothing else needs
            typing now.
          </p>
          <Input
            id={ids.address}
            label="Property address"
            name="address"
            value={address}
            autoComplete="off"
            onChange={(event) => setAddress(event.target.value)}
            {...(addressProblem === null ? {} : { error: addressProblem })}
          />
          <div>
            <Button type="submit" variant="primary">
              Open the file
            </Button>
          </div>
        </form>
      ) : null}
    </Card>
  );
}
