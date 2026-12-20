"use client";

import {
  Card,
  Chip,
  cx,
  EmptyState,
  Icon,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@clearfile/ui";
import { SAMPLE_LABEL } from "@clearfile/workflows";
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  FILE_FILTERS,
  type FileFilter,
  type FileSortKey,
  filterCounts,
  filterFiles,
  nextSort,
  type SortDirection,
  sortFiles,
  toFileRow,
} from "../../lib/files-view";
import type { FileCard } from "../../lib/workspace/types";

/** Marks the made-up sample file wherever it is listed. */
function SampleChip() {
  return (
    <span className="mt-1 inline-block">
      <Chip tone="info">{SAMPLE_LABEL}</Chip>
    </span>
  );
}

export function FilesBrowser({ files }: { files: readonly FileCard[] }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FileFilter>("all");
  const [sort, setSort] = useState<{ key: FileSortKey; direction: SortDirection }>({
    key: "closes",
    direction: "ascending",
  });
  const counts = useMemo(() => filterCounts(files, query), [files, query]);
  const rows = useMemo(
    () => sortFiles(filterFiles(files, query, filter), sort.key, sort.direction).map(toFileRow),
    [files, query, filter, sort],
  );
  const direction = (key: FileSortKey) => (sort.key === key ? sort.direction : "none");

  return (
    <section aria-label="All files" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex h-11 min-w-0 flex-1 basis-72 items-center gap-2.5 rounded-control border border-line bg-surface px-3.5 md:h-10 md:max-w-md">
          <Icon name="search" size={16} className="flex-none text-muted" />
          <span className="sr-only">Search files by address, person or lender</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search address, person or lender"
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted"
          />
        </label>
        <fieldset className="m-0 flex min-w-0 flex-wrap gap-1.5 border-0 p-0">
          <legend className="sr-only">Show</legend>
          {FILE_FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={filter === item.id}
              onClick={() => setFilter(item.id)}
              className={cx(
                "inline-flex items-center rounded-pill px-3 text-xs font-medium max-md:min-h-11 md:py-1",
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

      <p role="status" className="sr-only">
        {rows.length} {rows.length === 1 ? "file" : "files"} shown
      </p>

      {rows.length === 0 ? (
        <Card padding="none">
          <EmptyState icon="search" title="No files match">
            {query
              ? `Nothing matches “${query}”. Try an address or a last name.`
              : "Nothing in this group right now."}
          </EmptyState>
        </Card>
      ) : (
        <>
          <Card padding="none" className="hidden md:block">
            <Table caption="Files, with stage, status, closing date and owner">
              <TableHead>
                <TableRow className="border-t-0 hover:bg-transparent">
                  <TableHeaderCell
                    sort={direction("address")}
                    onSort={() => setSort(nextSort(sort, "address"))}
                  >
                    Property
                  </TableHeaderCell>
                  <TableHeaderCell
                    sort={direction("stage")}
                    onSort={() => setSort(nextSort(sort, "stage"))}
                  >
                    Stage
                  </TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                  <TableHeaderCell
                    sort={direction("closes")}
                    onSort={() => setSort(nextSort(sort, "closes"))}
                  >
                    Closes
                  </TableHeaderCell>
                  <TableHeaderCell>Owner</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>
                      <Link
                        href={`/files/${row.id}`}
                        className="rounded-sm font-medium hover:underline"
                      >
                        {row.address}
                      </Link>
                      <p className="m-0 text-xs text-muted">{row.parties}</p>
                      {row.sample === true ? <SampleChip /> : null}
                    </TableCell>
                    <TableCell className="text-muted">{row.stage}</TableCell>
                    <TableCell className="max-w-72">
                      <Chip tone={row.statusTone}>{row.statusLabel}</Chip>
                      <p className="m-0 mt-1 line-clamp-2 text-xs text-muted">{row.reason}</p>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{row.closes}</TableCell>
                    <TableCell className="whitespace-nowrap text-muted">{row.owner}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>

          <ul className="m-0 flex list-none flex-col gap-3 p-0 md:hidden">
            {rows.map((row) => (
              <li key={row.id}>
                <Link
                  href={`/files/${row.id}`}
                  className="block rounded-card border border-line bg-surface p-4"
                >
                  <span className="flex items-center gap-2">
                    <Chip tone={row.statusTone}>{row.statusLabel}</Chip>
                    <span className="text-xs text-muted">Closes {row.closes}</span>
                  </span>
                  <span className="mt-1.5 block font-medium break-words">{row.address}</span>
                  <span className="block text-[13px] break-words">{row.reason}</span>
                  <span className="block text-sm text-muted">{row.parties}</span>
                  {row.sample === true ? <SampleChip /> : null}
                  <span className="mt-1 block text-xs text-muted">
                    {row.stage} · {row.owner}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
