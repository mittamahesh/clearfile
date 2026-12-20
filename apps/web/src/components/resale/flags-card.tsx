import { Card, CardHeader, Chip, EmptyState } from "@clearfile/ui";
import type { FlagRow } from "../../lib/workspace/resale-model";
import { QuoteLine } from "./fact-item";

/** What a person should look at, from checks made by plain code. Nothing here is verified or sent. */
export function FlagsCard({ flags }: { flags: FlagRow[] }) {
  return (
    <Card as="section" aria-labelledby="resale-flags" padding="none">
      <CardHeader
        id="resale-flags"
        title="Check these"
        meta={flags.length === 0 ? "Nothing flagged" : `${flags.length} to look at`}
      />
      {flags.length === 0 ? (
        <EmptyState icon="check" title="Nothing flagged">
          The checks found nothing to point out. That is not a promise: read the package yourself.
        </EmptyState>
      ) : (
        <ul className="m-0 list-none p-0">
          {flags.map((flag) => (
            <li key={flag.id} className="flex flex-col gap-1 border-t border-line px-5 py-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <Chip tone={flag.tone}>{flag.severityLabel}</Chip>
                <h3 className="m-0 min-w-52 flex-1 text-[13px] font-semibold">{flag.title}</h3>
              </div>
              <p className="m-0 text-[13px]">{flag.detail}</p>
              {flag.evidence.length === 0 ? null : (
                <ul className="m-0 mt-1 flex list-none flex-col gap-1.5 p-0">
                  {flag.evidence.map((item) => (
                    <li key={`${item.label}-${item.value}`} className="text-xs">
                      <span className="font-medium">
                        {item.label}
                        {item.display === null ? "" : `: ${item.display}`}
                      </span>
                      {item.quote === null ? null : (
                        <QuoteLine quote={item.quote} page={item.page} />
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
