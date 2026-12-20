import { formatCents, formatShortDate, plural } from "../format";
import {
  accepted,
  centsOf,
  evidenceOf,
  gate,
  missing,
  places,
  reading,
  req,
  whenOf,
} from "./support";
import type { BriefInput, Evidence, Gate, Note } from "./types";

const PERIODS: Record<string, string> = {
  monthly: "a month",
  quarterly: "a quarter",
  "semi-annually": "every six months",
  annually: "a year",
};

/** A special assessment answer that says there is none. Anything else is shown for a person. */
const NO_SPECIAL = /^\s*(none|no|n\/a|nil|not applicable|\$?0(\.00)?)\b/i;

/** Said under every difference in where money goes: the same rule as the money gate. */
const VERIFY = "Verify by phone to a number you already trust.";

const WHO = "Processor";

/**
 * The HOA: the balance due against one regular assessment, a special assessment, the transfer
 * fees, and any place where documents disagree about who is paid or who manages. A differing
 * payment address or manager is never settled here: it is flagged "verify by phone".
 */
export function hoaGate(i: BriefInput): Gate {
  const label = "HOA";
  const r = i.resale;
  const statement = reading(i, "hoa-statement");
  const where = places(i);
  const letter = req(i, "hoa-letter");
  if (r === null && statement === null) {
    const g = missing(i, "hoa", label, "HOA resale package", "hoa-letter", WHO);
    return g.state === "not-seen" && g.action !== null
      ? { ...g, action: { ...g.action, label: "Read the HOA resale package", href: where.resale } }
      : g;
  }
  const notes: Note[] = [];
  const reasons: string[] = [];
  let evidence: Evidence | null = null;
  let verifyByPhone = false;
  const bad = (text: string, e: Evidence | null = null): void => {
    reasons.push(text);
    notes.push(e === null ? { text } : { text, evidence: e });
  };
  const at = (quote: string | null, page: number | null): Evidence | null =>
    quote === null || page === null ? null : { quote, page, href: where.resale };
  let lead = "";
  if (r !== null) {
    if (!r.certificateSeen) bad("The resale certificate form was not seen in the package.");
    const { totalDue, regular } = r;
    const every = regular.period === null ? "" : ` ${PERIODS[regular.period] ?? regular.period}`;
    if (totalDue.cents === null) bad("The balance due on the certificate is not known.");
    if (regular.cents === null) bad("The regular assessment is not known.");
    if (totalDue.cents !== null && regular.cents !== null) {
      evidence = at(totalDue.quote, totalDue.page);
      lead = `The certificate says ${formatCents(totalDue.cents)} is due and unpaid, against one regular assessment of ${formatCents(regular.cents)}${every}.`;
      if (totalDue.cents > regular.cents) {
        bad(
          `More than one regular assessment is due: ${formatCents(totalDue.cents)} against ${formatCents(regular.cents)}${every}. Ask for the ledger and a figure for the closing date.`,
          evidence,
        );
      }
    }
    const special = r.special.text;
    if (special === null) bad("Whether there is a special assessment is not known.");
    else if (!NO_SPECIAL.test(special)) {
      bad(`Special assessment: ${special}`, at(r.special.quote, r.special.page));
    }
    if (r.transferFeeTotalCents === null) {
      bad(`Transfer and other fees have no total. ${r.transferFeeReason ?? ""}`.trim());
    } else {
      notes.push({
        text: `Transfer and other fees total ${formatCents(r.transferFeeTotalCents)}.`,
      });
    }
    for (const flag of r.flags) {
      if (flag.severity === "info" || flag.code === "total-due-over-one-period") continue;
      if (flag.code === "certificate-not-seen") continue;
      const differs = /differs$/.test(flag.code);
      verifyByPhone ||= differs;
      bad(differs ? `${flag.title}. ${VERIFY}` : `${flag.title}.`);
    }
  } else if (statement !== null) {
    const due = accepted(statement, "balance_due");
    const dues = accepted(statement, "monthly_dues");
    const dueCents = centsOf(due?.value);
    const duesCents = centsOf(dues?.value);
    if (dueCents === null || duesCents === null) {
      bad("The HOA statement has a value that is not known: the balance due or the monthly dues.");
    } else {
      evidence = evidenceOf(i, statement, due);
      lead = `The HOA statement shows ${formatCents(dueCents)} due, against dues of ${formatCents(duesCents)} a month.`;
      if (dueCents > duesCents)
        bad(`More than one month of dues is owed: ${formatCents(dueCents)}.`, evidence);
    }
  }
  const late = letter?.open && letter.dueAt < i.today && letter.askedOn === null;
  if (late)
    bad(`The HOA payoff and status letter is overdue since ${formatShortDate(letter.dueAt)}.`);
  const waitingOnLetter = letter?.open && letter.askedOn !== null;
  if (reasons.length > 0) {
    return gate("hoa", label, {
      state: "needs-you",
      evidence,
      sentence: `${lead} ${plural(reasons.length, "thing")} to settle.`.trim(),
      notes,
      action: {
        label: verifyByPhone
          ? "Verify the HOA payment details by phone, then check the package"
          : "Check the HOA figures",
        href: r === null ? where.docs : where.resale,
        who: WHO,
        when: whenOf(i, letter?.dueAt ?? null),
      },
    });
  }
  if (waitingOnLetter) {
    return gate("hoa", label, {
      state: "waiting",
      evidence,
      sentence:
        `${lead} The HOA payoff and status letter was asked for on ${formatShortDate(letter.askedOn ?? "")}. No reply yet.`.trim(),
      notes,
      action: { label: "See the follow-ups", href: where.followUps, who: "Others", when: null },
    });
  }
  if (letter?.open) {
    return gate("hoa", label, {
      state: "not-seen",
      evidence,
      sentence:
        `${lead} The HOA payoff and status letter has not been seen yet (needed by ${formatShortDate(letter.dueAt)}).`.trim(),
      notes,
      action: {
        label: "Add the HOA letter",
        href: where.docs,
        who: WHO,
        when: whenOf(i, letter.dueAt),
      },
    });
  }
  return gate("hoa", label, { state: "clear", evidence, sentence: lead, notes, action: null });
}
