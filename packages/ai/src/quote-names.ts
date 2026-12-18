import { normaliseText, pageLines, type QuotePlace, quoteLines } from "./quote-lines";

// A name printed over two lines: the first line has only a name, the second starts with the label
// ("Owner(S):") and holds the rest of the names. Anything else between them, or a second name line
// above, and the block is not clear.

const NAME_LINE = /^[A-Za-z][A-Za-z&'.,\-/ ]*$/;
/** Words of a section heading or of another label: such a line is not a name. */
const NOT_A_NAME =
  /\b(?:owner|owners|property|parcel|record|records|information|details?|summary|card|search|report|county|assessor|appraiser|address|legal|description|mailing|situs|tax|taxes|value|values|assessment|appraisal|sales?|building|land|general|ownership|year|total|page)\b/i;

function isNameLine(line: string): boolean {
  return NAME_LINE.test(line) && !NOT_A_NAME.test(line) && !/\s{2,}|\t|\|/.test(line);
}

const stripPunctuation = (text: string): string => normaliseText(text.replace(/[,;]/g, " "));

/**
 * The names of a quoted owner block, `false` if the quote is two lines that look like one but are
 * not clear, or `null` if the quote is not a block at all (so the ordinary rule applies).
 */
export function nameBlock(
  label: RegExp,
  quote: string,
  place: QuotePlace,
): string[] | false | null {
  const wanted = quoteLines(quote);
  if (wanted.length < 2) return null;
  const lines = pageLines(place);
  const normal = lines.map(normaliseText);
  const [first, second] = wanted;
  const at = normal.findIndex((line, index) => line === first && normal[index + 1] === second);
  if (wanted.length !== 2 || at < 0) return false;
  const top = lines[at] ?? "";
  const labelled = lines[at + 1] ?? "";
  if (!isNameLine(top) || !label.test(labelled)) return false;
  const rest = labelled.replace(label, "").trim();
  if (rest === "" || !isNameLine(rest)) return false;
  // A name line above this one would make it a block of three: not clear.
  const above = lines[at - 1];
  if (above !== undefined && isNameLine(above)) return false;
  return [stripPunctuation(top), stripPunctuation(rest)];
}

/** True if the value is all the names of the block, in any order, joined only by "and" or "&". */
export function coversNames(value: string, names: readonly string[]): boolean {
  let left = ` ${stripPunctuation(value)} `;
  for (const name of names) {
    if (!left.includes(name)) return false;
    left = left.replace(name, " ");
  }
  return left.replace(/\band\b|[&/]/g, " ").trim() === "";
}
