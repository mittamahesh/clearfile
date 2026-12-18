import { Callout } from "@clearfile/ui";
import type { PayoffSummary } from "../../lib/workspace/review-model";

/** The payoff letter against the order: the gap to the estimate and when the letter expires. */
export function PayoffBlock({ payoff }: { payoff: PayoffSummary }) {
  const rows: Array<[string, string, boolean]> = [
    ["Payoff in the letter", payoff.quoted, false],
    ...(payoff.estimate
      ? [["Estimate on the order", payoff.estimate, false] as [string, string, boolean]]
      : []),
    ...(payoff.gap
      ? [
          [`Gap (${payoff.gapDirection} the estimate)`, payoff.gap, true] as [
            string,
            string,
            boolean,
          ],
        ]
      : []),
    ...(payoff.goodThrough
      ? [
          ["Good through", payoff.goodThrough, payoff.expiresBeforeClosing] as [
            string,
            string,
            boolean,
          ],
        ]
      : []),
    ["Closing", payoff.closing, false],
    ...(payoff.expiresBeforeClosing && payoff.perDiem && payoff.extraInterest
      ? [
          [
            `Per diem ${payoff.perDiem} for ${payoff.extraDays} ${payoff.extraDays === 1 ? "day" : "days"}`,
            payoff.extraInterest,
            false,
          ] as [string, string, boolean],
        ]
      : []),
    ...(payoff.totalAtClosing
      ? [["Payoff on the closing day", payoff.totalAtClosing, false] as [string, string, boolean]]
      : []),
  ];
  return (
    <div className="flex flex-col gap-3 px-5 pb-4">
      {payoff.warning ? <Callout tone="warning">{payoff.warning}</Callout> : null}
      <dl className="m-0 grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 text-[13px]">
        {rows.map(([label, value, emphasis]) => (
          <div key={label} className="contents">
            <dt className="text-muted">{label}</dt>
            <dd
              className={
                emphasis
                  ? "m-0 text-right font-medium text-review-fg"
                  : "m-0 text-right font-medium"
              }
            >
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <p className="m-0 text-xs text-muted">
        The sums are worked out by the app from the amounts above, not by the AI.
      </p>
    </div>
  );
}
