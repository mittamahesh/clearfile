// A made-up way to pull the letters of a text layer apart, for tests only. It is deterministic, so a
// recorded request for the spaced pages always has the same key.

function pick(seed: number, salt: number, size: number): number {
  let h = (seed * 2654435761 + salt * 40503) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519) >>> 0;
  h ^= h >>> 13;
  return (h >>> 0) % size;
}

/** "Association" becomes "As so cia tio n": runs of one to three letters, digits and marks kept whole. */
function spaceToken(token: string, seed: number): string {
  if (/^[[(].*[\])]$/.test(token) || /^[☒☐☑□]$/.test(token)) return token;
  const money = /^(\$)?(.*?)([.,;:]*)$/.exec(token);
  const lead = money?.[1] ?? "";
  const body = money?.[2] ?? token;
  const tail = money?.[3] ?? "";
  const parts: string[] = [];
  for (const run of body.match(/[A-Za-z’']+|[^A-Za-z’']+/g) ?? []) {
    if (!/^[A-Za-z’']+$/.test(run)) {
      parts.push(run);
      continue;
    }
    let at = 0;
    while (at < run.length) {
      const size = 1 + pick(seed, at + run.length, 3);
      parts.push(run.slice(at, at + size));
      at += size;
    }
  }
  return [lead, ...parts, tail].filter((part) => part !== "").join(" ");
}

/** A line with every word's letters pulled apart. */
export function letterSpaceLine(line: string, seed = 7): string {
  return line
    .split(" ")
    .map((token, index) => spaceToken(token, seed + index))
    .join(" ");
}

/** Pages of lines, letter-spaced the way some real text layers are. */
export function letterSpacePages(pages: readonly (readonly string[])[], seed = 7): string[][] {
  return pages.map((lines, page) =>
    lines.map((line, row) => letterSpaceLine(line, seed + page * 31 + row)),
  );
}
