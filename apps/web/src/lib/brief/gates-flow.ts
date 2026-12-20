import { formatShortDate, plural } from "../format";
import { gate, missing, places, roleName, whenOf } from "./support";
import type { BriefInput, Gate, GateState, Req } from "./types";

/** Checklist items another row of the brief already speaks for. */
const OWNED = new Set([
  "purchase-contract",
  "hoa-letter",
  "commitment",
  "payoff-letter",
  "wire-instructions",
  "closing-disclosure",
]);

/** The three-business-day Closing Disclosure rule, read as the settlement screen has it. */
export function clockGate(i: BriefInput): Gate {
  const c = i.clock;
  const label = "Closing Disclosure clock";
  const where = places(i);
  if (i.closingDate === null) {
    return gate("clock", label, {
      state: "needs-you",
      sentence: "The closing date is not set, so the three-day clock cannot be checked.",
      action: { label: "Set the closing date", href: where.start, who: "Processor", when: null },
    });
  }
  if (c.status === "ready") {
    return gate("clock", label, { state: "clear", sentence: c.reason, action: null });
  }
  if (c.status === "blocked") {
    return gate("clock", label, {
      state: "needs-you",
      sentence: c.reason,
      action: {
        label: "Move the closing date or wait for the clock",
        href: where.settlement,
        who: "Closer",
        when: whenOf(i),
      },
    });
  }
  const g = missing(i, "clock", label, "Closing Disclosure", "closing-disclosure", "Closer");
  return g.state === "waiting"
    ? g
    : {
        ...g,
        sentence: c.reason,
        action: {
          label: "Open the Closing Disclosure clock",
          href: where.settlement,
          who: "Closer",
          when: whenOf(i),
        },
      };
}

function stateOf(r: Req, today: string): GateState {
  if (r.askedOn !== null) return "waiting";
  return r.dueAt < today ? "needs-you" : "not-seen";
}

/** The rest of the checklist: items no other row owns (closing attendees, lender instructions...). */
export function checklistGate(i: BriefInput): Gate {
  const label = "Rest of the checklist";
  const where = places(i);
  const rest = i.requirements.filter((r) => !OWNED.has(r.code));
  if (!i.started || i.requirements.length === 0) {
    return gate("checklist", label, {
      state: "not-seen",
      sentence: "The checklist is built when the file starts, so nothing on it has been checked.",
      action: {
        label: "Start this file to build the checklist",
        href: where.start,
        who: "Processor",
        when: null,
      },
    });
  }
  const open = rest.filter((r) => r.open);
  if (open.length === 0) {
    return gate("checklist", label, {
      state: "clear",
      sentence:
        rest.length === 0
          ? "No other checklist items on this file."
          : `${plural(rest.length, "other checklist item")} done.`,
      action: null,
    });
  }
  const states = open.map((r) => stateOf(r, i.today));
  const state: GateState = states.includes("needs-you")
    ? "needs-you"
    : states.includes("not-seen")
      ? "not-seen"
      : "waiting";
  const first = open.find((_, n) => states[n] === state) ?? open[0];
  const named = open.map((r) => `${r.label} (by ${formatShortDate(r.dueAt)})`).join("; ");
  return gate("checklist", label, {
    state,
    sentence: `${plural(open.length, "checklist item")} still open: ${named}.`,
    action: {
      label: state === "waiting" ? "See the follow-ups" : "Open the checklist",
      href: state === "waiting" ? where.followUps : where.requirements,
      who: state === "waiting" ? "Others" : roleName(first?.ownerRole ?? "processor"),
      when: state === "waiting" ? null : whenOf(i, first?.dueAt ?? null),
    },
  });
}
