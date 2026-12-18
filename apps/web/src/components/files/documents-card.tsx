import { Card, CardHeader, Chip, cx, EmptyState, Icon } from "@clearfile/ui";
import Link from "next/link";
import { readDocumentAction } from "../../app/actions";
import { documentMeta } from "../../lib/file-view";
import type { DocumentRow } from "../../lib/workspace/types";
import { ActionForm, SubmitButton } from "../action-form";
import { UploadForm } from "./upload-form";

export function DocumentsCard({
  fileId,
  documents,
  selectedId,
  upload,
}: {
  fileId: string;
  documents: DocumentRow[];
  selectedId: string | null;
  /** Present when this person may upload. `liveAi` says whether the text would leave the server. */
  upload: { liveAi: boolean } | null;
}) {
  return (
    <Card as="section" aria-labelledby="docs" padding="none">
      <CardHeader id="docs" title="Documents" meta={`${documents.length} on file`} />
      {documents.length === 0 ? (
        <EmptyState icon="files" title="No documents yet">
          Documents show up here as they arrive by email and are read.
        </EmptyState>
      ) : (
        <ul className="m-0 list-none p-0">
          {documents.map((doc) => (
            <li
              key={doc.id}
              className={cx(
                "flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line px-5 py-3",
                doc.id === selectedId && "bg-selected",
              )}
            >
              <span className="flex size-9 flex-none items-center justify-center rounded-control bg-waiting-bg text-waiting-fg">
                <Icon name="files" size={18} />
              </span>
              <div className="min-w-40 flex-1">
                <p className="m-0 font-medium">{doc.name}</p>
                <p className="m-0 text-xs text-muted">
                  {documentMeta(doc.pages, doc.from, doc.receivedOn)}
                </p>
                {doc.note === null ? null : <p className="m-0 mt-1 text-xs">{doc.note}</p>}
              </div>
              <Chip tone={doc.status.tone}>{doc.status.label}</Chip>
              {doc.read ? (
                <Link
                  href={`/files/${fileId}?doc=${doc.id}#review`}
                  aria-current={doc.id === selectedId ? "true" : undefined}
                  className="inline-flex min-h-11 items-center rounded-sm px-1 text-[13px] font-medium text-indigo-600 underline underline-offset-2 md:min-h-0"
                >
                  Review<span className="sr-only"> {doc.name}</span>
                </Link>
              ) : doc.readable ? (
                <ActionForm action={readDocumentAction} fields={{ documentId: doc.id }}>
                  <SubmitButton>
                    Read it<span className="sr-only"> {doc.name}</span>
                  </SubmitButton>
                </ActionForm>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {upload === null ? null : <UploadForm fileId={fileId} liveAi={upload.liveAi} />}
    </Card>
  );
}
