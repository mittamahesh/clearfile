"use client";

import { Chip, cx, Icon } from "@clearfile/ui";
import { formatShortDate } from "../../lib/format";
import type { FieldRow } from "../../lib/workspace/review-model";
import { ResolveForm } from "./resolve-form";

export type Selection = { key: string; candidate: number | null };

function readsText(reads: FieldRow["reads"]): { label: string; tone: "clear" | "review" } {
  if (reads.agree === reads.of)
    return { label: `${reads.agree} of ${reads.of} reads agree`, tone: "clear" };
  if (reads.agree === 0) return { label: "No two reads agree", tone: "review" };
  return { label: `${reads.agree} of ${reads.of} agree`, tone: "review" };
}

function Candidates({
  field,
  picked,
  onPick,
}: {
  field: FieldRow;
  picked: number | null;
  onPick: (read: number | null) => void;
}) {
  if (field.candidates.length === 0) {
    return (
      <p className="m-0 text-xs text-muted">
        Reads that found nothing are not shown, and nothing was guessed.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-1.5">
      <p className="m-0 text-xs font-medium text-muted">What each read said</p>
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {field.candidates.map((candidate) => (
          <li key={candidate.read}>
            <button
              type="button"
              aria-pressed={picked === candidate.read}
              onClick={() => onPick(picked === candidate.read ? null : candidate.read)}
              className={cx(
                "flex min-h-11 w-full flex-wrap items-center gap-x-2 gap-y-0.5 rounded-control border px-3 py-1.5 text-left text-[13px] md:min-h-9",
                picked === candidate.read
                  ? "border-indigo-600 bg-indigo-50"
                  : "border-line bg-surface hover:bg-hover",
              )}
            >
              <span className="text-xs text-muted">Read {candidate.read}</span>
              <span className="font-medium">{candidate.display}</span>
              <span className={candidate.verified ? "text-clear-fg" : "text-held-fg"}>
                {candidate.verified
                  ? "quote checked"
                  : `not trusted: ${candidate.problem ?? "unchecked"}`}
              </span>
              {candidate.page !== null ? (
                <span className="text-xs text-muted">page {candidate.page}</span>
              ) : null}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function FieldDetail({
  documentId,
  field,
  picked,
  onPick,
}: {
  documentId: string;
  field: FieldRow;
  picked: number | null;
  onPick: (read: number | null) => void;
}) {
  const quote = field.focus?.quote;
  return (
    <div className="flex flex-col gap-3 pt-3">
      <p className="m-0 text-[13px] text-muted">{field.detail}</p>
      {quote && field.status === "accepted" && !field.resolved ? (
        <blockquote className="m-0 rounded-control border-l-4 border-highlight-bg bg-row-hover px-3 py-2 text-[13px]">
          {quote}
          <footer className="text-xs text-muted">Page {field.focus?.page}, word for word</footer>
        </blockquote>
      ) : null}
      {field.resolved ? (
        <p className="m-0 rounded-control bg-clear-bg px-3 py-2 text-[13px] text-clear-fg">
          {field.resolved.by} chose this on {formatShortDate(field.resolved.at.slice(0, 10))}:{" "}
          {field.resolved.note}
        </p>
      ) : null}
      {field.status !== "accepted" || field.resolved ? (
        <Candidates field={field} picked={picked} onPick={onPick} />
      ) : null}
      {field.resolvable ? <ResolveForm documentId={documentId} field={field} /> : null}
    </div>
  );
}

/** One row per value the assistant read. Picking a row marks its quote on the page. */
export function ReviewFields({
  documentId,
  fields,
  selection,
  onSelect,
}: {
  documentId: string;
  fields: FieldRow[];
  selection: Selection | null;
  onSelect: (selection: Selection | null) => void;
}) {
  return (
    <ul className="m-0 list-none p-0">
      {fields.map((field) => {
        const open = selection?.key === field.key;
        const reads = readsText(field.reads);
        return (
          <li
            key={field.key}
            className={cx(
              "border-t border-line px-5 py-3",
              open && "bg-selected",
              !open && field.status !== "accepted" && "bg-attention",
            )}
          >
            <button
              type="button"
              aria-expanded={open}
              onClick={() => onSelect(open ? null : { key: field.key, candidate: null })}
              className="flex min-h-11 w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-sm text-left"
            >
              <span className="min-w-36 flex-1 text-muted">{field.label}</span>
              <span
                className={cx(
                  "text-base font-medium",
                  field.status !== "accepted" && "text-review-fg",
                )}
              >
                {field.display}
              </span>
              <Chip tone={field.chip.tone}>
                {field.status !== "accepted" ? <Icon name="eye" size={13} /> : null}
                {field.chip.label}
              </Chip>
              <Chip tone={reads.tone}>{reads.label}</Chip>
            </button>
            {open ? (
              <FieldDetail
                documentId={documentId}
                field={field}
                picked={selection?.candidate ?? null}
                onPick={(read) => onSelect({ key: field.key, candidate: read })}
              />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
