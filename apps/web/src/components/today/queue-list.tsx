"use client";

import { buttonClasses, Chip, cx, EmptyState } from "@clearfile/ui";
import Link from "next/link";
import { useRef, useState } from "react";
import type { QueueFilter, QueueRow } from "../../lib/queue-view";
import { useQueueKeys } from "./use-queue-keys";

export type QueueListProps = {
  rows: QueueRow[];
  counts: Record<QueueFilter, number>;
};

const FILTERS: Array<{ id: QueueFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "approvals", label: "Approvals" },
  { id: "risks", label: "Risks" },
];

function matches(row: QueueRow, filter: QueueFilter): boolean {
  if (filter === "all") return true;
  return row.group === (filter === "risks" ? "risk" : "approval");
}

/** The ranked exceptions. Press j and k to move between rows and Enter to open one. */
export function QueueList({ rows, counts }: QueueListProps) {
  const [filter, setFilter] = useState<QueueFilter>("all");
  const listRef = useRef<HTMLUListElement>(null);
  useQueueKeys(listRef);
  const visible = rows.filter((row) => matches(row, filter));

  return (
    <section aria-labelledby="needs" className="min-w-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pb-3 md:rounded-t-card md:border md:border-b-0 md:border-line md:bg-surface md:px-5 md:py-4">
        <h2 id="needs" className="m-0 text-base font-medium">
          Open for the team
        </h2>
        <p className="m-0 hidden text-xs text-muted lg:block">
          <kbd className="rounded-sm border border-line px-1">j</kbd>{" "}
          <kbd className="rounded-sm border border-line px-1">k</kbd> to move,{" "}
          <kbd className="rounded-sm border border-line px-1">Enter</kbd> to open
        </p>
        <div className="flex-1" />
        <fieldset className="m-0 flex min-w-0 gap-1.5 border-0 p-0">
          <legend className="sr-only">Filter the list</legend>
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={filter === item.id}
              onClick={() => setFilter(item.id)}
              className={cx(
                "inline-flex items-center rounded-pill px-3 text-xs font-medium max-md:min-h-11 md:py-0.5",
                filter === item.id
                  ? "bg-tint text-on-tint"
                  : "bg-waiting-bg text-waiting-fg hover:bg-hover",
              )}
            >
              {item.label} {counts[item.id]}
            </button>
          ))}
        </fieldset>
      </div>
      {visible.length === 0 ? (
        <div className="rounded-card border border-line bg-surface md:rounded-t-none">
          <EmptyState title="Nothing here right now">
            Everything in this group is handled. New items show up as they arrive.
          </EmptyState>
        </div>
      ) : (
        <ul
          ref={listRef}
          className="m-0 flex list-none flex-col gap-3 p-0 md:gap-0 md:overflow-hidden md:rounded-b-card md:border md:border-line md:bg-surface"
        >
          {visible.map((row, index) => (
            <li
              key={row.id}
              data-queue-row
              className={cx(
                "grid min-w-0 gap-x-4 gap-y-1 rounded-card border border-line bg-surface p-4 focus-within:bg-selected md:grid-cols-[96px_minmax(0,1fr)_210px_92px] md:items-center md:rounded-none md:border-0 md:px-5 md:py-4 md:hover:bg-row-hover md:focus-within:bg-selected",
                index > 0 && "md:border-t md:border-line",
                row.reasonTone === "held" && "max-md:border-danger-line",
              )}
            >
              <div className="flex items-center gap-2 md:justify-self-start">
                <Chip tone={row.reasonTone}>{row.reasonLabel}</Chip>
                <span className="text-xs text-muted md:hidden">{row.due}</span>
              </div>
              <div className="min-w-0">
                <p className="m-0 font-medium break-words">{row.address}</p>
                <p className="m-0 text-sm text-muted md:text-[13px]">{row.summary}</p>
                <p className="m-0 mt-1 text-xs text-muted md:hidden">
                  {row.closes} · {row.owner}
                </p>
              </div>
              <div className="hidden text-right text-[13px] md:block">
                <p className={cx("m-0", row.dueUrgent ? "font-medium" : "text-muted")}>{row.due}</p>
                <p className="m-0 text-xs text-muted">
                  {row.closes} · {row.owner}
                </p>
              </div>
              <Link
                href={row.href}
                data-row-action
                className={cx(
                  buttonClasses({
                    variant: index === 0 && filter === "all" ? "primary" : "secondary",
                  }),
                  "mt-2 max-md:justify-self-start md:mt-0 md:justify-self-end md:min-w-[92px]",
                )}
              >
                {row.actionLabel}
                <span className="sr-only">
                  {" "}
                  {row.address}, {row.reasonLabel.toLowerCase()}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
