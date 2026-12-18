import { Card, CardHeader, cx, StatusChip } from "@clearfile/ui";
import Link from "next/link";
import type { ReleaseRow } from "../release-list";

/** Every payoff waiting to be released, the ones that need a person first. */
export function ReleaseListCard({
  rows,
  selected,
}: {
  rows: readonly ReleaseRow[];
  selected: string;
}) {
  return (
    <Card as="section" aria-labelledby="releases" padding="none">
      <CardHeader
        id="releases"
        title="Releases"
        meta={`${rows.length} ${rows.length === 1 ? "payoff" : "payoffs"}`}
      />
      <ul className="m-0 list-none p-0">
        {rows.map((row) => (
          <li key={row.fileId} className="border-t border-line">
            <Link
              href={`/money?file=${row.slug}`}
              aria-current={row.fileId === selected ? "true" : undefined}
              className={cx(
                "flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3.5 hover:bg-row-hover",
                row.fileId === selected && "bg-selected",
              )}
            >
              <span className="min-w-0 flex-1 basis-44">
                <span className="block font-medium">{row.address}</span>
                <span className="block text-xs text-muted md:text-[13px]">
                  {row.payee}. {row.status.detail}
                </span>
              </span>
              <span className="font-medium">{row.amount}</span>
              <StatusChip tone={row.status.tone}>{row.status.label}</StatusChip>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
