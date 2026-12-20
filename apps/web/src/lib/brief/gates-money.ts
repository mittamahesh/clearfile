import { formatCents, formatShortDate, plural } from "../format";
import { evidenceOf, gate, missing, places, reading, whenOf } from "./support";
import type { BriefInput, Gate } from "./types";

const signed = (cents: number): string =>
  cents === 0
    ? "matches"
    : cents > 0
      ? `${formatCents(cents)} above`
      : `${formatCents(-cents)} below`;

/**
 * The payoff: what the lender's letter says against what the order expected, the per diem and the
 * date it is good through. A figure that is unknown never counts as clear.
 */
export function payoffGate(i: BriefInput): Gate {
  const g = payoffRow(i);
  if (i.instructions?.changePending !== true) return g;
  // The wire changed: the payoff cannot be called clear while payment is held.
  const hold = {
    text: "Payment is held: the wire instructions changed. A person must phone the lender before any money moves.",
  };
  return {
    ...g,
    held: true,
    state: g.state === "clear" ? "needs-you" : g.state,
    notes: [...g.notes, hold],
    action: g.state === "clear" || g.action === null ? phoneAction(i) : g.action,
  };
}

function phoneAction(i: BriefInput) {
  const phone = i.instructions?.lenderPhone ?? null;
  const where = places(i);
  return {
    label:
      phone === null
        ? "Add the lender's phone number, then call it"
        : `Phone the lender at ${phone}, the number on file, before the changed wire can be released`,
    href: phone === null && i.live ? where.payoff("lender") : where.money,
    who: "Closer or processor",
    when: whenOf(i),
  };
}

function payoffRow(i: BriefInput): Gate {
  const p = i.payoff;
  const where = places(i);
  const letter = reading(i, "payoff-letter");
  const label = "Payoff";
  if (p.status === "not-applicable") {
    return gate("payoff", label, {
      state: "not-seen",
      sentence:
        "No payoff lender is on this file yet, so there is nothing to check. Add the lender, or find out whether there is a loan.",
      action: {
        label: "Enter the payoff lender",
        href: i.live ? where.payoff("lender") : where.settlement,
        who: "Closer",
        when: whenOf(i),
      },
    });
  }
  if (p.status !== "ready" || p.quotedCents === null || p.perDiemCents === null) {
    if (letter === null)
      return missing(i, "payoff", label, "payoff letter", "payoff-letter", "Processor");
    return gate("payoff", label, {
      state: "needs-you",
      sentence: `A figure on the payoff letter needs a person. ${p.reason ?? ""}`.trim(),
      action: {
        label: "Check the payoff letter",
        href: where.review(letter.documentId),
        who: "Processor",
        when: whenOf(i),
      },
    });
  }
  const evidence =
    letter === null ? null : evidenceOf(i, letter, letter.fields.payoff_amount ?? null);
  const goodThrough =
    p.goodThrough === null ? "" : `, good through ${formatShortDate(p.goodThrough)}`;
  const figure = `Payoff ${formatCents(p.quotedCents)} (per diem ${formatCents(p.perDiemCents)}${goodThrough})`;
  const base = { evidence };
  const reviewHref = letter === null ? where.settlement : where.review(letter.documentId);
  if (i.varianceFlag?.open === true && p.varianceCents !== null && p.estimateCents !== null) {
    return gate("payoff", label, {
      ...base,
      state: "needs-you",
      sentence: `${figure} is ${signed(p.varianceCents)} the ${formatCents(p.estimateCents)} the order expected.`,
      action: {
        label: "Confirm the payoff with the lender",
        href: reviewHref,
        who: "Processor",
        when: whenOf(i),
      },
    });
  }
  if (p.estimateCents === null || p.varianceCents === null) {
    return gate("payoff", label, {
      ...base,
      state: "needs-you",
      sentence: `${figure}. The order has no expected payoff to compare it with.`,
      action: {
        label: "Enter the expected payoff",
        href: i.live ? where.payoff("amount") : where.settlement,
        who: "Closer",
        when: whenOf(i),
      },
    });
  }
  if (p.stale && p.extraInterestCents !== null) {
    return gate("payoff", label, {
      ...base,
      state: "needs-you",
      sentence: `${figure}, but closing is ${plural(p.extraDays, "day")} after that. Another ${formatCents(p.extraInterestCents)} of interest is added.`,
      action: {
        label: "Ask the lender for an updated payoff",
        href: where.settlement,
        who: "Processor",
        when: whenOf(i),
      },
    });
  }
  const confirmed = i.varianceFlag !== null ? " A person confirmed it." : "";
  return gate("payoff", label, {
    ...base,
    state: "clear",
    sentence: `${figure} ${signed(p.varianceCents)} the ${formatCents(p.estimateCents)} the order expected.${confirmed}`,
    action: null,
  });
}

const CLOCK_CHECK = "cd-clock";

/**
 * The money gate, read as it is. This never changes a rule: it only says what the gate says. A
 * changed set of payment instructions is held until a person phones the lender.
 */
export function wireGate(i: BriefInput): Gate {
  const ins = i.instructions;
  const where = places(i);
  const label = "Payment instructions and release";
  if (ins === null || (!ins.hasRequested && !ins.hasVerified)) {
    const base = missing(
      i,
      "wire",
      label,
      "payoff wire instructions",
      "wire-instructions",
      "Closer",
    );
    return i.live && base.action !== null
      ? {
          ...base,
          action: {
            ...base.action,
            label: "Enter the payment instructions",
            href: where.payoff("instructions"),
          },
        }
      : base;
  }
  if (ins.changePending) {
    const now =
      ins.requestedLastFour === null
        ? "new instructions"
        : `account ending ${ins.requestedLastFour}`;
    const was =
      ins.verifiedLastFour === null
        ? "no instructions have been verified yet"
        : `the verified account ends in ${ins.verifiedLastFour}`;
    return gate("wire", label, {
      state: "needs-you",
      held: true,
      sentence: `The wire changed: ${now}, and ${was}. Payment is held until a person phones the lender.`,
      action: phoneAction(i),
    });
  }
  const open =
    i.release?.checks.filter((c) => c.name !== CLOCK_CHECK && c.status !== "pass") ?? null;
  if (open === null) {
    return gate("wire", label, {
      state: "not-seen",
      sentence: "The money gate could not be checked for this file.",
      action: { label: "Open the money screen", href: where.money, who: "Closer", when: whenOf(i) },
    });
  }
  const first = open[0];
  if (first === undefined) {
    return gate("wire", label, {
      state: "clear",
      sentence: `Instructions are verified by phone${ins.verifiedLastFour === null ? "" : ` (account ending ${ins.verifiedLastFour})`} and every release check passes.`,
      action: null,
    });
  }
  return gate("wire", label, {
    state: "needs-you",
    sentence: `${plural(open.length, "release check")} still open. First: ${first.detail.replace(/\.$/, "")}.`,
    action: { label: first.nextStep, href: where.money, who: "Closer", when: whenOf(i) },
  });
}
