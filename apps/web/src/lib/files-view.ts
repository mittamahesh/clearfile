import type { DemoFile, StatusTone } from "./demo-data";
import { formatDayDate } from "./format";
import { stageLabel } from "./stages";

export type FileFilter = "all" | "needs-you" | "waiting" | "clear";
export type FileSortKey = "closes" | "address" | "stage";
export type SortDirection = "ascending" | "descending";

export const FILE_FILTERS: ReadonlyArray<{ id: FileFilter; label: string }> = [
  { id: "all", label: "All files" },
  { id: "needs-you", label: "Needs you" },
  { id: "waiting", label: "Waiting" },
  { id: "clear", label: "Clear" },
];

const FILTER_TONES: Record<Exclude<FileFilter, "all">, StatusTone[]> = {
  "needs-you": ["review", "held"],
  waiting: ["waiting"],
  clear: ["clear"],
};

/** Match every word of the query against the address, people and lender. */
export function matchesQuery(file: DemoFile, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = [file.address, file.buyer, file.seller, file.lender, file.status.label]
    .join(" ")
    .toLowerCase();
  return words.every((word) => haystack.includes(word));
}

export function filterFiles(
  files: readonly DemoFile[],
  query: string,
  filter: FileFilter,
): DemoFile[] {
  return files.filter(
    (file) =>
      matchesQuery(file, query) &&
      (filter === "all" || FILTER_TONES[filter].includes(file.status.tone)),
  );
}

export function filterCounts(
  files: readonly DemoFile[],
  query: string,
): Record<FileFilter, number> {
  return {
    all: filterFiles(files, query, "all").length,
    "needs-you": filterFiles(files, query, "needs-you").length,
    waiting: filterFiles(files, query, "waiting").length,
    clear: filterFiles(files, query, "clear").length,
  };
}

/** Closed files always sit below the ones still in progress. */
function isClosed(file: DemoFile): boolean {
  return file.stageIndex >= 7;
}

const SORTERS: Record<FileSortKey, (a: DemoFile, b: DemoFile) => number> = {
  closes: (a, b) => a.closesOn.localeCompare(b.closesOn),
  address: (a, b) => a.address.localeCompare(b.address, "en", { numeric: true }),
  stage: (a, b) => a.stageIndex - b.stageIndex,
};

export function sortFiles(
  files: readonly DemoFile[],
  key: FileSortKey,
  direction: SortDirection,
): DemoFile[] {
  const sign = direction === "ascending" ? 1 : -1;
  return [...files].sort(
    (a, b) =>
      Number(isClosed(a)) - Number(isClosed(b)) ||
      sign * SORTERS[key](a, b) ||
      a.address.localeCompare(b.address),
  );
}

/** Clicking the active column flips it. Clicking a new one starts ascending. */
export function nextSort(
  current: { key: FileSortKey; direction: SortDirection },
  clicked: FileSortKey,
): { key: FileSortKey; direction: SortDirection } {
  if (current.key !== clicked) return { key: clicked, direction: "ascending" };
  return {
    key: clicked,
    direction: current.direction === "ascending" ? "descending" : "ascending",
  };
}

export type FileRow = {
  id: string;
  address: string;
  parties: string;
  stage: string;
  statusTone: StatusTone;
  statusLabel: string;
  closes: string;
  ownerId: string;
};

export function toFileRow(file: DemoFile): FileRow {
  return {
    id: file.id,
    address: file.address,
    parties: `${file.buyer} buying from ${file.seller} · ${file.lender}`,
    stage: stageLabel(file.stageIndex),
    statusTone: file.status.tone,
    statusLabel: file.status.label,
    closes: formatDayDate(file.closesOn),
    ownerId: file.ownerId,
  };
}
