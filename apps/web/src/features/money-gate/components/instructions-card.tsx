import { Card, cx, Icon } from "@clearfile/ui";
import type { GateModel } from "../gate-model";

/**
 * The payee and account, side by side: what was verified, and what the new email asks for. The
 * fields are locked, so they are text, not inputs. Only the last four digits ever show.
 */
export function InstructionsCard({ instructions }: { instructions: GateModel["instructions"] }) {
  const { rows, onFileSource, requestedSource, pending } = instructions;
  return (
    <Card as="section" aria-labelledby="compare" padding="lg">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="compare" className="m-0 text-base font-medium">
          Compare the instructions
        </h2>
        <span className="inline-flex items-center gap-1 rounded-pill bg-waiting-bg px-2.5 py-0.5 text-xs font-medium text-waiting-fg">
          <Icon name="lock" size={12} />
          Locked, read only
        </span>
      </div>
      <p className="m-0 mt-1 text-[13px] text-muted">
        Account numbers show only their last four digits. Only a phone check can change these
        fields.
      </p>
      <table className="mt-3 w-full border-collapse text-left text-[13px]">
        <caption className="sr-only">Payment instructions on file next to the new request</caption>
        <thead>
          <tr>
            <td className="w-[4.5rem] py-2" />
            <th scope="col" className="py-2 pr-2 text-xs font-medium text-muted">
              On file
            </th>
            <th scope="col" className="py-2 text-xs font-medium text-muted">
              {pending ? "New email" : "Requested"}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className={cx("border-t border-line", row.differs && "bg-review-bg")}>
              <th scope="row" className="py-2.5 pr-2 pl-2 text-left font-normal text-muted">
                {row.label}
              </th>
              <td className="py-2.5 pr-2 break-words">{row.onFile}</td>
              <td
                className={cx(
                  "py-2.5 pr-2 break-words",
                  row.differs && "font-medium text-review-fg",
                )}
              >
                {row.requested}
                {row.note ? (
                  <span className="mt-1 block text-xs font-normal">{row.note}</span>
                ) : null}
                {row.differs ? (
                  <span className="sr-only"> (different from what is on file)</span>
                ) : null}
              </td>
            </tr>
          ))}
          <tr className="border-t border-line">
            <th scope="row" className="py-2.5 pr-2 pl-2 text-left font-normal text-muted">
              Source
            </th>
            <td className="py-2.5 pr-2 break-words">{onFileSource}</td>
            <td className="py-2.5 pr-2 break-words">{requestedSource}</td>
          </tr>
        </tbody>
      </table>
    </Card>
  );
}
