import type { FileSummary, InboundEmail, MatchCandidate } from "./inbound-types";

const SUFFIXES: Record<string, string> = {
  street: "st",
  avenue: "ave",
  lane: "ln",
  court: "ct",
  road: "rd",
  drive: "dr",
  boulevard: "blvd",
};

function words(text: string): string {
  return ` ${text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter(Boolean)
    .map((word) => SUFFIXES[word] ?? word)
    .join(" ")} `;
}

function emailText(email: InboundEmail): string {
  return `${email.from.name}\n${email.subject}\n${email.body}`;
}

function score(weights: number[]): number {
  return 1 - weights.reduce((left, weight) => left * (1 - weight), 1);
}

function partyWeights(
  parties: readonly string[],
  text: string,
): { weight: number; reason: string }[] {
  const hits: { weight: number; reason: string }[] = [];
  for (const party of parties) {
    const full = words(party);
    const surname = party.trim().split(/\s+/).at(-1) ?? "";
    if (text.includes(full) && full.trim().split(" ").length > 1) {
      hits.push({ weight: 0.35, reason: `Party name "${party}" appears in the email.` });
    } else if (surname.replace(/\W/g, "").length >= 3 && text.includes(words(surname))) {
      hits.push({ weight: 0.15, reason: `Surname of "${party}" appears in the email.` });
    }
  }
  return hits;
}

/** Scores every file against the email with plain rules. Highest first. */
export function matchFiles(email: InboundEmail, files: readonly FileSummary[]): MatchCandidate[] {
  const raw = emailText(email);
  const text = words(raw);
  const upper = raw.toUpperCase();
  const candidates = files.map((file): MatchCandidate => {
    const evidence: { weight: number; reason: string }[] = [];
    if (text.includes(words(file.propertyAddress))) {
      evidence.push({
        weight: 0.7,
        reason: `Address "${file.propertyAddress}" appears in the email.`,
      });
    }
    for (const number of [file.loanNumber, file.orderNumber]) {
      if (number && upper.includes(number.toUpperCase())) {
        evidence.push({ weight: 0.8, reason: `Number ${number} appears in the email.` });
      }
    }
    evidence.push(...partyWeights(file.parties, text));
    if (file.lender && text.includes(words(file.lender))) {
      evidence.push({ weight: 0.1, reason: `Lender "${file.lender}" is named in the email.` });
    }
    return {
      fileId: file.id,
      score: Number(score(evidence.map((item) => item.weight)).toFixed(3)),
      reasons: evidence.map((item) => item.reason),
    };
  });
  return candidates.sort((a, b) => b.score - a.score).filter((candidate) => candidate.score > 0);
}
