import { Chip, cx } from "@clearfile/ui";
import type { FactRow } from "../../lib/workspace/resale-rows";
import { EntryForm } from "./entry-form";

/** The quote and page a value stands on, as one line of text a person can compare with the page. */
export function QuoteLine({ quote, page }: { quote: string; page: number | null }) {
  return (
    <p className="m-0 mt-1 break-words whitespace-pre-line text-xs text-muted">
      {page === null ? "" : `Page ${page}: `}
      {`“${quote}”`}
    </p>
  );
}

function Candidates({ row }: { row: FactRow }) {
  if (row.candidates.length === 0) {
    return (
      <p className="m-0 mt-1 text-xs text-muted">No read found anything. Nothing was guessed.</p>
    );
  }
  return (
    <div className="mt-1">
      <p className="m-0 text-xs font-medium text-muted">What each read said</p>
      <ul className="m-0 mt-0.5 flex list-none flex-col gap-1 p-0">
        {row.candidates.map((candidate) => (
          <li key={candidate.read} className="text-xs">
            <span className="font-medium">
              Read {candidate.read}: {candidate.display}
            </span>{" "}
            <span className={candidate.trusted ? "text-clear-fg" : "text-held-fg"}>
              {candidate.trusted ? "quote checked" : `not trusted: ${candidate.problem}`}
            </span>
            {candidate.quote === null ? null : (
              <QuoteLine quote={candidate.quote} page={candidate.page} />
            )}
            {candidate.onPage === null ? null : (
              <p className="m-0 mt-1 break-words text-xs text-muted">
                {`The page prints it spaced apart: “${candidate.onPage}”`}
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * One value of the package: what it says, whether two reads agree, the quote and page it stands on,
 * what each read said when it needs a person, and who entered it if a person did.
 */
export function FactItem({ fileId, row }: { fileId: string; row: FactRow }) {
  return (
    <li
      data-fact={row.path}
      className={cx(
        "border-t border-line px-5 py-3",
        row.state !== "accepted" && row.state !== "entered" && "bg-attention",
      )}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="min-w-36 flex-1 text-muted">{row.label}</span>
        <span
          className={cx(
            "min-w-0 break-words text-base font-medium",
            row.state !== "accepted" && row.state !== "entered" && "text-review-fg",
          )}
        >
          {row.display}
        </span>
        <Chip tone={row.tone}>{row.stateLabel}</Chip>
      </div>
      {row.quote === null ? null : <QuoteLine quote={row.quote} page={row.page} />}
      {row.state === "needs-person" || row.state === "unknown" ? (
        <>
          <p className="m-0 mt-1 text-[13px]">{row.reason}</p>
          <Candidates row={row} />
        </>
      ) : null}
      {row.entry === null ? null : (
        <p className="m-0 mt-1 rounded-control bg-clear-bg px-3 py-2 text-[13px] text-clear-fg">
          Entered by {row.entry.by} on {row.entry.on}: {row.entry.note}
          {row.entry.was === null ? "" : ` (it was ${row.entry.was})`}
        </p>
      )}
      {row.mayEnter ? <EntryForm fileId={fileId} row={row} /> : null}
    </li>
  );
}
