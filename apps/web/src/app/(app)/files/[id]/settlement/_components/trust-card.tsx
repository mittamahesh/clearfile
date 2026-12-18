import { Card, CardHeader, Chip, cx, Icon } from "@clearfile/ui";
import type { TrustModel } from "../../../../../../lib/settlement-view";

/** The bank, the books and the client ledgers must be the same number. Differences are named, never plugged. */
export function TrustCard({ trust, wide = false }: { trust: TrustModel; wide?: boolean }) {
  return (
    <Card
      as="section"
      id="trust"
      aria-labelledby="trust-title"
      padding="none"
      className={cx("scroll-mt-6", wide && "lg:col-span-2")}
    >
      <CardHeader
        id="trust-title"
        title="Three-way trust reconciliation"
        actions={<Chip tone={trust.tone}>{trust.chip}</Chip>}
      />
      <div className="flex flex-col gap-4 px-5 pb-5">
        <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-3">
          {trust.columns.map((col) => (
            <li key={col.id} className="rounded-control border border-line px-3.5 py-3">
              <p className="m-0 text-xs text-muted">{col.label}</p>
              <p className="m-0 text-lg font-medium">{col.value}</p>
              <p className="m-0 mt-0.5 text-xs text-muted">{col.note}</p>
            </li>
          ))}
        </ul>
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-[13px]">
          {trust.differences.map((d) => (
            <li key={d.id} className="flex items-center gap-2">
              <span
                className={cx(
                  "flex size-5 flex-none items-center justify-center rounded-full",
                  d.balanced ? "bg-clear-bg text-clear-fg" : "bg-held-bg text-held-fg",
                )}
              >
                <Icon name={d.balanced ? "check" : "alert"} size={12} />
              </span>
              <span>
                {d.label} <span className="font-medium">{d.value}</span>
              </span>
            </li>
          ))}
        </ul>
        <p className="m-0 text-xs text-muted">{trust.reason}</p>
      </div>
    </Card>
  );
}
