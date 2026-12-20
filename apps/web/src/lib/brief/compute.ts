import { plural } from "../format";
import { contractGate, liensGate, titleGate } from "./gates-docs";
import { checklistGate, clockGate } from "./gates-flow";
import { hoaGate } from "./gates-hoa";
import { payoffGate, wireGate } from "./gates-money";
import { places } from "./support";
import type { Brief, BriefInput, Draft, Gate, GateId, Headline, NextStep } from "./types";

const STATE_RANK: Record<Gate["state"], number> = {
  "needs-you": 3,
  "not-seen": 2,
  waiting: 1,
  clear: 0,
};

/** Which row a drafted follow-up belongs to, by the requirement it chases. */
const GATE_OF_CODE: Record<string, GateId> = {
  "purchase-contract": "contract",
  "hoa-letter": "hoa",
  commitment: "title",
  "payoff-letter": "payoff",
  "wire-instructions": "wire",
  "closing-disclosure": "clock",
};

/** A held payment first, then what needs a person, then what is unknown, then what is awaited. */
export function byUrgency(a: Gate, b: Gate, order: readonly GateId[]): number {
  return (
    Number(b.held) - Number(a.held) ||
    // The changed wire is the cause: it comes before the payoff it holds.
    Number(b.held && b.id === "wire") - Number(a.held && a.id === "wire") ||
    STATE_RANK[b.state] - STATE_RANK[a.state] ||
    order.indexOf(a.id) - order.indexOf(b.id)
  );
}

export function headlineOf(
  gates: readonly Gate[],
  closed: boolean,
  order: readonly GateId[],
): Headline {
  const todo = gates
    .filter((g) => g.state === "needs-you" || g.state === "not-seen")
    .sort((a, b) => byUrgency(a, b, order));
  const waiting = gates.filter((g) => g.state === "waiting");
  if (closed) {
    return {
      kind: "closed",
      label: "Closed",
      tone: "clear",
      detail: "This file has closed.",
      fixCount: 0,
    };
  }
  if (todo.length > 0) {
    const held = todo.some((g) => g.held);
    return {
      kind: "not-ready",
      label: `Not ready: ${plural(todo.length, "thing")} to fix`,
      tone: held ? "held" : "review",
      detail: todo[0]?.sentence ?? "",
      fixCount: todo.length,
    };
  }
  if (waiting.length > 0) {
    return {
      kind: "waiting",
      label: "Waiting on others",
      tone: "waiting",
      detail: `Nothing for you to do now. Waiting on: ${waiting.map((g) => g.label).join(", ")}.`,
      fixCount: 0,
    };
  }
  return {
    kind: "ready",
    label: "Ready to close",
    tone: "clear",
    detail: "Every check is clear.",
    fixCount: 0,
  };
}

const MAX_NEXT = 3;

function draftSteps(i: BriefInput, gates: readonly Gate[]): NextStep[] {
  return i.drafts.map((draft: Draft) => {
    const gateId = GATE_OF_CODE[draft.requirementCode ?? ""] ?? "checklist";
    const gateRow = gates.find((g) => g.id === gateId);
    return {
      gateId,
      draft,
      label: `Approve the drafted follow-up to ${draft.recipient}`,
      href: places(i).followUps,
      who: draft.approver ?? "A second person",
      when: gateRow?.action?.when ?? null,
    };
  });
}

/** At most three steps, most urgent first: a held wire, then the rest, drafted messages beside theirs. */
export function nextSteps(
  i: BriefInput,
  gates: readonly Gate[],
  order: readonly GateId[],
): NextStep[] {
  const drafts = draftSteps(i, gates);
  const ranked = gates
    .filter((g) => (g.state === "needs-you" || g.state === "not-seen") && g.action !== null)
    .sort((a, b) => byUrgency(a, b, order));
  const steps: NextStep[] = [];
  for (const g of ranked) {
    const own = drafts.filter((d) => d.gateId === g.id);
    const action = g.action;
    // A drafted follow-up for the same row is the better step than "ask for it".
    const dup = steps.some((s) => s.href === action?.href && s.label === action?.label);
    if (action !== null && !dup && !(own.length > 0 && action.href === places(i).followUps)) {
      steps.push({ ...action, gateId: g.id, draft: null });
    }
    steps.push(...own.filter((d) => !steps.includes(d)));
  }
  for (const d of drafts) if (!steps.includes(d)) steps.push(d);
  return steps.slice(0, MAX_NEXT);
}

export function computeBrief(i: BriefInput): Brief {
  const gates = [
    payoffGate(i),
    wireGate(i),
    hoaGate(i),
    titleGate(i),
    liensGate(i),
    contractGate(i),
    clockGate(i),
    checklistGate(i),
  ];
  const order = gates.map((g) => g.id);
  const headline = headlineOf(gates, i.stage === "post-closing", order);
  return { headline, gates, next: headline.kind === "closed" ? [] : nextSteps(i, gates, order) };
}
