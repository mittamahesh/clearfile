import { Card, CardHeader, Chip } from "@clearfile/ui";
import type { ResaleModel } from "../../lib/workspace/resale-model";

/**
 * The seven attachments the form asks for. "Not seen in this package" is a statement about the
 * reads, not about the seller: an attachment may be in another file or on a page the reads missed.
 */
export function ChecklistCard({ checklist }: { checklist: ResaleModel["checklist"] }) {
  const seen = checklist.filter((row) => row.status === "seen").length;
  return (
    <Card as="section" aria-labelledby="resale-checklist" padding="none">
      <CardHeader
        id="resale-checklist"
        title="Attachments the form asks for"
        meta={`${seen} of ${checklist.length} seen`}
      />
      <ul className="m-0 list-none p-0">
        {checklist.map((row) => (
          <li key={row.kind} className="flex flex-col gap-0.5 border-t border-line px-5 py-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="min-w-40 flex-1 text-[13px] font-medium">{row.label}</span>
              {row.pages === null ? null : <span className="text-xs text-muted">{row.pages}</span>}
              <Chip tone={row.tone}>{row.statusLabel}</Chip>
            </div>
            {row.note === null ? null : <p className="m-0 text-xs text-muted">{row.note}</p>}
          </li>
        ))}
      </ul>
    </Card>
  );
}
