import { formatDayDate } from "./format";
import { stageLabel } from "./stages";
import type { FileCard, StatusTone } from "./workspace/types";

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
export function matchesQuery(file: FileCard, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = [file.address, file.buyer, file.seller, file.lender, file.brief.label]
    .join(" ")
    .toLowerCase();
  return words.every((word) => haystack.includes(word));
}

export function filterFiles(
  files: readonly FileCard[],
  query: string,
  filter: FileFilter,
): FileCard[] {
  return files.filter(
    (file) =>
      matchesQuery(file, query) &&
      (filter === "all" || FILTER_TONES[filter].includes(file.brief.tone)),
  );
}

export function filterCounts(
  files: readonly FileCard[],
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
function isClosed(file: FileCard): boolean {
  return file.stageIndex >= 7;
}

const SORTERS: Record<FileSortKey, (a: FileCard, b: FileCard) => number> = {
  closes: (a, b) => a.closesOn.localeCompare(b.closesOn),
  address: (a, b) => a.address.localeCompare(b.address, "en", { numeric: true }),
  stage: (a, b) => a.stageIndex - b.stageIndex,
};

export function sortFiles(
  files: readonly FileCard[],
  key: FileSortKey,
  direction: SortDirection,
): FileCard[] {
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
  /** The closing brief's headline, the same words as on the file page and on Today. */
  statusTone: StatusTone;
  statusLabel: string;
  /** The most urgent reason, or what is awaited. */
  reason: string;
  closes: string;
  owner: string;
  /** Set only on the sample file. */
  sample?: true;
};

export function toFileRow(file: FileCard): FileRow {
  return {
    id: file.id,
    address: file.address,
    parties: `${file.buyer} buying from ${file.seller} · ${file.lender}`,
    stage: stageLabel(file.stageIndex),
    statusTone: file.brief.tone,
    statusLabel: file.brief.label,
    reason: file.brief.detail,
    closes: formatDayDate(file.closesOn),
    owner: file.owner.name,
    ...(file.sample === true ? { sample: true as const } : {}),
  };
}
