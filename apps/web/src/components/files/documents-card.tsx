import { Card, CardHeader, Chip, EmptyState, Icon } from "@clearfile/ui";
import type { DemoFile } from "../../lib/demo-data";
import { documentMeta } from "../../lib/file-view";

export function DocumentsCard({ file }: { file: DemoFile }) {
  const { documents } = file;
  return (
    <Card as="section" aria-labelledby="docs" padding="none">
      <CardHeader id="docs" title="Documents" meta={`${documents.length} on file`} />
      {documents.length === 0 ? (
        <EmptyState icon="files" title="No documents yet">
          Documents show up here as they arrive and are read.
        </EmptyState>
      ) : (
        <ul className="m-0 list-none p-0">
          {documents.map((doc) => (
            <li key={doc.id} className="flex items-center gap-3 border-t border-line px-5 py-3">
              <span className="flex size-9 flex-none items-center justify-center rounded-control bg-waiting-bg text-waiting-fg">
                <Icon name="files" size={18} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="m-0 font-medium">{doc.name}</p>
                <p className="m-0 text-xs text-muted">
                  {documentMeta(doc.pages, doc.from, doc.receivedOn)}
                </p>
              </div>
              <Chip tone={doc.status.tone}>{doc.status.label}</Chip>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
