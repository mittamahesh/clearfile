// Reading a yes/no checkbox from the printed text of a quote. A box is only trusted when the quote
// shows both answers, each with its own box, exactly one of them checked. Anything else (one box
// missing, both checked, neither checked, three answers, a mark that is not a box) is unclear, and
// unclear means a person looks at the page. The model's own opinion of the box is never used.

type Token = { type: "mark"; checked: boolean } | { type: "word"; answer: "yes" | "no" };

const CHECKED = String.raw`\[\s*[xX✓✔]\s*\]|\(\s*[xX✓✔]\s*\)|_+[xX]_+|[☒☑✓✔]`;
const UNCHECKED = String.raw`\[\s*\]|\(\s*\)|_{2,}|[☐□]`;
const WORDS = String.raw`\b(?:Yes|YES|No|NO)\b`;
// With every space removed there are no word edges: an answer is a capitalised "Yes" or "No" that is
// not the start of a longer word ("Note").
const SPACED_WORDS = "(?<![A-Za-z])(?:Yes|YES|No|NO)(?![a-z])";

const TOKEN = new RegExp(`(${CHECKED})|(${UNCHECKED})|(${WORDS})`, "g");
const SPACED_TOKEN = new RegExp(`(${CHECKED})|(${UNCHECKED})|(${SPACED_WORDS})`, "g");

function tokens(text: string, spaced: boolean): Token[] {
  const found: Token[] = [];
  // A letter-spaced quote ("Y e s") is read with its spaces taken out, so the boxes and the words
  // are found as they are written. The case of a word still counts.
  const source = spaced ? text.replace(/\s+/g, "") : text;
  for (const match of source.matchAll(spaced ? SPACED_TOKEN : TOKEN)) {
    if (match[1] !== undefined) found.push({ type: "mark", checked: true });
    else if (match[2] !== undefined) found.push({ type: "mark", checked: false });
    else found.push({ type: "word", answer: (match[3] ?? "").toLowerCase() as "yes" | "no" });
  }
  return found;
}

/**
 * The answer a quote shows, or null when it is not clear. Two layouts are understood:
 * "[X] Yes [ ] No" (a box before its word) and "Yes [X] No [ ]" (a box after its word).
 */
export function readCheckbox(
  quote: string,
  options: { spaced?: boolean } = {},
): "yes" | "no" | null {
  const list = tokens(quote, options.spaced === true);
  if (list.length !== 4) return null;
  const [a, b, c, d] = list;
  if (a === undefined || b === undefined || c === undefined || d === undefined) return null;
  let pairs: [Token, Token][];
  if (a.type === "mark" && b.type === "word" && c.type === "mark" && d.type === "word") {
    pairs = [
      [a, b],
      [c, d],
    ];
  } else if (a.type === "word" && b.type === "mark" && c.type === "word" && d.type === "mark") {
    pairs = [
      [b, a],
      [d, c],
    ];
  } else {
    return null;
  }
  const state = new Map<"yes" | "no", boolean>();
  for (const [mark, word] of pairs) {
    if (mark.type !== "mark" || word.type !== "word") return null;
    state.set(word.answer, mark.checked);
  }
  const yes = state.get("yes");
  const no = state.get("no");
  if (yes === undefined || no === undefined || yes === no) return null;
  return yes ? "yes" : "no";
}
