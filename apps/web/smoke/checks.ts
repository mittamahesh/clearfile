// Small pure helpers for the live smoke test: tolerant comparisons for what the AI read, the
// results table, and the redaction that keeps the sign-in out of every line that is printed.

export type Row = { step: string; pass: boolean; reason: string };

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

/** Lower case, letters and digits only, single spaces: "4821 Smoke-Test Lane," is "4821 smoke test lane". */
export function normalise(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** True when `part` is written somewhere in `whole`, ignoring case, punctuation and spacing. */
export function containsText(whole: string, part: string): boolean {
  const wanted = normalise(part);
  return wanted !== "" && ` ${normalise(whole)} `.includes(` ${wanted} `);
}

/** "$412,500.00" or "412500" as whole cents ("41250000"), or null when it is not money. */
export function moneyCents(text: string): string | null {
  const match = /^\$?\s*(\d{1,3}(?:,\d{3})*|\d+)(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (match === null) return null;
  const whole = (match[1] ?? "").replace(/,/g, "").replace(/^0+(?=\d)/, "");
  return `${whole}${(match[2] ?? "").padEnd(2, "0")}`;
}

/** "March 3, 2027" (or "Mar 3, 2027", or "2027-03-03") as "2027-03-03", or null. */
export function isoDate(text: string): string | null {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text.trim());
  if (iso !== null) return text.trim();
  const words = /^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})$/.exec(text.trim());
  if (words === null) return null;
  const month = MONTHS.findIndex((name) => name.startsWith((words[1] ?? "").toLowerCase()));
  if (month < 0 || (words[1] ?? "").length < 3) return null;
  const pad = (n: string | number) => String(n).padStart(2, "0");
  return `${words[3]}-${pad(month + 1)}-${pad(words[2] ?? "")}`;
}

/** Replaces every secret (and its URL-encoded form) in a line with a marker. */
export function redact(text: string, secrets: readonly string[]): string {
  let out = text;
  for (const secret of secrets) {
    if (secret === "") continue;
    for (const form of new Set([secret, encodeURIComponent(secret)]))
      out = out.split(form).join("[hidden]");
  }
  return out;
}

/** Removes the colour codes a test error carries. */
const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, "g");

/** The first few lines of a message on one line, cut to a readable length. */
export function summarise(text: string, max = 200): string {
  const lines = text
    .replace(ANSI, "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .slice(0, 3)
    .join(" | ");
  return lines.length > max ? `${lines.slice(0, max - 3)}...` : lines;
}

/** The summary table, one row per step. Plain text so it reads in any Terminal. */
export function formatTable(rows: readonly Row[]): string {
  const width = Math.max(4, ...rows.map((row) => row.step.length));
  const line = (step: string, result: string, reason: string) =>
    `${step.padEnd(width)}  ${result.padEnd(6)}  ${reason}`.trimEnd();
  const rule = "-".repeat(width + 40);
  return [
    line("Step", "Result", "Reason"),
    rule,
    ...rows.map((row) => line(row.step, row.pass ? "PASS" : "FAIL", row.reason)),
    rule,
    `${rows.filter((row) => row.pass).length} passed, ${rows.filter((row) => !row.pass).length} failed`,
  ].join("\n");
}
