import { Chip } from "@clearfile/ui";
import type { Gate, GateState } from "../../lib/brief/types";

const CHIPS: Record<GateState, { tone: "clear" | "review" | "waiting"; label: string }> = {
  clear: { tone: "clear", label: "Clear" },
  "needs-you": { tone: "review", label: "Needs you" },
  waiting: { tone: "waiting", label: "Waiting on others" },
  "not-seen": { tone: "waiting", label: "Not seen yet" },
};

/** The state of one row. The words always say what the colour means. */
export function StateChip({ gate }: { gate: Pick<Gate, "state" | "held"> }) {
  if (gate.held) return <Chip tone="held">Held: needs you</Chip>;
  const chip = CHIPS[gate.state];
  return <Chip tone={chip.tone}>{chip.label}</Chip>;
}
