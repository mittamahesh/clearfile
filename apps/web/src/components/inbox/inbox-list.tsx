import { Chip, cx, Icon } from "@clearfile/ui";
import Link from "next/link";
import { activityStamp } from "../../lib/format";
import { nowLocal } from "../../lib/workspace/basics";
import type { InboxRow } from "../../lib/workspace/inbox-model";

/** Every email the assistant has sorted, newest first, with what became of it. */
export function InboxList({ rows, selectedId }: { rows: InboxRow[]; selectedId: string | null }) {
  return (
    <ul
      aria-label="Emails"
      className="m-0 flex list-none flex-col gap-2 p-0 lg:gap-0 lg:divide-y lg:divide-line"
    >
      {rows.map((row) => (
        <li key={row.emailId}>
          <Link
            href={`/inbox?email=${row.emailId}`}
            aria-current={row.emailId === selectedId ? "true" : undefined}
            className={cx(
              "flex flex-col gap-1 rounded-card border border-line bg-surface p-4 lg:rounded-none lg:border-0",
              row.emailId === selectedId ? "lg:bg-selected" : "lg:hover:bg-row-hover",
            )}
          >
            <span className="flex flex-wrap items-center gap-2">
              <Chip tone={row.chip.tone}>{row.chip.label}</Chip>
              <span className="text-xs text-muted">
                {activityStamp(row.receivedAt, nowLocal())}
              </span>
            </span>
            <span className="font-medium">{row.subject}</span>
            <span className="text-[13px] text-muted">
              {row.from} · {row.fileLabel}
            </span>
            <span className="text-[13px] text-muted">{row.reason}</span>
            {row.warnings.map((warning) => (
              <span
                key={warning}
                className="flex items-start gap-1.5 text-[13px] font-medium text-held-fg"
              >
                <Icon name="alert" size={15} className="mt-0.5 flex-none" />
                {warning}
              </span>
            ))}
          </Link>
        </li>
      ))}
    </ul>
  );
}
