import { cx } from "../cx";
import { stepState } from "../steps";
import { Icon } from "./icon";

export type Step = { id: string; label: string };

export type ProgressStepperProps = {
  steps: readonly Step[];
  /** Zero-based index of the current step. At or past the end means all done. */
  current: number;
  label: string;
  className?: string;
};

/**
 * The eight stages of a file. Wide screens show every label. Narrow screens
 * show the dots and name only the current stage.
 */
export function ProgressStepper({ steps, current, label, className }: ProgressStepperProps) {
  const now = steps[current];
  return (
    <div className={className}>
      <ol aria-label={label} className="m-0 flex list-none gap-1 p-0">
        {steps.map((step, index) => {
          const state = stepState(index, current);
          return (
            <li
              key={step.id}
              aria-current={state === "current" ? "step" : undefined}
              className={cx(
                "flex min-w-0 flex-1 flex-col items-center gap-1.5 text-center text-xs",
                state === "current" && "font-medium",
                state === "upcoming" && "text-muted",
              )}
            >
              <span
                className={cx(
                  "box-border flex size-6 items-center justify-center rounded-full text-xs font-medium",
                  state === "done" && "border border-accent bg-fill text-on-fill",
                  state === "current" && "border-2 border-accent bg-surface text-accent",
                  state === "upcoming" && "border border-line-control",
                )}
              >
                {state === "done" ? <Icon name="check" size={14} /> : index + 1}
              </span>
              <span className="max-md:sr-only">
                {step.label}
                {state === "done" ? <span className="sr-only">, done</span> : null}
                {state === "current" ? <span className="sr-only">, current stage</span> : null}
              </span>
            </li>
          );
        })}
      </ol>
      {now ? (
        <p className="m-0 mt-3 text-center text-[13px] text-muted md:hidden" aria-hidden="true">
          Stage {current + 1} of {steps.length}:{" "}
          <span className="font-medium text-ink">{now.label}</span>
        </p>
      ) : null}
    </div>
  );
}
