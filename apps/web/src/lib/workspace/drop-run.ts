import {
  checkDropFile,
  MAX_DROP_FILES,
  NOTHING_KEPT_MESSAGE,
  orderForDrop,
  TOO_MANY_FILES_MESSAGE,
  WAITING_FOR_FILE_MESSAGE,
} from "./drop-plan";

/** What the server says about one dropped file. */
/** A PDF that looks like several documents, offered to a person. Nothing was read. */
export type BundleOffer = {
  pageCount: number;
  parts: { label: string; pages: number[] }[];
};

export type DropResult = {
  status: "read" | "needs-person" | "deferred" | "refused" | "offer";
  message: string;
  /** The file the document is on (or that it made). */
  fileId?: string;
  /** True when this document made the file. */
  created?: boolean;
  /** For a PDF read as several documents: one line for each. */
  details?: string[];
  /** For "deferred" after a bundle: the page groups still waiting for a file. */
  remaining?: number[][];
  /** For "offer": the page groups to propose. */
  offer?: BundleOffer;
};

export type EntryState =
  "waiting" | "reading" | "read" | "needs-person" | "deferred" | "refused" | "offer";

export type DropEntry<T> = {
  /** Tells entries apart on the screen, even when two files share a name. */
  id: number;
  name: string;
  size: number;
  /** What the sender needs to send it (the File, in the browser). */
  payload: T;
  state: EntryState;
  message: string;
  /** One line for each document of a bundle. */
  details?: string[];
  /** Set while a person is asked whether to read a PDF as several documents. */
  offer?: BundleOffer;
};

export const entryOf = <T>(
  id: number,
  file: { name: string; size: number },
  payload: T,
): DropEntry<T> => ({
  id,
  name: file.name,
  size: file.size,
  payload,
  state: "waiting",
  message: "",
});

export type DropRun<T> = {
  /** Every entry with its final state. */
  entries: DropEntry<T>[];
  /** The file the stack is on now, or null when no contract made one. */
  fileId: string | null;
  /** True when a file was made during this run. */
  made: boolean;
};

/**
 * Sends the stack to the server one file at a time (each its own request, so the size limit is per
 * file). A file that cannot be sent is turned away here with its plain reason. A document that
 * arrives before any file exists is "deferred" and sent again once a purchase contract has made the
 * file. Whatever is still deferred at the end waits for an address. Nothing here reads a document.
 */
export async function runDrop<T>(
  initial: readonly DropEntry<T>[],
  fileId: string | null,
  send: (payload: T, fileId: string | null) => Promise<DropResult>,
  onChange: (entries: DropEntry<T>[]) => void,
  remaining: (payload: T, groups: number[][]) => T = (payload) => payload,
): Promise<DropRun<T>> {
  const entries = initial.map((entry) => ({ ...entry }));
  let current = fileId;
  let made = false;
  const set = (
    index: number,
    state: EntryState,
    message: string,
    extra: Pick<DropEntry<T>, "details" | "offer"> = {},
  ): void => {
    const entry = entries[index];
    if (entry !== undefined) {
      // What an earlier step said about details and an offer does not carry over to this one.
      entries[index] = {
        id: entry.id,
        name: entry.name,
        size: entry.size,
        payload: entry.payload,
        state,
        message,
        ...extra,
      };
    }
    onChange([...entries]);
  };
  const order = orderForDrop(entries.map((entry, index) => ({ name: entry.name, index })));
  const sendOne = async (index: number): Promise<void> => {
    const entry = entries[index];
    if (entry === undefined) return;
    set(index, "reading", "");
    try {
      const result = await send(entry.payload, current);
      if (result.fileId !== undefined && current === null) {
        current = result.fileId;
        made = made || result.created === true;
      }
      const extra = {
        ...(result.details === undefined ? {} : { details: result.details }),
        ...(result.offer === undefined ? {} : { offer: result.offer }),
      };
      if (result.status === "deferred" && result.remaining !== undefined) {
        // Part of a bundle landed; the rest wait for a file and are sent again on their own.
        entries[index] = { ...entry, payload: remaining(entry.payload, result.remaining) };
      }
      set(index, result.status, result.message, extra);
    } catch {
      set(index, "refused", NOTHING_KEPT_MESSAGE);
    }
  };
  let counted = 0;
  for (const { index } of order) {
    const entry = entries[index];
    if (entry === undefined || entry.state !== "waiting") continue;
    const problem = counted >= MAX_DROP_FILES ? TOO_MANY_FILES_MESSAGE : checkDropFile(entry);
    if (problem !== null) {
      set(index, "refused", problem);
      continue;
    }
    counted += 1;
    await sendOne(index);
  }
  // A file exists now (a contract made it, or the person gave an address): send what waited.
  for (const { index } of order) {
    if (entries[index]?.state === "deferred" && current !== null) await sendOne(index);
  }
  for (const [index, entry] of entries.entries()) {
    if (entry.state === "deferred") {
      set(
        index,
        "deferred",
        WAITING_FOR_FILE_MESSAGE,
        entry.details === undefined ? {} : { details: entry.details },
      );
    }
  }
  return { entries, fileId: current, made };
}
