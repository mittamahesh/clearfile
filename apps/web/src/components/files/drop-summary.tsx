import { Card, CardHeader, Chip, Input } from "@clearfile/ui";
import { confirmContactAction } from "../../app/(app)/files/drop-actions";
import type { ChecklistLine, DropSummary } from "../../lib/workspace/drop-model";
import { ActionForm, SubmitButton } from "../action-form";

const LINE_CHIP: Record<ChecklistLine["state"], { tone: "clear" | "waiting"; label: string }> = {
  "will-tick": { tone: "clear", label: "Ready" },
  open: { tone: "waiting", label: "Open" },
};

/**
 * What the documents dropped on a file did: what each one is and what was read from it, what still
 * needs a person, how the checklist stands and who the documents name. The numbers and reasons are
 * built from what the file holds, never from what the assistant said about itself. Nothing here
 * is sent to anyone, and a contact is only saved when a person clicks Confirm.
 */
export function DropSummaryCard({
  fileId,
  summary,
  mayConfirm,
}: {
  fileId: string;
  summary: DropSummary;
  mayConfirm: boolean;
}) {
  if (summary.rows.length === 0) return null;
  return (
    <Card as="section" aria-labelledby="dropped" padding="none">
      <CardHeader
        id="dropped"
        title="What was read from your documents"
        meta={`${summary.rows.length} ${summary.rows.length === 1 ? "document" : "documents"}`}
      />
      <ul aria-label="Documents read" className="m-0 list-none p-0">
        {summary.rows.map((row) => (
          <li
            key={row.id}
            className="flex flex-wrap items-start gap-x-3 gap-y-1 border-t border-line px-5 py-3"
          >
            <div className="min-w-40 flex-1">
              <p className="m-0 break-words font-medium">{row.name}</p>
              <p className="m-0 text-xs text-muted">
                {row.kind ?? "Kind not known"} · {row.pages} {row.pages === 1 ? "page" : "pages"}
              </p>
              {row.toCheck.length === 0 ? null : (
                <p className="m-0 mt-1 text-xs">Check this: {row.toCheck.join(", ")}</p>
              )}
              {row.note === null ? null : <p className="m-0 mt-1 text-xs">{row.note}</p>}
            </div>
            <Chip tone={row.tone}>{row.headline}</Chip>
          </li>
        ))}
      </ul>
      {summary.checklist.length === 0 && summary.notes.length === 0 ? null : (
        <div className="border-t border-line px-5 py-4">
          {summary.checklist.length === 0 ? null : (
            <>
              <h3 className="m-0 mb-2 text-[13px] font-semibold">What the checklist will have</h3>
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {summary.checklist.map((line) => (
                  <li
                    key={line.id}
                    className="flex flex-wrap items-start gap-x-3 gap-y-1 text-[13px]"
                  >
                    <div className="min-w-40 flex-1">
                      <span className="font-medium">{line.label}</span>
                      <span className="block text-xs text-muted">{line.reason}</span>
                    </div>
                    <Chip tone={LINE_CHIP[line.state].tone}>{LINE_CHIP[line.state].label}</Chip>
                  </li>
                ))}
              </ul>
            </>
          )}
          {summary.notes.map((note) => (
            <p key={note} className="m-0 mt-2 text-xs text-muted">
              {note}
            </p>
          ))}
        </div>
      )}
      {summary.suggestions.length === 0 ? null : (
        <div className="border-t border-line px-5 py-4">
          <h3 className="m-0 mb-1 text-[13px] font-semibold">Contacts the documents name</h3>
          <p className="m-0 mb-3 text-xs text-muted">
            Suggestions only. A contact is saved when you confirm it, and nothing is sent to anyone.
          </p>
          <ul className="m-0 flex list-none flex-col gap-4 p-0">
            {summary.suggestions.map((s) => (
              <li key={s.key} className="flex flex-col gap-2 text-[13px]">
                <div>
                  <span className="font-medium">{s.label}: </span>
                  <span className="break-words">{s.name}</span>
                  <span className="block text-xs text-muted">
                    From {s.source.document}, page {s.source.page}: {"“"}
                    {s.source.quote}
                    {"”"}
                  </span>
                </div>
                {mayConfirm ? (
                  <ActionForm action={confirmContactAction} fields={{ fileId, key: s.key }}>
                    {s.email === null ? (
                      <Input
                        label={`Email address for ${s.name}`}
                        name="email"
                        type="email"
                        autoComplete="off"
                        required
                      />
                    ) : (
                      <p className="m-0 text-xs text-muted">Email in the document: {s.email}</p>
                    )}
                    <div>
                      <SubmitButton>
                        Confirm {s.label.toLowerCase()}
                        <span className="sr-only"> {s.name}</span>
                      </SubmitButton>
                    </div>
                  </ActionForm>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
