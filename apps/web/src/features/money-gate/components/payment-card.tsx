import { Card, CardHeader, cx, StatusChip } from "@clearfile/ui";
import type { GateModel } from "../gate-model";

/** What would be paid, to whom, and where it stands. */
export function PaymentCard({ model }: { model: GateModel }) {
  return (
    <Card as="section" aria-labelledby="payment" padding="none">
      <CardHeader id="payment" title="Payment for this closing" />
      <div
        className={cx(
          "flex items-center gap-4 border-t border-line px-5 py-3.5 max-sm:flex-wrap",
          model.status.tone !== "clear" && "bg-attention",
        )}
      >
        <div className="min-w-0 flex-1 basis-40">
          <p className="m-0 font-medium">{model.payment.payee}, payoff</p>
          <p className="m-0 text-xs text-muted md:text-[13px]">{model.payment.note}</p>
        </div>
        <p className="m-0 font-medium">{model.payment.amount}</p>
        <StatusChip tone={model.status.tone}>{model.status.label}</StatusChip>
      </div>
    </Card>
  );
}
