import type { Fact, ResaleFacts } from "./resale-facts";
import { type FlagEvidence, type ResaleFlag, VERIFY_BY_PHONE } from "./resale-flags";

const SUFFIXES = new Set(["llc", "inc", "co", "corp", "ltd", "the"]);

/** Lower case, no punctuation, one space, "P.O. Box" as "po box". Two spellings of one address match. */
function plain(text: string): string {
  return text
    .toLowerCase()
    .replaceAll(".", "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const addressKey = (text: string): string => plain(text);
const nameKey = (text: string): string =>
  plain(text)
    .split(" ")
    .filter((word) => !SUFFIXES.has(word))
    .join(" ");

type Seen = { key: string; evidence: FlagEvidence };

function seen(fact: Fact, label: string, keyOf: (text: string) => string): Seen[] {
  if (fact.value === null) return [];
  const where = fact.page === null ? "" : ` (page ${fact.page})`;
  return [
    {
      key: keyOf(fact.value),
      evidence: {
        label: `${label}${where}`,
        value: fact.value,
        quote: fact.quote,
        page: fact.page,
      },
    },
  ];
}

const distinct = (list: Seen[]): number => new Set(list.map((entry) => entry.key)).size;

/** The same value printed on the same page is one piece of evidence, however it was found. */
function once(list: Seen[]): FlagEvidence[] {
  const done = new Set<string>();
  return list.flatMap((entry) => {
    const id = `${entry.key}|${entry.evidence.page}`;
    if (done.has(id)) return [];
    done.add(id);
    return [entry.evidence];
  });
}

/**
 * Where money is said to go, and who is said to manage, compared between the pages of the package.
 * Only values that two reads agreed on, or a person entered, are compared. A difference is a flag
 * with the phone rule on it: it is never resolved here and nothing is marked verified.
 */
export function paymentFlags(facts: ResaleFacts): ResaleFlag[] {
  const remit = facts.parties.filter((party) => party.role === "remit-to");
  const addresses = remit.flatMap((party) => seen(party.address, "Pay to address", addressKey));
  const payees = remit.flatMap((party) => seen(party.name, "Pay to name", nameKey));
  const agent = facts.certificate.agent_name;
  const managers = [
    ...(agent === undefined ? [] : seen(agent, "Managing agent on the form", nameKey)),
    ...facts.parties
      .filter((party) => party.role === "manager")
      .flatMap((party) => seen(party.name, "Manager named", nameKey)),
  ];
  const flags: ResaleFlag[] = [];
  if (distinct(addresses) > 1) {
    flags.push({
      code: "payment-address-differs",
      severity: "high",
      title: "Payment addresses differ between documents",
      detail: `The package gives more than one place to send payment. ${VERIFY_BY_PHONE}`,
      evidence: once(addresses),
    });
  }
  if (distinct(payees) > 1) {
    flags.push({
      code: "payee-name-differs",
      severity: "high",
      title: "Payee names differ between documents",
      detail: `The package names more than one payee. ${VERIFY_BY_PHONE}`,
      evidence: once(payees),
    });
  }
  if (distinct(managers) > 1) {
    flags.push({
      code: "manager-differs",
      severity: "medium",
      title: "Manager names differ between documents",
      detail: `The package names more than one manager. Find out who manages the association now. ${VERIFY_BY_PHONE}`,
      evidence: once(managers),
    });
  }
  return flags;
}
