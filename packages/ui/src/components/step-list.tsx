import type { ReactNode } from "react";
import { cx } from "../cx";
import { type StepState, stepState } from "../steps";
import { Icon } from "./icon";

export type StepListItem = {
  id: string;
  title: string;
  /** One plain sentence. Shown for done and current steps. */
  detail?: ReactNode;
  /**
   * A step before the current one that is not done: shown open, with its detail, and read out as
   * "not done yet". Leave it out and the step follows `current`.
   */
  state?: "waiting";
};

export type StepListProps = {
  steps: readonly StepListItem[];
  current: number;
  label: string;
};

/** A vertical list of steps in plain language, for people outside the title team. */
export function StepList({ steps, current, label }: StepListProps) {
  return (
    <ol aria-label={label} className="m-0 flex list-none flex-col gap-4 p-0 md:gap-[18px]">
      {steps.map((step, index) => {
        const state: StepState | "waiting" = step.state ?? stepState(index, current);
        return (
          <li
            key={step.id}
            aria-current={state === "current" ? "step" : undefined}
            className="flex items-start gap-3.5"
          >
            <span
              className={cx(
                "box-border flex size-7 flex-none items-center justify-center rounded-full text-[13px] font-medium",
                state === "done" && "border border-accent bg-fill text-on-fill",
                state === "current" && "border-2 border-accent bg-surface text-accent",
                (state === "upcoming" || state === "waiting") &&
                  "border border-line-control text-muted",
              )}
            >
              {state === "done" ? <Icon name="check" size={15} /> : index + 1}
            </span>
            <div className="min-w-0">
              <p className={cx("m-0 font-medium", state === "upcoming" && "text-muted")}>
                {step.title}
                {state === "done" ? <span className="sr-only">, done</span> : null}
                {state === "current" ? <span className="sr-only">, happening now</span> : null}
                {state === "waiting" ? <span className="sr-only">, not done yet</span> : null}
              </p>
              {step.detail && state !== "upcoming" ? (
                <p className="m-0 text-sm text-muted">{step.detail}</p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
