import { Card, CardHeader } from "@clearfile/ui";
import type { ResaleModel } from "../../lib/workspace/resale-model";
import { FactItem } from "./fact-item";

/**
 * The transfer fees read out of the form's free text, one by one. The total is shown only when
 * every amount was read or entered: a sum of some of the fees would look like the whole bill.
 */
export function FeesCard({ fileId, fees }: { fileId: string; fees: ResaleModel["fees"] }) {
  return (
    <Card as="section" aria-labelledby="resale-fees" padding="none">
      <CardHeader
        id="resale-fees"
        title="Transfer fees, itemised"
        meta={fees.total === null ? "No total" : `Total ${fees.total}`}
      />
      {fees.reason === null ? null : (
        <p className="m-0 border-t border-line px-5 py-3 text-[13px] text-muted">{fees.reason}</p>
      )}
      {fees.rows.map((fee, index) => (
        <section key={fee.id} aria-label={`Fee ${index + 1}`} className="border-t border-line">
          <h3 className="m-0 px-5 pt-3 text-xs font-medium text-muted">Fee {index + 1}</h3>
          <ul className="m-0 list-none p-0">
            <FactItem fileId={fileId} row={fee.amount} />
            <FactItem fileId={fileId} row={fee.description} />
            <FactItem fileId={fileId} row={fee.payee} />
          </ul>
        </section>
      ))}
    </Card>
  );
}
