import { Card, CardHeader, Chip } from "@clearfile/ui";
import Link from "next/link";
import { closeItemAction } from "../../app/actions";
import { REASONS } from "../../lib/queue-view";
import type { OpenItem } from "../../lib/workspace/file-extras";
import { ActionForm, SubmitButton } from "../action-form";

/** What is waiting on a person on this file, with a way to close an item and say why. */
export function OpenItemsCard({ items }: { items: OpenItem[] }) {
  if (items.length === 0) return null;
  return (
    <Card as="section" aria-labelledby="open-items" padding="none">
      <CardHeader id="open-items" title="Needs you on this file" meta={`${items.length} open`} />
      <ul className="m-0 list-none p-0">
        {items.map((item) => {
          const reason = REASONS[item.reason];
          return (
            <li key={item.id} className="flex flex-col gap-2 border-t border-line px-5 py-3">
              <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                <Chip tone={reason.tone}>{reason.label}</Chip>
                <p className="m-0 min-w-52 flex-1 text-[13px]">{item.summary}</p>
                <Link
                  href={item.href}
                  className="inline-flex min-h-11 items-center rounded-sm text-[13px] font-medium text-indigo-600 underline underline-offset-2 md:min-h-0"
                >
                  {item.actionLabel}
                  <span className="sr-only"> {item.summary}</span>
                </Link>
              </div>
              {item.closable ? (
                <details className="text-[13px]">
                  <summary className="inline-flex min-h-11 cursor-pointer items-center text-muted md:min-h-0">
                    Close with a note
                  </summary>
                  <ActionForm
                    action={closeItemAction}
                    fields={{ itemId: item.id }}
                    className="mt-2"
                  >
                    <label className="flex flex-col gap-1 text-xs font-medium text-muted">
                      Why is this closed?
                      <input
                        name="note"
                        required
                        className="h-11 rounded-control border border-line-control bg-surface px-3 text-sm font-normal text-ink md:h-10"
                      />
                    </label>
                    <div>
                      <SubmitButton>Close item</SubmitButton>
                    </div>
                  </ActionForm>
                </details>
              ) : null}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
