// Finding pages that appear twice in a package, from the text of the pages alone. A copy slipped in
// twice is not an error, but a person should know two copies are there (and that they may differ).

export type DuplicateRun = {
  /** The pages that repeat, from 1. */
  from: number;
  to: number;
  /** The earlier pages they repeat. */
  ofFrom: number;
  ofTo: number;
};

/** Pages with fewer lines than this are cover sheets or blanks: they say too little to compare. */
const MIN_LINES = 3;
/** Two pages are the same page when this share of their lines is on both. A scan may differ a little. */
const SIMILAR = 0.9;

const normal = (line: string): string => line.toLowerCase().replace(/\s+/g, " ").trim();

function lineSet(lines: readonly string[]): Set<string> {
  return new Set(lines.map(normal).filter((line) => line !== ""));
}

function similar(a: Set<string>, b: Set<string>): boolean {
  let shared = 0;
  for (const line of a) if (b.has(line)) shared += 1;
  return shared / (a.size + b.size - shared) >= SIMILAR;
}

/** The runs of consecutive pages that repeat consecutive earlier pages. */
export function findDuplicates(pages: readonly (readonly string[])[]): DuplicateRun[] {
  const sets = pages.map(lineSet);
  const repeatOf = sets.map((set, index) => {
    if (set.size < MIN_LINES) return -1;
    return sets.findIndex(
      (earlier, before) => before < index && earlier.size >= MIN_LINES && similar(set, earlier),
    );
  });
  const runs: DuplicateRun[] = [];
  let index = 0;
  while (index < repeatOf.length) {
    const of = repeatOf[index] ?? -1;
    if (of < 0) {
      index += 1;
      continue;
    }
    let end = index;
    while ((repeatOf[end + 1] ?? -1) === (repeatOf[end] ?? -1) + 1) end += 1;
    runs.push({ from: index + 1, to: end + 1, ofFrom: of + 1, ofTo: of + 1 + (end - index) });
    index = end + 1;
  }
  return runs;
}
